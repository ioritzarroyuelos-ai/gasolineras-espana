import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { sourceTime } from './fuel-trends.mjs'

const exec = promisify(execFile)
const MAX_BYTES = 24 * 1024 * 1024
const MAX_AGE_MS = 24 * 60 * 60 * 1000
const STATION_URLS = [
  'https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/EstacionesTerrestres/',
  'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/',
  // El Ministerio no responde a las IP de GitHub desde el 9 dic; el Worker
  // data-clock reenvía la misma captura oficial sin tocarla.
  'https://espana-util-data-clock.ioritz-arroyuelos.workers.dev/fuel-snapshot',
]

async function download(url) {
  // La fuente de 12 MB se puede conectar lentamente y tardar más aún en
  // transferir el cuerpo. curl permite acotar ambos plazos por separado.
  // No sigue redirecciones ni cambia los destinos oficiales de la descarga.
  try {
    const { stdout } = await exec('curl', [
      '--disable', '--proto', '=https', '--silent', '--show-error', '--fail', '--compressed',
      '--connect-timeout', '25', '--max-time', '90', '--max-filesize', String(MAX_BYTES),
      '--header', 'Accept: application/json', '--', url,
    ], { encoding: 'utf8', maxBuffer: MAX_BYTES, timeout: 95000 })
    return stdout
  } catch (error) {
    // Solo se registran el código de transporte y el HTTP; no cuerpos,
    // trazas, cabeceras ni configuración del runner.
    const status = /returned error: (\d{3})\b/.exec(String(error.stderr || ''))?.[1]
    throw new Error(status ? 'HTTP ' + status : 'transporte curl: ' + (error.killed ? 'plazo agotado' : error.code || 'desconocido'))
  }
}

export function parseFuelSnapshot(text, { now, previousAt = NaN }) {
  let data
  try { data = JSON.parse(text) } catch { throw new Error('Respuesta JSON incompleta o inválida') }
  const n = data?.ListaEESSPrecio?.length
  if (data?.ResultadoConsulta !== 'OK' || !Array.isArray(data.ListaEESSPrecio) || n < 1000) {
    throw new Error('Respuesta no válida del Ministerio (recuento: ' + (Number.isInteger(n) ? n : 0) + ')')
  }
  const at = sourceTime(data.Fecha)
  const age = now - at
  if (!Number.isFinite(age) || age < -5 * 60 * 1000) throw new Error('Fecha del Ministerio inválida o futura')
  if (age > MAX_AGE_MS) throw new Error('Captura del Ministerio caducada (más de 24 horas)')
  if (at < previousAt) throw new Error('Captura anterior a la ya publicada')
  return data
}

export async function fetchFuelSnapshot({
  read = download, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  clock = Date.now, warn = console.warn, previousAt = NaN,
} = {}) {
  const sources = [STATION_URLS[0], STATION_URLS[1], STATION_URLS[2]]
  let lastError
  for (const [i, url] of sources.entries()) {
    try {
      return parseFuelSnapshot(await read(url), { now: clock(), previousAt })
    } catch (error) {
      lastError = error
      const host = new URL(url).hostname
      warn('  intento ' + (i + 1) + '/' + sources.length + ' (' + host + ') fallo: ' + error.message)
      if (i < sources.length - 1) await sleep((i + 1) * 4000)
    }
  }
  throw lastError
}
