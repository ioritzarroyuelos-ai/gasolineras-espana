import { normalizaDatex, type FuenteTrafico, type ParteTrafico } from '../../scripts/lib/trafico-datex.mjs'

// Tráfico DATEX II en vivo desde el Worker, como SCT/calidad del aire: sin
// snapshot ni workflow nuevo. Fuentes reverificadas el 2026-12-16 en el
// Punto de Acceso Nacional (nap.dgt.es): DGT red estatal (excepto Cataluña
// y País Vasco) cada minuto y Dirección de Tráfico del Gobierno Vasco
// (CC BY) cada 9 minutos declarados. El XML completo (varios MB) nunca
// llega al navegador: se descarga aquí con caché de 3 minutos y se sirve
// JSON normalizado por /api/trafico/dgt y /api/trafico/pais-vasco.

export const DGT_XML = 'https://nap.dgt.es/datex2/v3/dgt/SituationPublication/datex2_v37.xml'
export const DTGV_XML = 'https://nap.dgt.es/datex2/dt-gv/SituationPublication/all/content.xml'
export const DGT_FUENTE = 'https://nap.dgt.es/dataset?tags=datex2v37&tags=incidencias'
export const DTGV_FUENTE = 'https://nap.dgt.es/dataset/incidencias-dt-gv'
export const NAP_LICENCIA = 'https://creativecommons.org/licenses/by/4.0/'
const CACHE_MS = 3 * 60000
const MAX_BYTES: Record<FuenteTrafico, number> = { dgt: 16 * 1024 * 1024, 'dt-gv': 4 * 1024 * 1024 }
const URLS: Record<FuenteTrafico, string> = { dgt: DGT_XML, 'dt-gv': DTGV_XML }

type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>
type CacheStore = { match: (key: string) => Promise<Response | undefined>; put: (key: string, value: Response) => Promise<void> }
export type TraficoIO = { fetch?: Fetcher; cache?: CacheStore; now?: number; timeoutMs?: number }

const fail = (): never => { throw Error('No se pudo comprobar el tráfico') }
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

async function download(fuente: FuenteTrafico, io: TraficoIO): Promise<{ text: string; consultado: string }> {
  // Hasta dos reintentos: el NAP devuelve errores esporádicos a peticiones del
  // Worker y un 503 al primer visitante tras caducar la caché es peor que
  // esperar un segundo más.
  let ultimoError: unknown
  for (let intento = 0; intento < 3; intento++) {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('El Punto de Acceso Nacional no respondió a tiempo')) }, io.timeoutMs ?? 15000) })
    try {
      return await Promise.race([timeout, (async () => {
        const response = await (io.fetch || fetch)(URLS[fuente], {
          signal: controller.signal,
          // El NAP (Akamai) rechaza a menudo peticiones del Worker sin
          // identificar; nos presentamos con contacto, como buen cliente
          // de datos abiertos.
          headers: { Accept: 'application/xml', 'Accept-Language': 'es', 'User-Agent': 'EspanaUtil/1.0 (+https://webapp-3ft.pages.dev/acerca)' },
        })
        // Si la fuente redirige, solo se acepta el dominio oficial del NAP.
        if (response.url && new URL(response.url).hostname !== 'nap.dgt.es') { cancel(response.body); return fail() }
        const text = await readText(response, MAX_BYTES[fuente])
        return { text, consultado: new Date(io.now ?? Date.now()).toISOString() }
      })()])
    } catch (error) {
      ultimoError = error
      if (intento < 2) await new Promise(resolve => setTimeout(resolve, 400 * (intento + 1)))
    } finally { if (timer !== undefined) clearTimeout(timer) }
  }
  throw ultimoError instanceof Error ? ultimoError : Error('No se pudo comprobar el tráfico')
}

export type ParteTraficoRespuesta = ParteTrafico & {
  schema: 1
  fuente: FuenteTrafico
  cobertura: string
  consultado: string
  atribucion: string
  licenciaUrl?: string
  fuenteUrl: string
  datosUrl: string
  warnings: string[]
}

const META: Record<FuenteTrafico, { cobertura: string; atribucion: string; licenciaUrl?: string; fuenteUrl: string; aviso: string }> = {
  dgt: {
    cobertura: 'Red estatal de carreteras (excepto Cataluña y País Vasco, que publican sus propios partes)',
    atribucion: 'Dirección General de Tráfico (DGT), vía Punto de Acceso Nacional.',
    licenciaUrl: NAP_LICENCIA,
    fuenteUrl: DGT_FUENTE,
    aviso: 'Cobertura: red estatal publicada por la DGT. No incluye las carreteras de Cataluña (parte del SCT) ni las del País Vasco (parte de la Dirección de Tráfico del Gobierno Vasco).',
  },
  'dt-gv': {
    cobertura: 'Carreteras del País Vasco',
    atribucion: 'Dirección de Tráfico del Gobierno Vasco, vía Punto de Acceso Nacional.',
    licenciaUrl: NAP_LICENCIA,
    fuenteUrl: DTGV_FUENTE,
    aviso: 'Cobertura: carreteras del País Vasco publicadas por la Dirección de Tráfico del Gobierno Vasco. Parte de los registros no traen coordenadas, solo carretera y kilómetros: esos aparecen en el listado, sin pin en el mapa.',
  },
}

export async function cargaTraficoDatex(fuente: FuenteTrafico, io: TraficoIO = {}): Promise<ParteTraficoRespuesta> {
  const now = io.now ?? Date.now()
  // Se cachea el parte ya normalizado, no el XML: parsear 6 MB en cada
  // petición agota el presupuesto de CPU del Worker (error 1102 en
  // producción el 2026-12-16). La caducidad se recalcula al servir, también
  // desde caché: un parte viejo nunca vuelve a presentarse como actual.
  const key = 'https://webapp-3ft.pages.dev/__cache/trafico-datex/v2/' + fuente
  let parte: ParteTrafico | null = null
  let consultado = ''
  if (io.cache) {
    try {
      const cached = await io.cache.match(key)
      if (cached) {
        const checked = Date.parse(cached.headers.get('X-EU-Consultado') || '')
        if (Number.isFinite(checked) && checked <= now && now - checked < CACHE_MS) {
          parte = JSON.parse(await readText(cached, 4 * 1024 * 1024)) as ParteTrafico
          consultado = new Date(checked).toISOString()
        } else cancel(cached.body)
      }
    } catch { parte = null }
  }
  if (!parte) {
    const descarga = await download(fuente, io)
    consultado = descarga.consultado
    parte = normalizaDatex(descarga.text, fuente, now)
    if (!parte) return fail()
    if (io.cache) try {
      await io.cache.put(key, new Response(JSON.stringify(parte), { headers: { 'Cache-Control': 'public, max-age=180', 'X-EU-Consultado': consultado, 'Content-Type': 'application/json; charset=utf-8' } }))
    } catch {}
  }
  if (parte.estado === 'actual' && now >= Date.parse(parte.caduca)) {
    parte = { ...parte, estado: 'sin_actualizar', total: 0, conCoordenadas: 0, sinCoordenadas: 0, items: [] }
  }
  const meta = META[fuente]
  return {
    schema: 1,
    fuente,
    cobertura: meta.cobertura,
    ...parte,
    consultado,
    atribucion: meta.atribucion,
    ...(meta.licenciaUrl ? { licenciaUrl: meta.licenciaUrl } : {}),
    fuenteUrl: meta.fuenteUrl,
    datosUrl: URLS[fuente],
    warnings: [
      meta.aviso,
      'Solo se muestran incidencias activas ya iniciadas y no caducadas según la fuente, con la hora de publicación del parte. Que una incidencia no aparezca no garantiza que la carretera esté libre.',
      'El punto del mapa es la referencia publicada por la fuente; no representa todo el tramo afectado.',
      ...(parte.estado === 'sin_actualizar'
        ? ['El parte ha caducado sin una publicación nueva comprobable. Se han ocultado las incidencias hasta poder renovarlo; esto no significa que las carreteras estén libres.']
        : []),
      ...(parte.estado === 'actual' && parte.sinCoordenadas > 0
        ? [parte.sinCoordenadas + ' incidencias no traen coordenadas y solo aparecen en el listado, por carretera y kilómetros.']
        : []),
    ],
  }
}
