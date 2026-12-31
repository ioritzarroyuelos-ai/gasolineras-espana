// Incendios EFFIS: lógica PURA compartida por el Worker (src/lib/effis.ts)
// y los tests. Sin red ni DOM. El Worker descarga los GeoJSON WFS de EFFIS
// (Copernicus) y los normaliza aquí para /api/incendios.
//
// Fuente verificada en vivo el 2026-12-27 (CC BY 4.0, sin cuenta ni clave):
// puntos calientes ms:all.hs.today.points / ms:all.hs.week.points en
// https://maps.effis.emergency.copernicus.eu/gwis (id, acq_at, CLASS y
// geometría) y capa rica ms:all.hs.query (país/comunidad/provincia,
// satélite, confianza, FRP) para confirmar qué puntos caen en España;
// áreas quemadas ms:modis.ba.point.week en /effis, sin propiedades
// (solo recuento). Un punto caliente es una anomalía térmica de satélite,
// no un incendio confirmado; sin puntos no significa sin fuego.

const MAX_PUNTOS = 5000
const MAX_LISTA = 100

const esObjeto = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const texto = (value, max) => {
  const limpio = String(value ?? '').replace(/\s+/g, ' ').trim()
  return limpio.length > max ? limpio.slice(0, max) : limpio
}
const numero = value => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}
// acq_at llega como «2026-12-25 11:04:00» sin zona declarada: se conserva
// tal cual y solo se valida la forma, sin convertirla a otra hora.
const adquisicion = value => {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::\d{2})?/.exec(String(value ?? ''))
  return m ? { fecha: m[1], hora: m[2], clave: m[1] + ' ' + m[2] } : null
}

function features(coleccion) {
  if (!esObjeto(coleccion) || coleccion.type !== 'FeatureCollection' || !Array.isArray(coleccion.features)) return null
  if (coleccion.features.length > MAX_PUNTOS) return null
  return coleccion.features
}

// Puntos de una o varias colecciones (península+Baleares y Canarias),
// deduplicados por id. null si alguna colección no valida: un parte a
// medias se leería como «no hay puntos».
function puntos(colecciones) {
  if (!Array.isArray(colecciones) || !colecciones.length) return null
  const porId = new Map()
  for (const coleccion of colecciones) {
    const lista = features(coleccion)
    if (!lista) return null
    for (const feature of lista) {
      if (!esObjeto(feature)) continue
      const props = esObjeto(feature.properties) ? feature.properties : {}
      const idCrudo = props.id ?? feature.id
      const id = idCrudo === null || idCrudo === undefined ? '' : String(idCrudo)
      const coords = esObjeto(feature.geometry) && Array.isArray(feature.geometry.coordinates)
        ? feature.geometry.coordinates : []
      const lon = numero(coords[0]), lat = numero(coords[1])
      const acq = adquisicion(props.acq_at)
      if (!id || lon === null || lat === null || lon < -19 || lon > 5 || lat < 27 || lat > 45 || !acq) continue
      if (!porId.has(id)) porId.set(id, { id, lat, lon, fecha: acq.fecha, hora: acq.hora, clave: acq.clave })
    }
  }
  return [...porId.values()].sort((a, b) => b.clave.localeCompare(a.clave))
}

// Detalle rico por id (ms:all.hs.query). Puede venir vacío o parcial: un
// punto sin detalle queda «sin confirmar país», nunca contado como español.
function detallePorId(colecciones) {
  const mapa = new Map()
  for (const coleccion of Array.isArray(colecciones) ? colecciones : []) {
    const lista = features(coleccion)
    if (!lista) continue
    for (const feature of lista) {
      if (!esObjeto(feature)) continue
      const props = esObjeto(feature.properties) ? feature.properties : {}
      const idCrudo = props.id ?? feature.id
      if (idCrudo === null || idCrudo === undefined) continue
      const confianza = numero(props.confidence), frp = numero(props.frp)
      mapa.set(String(idCrudo), {
        pais: texto(props.name_0, 60) || null,
        comunidad: texto(props.name_1, 80) || null,
        provincia: texto(props.name_2, 80) || null,
        satelite: texto(props.satellite, 40) || null,
        confianza: confianza === null ? null : Math.round(confianza),
        frpMw: frp === null ? null : Math.round(frp * 10) / 10,
      })
    }
  }
  return mapa
}

const esEspana = pais => /^(spain|españa|espana)$/i.test(pais || '')

function resume(lista, detalle) {
  let espana = 0, otrosPaises = 0, sinConfirmar = 0
  const confirmados = []
  for (const punto of lista) {
    const extra = detalle.get(punto.id)
    if (!extra || !extra.pais) { sinConfirmar++; continue }
    if (!esEspana(extra.pais)) { otrosPaises++; continue }
    espana++
    if (confirmados.length < MAX_LISTA) {
      confirmados.push({
        id: punto.id, fecha: punto.fecha, hora: punto.hora, lat: punto.lat, lon: punto.lon,
        comunidad: extra.comunidad, provincia: extra.provincia,
        satelite: extra.satelite, confianza: extra.confianza, frpMw: extra.frpMw,
      })
    }
  }
  return { totalRectangulo: lista.length, espana, otrosPaises, sinConfirmar, puntos: confirmados }
}

function recuentoQuemadas(colecciones) {
  if (!Array.isArray(colecciones) || !colecciones.length) return null
  let total = 0
  for (const coleccion of colecciones) {
    const lista = features(coleccion)
    if (!lista) return null
    total += lista.length
  }
  return total
}

// hoy/semana/quemadas: arrays de GeoJSON (un rectángulo por colección).
// detalle: array de GeoJSON de la capa rica (puede ser []).
export function normalizaEffis({ hoy, semana, detalle, quemadas } = {}) {
  const puntosHoy = puntos(hoy), puntosSemana = puntos(semana)
  if (!puntosHoy || !puntosSemana) return null
  const mapa = detallePorId(detalle)
  const resumenHoy = resume(puntosHoy, mapa)
  const resumenSemana = resume(puntosSemana, mapa)
  return {
    ultimaDeteccion: puntosSemana[0] ? { fecha: puntosSemana[0].fecha, hora: puntosSemana[0].hora } : null,
    hoy: { espana: resumenHoy.espana, sinConfirmar: resumenHoy.sinConfirmar, otrosPaises: resumenHoy.otrosPaises },
    semana: resumenSemana,
    // null = no se pudo comprobar; nunca se presenta como cero.
    quemadasSemana: recuentoQuemadas(quemadas),
  }
}
