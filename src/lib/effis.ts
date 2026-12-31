import { normalizaEffis, type ParteEffis } from '../../scripts/lib/effis.mjs'

// Incendios EFFIS desde el Worker, como Renfe/radares: sin snapshot ni
// workflow nuevo. Fuente reverificada el 2026-12-27 en EFFIS (Copernicus
// Emergency Management Service, CC BY 4.0, sin cuenta ni clave): WFS de
// puntos calientes ms:all.hs.today/week.points y capa rica
// ms:all.hs.query en maps.effis.emergency.copernicus.eu/gwis, áreas
// quemadas ms:modis.ba.point.week en /effis y mapa de peligro WMS
// mf010.fwi (imagen; el servicio no expone un valor FWI puntual).
// Un punto caliente no es un incendio confirmado y que no haya puntos
// no significa que no haya fuego. Emergencias: 112.

export const EFFIS_FUENTE = 'https://forest-fire.emergency.copernicus.eu/applications/data-and-services'
export const EFFIS_VISOR = 'https://forest-fire.emergency.copernicus.eu/apps/effis_current_situation/index.html'
export const EFFIS_LICENCIA = 'https://creativecommons.org/licenses/by/4.0/'
const GWIS = 'https://maps.effis.emergency.copernicus.eu/gwis'
const EFFIS = 'https://maps.effis.emergency.copernicus.eu/effis'
// Rectángulos de consulta (latMin, lonMin, latMax, lonMax): el WFS 2.0 con
// EPSG:4326 espera el BBOX en orden lat,lon (verificado el 2026-12-27).
// Incluyen zonas limítrofes de otros países; por eso cada punto se
// confirma contra la capa rica (name_0) antes de contarlo como español.
const RECTANGULOS = [
  [35.8, -9.6, 44.2, 4.6],
  [27.4, -18.6, 29.6, -13.2],
] as const
const CACHE_MS = 30 * 60000
const MAX_BYTES = 4 * 1024 * 1024
const MAX_DETALLE_IDS = 2000

type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>
type CacheStore = { match: (key: string) => Promise<Response | undefined>; put: (key: string, value: Response) => Promise<void> }
export type EffisIO = { fetch?: Fetcher; cache?: CacheStore; now?: number; timeoutMs?: number }

const fail = (): never => { throw Error('No se pudo comprobar el parte de EFFIS') }
const cancel = (body: ReadableStream<Uint8Array> | null) => { if (body) void body.cancel().catch(() => {}) }

async function readBytes(response: Response, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const length = response.headers.get('Content-Length')
  if (!response.ok || !response.body || length !== null && (!/^\d+$/.test(length) || +length > max)) { cancel(response.body); return fail() }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > max) { void reader.cancel().catch(() => {}); return fail() }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const salida = new Uint8Array(bytes)
  let offset = 0
  for (const chunk of chunks) { salida.set(chunk, offset); offset += chunk.byteLength }
  return salida
}

async function download(io: EffisIO, url: string, accept: string): Promise<Uint8Array<ArrayBuffer>> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('EFFIS no respondió a tiempo')) }, io.timeoutMs ?? 15000) })
  try {
    return await Promise.race([timeout, (async () => {
      const response = await (io.fetch || fetch)(url, {
        signal: controller.signal,
        headers: { Accept: accept, 'Accept-Language': 'es', 'User-Agent': 'EspanaUtil/1.0 (+https://webapp-3ft.pages.dev/acerca)' },
      })
      if (response.url && new URL(response.url).hostname !== 'maps.effis.emergency.copernicus.eu') { cancel(response.body); return fail() }
      return readBytes(response, MAX_BYTES)
    })()])
  } finally { if (timer !== undefined) clearTimeout(timer) }
}

async function downloadJson(io: EffisIO, url: string): Promise<unknown> {
  const bytes = await download(io, url, 'application/json')
  // MapServer devuelve las excepciones como XML con HTTP 200: eso no es
  // un GeoJSON vacío, es un fallo y se trata como tal.
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown
}

const wfsUrl = (base: string, typename: string, rectangulo: readonly number[], count: number) =>
  base + '?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=' + encodeURIComponent(typename)
  + '&COUNT=' + count + '&BBOX=' + rectangulo.join(',') + ',EPSG:4326&SRSNAME=EPSG:4326'
  + '&OUTPUTFORMAT=' + encodeURIComponent('application/json; subtype=geojson')

const idsDe = (colecciones: unknown[]): string[] => {
  const ids = new Set<string>()
  for (const coleccion of colecciones) {
    const features = (coleccion as { features?: unknown[] })?.features
    if (!Array.isArray(features)) continue
    for (const feature of features) {
      const props = (feature as { properties?: { id?: unknown } })?.properties
      const id = props?.id ?? (feature as { id?: unknown })?.id
      if (id !== null && id !== undefined && String(id)) ids.add(String(id))
    }
  }
  return [...ids].slice(0, MAX_DETALLE_IDS)
}

// Detalle rico por id para confirmar país/provincia. Si EFFIS no lo da,
// el parte sigue con los puntos «sin confirmar país» etiquetados.
async function cargaDetalle(io: EffisIO, ids: string[]): Promise<{ colecciones: unknown[]; modo: string }> {
  if (!ids.length) return { colecciones: [], modo: 'sin-puntos' }
  const lotes: string[][] = []
  for (let i = 0; i < ids.length; i += 200) lotes.push(ids.slice(i, i + 200))
  for (const prefijo of ['', 'all.hs.query.']) {
    try {
      const colecciones = await Promise.all(lotes.map(lote =>
        downloadJson(io, GWIS + '?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES='
          + encodeURIComponent('ms:all.hs.query') + '&RESOURCEID='
          + lote.map(id => encodeURIComponent(prefijo + id)).join(',')
          + '&OUTPUTFORMAT=' + encodeURIComponent('application/json; subtype=geojson'))))
      const encontrados = colecciones.reduce((n: number, c) =>
        n + (Array.isArray((c as { features?: unknown[] })?.features) ? (c as { features: unknown[] }).features.length : 0), 0)
      if (encontrados > 0) return { colecciones, modo: 'resourceid' }
    } catch { /* se prueba la siguiente forma */ }
  }
  try {
    const colecciones = await Promise.all(RECTANGULOS.map(r =>
      downloadJson(io, wfsUrl(GWIS, 'ms:all.hs.query', r, 2000) + '&SORTBY=' + encodeURIComponent('acq_at D'))))
    return { colecciones, modo: 'rectangulo' }
  } catch {
    return { colecciones: [], modo: 'sin-detalle' }
  }
}

export type ParteEffisRespuesta = ParteEffis & {
  schema: 1
  cobertura: string
  consultado: string
  fechaPeligro: string
  temporadaPrincipal: boolean
  detalleModo: string
  atribucion: string
  licenciaUrl: string
  fuenteUrl: string
  visorUrl: string
  warnings: string[]
}

const fechaMadrid = (now: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now))

export async function cargaEffis(io: EffisIO = {}): Promise<ParteEffisRespuesta> {
  const now = io.now ?? Date.now()
  const key = 'https://webapp-3ft.pages.dev/__cache/effis/v1'
  let parte: (ParteEffis & { detalleModo: string }) | null = null
  let consultado = ''
  if (io.cache) {
    try {
      const cached = await io.cache.match(key)
      if (cached) {
        const checked = Date.parse(cached.headers.get('X-EU-Consultado') || '')
        if (Number.isFinite(checked) && checked <= now && now - checked < CACHE_MS) {
          parte = JSON.parse(new TextDecoder().decode(await readBytes(cached, MAX_BYTES))) as ParteEffis & { detalleModo: string }
          consultado = new Date(checked).toISOString()
        } else cancel(cached.body)
      }
    } catch { parte = null }
  }
  if (!parte) {
    const [hoy, semana, quemadas] = await Promise.all([
      Promise.all(RECTANGULOS.map(r => downloadJson(io, wfsUrl(GWIS, 'ms:all.hs.today.points', r, 2000)))),
      Promise.all(RECTANGULOS.map(r => downloadJson(io, wfsUrl(GWIS, 'ms:all.hs.week.points', r, 2000)))),
      // Áreas quemadas: si esta capa falla, el parte lo dice (null), no
      // se inventa un cero.
      Promise.all(RECTANGULOS.map(r => downloadJson(io, wfsUrl(EFFIS, 'ms:modis.ba.point.week', r, 2000)))).catch(() => [] as unknown[]),
    ])
    const detalle = await cargaDetalle(io, idsDe([...hoy, ...semana]))
    consultado = new Date(now).toISOString()
    const normalizado = normalizaEffis({ hoy, semana, detalle: detalle.colecciones, quemadas })
    if (!normalizado) return fail()
    parte = { ...normalizado, detalleModo: detalle.modo }
    if (io.cache) try {
      await io.cache.put(key, new Response(JSON.stringify(parte), { headers: { 'Cache-Control': 'public, max-age=1800', 'X-EU-Consultado': consultado, 'Content-Type': 'application/json; charset=utf-8' } }))
    } catch {}
  }
  const fechaPeligro = fechaMadrid(now)
  const mes = Number(fechaPeligro.slice(5, 7))
  return {
    schema: 1,
    cobertura: 'España (península, Baleares y Canarias): puntos calientes de satélite confirmados por país en EFFIS',
    ...parte,
    consultado,
    fechaPeligro,
    // Temporada principal EFFIS: 1 de marzo a 31 de octubre.
    temporadaPrincipal: mes >= 3 && mes <= 10,
    atribucion: 'EFFIS, Copernicus Emergency Management Service (© European Union).',
    licenciaUrl: EFFIS_LICENCIA,
    fuenteUrl: EFFIS_FUENTE,
    visorUrl: EFFIS_VISOR,
    warnings: [
      'Un punto caliente es una anomalía térmica vista por satélite, no un incendio confirmado: puede ser una quema agrícola o calor industrial, y su posición tiene la precisión del sensor (375 m a 1 km).',
      'Que no haya puntos no significa que no haya fuego: las nubes, la hora de pasada del satélite y los fuegos pequeños dejan detecciones fuera. EFFIS actualiza los focos varias veces al día, con horas de retraso tras la pasada.',
      'El mapa de peligro es la previsión meteorológica FWI de EFFIS (modelo MeteoFrance, unos 10 km por celda), no un aviso oficial español ni el peligro de tu calle.',
      'Si ves humo o fuego, llama al 112. Sigue siempre los avisos de las autoridades de tu comunidad autónoma.',
    ],
  }
}

const esPng = (bytes: Uint8Array) =>
  bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47

// Imagen oficial del peligro FWI de hoy y su leyenda, servidas por el
// Worker porque la CSP de la página no admite imágenes de terceros.
export async function cargaImagenPeligro(io: EffisIO, tipo: 'mapa' | 'leyenda'): Promise<Uint8Array<ArrayBuffer>> {
  const fecha = fechaMadrid(io.now ?? Date.now())
  const url = tipo === 'mapa'
    ? EFFIS + '?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=mf010.fwi&STYLES=&CRS=EPSG:4326'
      + '&BBOX=27.4,-18.6,44.2,4.6&WIDTH=920&HEIGHT=680&FORMAT=image/png&TRANSPARENT=false&TIME=' + fecha
    : EFFIS + '?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetLegendGraphic&LAYER=mf010.fwi&FORMAT=image/png'
  const bytes = await download(io, url, 'image/png')
  if (!esPng(bytes)) return fail()
  return bytes
}
