import { normalizaRadares, type InventarioRadares } from '../../scripts/lib/radares.mjs'

// Radares fijos y de tramo desde el Worker, como tráfico/calidad del aire:
// sin snapshot ni workflow nuevo. Fuente reverificada el 2026-12-21 en el
// Punto de Acceso Nacional (nap.dgt.es), conjunto «Radares fijos DGT»
// (CC BY): red estatal excepto País Vasco y Cataluña. El XML completo
// (2 MB) nunca llega al navegador: se descarga aquí, se normaliza y se
// sirve JSON por /api/radares con caché del inventario normalizado. Es un
// inventario, no un dato en vivo: la fecha de publicación que trae el XML
// viaja en la respuesta y se muestra tal cual.

export const RADARES_XML = 'https://nap.dgt.es/datex2/dgt/PredefinedLocationsPublication/radares/content.xml'
export const RADARES_FUENTE = 'https://nap.dgt.es/dataset/radares-fijos-dgt'
export const RADARES_LICENCIA = 'https://creativecommons.org/licenses/by/4.0/'
const CACHE_MS = 6 * 3600000
const MAX_BYTES = 8 * 1024 * 1024

type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>
type CacheStore = { match: (key: string) => Promise<Response | undefined>; put: (key: string, value: Response) => Promise<void> }
export type RadaresIO = { fetch?: Fetcher; cache?: CacheStore; now?: number; timeoutMs?: number; reintentoMs?: number }

const fail = (): never => { throw Error('No se pudo comprobar el inventario de radares') }
const cancel = (body: ReadableStream<Uint8Array> | null) => { if (body) void body.cancel().catch(() => {}) }

async function readText(response: Response, max: number): Promise<string> {
  const length = response.headers.get('Content-Length')
  if (!response.ok || !response.body || length !== null && (!/^\d+$/.test(length) || +length > max)) { cancel(response.body); return fail() }
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0, raw = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > max) { void reader.cancel().catch(() => {}); return fail() }
      raw += decoder.decode(value, { stream: true })
    }
    return raw + decoder.decode()
  } finally { reader.releaseLock() }
}

async function download(io: RadaresIO): Promise<{ text: string; consultado: string }> {
  // Hasta dos reintentos: el NAP devuelve errores esporádicos a peticiones
  // del Worker, como ya se vio con el parte de tráfico.
  let ultimoError: unknown
  for (let intento = 0; intento < 3; intento++) {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('El Punto de Acceso Nacional no respondió a tiempo')) }, io.timeoutMs ?? 15000) })
    try {
      return await Promise.race([timeout, (async () => {
        const response = await (io.fetch || fetch)(RADARES_XML, {
          signal: controller.signal,
          headers: { Accept: 'application/xml', 'Accept-Language': 'es', 'User-Agent': 'EspanaUtil/1.0 (+https://webapp-3ft.pages.dev/acerca)' },
        })
        // Si la fuente redirige, solo se acepta el dominio oficial del NAP.
        if (response.url && new URL(response.url).hostname !== 'nap.dgt.es') { cancel(response.body); return fail() }
        const text = await readText(response, MAX_BYTES)
        return { text, consultado: new Date(io.now ?? Date.now()).toISOString() }
      })()])
    } catch (error) {
      ultimoError = error
      if (intento < 2) await new Promise(resolve => setTimeout(resolve, (io.reintentoMs ?? 400) * (intento + 1)))
    } finally { if (timer !== undefined) clearTimeout(timer) }
  }
  throw ultimoError instanceof Error ? ultimoError : Error('No se pudo comprobar el inventario de radares')
}

export type InventarioRadaresRespuesta = InventarioRadares & {
  schema: 1
  cobertura: string
  consultado: string
  atribucion: string
  licenciaUrl: string
  fuenteUrl: string
  datosUrl: string
  warnings: string[]
}

export async function cargaRadares(io: RadaresIO = {}): Promise<InventarioRadaresRespuesta> {
  const now = io.now ?? Date.now()
  // Se cachea el inventario ya normalizado, no el XML: parsear 2 MB en cada
  // petición agota el presupuesto de CPU del Worker.
  const key = 'https://webapp-3ft.pages.dev/__cache/radares/v1'
  let inventario: InventarioRadares | null = null
  let consultado = ''
  if (io.cache) {
    try {
      const cached = await io.cache.match(key)
      if (cached) {
        const checked = Date.parse(cached.headers.get('X-EU-Consultado') || '')
        if (Number.isFinite(checked) && checked <= now && now - checked < CACHE_MS) {
          inventario = JSON.parse(await readText(cached, 2 * 1024 * 1024)) as InventarioRadares
          consultado = new Date(checked).toISOString()
        } else cancel(cached.body)
      }
    } catch { inventario = null }
  }
  if (!inventario) {
    const descarga = await download(io)
    consultado = descarga.consultado
    inventario = normalizaRadares(descarga.text, now)
    if (!inventario) return fail()
    if (io.cache) try {
      await io.cache.put(key, new Response(JSON.stringify(inventario), { headers: { 'Cache-Control': 'public, max-age=21600', 'X-EU-Consultado': consultado, 'Content-Type': 'application/json; charset=utf-8' } }))
    } catch {}
  }
  return {
    schema: 1,
    cobertura: 'Red estatal de carreteras (excepto Cataluña y País Vasco)',
    ...inventario,
    consultado,
    atribucion: 'Dirección General de Tráfico (DGT), vía Punto de Acceso Nacional.',
    licenciaUrl: RADARES_LICENCIA,
    fuenteUrl: RADARES_FUENTE,
    datosUrl: RADARES_XML,
    warnings: [
      'Cobertura: red estatal publicada por la DGT. No incluye Cataluña ni el País Vasco, donde los radares los gestionan el Servei Català de Trànsit y la Dirección de Tráfico del Gobierno Vasco: que no haya pines allí no significa que no haya radares.',
      'Inventario de cabinas fijas y radares de tramo con la fecha de publicación de la fuente. No incluye radares móviles y no confirma que una cabina esté activa ni publica el límite de velocidad.',
      'En los radares de tramo el pin marca el punto medio entre los extremos publicados; la ficha da los kilómetros de inicio y fin.',
    ],
  }
}
