import { ZBE_FICHEROS, combinaZbe, normalizaZbeMunicipio, type InventarioZbe } from '../../scripts/lib/zbe.mjs'

// Zonas de bajas emisiones desde el Worker, como radares/tráfico: sin
// snapshot ni workflow nuevo. Fuente reverificada el 2026-12-22 en el Punto
// de Acceso Nacional (nap.dgt.es), conjunto «Zonas de Bajas Emisiones
// (ZBE)» (CC BY 4.0): un XML DATEX2 v3 por municipio publicado (46
// ficheros, 13 MB en total; Madrid solo pesa 7,3 MB). Los XML completos
// nunca llegan al navegador: se descargan aquí, se normalizan y se sirve
// JSON por /api/zbe con caché del inventario normalizado (24 h). Cobertura
// parcial: hay ZBE municipales que no están en el NAP, así que la ausencia
// de pin no significa paso libre. Si algún municipio no responde en una
// renovación se sirve el resto etiquetando los faltantes; si faltan
// demasiados, se falla cerrado.

export const ZBE_BASE = 'https://nap.dgt.es/datex2/v3/dgt/zbe/ControledZonePublication/'
export const ZBE_FUENTE = 'https://nap.dgt.es/dataset/zonas-de-bajas-emisiones'
export const ZBE_LICENCIA = 'https://creativecommons.org/licenses/by/4.0/'
const CACHE_MS = 24 * 3600000
const MAX_BYTES = 10 * 1024 * 1024
const CONCURRENCIA = 8

type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>
type CacheStore = { match: (key: string) => Promise<Response | undefined>; put: (key: string, value: Response) => Promise<void> }
export type ZbeIO = { fetch?: Fetcher; cache?: CacheStore; now?: number; timeoutMs?: number }

const fail = (): never => { throw Error('No se pudieron comprobar las zonas de bajas emisiones') }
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

async function descargaMunicipio(io: ZbeIO, fichero: string): Promise<string> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('El Punto de Acceso Nacional no respondió a tiempo')) }, io.timeoutMs ?? 25000) })
  try {
    return await Promise.race([timeout, (async () => {
      const response = await (io.fetch || fetch)(ZBE_BASE + encodeURIComponent(fichero), {
        signal: controller.signal,
        headers: { Accept: 'application/xml', 'Accept-Language': 'es', 'User-Agent': 'EspanaUtil/1.0 (+https://webapp-3ft.pages.dev/acerca)' },
      })
      // Si la fuente redirige, solo se acepta el dominio oficial del NAP.
      if (response.url && new URL(response.url).hostname !== 'nap.dgt.es') { cancel(response.body); return fail() }
      return readText(response, MAX_BYTES)
    })()])
  } finally { if (timer !== undefined) clearTimeout(timer) }
}

export type InventarioZbeRespuesta = InventarioZbe & {
  schema: 1
  cobertura: string
  consultado: string
  atribucion: string
  licenciaUrl: string
  fuenteUrl: string
  datosUrl: string
  warnings: string[]
}

export async function cargaZbe(io: ZbeIO = {}): Promise<InventarioZbeRespuesta> {
  const now = io.now ?? Date.now()
  // Se cachea el inventario ya normalizado, no los XML: descargar y parsear
  // 13 MB en cada petición agota el presupuesto del Worker.
  const key = 'https://webapp-3ft.pages.dev/__cache/zbe/v1'
  let inventario: InventarioZbe | null = null
  let consultado = ''
  if (io.cache) {
    try {
      const cached = await io.cache.match(key)
      if (cached) {
        const checked = Date.parse(cached.headers.get('X-EU-Consultado') || '')
        if (Number.isFinite(checked) && checked <= now && now - checked < CACHE_MS) {
          inventario = JSON.parse(await readText(cached, 2 * 1024 * 1024)) as InventarioZbe
          consultado = new Date(checked).toISOString()
        } else cancel(cached.body)
      }
    } catch { inventario = null }
  }
  if (!inventario) {
    consultado = new Date(now).toISOString()
    const partes: { fichero: string; municipio: string; resultado: ReturnType<typeof normalizaZbeMunicipio> }[] = []
    const faltantes: string[] = []
    const cola = [...ZBE_FICHEROS]
    async function worker() {
      for (let siguiente = cola.shift(); siguiente; siguiente = cola.shift()) {
        const { fichero, municipio } = siguiente
        try {
          const xml = await descargaMunicipio(io, fichero)
          const resultado = normalizaZbeMunicipio(xml, fichero, now)
          if (resultado) partes.push({ fichero, municipio, resultado })
          else faltantes.push(municipio)
        } catch { faltantes.push(municipio) }
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCIA }, worker))
    inventario = combinaZbe(partes, faltantes.sort((a, b) => a.localeCompare(b, 'es')))
    if (!inventario) return fail()
    // Solo se cachea el inventario completo: uno parcial se reintenta en la
    // siguiente petición en vez de quedarse 24 h sin esos municipios.
    if (io.cache && inventario.estado === 'actual') try {
      await io.cache.put(key, new Response(JSON.stringify(inventario), { headers: { 'Cache-Control': 'public, max-age=86400', 'X-EU-Consultado': consultado, 'Content-Type': 'application/json; charset=utf-8' } }))
    } catch {}
  }
  return {
    schema: 1,
    cobertura: 'Municipios que han publicado su ZBE en el Punto de Acceso Nacional de la DGT (cobertura parcial)',
    ...inventario,
    consultado,
    atribucion: 'Dirección General de Tráfico (DGT) y ayuntamientos, vía Punto de Acceso Nacional.',
    licenciaUrl: ZBE_LICENCIA,
    fuenteUrl: ZBE_FUENTE,
    datosUrl: ZBE_BASE,
    warnings: [
      'Cobertura parcial: solo están los municipios que han publicado su zona de bajas emisiones en el Punto de Acceso Nacional. Que no haya pin en tu municipio no significa que no tenga ZBE ni que puedas entrar sin restricción.',
      'El pin marca el centro aproximado del perímetro publicado; no delimita la zona. El perímetro oficial y quién puede entrar (distintivo, horario, residentes y exenciones) los fija la ordenanza municipal enlazada en cada ficha: este mapa no decide si tu vehículo puede entrar.',
      ...(inventario.sinCoordenadas ? ['Hay ' + inventario.sinCoordenadas + ' zona publicada sin coordenadas geográficas utilizables que no se sitúa en el mapa.'] : []),
      ...(inventario.faltantes.length ? ['No se pudieron comprobar en esta consulta: ' + inventario.faltantes.join(', ') + '. Esto no significa que no tengan zona de bajas emisiones.'] : []),
    ],
  }
}
