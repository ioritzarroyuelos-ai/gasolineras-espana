import { normalizaIcaCsv, type ParteAire } from '../../scripts/lib/calidad-aire.mjs'

// Calidad del aire (ICA horario de MITECO) en vivo desde el Worker, como
// tráfico/metro: sin snapshot ni workflow nuevo. La fuente se reverificó el
// 2026-12-14 en el catálogo de datos abiertos de MITECO: conjunto «Índice
// Nacional de Calidad del Aire», CC BY 4.0, recogida cada hora, dato
// provisional y no validado. El cliente nunca descarga MITECO directamente
// (CSP connect-src 'self'): pasa por /api/calidad-aire.

export const AIRE_CSV = 'https://ica.miteco.es/datos/ica-ultima-hora.csv'
export const AIRE_FUENTE = 'https://ica.miteco.es'
export const AIRE_LICENCIA = 'https://creativecommons.org/licenses/by/4.0/'
export const AIRE_MAX_BYTES = 2 * 1024 * 1024
const CACHE_MS = 10 * 60000

type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>
type CacheStore = { match: (key: string) => Promise<Response | undefined>; put: (key: string, value: Response) => Promise<void> }
export type AireIO = { fetch?: Fetcher; cache?: CacheStore; now?: number; timeoutMs?: number }

const fail = (): never => { throw Error('No se pudo comprobar la calidad del aire') }
const cancel = (body: ReadableStream<Uint8Array> | null) => { if (body) void body.cancel().catch(() => {}) }

async function readText(response: Response): Promise<string> {
  const length = response.headers.get('Content-Length')
  if (!response.ok || !response.body || length !== null && (!/^\d+$/.test(length) || +length > AIRE_MAX_BYTES)) { cancel(response.body); return fail() }
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0, raw = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > AIRE_MAX_BYTES) { void reader.cancel().catch(() => {}); return fail() }
      raw += decoder.decode(value, { stream: true })
    }
    return raw + decoder.decode()
  } finally { reader.releaseLock() }
}

async function download(io: AireIO): Promise<{ text: string; consultado: string }> {
  const now = io.now ?? Date.now()
  const key = 'https://webapp-3ft.pages.dev/__cache/calidad-aire/v1/ultima-hora'
  if (io.cache) {
    try {
      const cached = await io.cache.match(key)
      if (cached) {
        const consultado = cached.headers.get('X-EU-Consultado') || '', checked = Date.parse(consultado)
        if (Number.isFinite(checked) && checked <= now && now - checked < CACHE_MS) {
          return { text: await readText(cached), consultado }
        }
        cancel(cached.body)
      }
    } catch {}
  }
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('MITECO no respondió a tiempo')) }, io.timeoutMs ?? 8000) })
  try {
    const result = await Promise.race([timeout, (async () => {
      const response = await (io.fetch || fetch)(AIRE_CSV, { signal: controller.signal, headers: { Accept: 'text/csv' } })
      // Si la fuente redirige, solo se acepta el mismo dominio oficial.
      if (response.url && new URL(response.url).hostname !== 'ica.miteco.es') { cancel(response.body); return fail() }
      const text = await readText(response)
      return { text, consultado: new Date(io.now ?? Date.now()).toISOString() }
    })()])
    if (io.cache) try {
      await io.cache.put(key, new Response(result.text, { headers: { 'Cache-Control': 'public, max-age=600', 'X-EU-Consultado': result.consultado, 'Content-Type': 'text/csv; charset=utf-8' } }))
    } catch {}
    return result
  } finally { if (timer !== undefined) clearTimeout(timer) }
}

export type ParteAireRespuesta = ParteAire & {
  schema: 1
  consultado: string
  atribucion: string
  licenciaUrl: string
  fuenteUrl: string
  datosUrl: string
  warnings: string[]
}

export async function cargaCalidadAire(io: AireIO = {}): Promise<ParteAireRespuesta> {
  const { text, consultado } = await download(io)
  // La caducidad se recalcula en cada lectura, también con CSV en caché:
  // un índice viejo nunca vuelve a presentarse como actual.
  const parte = normalizaIcaCsv(text, io.now ?? Date.now())
  if (!parte) return fail()
  return {
    schema: 1,
    ...parte,
    consultado,
    atribucion: 'Ministerio para la Transición Ecológica y el Reto Demográfico (MITECO). Índice Nacional de Calidad del Aire.',
    licenciaUrl: AIRE_LICENCIA,
    fuenteUrl: AIRE_FUENTE,
    datosUrl: AIRE_CSV,
    warnings: [
      'Dato horario provisional y no validado, comunicado por las redes de calidad del aire y complementado en caso necesario con modelización CAMS. Puede diferir de los informes oficiales.',
      'El índice de cada estación es la peor categoría entre los contaminantes que mide (PM10, PM2,5, O3, NO2 y SO2). Si se calculó con menos contaminantes, se marca como parcial.',
      'No incluye polen: no hay una fuente oficial nacional horaria para mostrarlo sin inventar cifras.',
      ...(parte.estado === 'sin_actualizar'
        ? ['La última hora publicada por MITECO ha caducado. Se han ocultado los índices hasta poder renovarlos; esto no significa que el aire esté limpio.']
        : []),
      ...(parte.sinDatos > 0
        ? [parte.sinDatos + ' estaciones activas no han comunicado datos en la última hora y no muestran índice.']
        : []),
    ],
  }
}
