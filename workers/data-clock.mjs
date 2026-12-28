import { DATA_REPOSITORY, DATA_REPOSITORY_ID, DATA_APP_SLUG, DATA_CLOCK_EVENT, clockPayload } from '../scripts/lib/data-clock-protocol.mjs'
import { githubDataRequest } from '../scripts/lib/github-data-api.mjs'

const b64url = value => btoa(typeof value==='string'?value:String.fromCharCode(...new Uint8Array(value))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
export async function appJwt(clientId, pkcs8, now = Date.now()) {
  if (!/^Iv[0-9A-Za-z_.-]+$/.test(clientId || '') || !/^-----BEGIN PRIVATE KEY-----\s+[A-Za-z0-9+/=\s]+-----END PRIVATE KEY-----\s*$/.test(pkcs8 || '')) throw Error('Credenciales del reloj no válidas')
  const der = Uint8Array.from(atob(pkcs8.replace(/-----[^-]+-----/g,'').replace(/\s/g,'')),c=>c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign'])
  const seconds = Math.floor(now/1000)
  const text = b64url(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+b64url(JSON.stringify({iat:seconds-60,exp:seconds+540,iss:clientId}))
  return text+'.'+b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(text)))
}

export async function sendClockPulse(env, io = {}) {
  const now = io.now?.() ?? Date.now(), request = io.request || githubDataRequest
  // Si KV no responde o su contenido es inválido, no se consulta GitHub.
  const saved=await env.CLOCK_STATE.get('notBefore',{cacheTtl:30})
  if (saved!==null && (!/^\d+$/.test(saved) || !Number.isSafeInteger(Number(saved)))) throw Error('Espera persistente no válida')
  if (saved!==null && Number(saved)>now) return {skipped:true,notBefore:new Date(Number(saved)).toISOString()}
  let token,limited=false
  const persistLimit=async error=>{
    if (error.code!=='GITHUB_RETRY_LATER') return
    limited=true
    if (!Number.isSafeInteger(error.retryAt) || error.retryAt<now) throw Error('GitHub no indicó una espera válida')
    await env.CLOCK_STATE.put('notBefore',String(error.retryAt),{expirationTtl:Math.max(60,Math.ceil((error.retryAt-now)/1000)+60)})
  }
  try {
    const jwt = await appJwt(env.DATA_APP_CLIENT_ID,env.DATA_APP_PRIVATE_KEY,now)
    const app = await request('/app',{token:jwt})
    if (app.slug!==DATA_APP_SLUG || app.client_id!==env.DATA_APP_CLIENT_ID || !Number.isSafeInteger(app.id)) throw Error('La clave no pertenece a la App autorizada')
    const install = await request('/repos/'+DATA_REPOSITORY+'/installation',{token:jwt})
    if (install.app_id!==app.id || install.account?.login!==DATA_REPOSITORY.split('/')[0] || !Number.isSafeInteger(install.id) || install.suspended_at) throw Error('Instalación del robot incorrecta')
    const issued = await request('/app/installations/'+install.id+'/access_tokens',{token:jwt,method:'POST',body:{repository_ids:[DATA_REPOSITORY_ID],permissions:{contents:'write'}}})
    token=issued.token
    if (typeof token!=='string' || !token || issued.permissions?.contents!=='write' || Object.entries(issued.permissions||{}).some(([k,v])=>k!=='contents' && k!=='metadata' && v!=='none')) throw Error('Permisos temporales inesperados')
    const accessible = await request('/installation/repositories?per_page=100',{token})
    if (accessible.total_count!==1 || accessible.repositories?.length!==1 || accessible.repositories[0].id!==DATA_REPOSITORY_ID || accessible.repositories[0].full_name!==DATA_REPOSITORY) throw Error('El token no está limitado al repositorio autorizado')
    const payload = clockPayload(env.DATA_APP_CLIENT_ID,now)
    await request('/repos/'+DATA_REPOSITORY+'/dispatches',{token,method:'POST',body:{event_type:DATA_CLOCK_EVENT,client_payload:payload}})
    return {slot:payload.slot,sentAt:payload.sentAt,repository:DATA_REPOSITORY}
  } catch(error) { await persistLimit(error); throw error }
  finally {
    // Revocar también es una petición: una cuota agotada espera a que el token
    // expire por sí solo (1h), sin saltarse Retry-After para intentar borrarlo.
    if (token && !limited) {
      try { await request('/installation/token',{token,method:'DELETE'}) }
      catch(error) { await persistLimit(error); throw error }
    }
  }
}

// El Ministerio no entrega la captura a las IP de los runners de GitHub
// (timeout/503 desde el 9 dic), pero sí a Cloudflare. Esta ruta la reenvía
// tal cual, sin parseo: el destino es fijo y la validación completa sigue
// haciéndola el robot en el runner.
const FUEL_BASES=[
  'https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/',
  'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/',
]
const DIA=86400000,HISTORICO_DIAS=40
async function reenvia(request,path,resource,io,{plazo=60000,sirve=response=>response.ok}={}) {
  if (request.method!=='GET') return new Response('Method not allowed',{status:405,headers:{Allow:'GET'}})
  const cache=io.cache??(typeof caches!=='undefined'?caches.default:null)
  const cacheKey=new Request(new URL(path,request.url))
  const cached=cache?await cache.match(cacheKey).catch(()=>null):null
  if (cached) return cached
  const fetcher=io.fetch||fetch
  for (const base of FUEL_BASES) {
    let response
    try { response=await fetcher(base+resource,{headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(plazo)}) }
    catch { continue }
    if (!sirve(response) || !response.body) { await response.body?.cancel().catch(()=>{}); continue }
    const passthrough=new Response(response.body,{status:200,headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=1800'}})
    if (cache) { const store=cache.put(cacheKey,passthrough.clone()).catch(()=>{}); io.waitUntil?.(store) }
    return passthrough
  }
  return Response.json({ok:false,error:'Ministerio no disponible'},{status:502,headers:{'Cache-Control':'no-store'}})
}
export const fuelSnapshot=(request,io={})=>reenvia(request,'/fuel-snapshot','EstacionesTerrestres/',io)

// Lo mismo con el archivo de un día. El robot solo recupera huecos del último
// mes, así que no se atiende nada más antiguo, ni futuro, ni otra forma de URL.
// Una respuesta parcial o una página de error no se entrega ni se guarda. Los dos
// intentos caben en los 100 s que espera historico-descarga.mjs.
const HISTORICO={plazo:45000,sirve:response=>response.status===200 && !/html|xml/i.test(response.headers.get('content-type')||'')}
export async function fuelHistory(request,io={}) {
  const day=/^\/fuel-history\/(\d{4}-\d{2}-\d{2})$/.exec(new URL(request.url).pathname)?.[1]
  const at=day?Date.parse(day+'T00:00:00Z'):NaN,today=Math.floor((io.now?.()??Date.now())/DIA)*DIA
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0,10)!==day || at>today || at<today-HISTORICO_DIAS*DIA) return new Response('Not found',{status:404})
  return reenvia(request,'/fuel-history/'+day,'EstacionesTerrestresHist/'+day.split('-').reverse().join('-'),io,HISTORICO)
}

export default {
  async scheduled(_controller,env) {
    try { const result=await sendClockPulse(env); console.log(JSON.stringify({event:'data-clock',result:result.skipped?'deferred':'delivered',...result})) }
    catch(error) { console.error(JSON.stringify({event:'data-clock',result:'failed',code:error.code||'CLOCK_ERROR',status:error.status||null})); throw Error('No se ha completado el pulso de actualización') }
  },
  fetch(request,env,ctx) {
    const {pathname}=new URL(request.url)
    if (request.method==='GET' && pathname==='/health') return Response.json({ok:true,service:'data-clock'},{headers:{'Cache-Control':'no-store'}})
    const io={waitUntil:promise=>ctx?.waitUntil(promise)}
    if (pathname==='/fuel-snapshot') return fuelSnapshot(request,io)
    if (pathname.startsWith('/fuel-history/')) return fuelHistory(request,io)
    return new Response('Not found',{status:404})
  },
}
