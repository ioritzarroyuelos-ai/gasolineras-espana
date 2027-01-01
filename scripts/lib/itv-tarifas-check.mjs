import { descargarRespaldoItv, permiteRespaldoItv, codigoRespaldoItv } from './itv-respaldo.mjs'
import { ITV_PUBLIC_SOURCES } from '../../src/lib/itv-relay.ts'
// Revisión de los componentes contrastados el 01/01/2027. Nunca sustituye una
// revisión normativa ni incorpora importes nuevos sin conocer sus condiciones.
// Los patrones leen la fila/epígrafe aplicable, no un hash de menús o anuncios.
export const COMPROBACIONES_TARIFAS = {
  andalucia: { total:[33.28,38.39], checks:[/turismos de menos de 1600cc\s*-?\s*29,11\s*€\s*gasolina\s*33,28\s*€\s*diesel.{0,18}38,39\s*€/, /iva\s*\(21%\)/, /trafico\s*\(4,18 euros\)/] },
  aragon: { total:[51.78,63.53], checks:[/orden ece\/1851\/2026/, /1\.2\s+de turismo.{0,700}?(?<![\d.,])39,34\s+1\.3/, /1\.5\s+de turismo.{0,700}?(?<![\d.,])49,05\s+1\.6/] },
  canarias: { total:[43.52,53.26], checks:[/2026/, /turismos.{0,150}gasolina catalizados\s*31,81\s*€\s*4,96\s*€\s*diesel.{0,30}31,81\s*€\s*14,06/] },
  cantabria: { total:[57.86,64.92], checks:[/efectos el 1 de enero de 2027/, /1\.1\. vehiculos ligeros mma menor o igual a 3500 kg:\s*35,49 euros/, /encendido por chispa catalizados:\s*8,87 euros/, /compresion ligeros mma menor o igual a 3500 kg:\s*14,71 euros/, /incrementadas en 10,47 euros/] },
  'castilla-la-mancha': { total:[46.07,59.31], checks:[/aplicables desde el 1 de enero de 2027/, /1 periodicas y para transferencias de propiedad\s*15,53\s*€\s*25,21\s*€/, /gasolina con catalizador matriculados despues del 1\s*-10-1994\s*----\s*8,55\s*€/, /diesel\s*----\s*19,49\s*€/] },
  'castilla-y-leon': { total:[53.49,63.26], checks:[/entraran en vigor el 1 de enero de 2027/, /vehiculos de hasta 3500 kg\.\s*32,47(?![\d,])/, /vehiculos con control de emisiones catalizados\s*8,28(?![\d,])/, /vehiculos diesel de hasta 3500 kg\.\s*16,36(?![\d,])/] },
  cataluna: { total:[40.60,45.59], checks:[/precios itv cataluna/, /turismos particulares\s*descripcion\s*tarifa\s*no catalizados\s*39,58\s*€\s*catalizados\s*40,60\s*€\s*diesel\s*45,59\s*€/, /tarifas incorporan la tasa.{0,80}iva/] },
  'comunitat-valenciana': { total:[41.47,56.15], checks:[/^electrico no catalizado gasolina catalizado diesel remolque electrico no catalizado gasolina catalizado diesel remolque primeras inspecciones periodica 10,66 \+ 14,84 /, /gases y ruido \(ruido obligado para 2 ruedas\) 14,84 - 36,50 56,15 0 75,64 - - 34,49 /, /reformas \+contaminantes 30,31 \+ 41,47 39,71 \+ 50,87 vehiculo nuevo 10,66 \+ 36,50 30,31 \+ 56,15 39,71 \+ 75,64 10,66 \+ 33,07 /, /desde 01 enero 2023 5 tipo de inspeccion tipo de servicio tipo contaminante tipo vehiculo 1 2 y 3 4 agricolas turismos-furgonetas vehiculos <3500 kgs /, /incluyen iva y tasa de trafico de 4,18 € \(boe 312 29\/12\/2021 art-66\) 43,89 13,12 43,89 26,09 43,89 33,07 21,82 41,47 50,87 14,84 34,49 rematriculacion/] },
  extremadura: { total:[33.43,33.43], pages:[1,67], checks:[/23 de septiembre de 2026/, /16009-0/, /1\.1\.1\.-\s*tasa inspeccion periodica vehiculos ligeros\s*\(mmta.{0,3}3\.500 kg\)\s*29,25\s*€/] },
  galicia: { total:[43.76,52.30], checks:[/tarifas vigentes/, /turismos particulares\s*gasolina \(sin catalizador\)\s*38,50\s*€\s*gasolina \(catalizados\)\s*43,76\s*€\s*diesel \(matriculado despues de 1980\)\s*52,30\s*€/, /trafico \(4,18€\) y el iva \(21%\)/] },
  'illes-balears-mallorca': { total:[21.19,35.10], checks:[/2020/, /17,01/, /13,91/, /turismes|turismos/, /gasos|gases/] },
  'illes-balears-eivissa': { total:[32.18,32.18], checks:[/2026/, /consell insular d.eivissa/, /vehicles 2.{0,12}categoria: inspeccio periodica de turismes, quadricicles i vehicles de mma fins a 3500 kg\s*28/] },
  melilla: { total:[45.00,45.00], checks:[/para el ano 2027/, /turismos \(clasificaciones 6 y 10 del reglamento general de vehiculos\)\s*30,49\s*1,22\s*4,18\s*35,89/, /control de emisiones gaseosas\s*8,76\s*0,35\s*9,11/, /prueba de diagnosis via obd\s*5,48\s*0,22\s*5,70/] },
  'pais-vasco': { total:[62.18,64.75], checks:[/para el ano 2027/, /m1\s*50,06\s*60,57\s*47,93\s*58,00\s*46,02\s*55,68/, /iva \(21\s*%\)/] },
  'tasa-dgt': { checks:[/4\.6\s+anotacion del resultado de la itv\s+anotacion del resultado de la inspeccion tecnica de vehiculos.{0,260}4,18\s*€/] },
  'tasa-clm': { checks:[/2026/, /inspecci[oó]n.{0,160}veh[ií]culos.{0,250}1,04/] },
}

export function textoTarifas(raw) {
  return String(raw).replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<\/?[a-z][^>]*>|<![^>]*>/gi,' ')
    // Una sola pasada: una entidad que produce «&» nunca vuelve a decodificarse.
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(nbsp|euro|amp|lt|gt|quot|apos|[aeiou]acute|ntilde));/gi, (entity, decimal, hex, named) => {
      if (named) return {nbsp:' ',euro:'€',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",aacute:'á',eacute:'é',iacute:'í',oacute:'ó',uacute:'ú',ntilde:'ñ'}[named.toLowerCase()]
      const value = decimal ? Number(decimal) : parseInt(hex,16)
      return Number.isInteger(value) && value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff) ? String.fromCodePoint(value) : '\ufffd'
    })
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim()
}

export function compruebaTextoTarifa(id, raw, ahora = new Date()) {
  const spec = COMPROBACIONES_TARIFAS[id]
  if (!spec || ahora.toISOString().slice(0,10) > '2027-12-31') return false
  const text = textoTarifas(raw)
  return spec.checks.every(r => r.test(text))
}

class ErrorFuenteTarifa extends Error {
  constructor(codigo, retryAfterMs = null) {
    super(codigo)
    this.codigo = codigo
    this.retryAfterMs = retryAfterMs
  }
}

const ERRORES_TEMPORALES = new Set(['EAI_AGAIN','ECONNRESET','ECONNREFUSED','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET'])
const ERRORES_TLS = new Set(['CERT_HAS_EXPIRED','CERT_NOT_YET_VALID','DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','ERR_TLS_CERT_ALTNAME_INVALID','ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR','EPROTO'])
function diagnosticoError(error) {
  if (error instanceof ErrorFuenteTarifa) return {codigo:error.codigo,retryAfterMs:error.retryAfterMs}
  // Sólo códigos conocidos: nunca mensajes, cuerpos HTTP ni URLs recibidos en errores.
  for (let cause=error,depth=0;cause && depth<4;cause=cause.cause,depth++) {
    if (cause.name==='TimeoutError') return {codigo:'TIMEOUT'}
    if (ERRORES_TEMPORALES.has(cause.code) || ERRORES_TLS.has(cause.code) || cause.code==='ENOTFOUND') return {codigo:cause.code}
  }
  return {codigo:'NETWORK_ERROR'}
}

function retryAfter(response) {
  const value=response.headers.get('retry-after')
  if (!value) return null
  const ms=/^\d+$/.test(value.trim()) ? Number(value.trim())*1000 : Date.parse(value)-Date.now()
  return Number.isFinite(ms) && ms>=0 ? ms : null
}

export async function descargaTextoTarifa(url, pages, fetcher = fetch) {
  const response = await fetcher(url, {signal:AbortSignal.timeout(30000),headers:{'User-Agent':'EspanaUtil/1.0 (comprobacion de fuentes publicas)'}})
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{})
    throw new ErrorFuenteTarifa('HTTP_'+response.status,retryAfter(response))
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  return textoDocumentoTarifa(bytes,pages)
}

async function textoDocumentoTarifa(bytes,pages) {
  if (bytes.length < 300 || bytes.length > 15000000) throw new ErrorFuenteTarifa('DOCUMENT_SIZE')
  if (bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70) {
    const {PDFParse} = await import('pdf-parse')
    const parser = new PDFParse({data:bytes,isEvalSupported:false})
    try { return (await parser.getText(pages ? {partial:pages} : {})).text }
    catch { throw new ErrorFuenteTarifa('PDF_READ_ERROR') }
    finally { await parser.destroy() }
  }
  return new TextDecoder().decode(bytes)
}

export async function compruebaFuenteTarifa(fuente, ahora = new Date(), descargar = descargaTextoTarifa, opciones = {}) {
  const base = {id:fuente.id,url:fuente.url,checkedAt:ahora.toISOString()}
  const esperar = opciones.esperar || (ms=>new Promise(resolve=>setTimeout(resolve,ms)))
  const limite = Date.now()+95000
  for (let intentos=1;intentos<=3;intentos++) {
    try {
      const text = await descargar(fuente.url,COMPROBACIONES_TARIFAS[fuente.id]?.pages)
      if (!compruebaTextoTarifa(fuente.id,text,ahora)) return {...base,intentos,estado:'cambiada',error:'El contenido o la vigencia requieren una nueva revisión.'}
      return {...base,intentos,via:'directa',estado:'verificada'}
    } catch (error) {
      const {codigo,retryAfterMs}=diagnosticoError(error)
      const temporal = codigo==='TIMEOUT' || ERRORES_TEMPORALES.has(codigo) || /^HTTP_5\d\d$/.test(codigo) || codigo==='HTTP_429' && retryAfterMs!==null
      const esperaMs = retryAfterMs ?? intentos*1000
      // 429 sólo con Retry-After válido, respetado completo y dentro del presupuesto.
      // 403, TLS y contenidos inválidos permanecen pendientes sin insistir.
      if (intentos<3 && temporal && esperaMs<=5000 && Date.now()+esperaMs+30000<=limite) {
        await esperar(esperaMs)
        continue
      }
      if (opciones.respaldo!==null && ITV_PUBLIC_SOURCES[fuente.id]===fuente.url && permiteRespaldoItv(error)) {
        try {
          const bytes=await (opciones.respaldo || descargarRespaldoItv)(fuente.id,fuente.url)
          const text=await textoDocumentoTarifa(bytes,COMPROBACIONES_TARIFAS[fuente.id]?.pages)
          if (!compruebaTextoTarifa(fuente.id,text,ahora)) return {...base,intentos,via:'respaldo',codigoDirecto:codigo,estado:'cambiada',error:'El contenido o la vigencia requieren una nueva revisión.'}
          return {...base,intentos,via:'respaldo',codigoDirecto:codigo,estado:'verificada'}
        } catch (errorRespaldo) { return {...base,intentos,codigo,codigoRespaldo:codigoRespaldoItv(errorRespaldo),estado:'no_disponible',error:'No se pudo consultar el documento oficial por ninguna de las dos conexiones.'} }
      }
      return {...base,intentos,codigo,estado:'no_disponible',error:'No se pudo consultar el documento oficial.'}
    }
  }
}
