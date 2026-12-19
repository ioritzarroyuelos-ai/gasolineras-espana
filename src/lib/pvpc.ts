import { normalizaPvpc, rangoPvpc, type PartePvpc } from '../../scripts/lib/pvpc.mjs'

// Precio de la luz PVPC en vivo desde el Worker, como calidad del aire: sin
// snapshot ni workflow nuevo. Fuente oficial reverificada el 2026-12-19:
// API pública de Red Eléctrica (REData, apidatos.ree.es), sin clave. El
// cliente nunca llama a REData directamente (CSP connect-src 'self'): pasa
// por /api/pvpc. Mañana se publica hacia las 20:15; antes, la respuesta solo
// trae hoy y se declara así.

export const PVPC_FUENTE = 'https://www.ree.es/es/operacion/sistema-electrico/pvpc'
export const PVPC_DATOS = 'https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real'
export const PVPC_MAX_BYTES = 512 * 1024
const CACHE_MS = 15 * 60000

type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>
type CacheStore = { match: (key: string) => Promise<Response | undefined>; put: (key: string, value: Response) => Promise<void> }
export type PvpcIO = { fetch?: Fetcher; cache?: CacheStore; now?: number; timeoutMs?: number }

const fail = (): never => { throw Error('No se pudo comprobar el precio PVPC') }
const cancel = (body: ReadableStream<Uint8Array> | null) => { if (body) void body.cancel().catch(() => {}) }

async function readText(response: Response): Promise<string> {
  const length = response.headers.get('Content-Length')
  if (!response.ok || !response.body || length !== null && (!/^\d+$/.test(length) || +length > PVPC_MAX_BYTES)) { cancel(response.body); return fail() }
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0, raw = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > PVPC_MAX_BYTES) { void reader.cancel().catch(() => {}); return fail() }
      raw += decoder.decode(value, { stream: true })
    }
    return raw + decoder.decode()
  } finally { reader.releaseLock() }
}

async function download(io: PvpcIO): Promise<{ text: string; consultado: string }> {
  const now = io.now ?? Date.now()
  const rango = rangoPvpc(now)
  // La clave lleva el día: la caché de ayer nunca se sirve como hoy.
  const key = 'https://webapp-3ft.pages.dev/__cache/pvpc/v1/' + rango.hoy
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
  const url = PVPC_DATOS + '?start_date=' + rango.start + '&end_date=' + rango.end + '&time_trunc=hour'
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('Red Eléctrica no respondió a tiempo')) }, io.timeoutMs ?? 8000) })
  try {
    const result = await Promise.race([timeout, (async () => {
      const response = await (io.fetch || fetch)(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
      // Si la fuente redirige, solo se acepta el mismo dominio oficial.
      if (response.url && new URL(response.url).hostname !== 'apidatos.ree.es') { cancel(response.body); return fail() }
      const text = await readText(response)
      return { text, consultado: new Date(io.now ?? Date.now()).toISOString() }
    })()])
    if (io.cache) try {
      await io.cache.put(key, new Response(result.text, { headers: { 'Cache-Control': 'public, max-age=900', 'X-EU-Consultado': result.consultado, 'Content-Type': 'application/json; charset=utf-8' } }))
    } catch {}
    return result
  } finally { if (timer !== undefined) clearTimeout(timer) }
}

export type PartePvpcRespuesta = PartePvpc & {
  schema: 1
  consultado: string
  atribucion: string
  fuenteUrl: string
  datosUrl: string
  warnings: string[]
}

export async function cargaPvpc(io: PvpcIO = {}): Promise<PartePvpcRespuesta> {
  const { text, consultado } = await download(io)
  let data: unknown
  try { data = JSON.parse(text) } catch { return fail() }
  // La hora actual y la próxima barata se recalculan en cada lectura,
  // también con respuesta en caché.
  const parte = normalizaPvpc(data, io.now ?? Date.now())
  if (!parte) return fail()
  return {
    schema: 1,
    ...parte,
    consultado,
    atribucion: 'Red Eléctrica (REData). Precio voluntario para el pequeño consumidor (PVPC).',
    fuenteUrl: PVPC_FUENTE,
    datosUrl: PVPC_DATOS,
    warnings: [
      'Solo aplica si tu contrato es PVPC (tarifa regulada). En mercado libre tu precio es el de tu contrato.',
      'Es el término de energía: incluye producción, peajes y cargos, pero no impuestos ni el término de potencia.',
      'Horas en hora peninsular. Los precios son los mismos en todo el territorio; en Canarias rigen una hora antes en el reloj local.',
      ...(parte.manana
        ? []
        : ['Los precios de mañana aún no están publicados: Red Eléctrica los publica hacia las 20:15.']),
    ],
  }
}
