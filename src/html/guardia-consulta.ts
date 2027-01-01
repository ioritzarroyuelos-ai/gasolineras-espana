import { escapeHtml as esc } from './html'
import { fechaLegible, avisosDelMunicipio, avisoZonaAlustanteCheca, avisoZonaOtxandio, envoltorioIndice } from './guardia-municipio'
import { slugifyMunicipio } from '../lib/municipios'
import { slugsMunicipioGuardia } from '../lib/localidades'
import type { ProvinciaEntry } from '../lib/provincias'
import { fechaHoraLocal } from '../../scripts/lib/fechas.mjs'
import { fechaValida } from '../lib/guardias-horarios'
import { frescuraGuardia, zonaGuardia, fuenteGuardia, type GuardiasFile } from '../lib/guardias'

export interface LugarGuardia { nombre: string; provincia: string; ruta: string }

function enlacesMunicipalesSabadell(provincia: string, municipio?: string): string {
  if (provincia !== 'barcelona' || !municipio || slugifyMunicipio(municipio) !== 'sabadell') return ''
  const anyo = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', year: 'numeric' }).format(new Date())
  // El Ayuntamiento confirma estas dos agendas solo para el año 2026.
  if (anyo !== '2026') return ''
  return '<p>Consulta los listados de 2026 del Ayuntamiento de Sabadell: '
    + '<a href="https://www.sabadell.cat/es/fitxa-agenda/247867-agenda-1173435">guardias de día</a> y '
    + '<a href="https://www.sabadell.cat/fitxa-agenda/247866-agenda-1173434">guardias de noche</a>.</p>'
}

// El parte de descarga del 28 de diciembre sólo describe estas copias.
const motivos: Record<string, string> = {
  'barcelona/2026-12-03': 'La consulta solo devolvió 500 farmacias y el listado estaba incompleto.',
  'valencia/2026-12-05': 'El colegio ha retirado de su web el buscador de guardias.',
  'navarra/2026-12-23': 'El buscador público no respondió.',
  'palencia/2026-12-27': 'No se pudo comprobar el calendario de la semana siguiente.',
}

// Los robots anotan qué localidades no han podido comprobar. Cada aviso sólo vale para ellas.
const incidenciasLocales: Array<[RegExp, (lugar: string) => string]> = [
  [/^El colegio no devuelve resultados para (.+) el \d{4}-\d\d-\d\d\./, l => 'El colegio no devuelve resultados para ' + l + '.'],
  [/^El colegio indica que todavía no dispone de calendario para: (.+?)\.?$/, l => 'El colegio indica que todavía no dispone de calendario para ' + l + '.'],
  [/ turnos sin verificar en (.+?)\.?$/, l => 'El calendario del colegio no permite verificar el turno de ' + l + '.'],
  [/^(.+): hay turnos cuya localidad física no se especifica/, l => 'El colegio publica turnos para ' + l + ' sin decir en qué localidad se atienden.'],
  [/^El calendario de (.+) no ha permitido identificar los turnos de hoy/, l => 'El calendario publicado no permite identificar los turnos de hoy en ' + l + '.'],
]

function incidenciaDelLugar(lugar: string, incidencias: string[]): string {
  const nombres = new Set(slugsMunicipioGuardia({ ine: '', nombre: lugar }))
  for (const texto of incidencias) for (const [patron, motivo] of incidenciasLocales) {
    const lista = patron.exec(texto)?.[1]
    if (lista && [lista, ...lista.split(/, | y |\//i)].some(n => nombres.has(slugifyMunicipio(n)))) return motivo(lugar)
  }
  return ''
}

function avisoSinTurno(provincia: string, lugar: string, datos: GuardiasFile | null | undefined, temporal: boolean, municipal: boolean) {
  const ahora = new Date(), zona = zonaGuardia(provincia)
  const hoy = fechaHoraLocal(ahora, zona).slice(0, 10)
  const copia = frescuraGuardia(datos?.ts, ahora, zona)
  const fecha = datos?.fecha && fechaValida(datos.fecha) ? datos.fecha : copia.fecha
  const motivo = motivos[provincia + '/' + fecha]
  const ultima = fecha ? ' Los últimos datos son del ' + fechaLegible(fecha) + '.' : ''
  if (temporal || (datos && !fecha)) return 'Ahora no podemos comprobar los turnos de ' + lugar + '.' + ultima
  if (provincia === 'las-palmas' && datos) {
    const turnos = (Array.isArray(datos.guardias) ? datos.guardias : []).flatMap(f => Array.isArray(f) ? String(f[6]).split(' / ') : [])
    const relevo = hoy + ' 09:00'
    if (!turnos.some(h => h.startsWith(hoy) && h.slice(0, 16) <= relevo && h.slice(17) > relevo)) {
      const ultimo = turnos.map(h => h.slice(0, 10)).filter(f => fechaValida(f) && f <= hoy).sort().pop()
      return 'Falta comprobar el relevo de las 09:00 en Las Palmas.'
        + (ultimo ? ' Los últimos turnos publicados empezaron el ' + fechaLegible(ultimo) + '.' : ultima)
    }
  }
  if (fecha && !copia.fiable) return 'Los datos de ' + lugar + ' están atrasados.' + ultima + (motivo ? ' ' + motivo : '')
  if (fecha && fecha !== hoy) return 'No tenemos el turno de hoy en ' + lugar + '.' + ultima + (motivo ? ' ' + motivo : '')
  if (!datos) return 'No disponemos de un listado de guardias para ' + lugar + '.'
  if (!municipal && datos.incidencias?.length) return 'No se han podido comprobar todos los turnos de la provincia de ' + lugar + '.' + ultima
  const incidencia = municipal && incidenciaDelLugar(lugar, datos.incidencias || [])
  if (incidencia) return incidencia + ultima
  return 'Hoy no tenemos un turno confirmado en ' + lugar + '.' + (datos.cobertura ? ' ' + datos.cobertura : '')
}

export function paginaSinTurno(nonce: string, canonical: string, provincia: ProvinciaEntry, municipio?: string, datos?: GuardiasFile | null, temporal = false): string {
  const lugar = municipio || provincia.name
  const titulo = 'Farmacias de guardia en ' + lugar
  const fuente = fuenteGuardia(provincia.slug, datos ?? undefined)
  const enlace = fuente || 'https://www.farmaceuticos.com/farmacias-de-guardia/'
  // La web del colegio de Valencia ya no tiene buscador de guardias: el enlace lleva a su portada.
  const accion = !fuente ? 'Buscar el colegio farmacéutico de la provincia'
    : provincia.slug === 'valencia' ? 'Ir a la web del colegio' : 'Consultar las guardias en la fuente oficial'
  const mensaje = avisoSinTurno(provincia.slug, lugar, datos, temporal, !!municipio)
  // El INE escribe «Morera de Montsant, La» y el colegio «La Morera de
  // Montsant». Reutilizamos las mismas equivalencias que el buscador.
  const avisos = municipio ? [...new Set(slugsMunicipioGuardia({ ine: '', nombre: municipio })
    .map(slug => avisosDelMunicipio(provincia.slug, slug, datos)).filter(Boolean))].join('') : ''
  const cuerpo = '<h1>' + esc(titulo) + '</h1>' + (avisos || '<p>' + esc(mensaje) + '</p>')
    + (municipio ? avisoZonaAlustanteCheca(provincia.slug, slugifyMunicipio(municipio), false)
      + avisoZonaOtxandio(provincia.slug, slugifyMunicipio(municipio)) : '')
    + enlacesMunicipalesSabadell(provincia.slug, municipio)
    + '<p><a class="btn" href="' + esc(enlace) + '">' + accion + '</a></p>'
    + (municipio && provincia.slug !== 'lugo' ? '<p><a href="/farmacias/' + esc(provincia.slug) + '">Ver los turnos de la provincia de ' + esc(provincia.name) + '</a></p>' : '')
    + '<p><a href="/farmacias/">Buscar otro municipio</a></p>'
  return envoltorioIndice(nonce, titulo, 'Consulta las guardias en la fuente oficial de ' + lugar + '.', canonical, cuerpo, true)
}

export function paginaBusquedaGuardia(nonce: string, canonical: string, consulta: string, lugares: LugarGuardia[], disponible: boolean): string {
  const titulo = 'Buscar una farmacia de guardia'
  const mensaje = disponible ? 'No encontramos ese nombre. Prueba con la localidad o consulta la provincia.' : 'Ahora no podemos cargar el listado. Puedes volver a buscar o consultar la provincia.'
  const cuerpo = '<h1>' + titulo + '</h1><form action="/farmacias/buscar" method="get">'
    + '<label for="municipio">Municipio o provincia</label> <input id="municipio" name="q" type="search" maxlength="80" required value="' + esc(consulta) + '"> <button class="btn">Buscar</button></form>'
    + (lugares.length ? '<nav class="lista" aria-label="Resultados"><h2>Elige tu localidad o provincia</h2><ul>' + lugares.map(l =>
      '<li><a href="' + esc(l.ruta) + '">' + esc(l.nombre) + ' · ' + esc(l.provincia) + '</a></li>').join('') + '</ul></nav>' : '<p>' + mensaje + '</p>')
    + '<p><a href="/farmacias/guardia">Consultar por provincia</a></p>'
  return envoltorioIndice(nonce, titulo, titulo, canonical, cuerpo, true)
}
