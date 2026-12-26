// Renfe y Cercanías: lógica PURA compartida por el Worker (src/lib/renfe.ts)
// y los tests. Sin red ni DOM. El Worker descarga los tres feeds GTFS-RT en
// JSON, los normaliza aquí y sirve el resumen por /api/renfe.
//
// Fuente verificada en vivo el 2026-12-26 en Renfe Data (CC BY 4.0, sin
// cuenta ni clave): alerts.json (avisos de Cercanías/Rodalies),
// trip_updates.json (Cercanías/Rodalies: cancelaciones y hora prevista de
// la siguiente parada, SIN campo de retraso) y trip_updates_LD.json (Alta
// Velocidad/Larga y Media Distancia: retraso comunicado por Renfe,
// cancelaciones y paradas suprimidas). El retraso de Cercanías no se
// deduce de la hora prevista sin cruzar el horario GTFS completo: no se
// inventa. Cada feed trae header.timestamp, la hora del dato.

const MAX_AVISOS = 200
const MAX_ENTIDADES = 5000

const esObjeto = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const texto = (value, max) => {
  const limpio = String(value ?? '').replace(/\s+/g, ' ').trim()
  return limpio.length > max ? limpio.slice(0, max) : limpio
}
// Segundos epoch como cadena o número; null si no es una fecha plausible.
const epoch = value => {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 1577836800 || n > 4102444800) return null
  return new Date(n * 1000).toISOString()
}
const entidades = feed => {
  if (!esObjeto(feed) || !esObjeto(feed.header) || !Array.isArray(feed.entity)) return null
  if (feed.entity.length > MAX_ENTIDADES) return null
  const fechaDatos = epoch(feed.header.timestamp)
  return fechaDatos ? { fechaDatos, entity: feed.entity } : null
}

// «10T0109C9» -> «C9», «51T0110RT2» -> «RT2». Si el routeId no trae la
// línea al final, no se adivina.
export function lineaDeRuta(routeId) {
  const m = /^[0-9]{2}T[0-9]{4}([A-Z]{1,3}[0-9]{0,2})$/.exec(String(routeId ?? ''))
  return m ? m[1] : null
}

function normalizaAvisos(feed, now) {
  const base = entidades(feed)
  if (!base) return null
  const avisos = []
  for (const entity of base.entity) {
    const alert = esObjeto(entity) ? entity.alert : null
    if (!esObjeto(alert)) continue
    const traducciones = alert.descriptionText?.translation
    const descripcion = Array.isArray(traducciones)
      ? traducciones.find(t => esObjeto(t) && t.language === 'es' && texto(t.text, 2000)) || traducciones.find(t => esObjeto(t) && texto(t.text, 2000))
      : null
    if (!descripcion) continue
    const periodos = Array.isArray(alert.activePeriod) ? alert.activePeriod.filter(esObjeto) : []
    // En curso ahora o sin periodo declarado; un aviso que aún no ha
    // empezado o ya terminó no se presenta como vigente.
    const vigente = !periodos.length || periodos.some(p => {
      const desde = epoch(p.start), hasta = epoch(p.end)
      return (!desde || Date.parse(desde) <= now) && (!hasta || Date.parse(hasta) >= now)
    })
    if (!vigente) continue
    const lineas = new Set(), estaciones = new Set()
    for (const destino of Array.isArray(alert.informedEntity) ? alert.informedEntity : []) {
      if (!esObjeto(destino)) continue
      const linea = lineaDeRuta(destino.routeId)
      if (linea) lineas.add(linea)
      if (/^\d{4,6}$/.test(String(destino.stopId ?? ''))) estaciones.add(String(destino.stopId))
    }
    const desde = periodos.map(p => epoch(p.start)).filter(Boolean).sort()[0] || null
    avisos.push({
      id: texto(entity.id, 80) || null,
      texto: texto(descripcion.text, 2000),
      desde,
      lineas: [...lineas].sort(),
      estaciones: estaciones.size,
    })
    if (avisos.length >= MAX_AVISOS) break
  }
  avisos.sort((a, b) => String(b.desde || '').localeCompare(String(a.desde || '')))
  return { fechaDatos: base.fechaDatos, total: avisos.length, avisos }
}

function normalizaViajes(feed, { conRetraso }) {
  const base = entidades(feed)
  if (!base) return null
  let trenes = 0, cancelados = 0, paradasSuprimidas = 0
  const retrasos = []
  for (const entity of base.entity) {
    const update = esObjeto(entity) ? entity.tripUpdate : null
    if (!esObjeto(update) || !esObjeto(update.trip)) continue
    trenes++
    if (update.trip.scheduleRelationship === 'CANCELED') cancelados++
    for (const parada of Array.isArray(update.stopTimeUpdate) ? update.stopTimeUpdate : []) {
      if (esObjeto(parada) && parada.scheduleRelationship === 'SKIPPED') paradasSuprimidas++
    }
    // Solo el retraso que Renfe comunica en el propio feed (AV/LD/MD).
    if (conRetraso && typeof update.delay === 'number' && Number.isFinite(update.delay)
      && update.trip.scheduleRelationship !== 'CANCELED') retrasos.push(update.delay)
  }
  if (!trenes) return null
  const resumen = { fechaDatos: base.fechaDatos, trenes, cancelados, paradasSuprimidas }
  if (conRetraso) {
    const minutos = retrasos.map(s => Math.round(s / 60))
    resumen.conRetrasoComunicado = minutos.length
    resumen.masDe5Min = minutos.filter(m => m > 5).length
    resumen.masDe15Min = minutos.filter(m => m > 15).length
    resumen.maximoMin = minutos.length ? Math.max(...minutos) : null
  }
  return resumen
}

// Los tres feeds o nada: un resumen a medias (p. ej. sin avisos porque ese
// feed falló) se leería como «no pasa nada», así que se falla cerrado.
export function normalizaRenfe({ avisos, cercanias, largaDistancia } = {}, now = Date.now()) {
  const a = normalizaAvisos(avisos, now)
  const c = normalizaViajes(cercanias, { conRetraso: false })
  const ld = normalizaViajes(largaDistancia, { conRetraso: true })
  if (!a || !c || !ld) return null
  const fechaDatos = [a.fechaDatos, c.fechaDatos, ld.fechaDatos].sort()[0]
  return { fechaDatos, avisos: a, cercanias: c, largaDistancia: ld }
}
