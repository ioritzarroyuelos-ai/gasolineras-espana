import { FUEL_CODES, fechaArchivoMinisterio, fechaSnapshot, filasSnapshot } from './historico-estatico.mjs'

// La dirección documentada por el Ministerio va primero; la anterior sirve de
// respaldo. El Ministerio no responde a las IP de GitHub desde el 9 dic: el
// Worker data-clock reenvía el mismo archivo oficial de los últimos 40 días. A
// otras fechas contestaría 404, así que para ellas no se le pregunta. Se deja un
// día de margen por si cambia la fecha entre un intento y otro.
const PUENTE = 'https://espana-util-data-clock.ioritz-arroyuelos.workers.dev/fuel-history/'
const DIA = 86400000, PUENTE_DIAS = 39
export function urlsHistorico(iso, ahora = Date.now()) {
  const fecha = fechaArchivoMinisterio(iso), dias = Math.floor(ahora/DIA) - Date.parse(iso+'T00:00:00Z')/DIA
  return [
    'https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/EstacionesTerrestresHist/' + fecha,
    'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/' + fecha,
    ...(dias >= 0 && dias <= PUENTE_DIAS ? [PUENTE + iso] : []),
  ].map(url => new URL(url))
}
// En GitHub una captura válida tardó 25,6 s: casi todo fue la descarga del
// cuerpo. Este plazo cubre cabecera y JSON, y siempre termina con la petición.
export const HISTORICO_TIMEOUT_MS = 45000
// El puente prueba los dos orígenes oficiales, con 45 s para cada uno.
export const plazoHistorico = url => String(url).startsWith(PUENTE) ? 100000 : HISTORICO_TIMEOUT_MS

// Un día solo cierra su hueco (huecosRecientes) con las 52 provincias y los
// cuatro carburantes. Lo usan el robot, el relleno manual y la comprobación,
// para que ninguno dé por bueno lo que otro rechaza. Un código de provincia que
// no existe crearía un fichero suyo y dejaría huecos para siempre: tampoco vale.
export function resumeArchivo(snapshot) {
  const filas = filasSnapshot(snapshot)
  const codigos = [...new Set(filas.map(f => f.provincia).filter(p => p !== null).map(Number))]
  const validas = codigos.every(n => n >= 1 && n <= 52), provincias = codigos.length
  const carburantes = new Set(filas.map(f => f.fuel_code)).size
  return {precios:filas.length, provincias, carburantes, completo:filas.length >= 20000 && validas && provincias === 52 && carburantes === FUEL_CODES.length}
}
const CONEXION = new Set(['EAI_AGAIN','ECONNRESET','ECONNREFUSED','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET'])
class ErrorHttp extends Error {
  constructor(status) { super('HTTP '+status); this.status=status }
}
function temporal(error, profundidad=0) {
  if (!error || profundidad>4) return false
  if (error instanceof ErrorHttp) return error.status>=500 && error.status<=599
  if (typeof error.code==='string' && !CONEXION.has(error.code)) return false
  if (Array.isArray(error.errors) && error.errors.length) return error.errors.every(e=>temporal(e,profundidad+1))
  if (error.cause) return temporal(error.cause,profundidad+1)
  return error.name==='TimeoutError' || CONEXION.has(error.code)
}

export async function descargaSnapshotHistorico(iso, {intentos=4, fetcher=fetch,
  esperar=ms=>new Promise(resolve=>setTimeout(resolve,ms)), anotar=()=>{}}={}) {
  const urls = urlsHistorico(iso)
  if (!Number.isInteger(intentos) || intentos < 1 || intentos > 4) throw Error('Número de intentos histórico inválido')
  let ultimo
  for (let i=1; i<=intentos; i++) {
    const url = urls[(i-1)%urls.length]
    const controller = new AbortController()
    const timer = setTimeout(()=>controller.abort(new DOMException('Tiempo de descarga agotado','TimeoutError')),plazoHistorico(url))
    try {
      const res = await fetcher(url,{headers:{Accept:'application/json'},signal:controller.signal})
      if (!res.ok) { await res.body?.cancel(); throw new ErrorHttp(res.status) }
      const json = await res.json()
      if (!json.Fecha || !Array.isArray(json.ListaEESSPrecio) || !json.ListaEESSPrecio.length) return null
      if (fechaSnapshot(json)!==iso) throw Error('Fecha oficial distinta del día solicitado')
      return json
    } catch (e) {
      ultimo = e
      anotar(`  ${iso}: intento ${i}/${intentos} (${url.hostname}) fallo (${e.message})`)
      // Un 429 espera a la siguiente ejecución programada. Repetir de inmediato
      // no arregla restricciones HTTP, certificados ni contenido incorrecto.
      if (!temporal(e)) throw e
    } finally { clearTimeout(timer) }
    if (i<intentos) await esperar(i*3000)
  }
  throw ultimo
}

async function mideOrigen(url, day, fetcher) {
  const started=performance.now()
  const result={host:url.hostname,estado:'fallida',timeoutMs:plazoHistorico(url)}
  let phase='conexion'
  try {
    const response=await fetcher(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(result.timeoutMs)})
    result.headerMs=Math.round(performance.now()-started)
    result.status=response.status
    if (!response.ok) { await response.body?.cancel(); throw Error('HTTP_'+response.status) }
    phase='cuerpo'
    const raw=await response.text()
    result.bodyMs=Math.round(performance.now()-started-result.headerMs)
    result.bytes=Buffer.byteLength(raw)
    phase='contenido'
    const snapshot=JSON.parse(raw), {completo,...resumen}=resumeArchivo(snapshot)
    result.sourceDate=fechaSnapshot(snapshot)
    result.stations=snapshot.ListaEESSPrecio?.length || 0
    Object.assign(result,resumen)
    if (result.sourceDate!==day || !completo) throw Error('CONTENIDO_INCOMPLETO')
    result.estado='verificada'
  } catch (error) {
    result.phase=phase
    result.code=error.name==='TimeoutError'?'TIMEOUT':/^HTTP_[1-5]\d\d$|^CONTENIDO_INCOMPLETO$/.test(error.message)?error.message:'DESCARGA_NO_DISPONIBLE'
  }
  result.elapsedMs=Math.round(performance.now()-started)
  return result
}
// Recorre los mismos orígenes que el robot y anota qué pasó en cada uno. Vale el
// primero que entrega el día completo; si no lo da ninguno, no está verificado.
export async function verificaArchivo(day, {fetcher=fetch}={}) {
  const informe={checkedAt:new Date().toISOString(),day,estado:'fallida',origenes:[]}
  for (const url of urlsHistorico(day)) {
    informe.origenes.push(await mideOrigen(url,day,fetcher))
    if (informe.origenes.at(-1).estado==='verificada') { informe.estado='verificada'; break }
  }
  return informe
}
