// Radares fijos y de tramo de la DGT: lógica PURA compartida por el Worker
// (src/lib/radares.ts), el mapa único (src/client/servicios.js) y los tests.
// Sin red ni DOM. El XML completo nunca llega al navegador: el Worker lo
// descarga, lo normaliza aquí y sirve JSON.
//
// Fuente verificada en vivo el 2026-12-21 en el Punto de Acceso Nacional
// (nap.dgt.es), conjunto «Radares fijos DGT» (CC BY):
// https://nap.dgt.es/datex2/dgt/PredefinedLocationsPublication/radares/content.xml
// Cobertura declarada y confirmada en los datos: red estatal de carreteras,
// excepto País Vasco y Cataluña (sin registros de esas provincias). El XML
// trae dos conjuntos: cabinas (radar fijo puntual) y cinemómetros de
// velocidad media (radar de tramo lineal, con extremos y pk inicial/final).
// No trae límite de velocidad, ni si una cabina está activa, ni radares
// móviles: nada de eso se promete. La fecha del inventario es el
// publicationTime del XML, que puede ser antigua aunque la ficha declare
// actualización horaria; se muestra tal cual.

export const RADAR_CATEGORIA = 'radares'

const MAX_REGISTROS = 3000
// Un inventario truncado o de otra publicación no debe presentarse como el
// catálogo: por debajo de este mínimo se falla cerrado.
const MIN_REGISTROS = 100

const texto = (value, max) => {
  const limpio = String(value ?? '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
  return limpio.length > max ? limpio.slice(0, max) : limpio
}

// «ZARAGOZA» -> «Zaragoza», «A CORUÑA» -> «A Coruña». Lo que ya viene con
// minúsculas se respeta.
const nombrePropio = value => {
  const limpio = texto(value, 80)
  if (!limpio || limpio !== limpio.toUpperCase()) return limpio
  return limpio.toLowerCase().replace(/(^|[\s/-])(\p{L})/gu, (_, sep, letra) => sep + letra.toUpperCase())
    .replace(/\b(De|La|El|Los|Las|Del|Y)\b/g, (m, _p, offset) => offset === 0 ? m : m.toLowerCase())
}

// Una sola pasada por registro: mapa nombre local -> valores de texto, sea
// cual sea el prefijo de espacio de nombres (_0: en esta publicación).
function campos(registro) {
  const mapa = new Map()
  const re = /<(?:[\w.-]+:)?([A-Za-z][\w.-]*)(?:\s[^>]*)?>([^<]*)<\/(?:[\w.-]+:)?\1>/g
  for (const m of registro.matchAll(re)) {
    const valor = m[2].trim()
    if (!valor) continue
    const lista = mapa.get(m[1])
    if (lista) lista.push(valor); else mapa.set(m[1], [valor])
  }
  return mapa
}
const valores = (mapa, tag) => mapa.get(tag) || []
const primero = (mapa, tag) => valores(mapa, tag)[0] || ''

const numero = value => /^-?\d+(?:\.\d+)?$/.test(String(value ?? '').trim()) ? Number(value) : NaN
const enEspana = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) &&
  lat >= 26 && lat <= 44.5 && lon >= -19 && lon <= 5.5 && lat !== 0 && lon !== 0

function municipio(registro) {
  const crudo = (registro.match(/<[^>]*value>([^<]+)<\/[^>]*value>\s*<\/[^>]*descriptor>\s*<[^>]*tpegDescriptorType>townName</) || [])[1]
  return nombrePropio(crudo)
}

function extremo(registro, tag) {
  const bloque = registro.match(new RegExp('<(?:[\\w.-]+:)?' + tag + '\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?' + tag + '>'))
  if (!bloque) return null
  const par = bloque[1].match(/<(?:[\w.-]+:)?pointCoordinates\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?pointCoordinates>/)
  if (!par) return null
  const punto = campos(par[1])
  const lat = numero(primero(punto, 'latitude')), lon = numero(primero(punto, 'longitude'))
  return enEspana(lat, lon) ? { lat, lon } : null
}

function radar(registro, tipo) {
  const mapa = campos(registro)
  // El id GUID_… es único; el nombre publicado a veces es la localidad
  // («O CORGO») y se repite entre cabinas, así que no sirve de clave.
  const codigo = texto(((registro.match(/predefinedLocation\s+id="([^"]+)"/) || [])[1] || '').replace(/^GUID_/, ''), 64)
  if (!/^[\w-]{1,64}$/.test(codigo)) return null
  // Cada extremo debe aportar su propio par. Una coordenada suelta en
  // otro punto del registro no puede completar el tramo.
  let lat, lon
  if (tipo === 'tramo') {
    const inicio = extremo(registro, 'from'), fin = extremo(registro, 'to')
    if (!inicio || !fin) return null
    lat = (inicio.lat + fin.lat) / 2
    lon = (inicio.lon + fin.lon) / 2
  } else {
    lat = numero(primero(mapa, 'latitude'))
    lon = numero(primero(mapa, 'longitude'))
    if (!enEspana(lat, lon)) return null
  }
  const carretera = texto(primero(mapa, 'roadNumber') || primero(mapa, 'roadName'), 40)
  const pks = valores(mapa, 'referencePointDistance').map(numero)
    .filter(Number.isFinite).map(m => Math.round(m / 100) / 10)
  const sentidoCrudo = nombrePropio(valores(mapa, 'directionNamed').find(Boolean))
  const sentido = !sentidoCrudo ? '' : /^ambos$/i.test(sentidoCrudo) ? 'ambos sentidos' : 'sentido ' + sentidoCrudo
  const lugar = municipio(registro)
  const provincia = nombrePropio((registro.match(/administrativeArea>\s*<[^>]*value>([^<]+)</) || [])[1])
  return {
    id: 'radar-' + codigo.toLowerCase(),
    nombre: (tipo === 'tramo' ? 'Radar de tramo' : 'Radar fijo') + (carretera ? ' en la ' + carretera : ' publicado por la DGT'),
    tipo,
    ...(carretera ? { carretera } : {}),
    ...(pks.length ? { kmInicio: Math.min(...pks) } : {}),
    ...(tipo === 'tramo' && pks.length > 1 && Math.max(...pks) !== Math.min(...pks) ? { kmFin: Math.max(...pks) } : {}),
    ...(sentido ? { sentido } : {}),
    ...(lugar ? { municipio: lugar } : {}),
    ...(provincia && !/^desconocida$/i.test(provincia) ? { provincia } : {}),
    lat: Math.round(lat * 1e6) / 1e6,
    lon: Math.round(lon * 1e6) / 1e6,
  }
}

/**
 * XML DATEX II completo -> inventario normalizado o null si el documento no
 * tiene la forma esperada (se falla cerrado).
 */
export function normalizaRadares(xml, now = Date.now()) {
  if (typeof xml !== 'string' || !xml) return null
  const cabecera = campos(xml.slice(0, 4000))
  const publicado = Date.parse(primero(cabecera, 'publicationTime'))
  if (!Number.isFinite(publicado) || publicado > now + 15 * 60000) return null
  const conjuntos = xml.split(/(?=<(?:[\w.-]+:)?predefinedLocationSet\b)/)
    .filter(parte => /predefinedLocationSet\b/.test(parte.slice(0, 80)))
  if (!conjuntos.length) return null
  const porId = new Map()
  let totalCrudo = 0
  for (const conjunto of conjuntos) {
    const nombre = (conjunto.match(/predefinedLocationSetName>\s*<[^>]*value[^>]*>([^<]+)</) || [])[1] || ''
    const tipo = /VelocidadMedia/i.test(nombre) ? 'tramo' : /Cabinas/i.test(nombre) ? 'fijo' : null
    if (!tipo) continue
    const registros = conjunto.split(/(?=<(?:[\w.-]+:)?predefinedLocation\s+id=)/)
      .filter(parte => /predefinedLocation\s+id=/.test(parte.slice(0, 80)))
    totalCrudo += registros.length
    if (totalCrudo > MAX_REGISTROS) return null
    for (const registro of registros) {
      const item = radar(registro, tipo)
      if (item && !porId.has(item.id)) porId.set(item.id, item)
    }
  }
  const items = [...porId.values()].sort((a, b) =>
    (a.carretera || '').localeCompare(b.carretera || '', 'es') || (a.kmInicio ?? 0) - (b.kmInicio ?? 0))
  if (items.length < MIN_REGISTROS) return null
  return {
    fechaDatos: new Date(publicado).toISOString(),
    estado: 'actual',
    total: items.length,
    fijos: items.filter(item => item.tipo === 'fijo').length,
    tramos: items.filter(item => item.tipo === 'tramo').length,
    conCoordenadas: items.length,
    items,
  }
}

/** Valida el inventario de /api/radares en el cliente y lo convierte en
 * fichas del mapa único, o null si no tiene la forma esperada. */
export function validaInventarioRadares(data) {
  if (!data || typeof data !== 'object' || data.schema !== 1 || !Array.isArray(data.items)) return null
  if (data.estado !== 'actual' || !Number.isFinite(Date.parse(data.fechaDatos))) return null
  const items = []
  for (const item of data.items) {
    if (!item || typeof item !== 'object') return null
    const { id, nombre, tipo, lat, lon } = item
    if (typeof id !== 'string' || !/^radar-[\w-]{1,64}$/.test(id)) return null
    if (typeof nombre !== 'string' || !nombre || nombre.length > 160) return null
    if (!['fijo', 'tramo'].includes(tipo)) return null
    if (typeof lat !== 'number' || typeof lon !== 'number' || !enEspana(lat, lon)) return null
    items.push({ ...item, proveedor: 'radares-dgt', categorias: [RADAR_CATEGORIA], guardable: false })
  }
  if (!items.length) return null
  return {
    items,
    total: Number.isInteger(data.total) && data.total >= items.length ? data.total : items.length,
    fijos: items.filter(item => item.tipo === 'fijo').length,
    tramos: items.filter(item => item.tipo === 'tramo').length,
    fechaDatos: data.fechaDatos,
    estado: data.estado,
  }
}
