// Resumen de las copias que se publican en ESTE artefacto. No modifica las fuentes.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { ELECCIONES } from './lib/politica-catalogo.mjs'
import { instanteLocal } from './lib/fechas.mjs'
import { huecosRecientes } from './lib/historico-estatico.mjs'
import { sourceTime } from './lib/fuel-trends.mjs'
import { catalog } from './lib/monitor-message.mjs'
import { validaServiciosIndex } from './lib/servicios.mjs'
import { movilidadItems } from './lib/movilidad-estado.mjs'
import { serviciosPublicosItems } from './lib/servicios-publicos-estado.mjs'
import { aparcamientosItems } from './lib/aparcamientos-estado.mjs'
import { estadoDerivacionMunicipal, estadoMaestroMunicipal } from './lib/servicios-municipales-estado.mjs'
const root = resolve(import.meta.dirname, '..', 'public', 'data')
function read(file) { try { return JSON.parse(readFileSync(resolve(root, file), 'utf8')) } catch { return null } }
const item = (name, updatedAt, count, issue) => ({ name, updatedAt: updatedAt || null, count: count || 0, ...(issue ? { issue } : {}) })
const gas = read('snapshot-meta.json')
const ministryAt = sourceTime(gas?.ministryDate)
const chargers = read('chargers.json')
const history = read('history/national.json')
let historyGaps = []
if (history?.to && Number.isFinite(Date.parse(history.to))) {
  const medianas = new Map()
  for (let n = 1; n <= 52; n++) {
    const provincia = String(n).padStart(2, '0')
    const fichero = read(`history/median/${provincia}.json`)
    if (fichero?.median) medianas.set(provincia, fichero)
  }
  historyGaps = huecosRecientes({ nacional: history, medianas }, history.to, 30, true)
}
const itv = read('itv.json')
const tarifas = read('itv-tarifas-estado.json')
const operadores = read('itv-fuentes/operadores.json')
// La descarga del directorio no vuelve a comprobar las páginas de reserva.
// Cada canal conserva la fecha de su último éxito, incluso si hoy se reintentó.
const citas = operadores && typeof operadores === 'object' && !Array.isArray(operadores)
  ? Object.values(operadores).map(p => {
    const ultimo = Date.parse(p?.ultimoExito), consulta = Date.parse(p?.consultado)
    const fechasValidas = Number.isFinite(ultimo) && Number.isFinite(consulta)
      && ultimo <= consulta && consulta <= Date.now() + 5 * 60000
    return item('Citas · ' + (typeof p?.nombre === 'string' && p.nombre.trim() ? p.nombre : 'Operador sin identificar'),
      Number.isFinite(ultimo) ? p.ultimoExito : null, Number.isFinite(ultimo) ? 1 : 0,
      !fechasValidas ? 'No se ha podido confirmar una comprobación de citas con fechas válidas.'
        : p.estado !== 'actualizada' ? 'No se ha podido comprobar el canal oficial de citas. Se conserva su última comprobación válida.' : undefined)
  }) : []
const territories = 'alava alicante almeria asturias avila badajoz baleares barcelona bizkaia burgos caceres cadiz cantabria castellon ceuta clm cordoba coruna gipuzkoa girona granada huelva huesca jaen laspalmas leon lleida madrid malaga melilla murcia navarra ourense palencia pontevedra rioja salamanca segovia sevilla soria tarragona tenerife teruel valencia valladolid zamora zaragoza'.split(' ')
const guardias = territories.map(t => { const g = read(`guardias-${t}.json`); return item(t, g?.ts, g?.guardias?.length, g?.incidencias?.join('; ')) })
// El robot precarga los municipios importantes; el resto se consulta bajo demanda.
const importantes = read('tiempo/municipios.json')?.municipios?.filter(m => m.imp) || []
const tiempoFiles = new Map()
const tiempo = importantes.map(m => {
  if (!tiempoFiles.has(m.provinciaSlug)) tiempoFiles.set(m.provinciaSlug, read(`tiempo/snapshot/${m.provinciaSlug}.json`))
  const p = tiempoFiles.get(m.provinciaSlug)?.predicciones?.[m.ine]
  const t = instanteLocal(p?.elaborado)
  return item(`${m.nombre} (${m.provinciaNombre})`, Number.isFinite(t) ? new Date(t).toISOString() : null, p?.dias?.length)
})
let directorio = null
try { directorio = validaServiciosIndex(read('servicios/index.json')) } catch {}
const politica = read('politica/index.json')
function estadoDeportes(competiciones) {
  const nombres = new Map(), completos = new Map()
  const grupos = competiciones.map(c => {
    const nombre = [c.nombre, c.grupo].filter(Boolean).join(' · ')
    const completo = [...new Set([c.nombre, c.categoria, c.zona, c.grupo].filter(Boolean))].join(' · ')
    nombres.set(nombre, (nombres.get(nombre) || 0) + 1)
    completos.set(completo, (completos.get(completo) || 0) + 1)
    return { c, nombre, completo }
  })
  return grupos.flatMap(({ c, nombre, completo }) => {
    const titulo = nombres.get(nombre) === 1 ? nombre : completos.get(completo) === 1 ? completo : completo + ' · ' + c.id
    const items = []
    for (const k of ['agenda', 'clasificacion']) {
      const bloque = c[k]
      if (!bloque) continue
      let aviso
      if (bloque.estado === 'no_disponible') {
        // Una eliminatoria o una liga sin tabla publicada no implica un fallo.
        if (!/no (?:se ha|hemos) podido|incoheren|no ha entregado|error|fall[oó]|no responde/i.test(bloque.aviso || '')) continue
        aviso = bloque.aviso
      } else if (bloque.estado === 'conservado') aviso = 'Copia anterior pendiente de volver a comprobar.'
      const apartado = k === 'agenda' ? 'calendario' : 'clasificación'
      items.push(item(titulo + ' · ' + apartado, bloque.verificadoEn, bloque.verificadoEn ? bloque.total : 0, aviso))
    }
    return items
  })
}
const deportes = estadoDeportes(read('deportes/index.json')?.competiciones || [])
const elecciones = ELECCIONES.map(e => {
  const p = politica?.elecciones?.find(p => p.id === e.id)
  const detalle = read('politica/' + (e.tipo === 'autonomica' ? 'autonomicas/' : '') + e.id + '.json')
  const avisos = [
    ...(p?.estado === 'no_disponible' ? ['Fuente no disponible'] : p?.estado === 'desactualizado' ? ['Fuente pendiente de actualizar'] : []),
    ...(Array.isArray(detalle?.avisosFuentes) ? detalle.avisosFuentes.filter(a => typeof a === 'string' && a.trim()) : []),
  ]
  // Una recopilación revisada hoy puede conservar un complemento pendiente.
  // Mostrar esa incidencia sin falsear la fecha de la comprobación principal.
  return item(e.nombre, p?.ultimaComprobacionOk, p ? 1 : 0, avisos.join('; ') || undefined)
})
const services = [
  { id: 'municipios', name: 'Puntos de referencia de municipios', maxAgeHours: 30, items: estadoMaestroMunicipal(read('tiempo/municipios-estado.json'), read('tiempo/municipios.json')) },
  { id: 'servicios-municipales', name: 'Servicios por municipio', maxAgeHours: 30, items: estadoDerivacionMunicipal(read('servicios-municipales/index.json')) },
  { id: 'transporte', name: 'Transporte y tráfico', maxAgeHours: 30, items: movilidadItems(read('transporte/fuentes.json'), read('transporte/metro-bilbao.json')) },
  { id: 'servicios', name: 'Servicios cerca de ti', maxAgeHours: 30, items: [item('Comprobación del directorio', directorio?.ts, directorio?.total, directorio && Date.now() - Date.parse(directorio.fechaDatos) > 72 * 3600000 ? 'El extracto de OpenStreetMap tiene más de 72 horas: ' + directorio.fechaDatos : undefined), ...serviciosPublicosItems(read('servicios-publicos/index.json')), ...aparcamientosItems(read('aparcamientos/index.json'))] },
  { id: 'gasolineras', ...catalog.gasolineras, items: [
    item('Precios del Ministerio', Number.isFinite(ministryAt) ? new Date(ministryAt).toISOString() : gas?.fetchedAt, gas?.stationCount),
    item('Histórico de precios', history?.generated_at, history?.days, historyGaps.length ? 'Sin captura comprobada: '+historyGaps.join(', ') : undefined),
    item('Directorio de recarga eléctrica', chargers?.ts, chargers?.count)] },
  { id: 'farmacias', name: 'Farmacias', maxAgeHours: 30, items: guardias },
  { id: 'tiempo', name: 'Tiempo', maxAgeHours: 12, items: tiempo },
  { id: 'itv', name: 'ITV', maxAgeHours: 30, items: [...(itv?.fuentesEstado?.length
    ? itv.fuentesEstado.map(f => item(f.nombre, f.ultimoExito || f.consultado, f.total,
      f.estado === 'conservada' ? 'Fuente no disponible. Se conserva su copia anterior.' : undefined))
    : [item('Directorio de estaciones', itv?.generatedAt, itv?.total)]),
    ...(tarifas?.fuentes?.length ? tarifas.fuentes.map(f => item('Tarifas · '+f.id, f.checkedAt, 1,
      f.estado !== 'verificada' ? 'Documento de tarifas pendiente de confirmar.' : undefined))
      : [item('Comprobación de tarifas', null, 0)]),
    ...(citas.length ? citas : [item('Comprobación de los canales de citas', null, 0)])] },
  { id: 'politica', name: 'Política', maxAgeHours: 30, items: [item('Índice de elecciones', politica?.generado, politica?.elecciones?.length), ...elecciones] },
  { id: 'deportes', ...catalog.deportes, items: deportes },
]
const revision = process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim()
writeFileSync(resolve(root, 'service-manifest.json'), JSON.stringify({ schema: 1, revision, services }))
console.log(`Estado: ${services.length} servicios; ${services.reduce((n, s) => n + s.items.length, 0)} fuentes/copias comprobables`)
