import { normalizaRenfe, type ParteRenfe } from '../../scripts/lib/renfe.mjs'

// Renfe y Cercanías desde el Worker, como radares/tráfico: sin snapshot ni
// workflow nuevo. Fuente reverificada el 2026-12-26 en Renfe Data
// (CC BY 4.0, sin cuenta ni clave): GTFS-RT en JSON de avisos de
// Cercanías/Rodalies y de actualizaciones de viaje de Cercanías/Rodalies
// y de Alta Velocidad/Larga y Media Distancia. El retraso solo se muestra
// donde el feed lo comunica (AV/LD/MD); en Cercanías el feed no trae
// campo de retraso y no se deduce. La hora del dato (header.timestamp de
// cada feed) viaja en la respuesta y se muestra tal cual.

export const RENFE_FUENTE = 'https://data.renfe.com'
export const RENFE_LICENCIA = 'https://creativecommons.org/licenses/by/4.0/'
const FEEDS = {
  avisos: 'https://gtfsrt.renfe.com/alerts.json',
  cercanias: 'https://gtfsrt.renfe.com/trip_updates.json',
  largaDistancia: 'https://gtfsrt.renfe.com/trip_updates_LD.json',
} as const
const CACHE_MS = 60000
const MAX_BYTES = 2 * 1024 * 1024

type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>
type CacheStore = { match: (key: string) => Promise<Response | undefined>; put: (key: string, value: Response) => Promise<void> }
export type RenfeIO = { fetch?: Fetcher; cache?: CacheStore; now?: number; timeoutMs?: number }

const fail = (): never => { throw Error('No se pudo comprobar el parte de Renfe') }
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

async function download(url: string, io: RenfeIO): Promise<unknown> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('Renfe no respondió a tiempo')) }, io.timeoutMs ?? 10000) })
  try {
    return await Promise.race([timeout, (async () => {
      const response = await (io.fetch || fetch)(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'Accept-Language': 'es', 'User-Agent': 'EspanaUtil/1.0 (+https://webapp-3ft.pages.dev/acerca)' },
      })
      // Si la fuente redirige, solo se acepta el dominio oficial de Renfe.
      if (response.url && new URL(response.url).hostname !== 'gtfsrt.renfe.com') { cancel(response.body); return fail() }
      return JSON.parse(await readText(response, MAX_BYTES)) as unknown
    })()])
  } finally { if (timer !== undefined) clearTimeout(timer) }
}

export type ParteRenfeRespuesta = ParteRenfe & {
  schema: 1
  cobertura: string
  consultado: string
  atribucion: string
  licenciaUrl: string
  fuenteUrl: string
  warnings: string[]
}

export async function cargaRenfe(io: RenfeIO = {}): Promise<ParteRenfeRespuesta> {
  const now = io.now ?? Date.now()
  // Se cachea el parte ya normalizado un minuto: el GTFS-RT se renueva
  // cada pocos segundos, pero no hace falta golpear a Renfe por visita.
  const key = 'https://webapp-3ft.pages.dev/__cache/renfe/v1'
  let parte: ParteRenfe | null = null
  let consultado = ''
  if (io.cache) {
    try {
      const cached = await io.cache.match(key)
      if (cached) {
        const checked = Date.parse(cached.headers.get('X-EU-Consultado') || '')
        if (Number.isFinite(checked) && checked <= now && now - checked < CACHE_MS) {
          parte = JSON.parse(await readText(cached, MAX_BYTES)) as ParteRenfe
          consultado = new Date(checked).toISOString()
        } else cancel(cached.body)
      }
    } catch { parte = null }
  }
  if (!parte) {
    const [avisos, cercanias, largaDistancia] = await Promise.all([
      download(FEEDS.avisos, io), download(FEEDS.cercanias, io), download(FEEDS.largaDistancia, io),
    ])
    consultado = new Date(now).toISOString()
    parte = normalizaRenfe({ avisos, cercanias, largaDistancia }, now)
    if (!parte) return fail()
    if (io.cache) try {
      await io.cache.put(key, new Response(JSON.stringify(parte), { headers: { 'Cache-Control': 'public, max-age=60', 'X-EU-Consultado': consultado, 'Content-Type': 'application/json; charset=utf-8' } }))
    } catch {}
  }
  return {
    schema: 1,
    cobertura: 'Cercanías y Rodalies (avisos y cancelaciones) y Alta Velocidad, Larga y Media Distancia (retrasos y cancelaciones comunicados)',
    ...parte,
    consultado,
    atribucion: 'Renfe Operadora, vía Renfe Data.',
    licenciaUrl: RENFE_LICENCIA,
    fuenteUrl: RENFE_FUENTE,
    warnings: [
      'Solo se muestra el retraso que Renfe comunica en su tiempo real (GTFS-RT) de Alta Velocidad, Larga y Media Distancia. En Cercanías y Rodalies ese feed no trae el retraso, así que aquí solo verás avisos y trenes cancelados comunicados, nunca un retraso deducido.',
      'Los avisos son los de Cercanías y Rodalies publicados por Renfe, sin editar; el feed de alertas no cubre Alta Velocidad ni Larga Distancia.',
      'Que no haya avisos ni cancelaciones en el parte no confirma que todo circule bien: confirma tu tren en Renfe antes de salir.',
    ],
  }
}
