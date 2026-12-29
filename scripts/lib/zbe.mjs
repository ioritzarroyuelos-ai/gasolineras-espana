// Zonas de bajas emisiones (ZBE) publicadas por la DGT: lógica PURA
// compartida por el Worker (src/lib/zbe.ts), el mapa único
// (src/client/servicios.js) y los tests. Sin red ni DOM. Los XML completos
// nunca llegan al navegador: el Worker los descarga, los normaliza aquí y
// sirve JSON.
//
// Fuente reverificada en vivo el 2026-12-22 en el Punto de Acceso Nacional
// (nap.dgt.es), conjunto «Zonas de Bajas Emisiones (ZBE)» (CC BY 4.0):
// https://nap.dgt.es/datex2/v3/dgt/zbe/ControledZonePublication/
// Un XML DATEX2 v3 por municipio publicado (46 ficheros, 59 zonas). Es
// cobertura PARCIAL: hay ZBE municipales que no están en el NAP, así que la
// ausencia de pin no significa que un municipio no tenga ZBE ni paso libre.
// Cada zona trae su perímetro poligonal; el mapa único no pinta polígonos,
// así que el pin va en el centro del perímetro publicado y se etiqueta como
// aproximado: no delimita la zona. Las condiciones de distintivo vienen en
// un conjunto negado cuya interpretación varía por fase municipal: nunca se
// automatiza «puedes/no puedes entrar»; quién puede entrar lo fija la
// ordenanza municipal. El enlace solo aparece si lo publica la fuente.

export const ZBE_CATEGORIA = 'zonas-bajas-emisiones'

// Ficheros publicados en el índice del NAP el 2026-12-22, con el municipio
// al que corresponde cada uno. Si la DGT publica municipios nuevos, se
// añaden aquí; mientras tanto la cobertura se etiqueta como parcial.
export const ZBE_FICHEROS = [
  ['ACoruña.xml', 'A Coruña'], ['AlcalaDeHenares.xml', 'Alcalá de Henares'],
  ['Alicante.xml', 'Alicante'], ['Avila.xml', 'Ávila'],
  ['Barcelona.xml', 'Barcelona'], ['Benidorm.xml', 'Benidorm'],
  ['Bilbao.xml', 'Bilbao'], ['Cartagena.xml', 'Cartagena'],
  ['Castellon.xml', 'Castellón'], ['CerdanyolaDelValles.xml', 'Cerdanyola del Vallès'],
  ['Donostia-SanSebastian.xml', 'Donostia-San Sebastián'], ['DosHermanas.xml', 'Dos Hermanas'],
  ['ElPratDeLlobregat.xml', 'El Prat de Llobregat'], ['Fuenlabrada.xml', 'Fuenlabrada'],
  ['Gava.xml', 'Gavà'], ['Girona.xml', 'Girona'], ['Granada.xml', 'Granada'],
  ['Granollers.xml', 'Granollers'], ['LasRozas.xml', 'Las Rozas'],
  ['Lleida.xml', 'Lleida'], ['Madrid.xml', 'Madrid'], ['Malaga.xml', 'Málaga'],
  ['Manlleu.xml', 'Manlleu'], ['Mataro.xml', 'Mataró'],
  ['MolinaDeSegura.xml', 'Molina de Segura'], ['Motril.xml', 'Motril'],
  ['Oviedo.xml', 'Oviedo'], ['Palma.xml', 'Palma'],
  ['PamplonaEnsanche.xml', 'Pamplona'], ['Pontevedra.xml', 'Pontevedra'],
  ['Reus.xml', 'Reus'], ['RondasDeBarcelona.xml', 'Rondas de Barcelona'],
  ['Rubi.xml', 'Rubí'], ['Sabadell.xml', 'Sabadell'], ['Salamanca.xml', 'Salamanca'],
  ['SantBoiDeLlobregat.xml', 'Sant Boi de Llobregat'],
  ['SantCugatDelValles.xml', 'Sant Cugat del Vallès'],
  ['SantJoanDespi.xml', 'Sant Joan Despí'], ['SevillaCartuja.xml', 'Sevilla'],
  ['Tarragona.xml', 'Tarragona'], ['Terrasa.xml', 'Terrassa'],
  ['Torremolinos.xml', 'Torremolinos'], ['Valencia.xml', 'Valencia'],
  ['Valladolid.xml', 'Valladolid'], ['Viladecans.xml', 'Viladecans'],
  ['VitoriaGasteiz.xml', 'Vitoria-Gasteiz'],
].map(([fichero, municipio]) => ({ fichero, municipio }))

const texto = (value, max = Infinity) => {
  const limpio = String(value ?? '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
  return limpio.length > max ? limpio.slice(0, max) : limpio
}
const fold = value => texto(value, 160).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const slug = value => fold(value).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const enEspana = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) &&
  lat >= 26 && lat <= 44.5 && lon >= -19 && lon <= 5.5 && lat !== 0 && lon !== 0

// Primer valor de texto de una etiqueta local, sea cual sea el prefijo.
function campo(bloque, tag) {
  const m = bloque.match(new RegExp('<(?:[\\w.-]+:)?' + tag + '(?:\\s[^>]*)?>([^<]*)</(?:[\\w.-]+:)?' + tag + '>'))
  return m ? texto(m[1]) : ''
}
// Nombre/descripción publicados: <name><values><value lang="ES">…</value>
function valorMultilingue(bloque, tag) {
  const m = bloque.match(new RegExp('<(?:[\\w.-]+:)?' + tag + '>\\s*<(?:[\\w.-]+:)?values>\\s*<(?:[\\w.-]+:)?value[^>]*>([^<]+)</(?:[\\w.-]+:)?value>'))
  return m ? texto(m[1]) : ''
}

function zona(bloque, fichero, indice, fechaPublicacion) {
  const idOficial = texto(bloque.match(/controlledZone\s+id=(["'])(.*?)\1/)?.[2])
  const nombre = valorMultilingue(bloque, 'name')
  if (!nombre) return null
  // Perímetro publicado: pares lat/lon de los polígonos OpenLR. Alguna zona
  // trae coordenadas UTM en vez de geográficas (Alicante inactiva): esos
  // puntos no pasan el filtro y la zona queda sin situar, nunca inventada.
  let puntos = 0, latMin = Infinity, latMax = -Infinity, lonMin = Infinity, lonMax = -Infinity
  const re = /<(?:[\w.-]+:)?latitude>([^<]+)<\/(?:[\w.-]+:)?latitude>\s*<(?:[\w.-]+:)?longitude>([^<]+)</g
  for (const m of bloque.matchAll(re)) {
    const lat = Number(m[1]), lon = Number(m[2])
    if (!enEspana(lat, lon)) continue
    puntos++
    if (lat < latMin) latMin = lat
    if (lat > latMax) latMax = lat
    if (lon < lonMin) lonMin = lon
    if (lon > lonMax) lonMax = lon
  }
  if (!puntos) return { sinCoordenadas: true, nombre }
  const estadoCrudo = campo(bloque, 'status').toLowerCase()
  const descripcionCruda = valorMultilingue(bloque, 'controlledZoneDescription')
  // Descripciones genéricas («Restricciones de acceso», «Condiciones X») no
  // aportan; las que explican la restricción se conservan atribuidas.
  const descripcion = /^(?:restricciones de acceso|condiciones(?: \S+)?)\.?$/i.test(descripcionCruda)
    ? '' : descripcionCruda
  const urlCruda = campo(bloque, 'urlForFurtherInformation')
  let urlInfo = ''
  try {
    const u = new URL(urlCruda)
    if (['https:', 'http:'].includes(u.protocol) && !u.username && !u.password) urlInfo = u.href
  } catch { /* «null» literal y demás enlaces no válidos se descartan */ }
  const distintivos = []
  const reDistintivo = /<(?:[\w.-]+:)?condition>\s*<(?:[\w.-]+:)?values>\s*<(?:[\w.-]+:)?value[^>]*>([^<]+)<\/[^>]+>\s*<\/(?:[\w.-]+:)?values>\s*<\/(?:[\w.-]+:)?condition>\s*<(?:[\w.-]+:)?type>stickerCondition</g
  for (const m of bloque.matchAll(reDistintivo)) {
    const valor = texto(m[1], 30)
    if (valor && !distintivos.includes(valor)) distintivos.push(valor)
  }
  return {
    id: 'zbe-' + slug(fichero.replace(/\.xml$/i, '')) + '-' + indice,
    idOficial,
    nombre,
    estado: estadoCrudo === 'active' ? 'activa' : estadoCrudo === 'inactive' ? 'inactiva' : 'desconocida',
    ...(descripcion ? { descripcion } : {}),
    ...(urlInfo ? { urlInfo } : {}),
    ...(distintivos.length ? { distintivosCitados: distintivos } : {}),
    fechaPublicacion,
    puntosPerimetro: puntos,
    // Centro del perímetro publicado: aproximado, no delimita la zona.
    lat: Math.round(((latMin + latMax) / 2) * 1e6) / 1e6,
    lon: Math.round(((lonMin + lonMax) / 2) * 1e6) / 1e6,
  }
}

/**
 * XML DATEX2 de un municipio -> zonas normalizadas o null si el documento
 * no tiene la forma esperada (se falla cerrado por municipio).
 */
export function normalizaZbeMunicipio(xml, fichero, now = Date.now()) {
  if (typeof xml !== 'string' || !xml || !/ControlledZoneTablePublication/.test(xml.slice(0, 2000))) return null
  const publicado = Date.parse(campo(xml.slice(0, 4000), 'publicationTime'))
  if (!Number.isFinite(publicado) || publicado > now + 15 * 60000) return null
  const fechaPublicacion = new Date(publicado).toISOString()
  const bloques = xml.split(/(?=<(?:[\w.-]+:)?controlledZone\s+id=)/)
    .filter(parte => /controlledZone\s+id=/.test(parte.slice(0, 80)))
  if (!bloques.length || bloques.length > 40) return null
  const zonas = []
  let sinCoordenadas = 0
  bloques.forEach((bloque, i) => {
    const item = zona(bloque, fichero, i + 1, fechaPublicacion)
    if (!item) return
    if (item.sinCoordenadas) sinCoordenadas++
    else zonas.push(item)
  })
  if (!zonas.length && !sinCoordenadas) return null
  return { fechaPublicacion, zonas, sinCoordenadas }
}

/**
 * Partes por municipio ([{fichero, municipio, resultado}]) + municipios que
 * no se pudieron comprobar -> inventario o null si falta demasiado para
 * presentarlo como el catálogo publicado.
 */
export function combinaZbe(partes, faltantes = []) {
  const items = []
  let sinCoordenadas = 0
  let fechaDatos = ''
  for (const parte of partes) {
    if (!parte?.resultado) continue
    sinCoordenadas += parte.resultado.sinCoordenadas || 0
    if (parte.resultado.fechaPublicacion > fechaDatos) fechaDatos = parte.resultado.fechaPublicacion
    for (const item of parte.resultado.zonas) items.push({ ...item, municipioFicha: parte.municipio })
  }
  // El nombre puede repetirse. Solo sustituimos una copia ajena cuando
  // consta la misma zona en su municipio, como ZBE Terrassa en Lleida.xml.
  const terrassa = items.find(z => z.municipioFicha === 'Terrassa' && fold(z.nombre) === 'zbe terrassa')
  const porZona = new Map()
  let duplicadasOmitidas = 0
  for (const item of items) {
    if (terrassa && item.municipioFicha === 'Lleida' && fold(item.nombre) === fold(terrassa.nombre)) {
      duplicadasOmitidas++
      continue
    }
    // Los identificadores locales pueden repetirse en otros municipios.
    const clave = item.idOficial ? JSON.stringify([item.idOficial, fold(item.nombre), item.lat, item.lon]) : item.id
    const previo = porZona.get(clave)
    if (!previo) { porZona.set(clave, item); continue }
    duplicadasOmitidas++
    const propio = z => fold(z.nombre).includes(fold(z.municipioFicha).replace(/^rondas de /, ''))
    if (propio(item) && !propio(previo)) porZona.set(clave, item)
  }
  const zonas = [...porZona.values()]
    .map(({ municipioFicha, ...item }) => item)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const comprobados = partes.filter(p => p?.resultado).length
  if (zonas.length < 20 || comprobados < 30 || !fechaDatos) return null
  return {
    fechaDatos,
    estado: faltantes.length ? 'parcial' : 'actual',
    total: zonas.length,
    activas: zonas.filter(z => z.estado === 'activa').length,
    inactivas: zonas.filter(z => z.estado === 'inactiva').length,
    municipiosComprobados: comprobados,
    municipiosPublicados: ZBE_FICHEROS.length,
    faltantes: [...faltantes],
    sinCoordenadas,
    duplicadasOmitidas,
    items: zonas,
  }
}

export function avisoSinCoordenadas(total) {
  return total === 1
    ? 'Hay 1 zona publicada sin coordenadas geográficas utilizables que no se sitúa en el mapa.'
    : 'Hay ' + total + ' zonas publicadas sin coordenadas geográficas utilizables que no se sitúan en el mapa.'
}

/** Valida el inventario de /api/zbe en el cliente y lo convierte en fichas
 * del mapa único, o null si no tiene la forma esperada. */
export function validaInventarioZbe(data) {
  if (!data || typeof data !== 'object' || data.schema !== 1 || !Array.isArray(data.items)) return null
  if (!['actual', 'parcial'].includes(data.estado) || !Number.isFinite(Date.parse(data.fechaDatos))) return null
  const items = []
  for (const item of data.items) {
    if (!item || typeof item !== 'object') return null
    const { id, nombre, estado, lat, lon } = item
    if (typeof id !== 'string' || !/^zbe-[a-z0-9-]{1,60}$/.test(id)) return null
    if (typeof nombre !== 'string' || !nombre || nombre.length > 160) return null
    if (typeof lat !== 'number' || typeof lon !== 'number' || !enEspana(lat, lon)) return null
    items.push({ ...item, estado: ['activa', 'inactiva'].includes(estado) ? estado : 'desconocida', proveedor: 'zbe-dgt', categorias: [ZBE_CATEGORIA], guardable: false })
  }
  if (!items.length) return null
  return {
    items,
    total: Number.isInteger(data.total) && data.total >= items.length ? data.total : items.length,
    activas: items.filter(z => z.estado === 'activa').length,
    inactivas: items.filter(z => z.estado === 'inactiva').length,
    municipiosComprobados: Number.isInteger(data.municipiosComprobados) ? data.municipiosComprobados : null,
    municipiosPublicados: Number.isInteger(data.municipiosPublicados) ? data.municipiosPublicados : null,
    faltantes: Array.isArray(data.faltantes) ? data.faltantes.filter(f => typeof f === 'string') : [],
    sinCoordenadas: Number.isSafeInteger(data.sinCoordenadas) && data.sinCoordenadas > 0 ? data.sinCoordenadas : 0,
    fechaDatos: data.fechaDatos,
    estado: data.estado,
  }
}
