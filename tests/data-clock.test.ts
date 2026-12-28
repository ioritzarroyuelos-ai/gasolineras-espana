import {beforeAll,describe,expect,it,vi} from 'vitest'
// @ts-expect-error Estos tests Node no añaden tipos globales Node al Worker.
import {generateKeyPairSync,verify} from 'node:crypto'
// @ts-expect-error El tsconfig de la aplicación define tipos del Worker.
import {readFileSync} from 'node:fs'
// @ts-expect-error El tsconfig de la aplicación define tipos del Worker.
import {createRequire} from 'node:module'
// @ts-expect-error Worker JavaScript sin dependencias de Node.
import worker,{appJwt,sendClockPulse,fuelSnapshot,fuelHistory} from '../workers/data-clock.mjs'
// @ts-expect-error Protocolo compartido Node/Workers.
import {DATA_REPOSITORY,DATA_REPOSITORY_ID,DATA_APP_BOT_ID,DATA_APP_SLUG,DATA_CLOCK_EVENT,clockPayload,validaPulso} from '../scripts/lib/data-clock-protocol.mjs'
// @ts-expect-error Cliente compartido Node/Workers.
import {githubDataRequest} from '../scripts/lib/github-data-api.mjs'
// @ts-expect-error Preparación exclusiva del despliegue Node.
import {secretosReloj,deployDataClock,clockExists} from '../scripts/deploy-data-clock.mjs'
const now=Date.parse('2026-11-20T17:17:00Z'),client='Iv1TestClient',sha='a'.repeat(40)
let pkcs1:string,pkcs8:string,publicKey:string
beforeAll(()=>{const pair=generateKeyPairSync('rsa',{modulusLength:2048});pkcs1=pair.privateKey.export({format:'pem',type:'pkcs1'}).toString();pkcs8=pair.privateKey.export({format:'pem',type:'pkcs8'}).toString();publicKey=pair.publicKey.export({format:'pem',type:'spki'}).toString()})
const state=()=>{let stored:string|null=null;return {get:vi.fn(async()=>stored),put:vi.fn(async(_key:string,value:string)=>{stored=value})}}
const env=()=>({DATA_APP_CLIENT_ID:client,DATA_APP_PRIVATE_KEY:pkcs8,CLOCK_STATE:state()})
const event=()=>({action:DATA_CLOCK_EVENT,repository:{id:DATA_REPOSITORY_ID,full_name:DATA_REPOSITORY,default_branch:'main'},sender:{id:DATA_APP_BOT_ID,login:DATA_APP_SLUG+'[bot]',type:'Bot'},client_payload:clockPayload(client,now)})

describe('pulso autenticado y limitado al repositorio',()=>{
  it('firma RS256 comprobable, con desfase60s y vencimiento menor10min',async()=>{
    const jwt=await appJwt(client,pkcs8,now),[head,payload,sig]=jwt.split('.')
    const decode=(text:string)=>atob(text.replaceAll('-','+').replaceAll('_','/'))
    expect(JSON.parse(decode(head))).toEqual({alg:'RS256',typ:'JWT'})
    expect(JSON.parse(decode(payload))).toEqual({iat:now/1000-60,exp:now/1000+540,iss:client})
    expect(verify('RSA-SHA256',new TextEncoder().encode(head+'.'+payload),publicKey,Uint8Array.from(decode(sig),c=>c.charCodeAt(0)))).toBe(true)
  })
  it.each(['pkcs1','pkcs8'])('normaliza %s en memoria sin modificar identidad',async format=>{
    const result=secretosReloj({...env(),DATA_APP_PRIVATE_KEY:format==='pkcs1'?pkcs1:pkcs8})
    expect(result.DATA_APP_PRIVATE_KEY).toBe(pkcs8)
    await expect(appJwt(client,result.DATA_APP_PRIVATE_KEY,now)).resolves.toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/)
  })
  it('rechaza clave noRSA y claveRSA insuficiente',()=>{
    const weak=generateKeyPairSync('rsa',{modulusLength:1024}).privateKey.export({format:'pem',type:'pkcs1'}).toString()
    const ec=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'pem',type:'pkcs8'}).toString()
    for(const key of [weak,ec,'invalid'])expect(()=>secretosReloj({...env(),DATA_APP_PRIVATE_KEY:key})).toThrow(/RSA/)
  })
  it('admite la identidad y el identificador horario correctos',()=>expect(validaPulso(event(),client,now)).toEqual({current:true,slot:'2026-11-20T17:15:00.000Z'}))
  it.each(['sender','repo','client','extra','slot'])('rechaza manipulación de %s',kind=>{
    const e=event()
    if(kind==='sender')e.sender.id++
    if(kind==='repo')e.repository.full_name='otro/repo'
    if(kind==='client')e.client_payload.appClientId='IvOther'
    if(kind==='extra')e.client_payload.workflow='malicioso.yml'
    if(kind==='slot')e.client_payload.slot='2026-11-20T17:16:00.000Z'
    expect(()=>validaPulso(e,client,now)).toThrow()
  })
  it('descarta pulsos antiguos y rechaza pulsos futuros',()=>{
    expect(validaPulso(event(),client,now+3*3600000).current).toBe(false)
    expect(()=>validaPulso(event(),client,now-3600000)).toThrow(/futura/)
  })
  it.each(['correcto','otra-app','otra-instalacion','otro-repositorio','fallo-dispatch','cuota-dispatch'])('conserva aislamiento y revoca token cuando la cuota lo permite: %s',async mode=>{
    const calls:{path:string;options:any}[]=[]
    const request=async(path:string,options:any)=>{
      calls.push({path,options})
      if(path==='/app')return {id:123,slug:mode==='otra-app'?'other':DATA_APP_SLUG,client_id:client}
      if(path.endsWith('/installation'))return {id:456,app_id:mode==='otra-instalacion'?999:123,account:{login:DATA_REPOSITORY.split('/')[0]}}
      if(path.endsWith('/access_tokens'))return {token:'test-installation',permissions:{contents:'write',metadata:'read'}}
      if(path.startsWith('/installation/repositories'))return {total_count:mode==='otro-repositorio'?2:1,repositories:[{id:DATA_REPOSITORY_ID,full_name:DATA_REPOSITORY}]}
      if(path.endsWith('/dispatches')){if(mode==='fallo-dispatch')throw Error('rejected');if(mode==='cuota-dispatch')throw Object.assign(Error('rate'),{code:'GITHUB_RETRY_LATER',retryAt:now+7200000});return null}
      if(path==='/installation/token')return null
      throw Error('Unexpected request')
    }
    if(mode==='correcto')await expect(sendClockPulse(env(),{request,now:()=>now})).resolves.toMatchObject({repository:DATA_REPOSITORY})
    else await expect(sendClockPulse(env(),{request,now:()=>now})).rejects.toThrow()
    const issue=calls.find(c=>c.path.endsWith('/access_tokens'))
    if(issue){expect(issue.options.body).toEqual({repository_ids:[DATA_REPOSITORY_ID],permissions:{contents:'write'}});expect(calls.at(-1)?.path).toBe(mode==='cuota-dispatch'?'/repos/'+DATA_REPOSITORY+'/dispatches':'/installation/token')}
    const dispatch=calls.find(c=>c.path.endsWith('/dispatches'))
    if(['correcto','fallo-dispatch','cuota-dispatch'].includes(mode)){expect(dispatch?.path).toBe('/repos/'+DATA_REPOSITORY+'/dispatches');expect(dispatch?.options.body).toEqual({event_type:DATA_CLOCK_EVENT,client_payload:clockPayload(client,now)})}
    else expect(dispatch).toBeUndefined()
  })
  it('HTTP sólo ofrece health y la captura de carburantes, sin disparador',async()=>{
    expect((await worker.fetch(new Request('https://test/health'))).status).toBe(200)
    expect((await worker.fetch(new Request('https://test/health',{method:'POST'}))).status).toBe(404)
    expect((await worker.fetch(new Request('https://test/trigger'))).status).toBe(404)
    expect((await worker.fetch(new Request('https://test/fuel-snapshot',{method:'POST'}))).status).toBe(405)
    expect((await worker.fetch(new Request('https://test/fuel-history/'+new Date().toISOString().slice(0,10),{method:'POST'}))).status).toBe(405)
    expect((await worker.fetch(new Request('https://test/fuel-history/'))).status).toBe(404)
  })
  it('reenvía la captura oficial sin tocarla y cae al segundo origen si el primero falla',async()=>{
    const calls:string[]=[]
    const fetcher=async(url:string)=>{
      calls.push(url)
      if(url.includes('energia.'))return new Response('no',{status:503})
      return new Response('{"Fecha":"12/12/2026 15:06:00"}',{status:200,headers:{'Content-Type':'application/json'}})
    }
    const response=await fuelSnapshot(new Request('https://test/fuel-snapshot?url=https://otro.example'),{fetch:fetcher,cache:null})
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('{"Fecha":"12/12/2026 15:06:00"}')
    expect(response.headers.get('cache-control')).toContain('max-age=1800')
    expect(calls).toEqual([
      'https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/EstacionesTerrestres/',
      'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/',
    ])
  })
  it('sirve la copia en caché sin llamar al Ministerio y da502 limpio si ambos orígenes fallan',async()=>{
    const cached=new Response('{"cache":true}',{status:200})
    const cache={match:vi.fn(async()=>cached),put:vi.fn(async()=>{})}
    const fetcher=vi.fn(async()=>{throw Error('timeout')})
    expect(await (await fuelSnapshot(new Request('https://test/fuel-snapshot'),{fetch:fetcher,cache})).text()).toBe('{"cache":true}')
    expect(fetcher).not.toHaveBeenCalled()
    const empty={match:vi.fn(async()=>null),put:vi.fn(async()=>{})}
    const failed=await fuelSnapshot(new Request('https://test/fuel-snapshot'),{fetch:fetcher,cache:empty})
    expect(failed.status).toBe(502)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(empty.put).not.toHaveBeenCalled()
  })
  it('reenvía el archivo oficial de un día reciente y lo guarda aparte de la captura actual',async()=>{
    const calls:string[]=[],guardado:string[]=[]
    const fetcher=async(url:string)=>{calls.push(url);if(url.includes('energia.'))throw Error('timeout');return new Response('{"Fecha":"10/12/2026 0:00:00"}')}
    const cache={match:vi.fn(async()=>null),put:vi.fn(async(key:Request)=>{guardado.push(new URL(key.url).pathname)})}
    const response=await fuelHistory(new Request('https://test/fuel-history/2026-12-10?url=https://otro.example'),{fetch:fetcher,cache,now:()=>Date.parse('2026-12-28T17:00:00Z')})
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('{"Fecha":"10/12/2026 0:00:00"}')
    expect(calls).toEqual([
      'https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/EstacionesTerrestresHist/10-12-2026',
      'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/10-12-2026',
    ])
    expect(guardado).toEqual(['/fuel-history/2026-12-10'])
  })
  it.each([[206,'application/json'],[200,'text/html; charset=utf-8'],[503,'application/json']])('no entrega ni guarda del archivo una respuesta %s %s, y prueba el otro origen',async(status,type)=>{
    const now=()=>Date.parse('2026-12-28T17:00:00Z'),cache={match:vi.fn(async()=>null),put:vi.fn(async()=>{})}
    const mala=()=>new Response('malo',{status,headers:{'Content-Type':type}})
    const fetcher=vi.fn(async(url:string)=>url.includes('energia.')?mala():new Response('{"bien":1}',{headers:{'Content-Type':'application/json; charset=utf-8'}}))
    expect(await (await fuelHistory(new Request('https://test/fuel-history/2026-12-10'),{fetch:fetcher,cache,now})).text()).toBe('{"bien":1}')
    expect(cache.put).toHaveBeenCalledTimes(1)
    cache.put.mockClear()
    expect((await fuelHistory(new Request('https://test/fuel-history/2026-12-10'),{fetch:async()=>mala(),cache,now})).status).toBe(502)
    expect(cache.put).not.toHaveBeenCalled()
  })
  it.each(['2026-12-29','2026-11-17','2026-02-30','2026-13-01','10-12-2026','2026-12-10/','2026-12-10/../x','..%2Fx',''])('no pide al Ministerio un día fuera de plazo o mal escrito: %s',async day=>{
    const fetcher=vi.fn()
    expect((await fuelHistory(new Request('https://test/fuel-history/'+day),{fetch:fetcher,cache:null,now:()=>Date.parse('2026-12-28T17:00:00Z')})).status).toBe(404)
    expect(fetcher).not.toHaveBeenCalled()
  })
  it.each(['2026-12-28','2026-11-18'])('atiende los dos extremos del plazo: %s',async day=>{
    const fetcher=vi.fn(async()=>new Response('{}'))
    expect((await fuelHistory(new Request('https://test/fuel-history/'+day),{fetch:fetcher,cache:null,now:()=>Date.parse('2026-12-28T17:00:00Z')})).status).toBe(200)
  })
  it('persiste7200s de espera entre invocaciones sin guardar identidad ni clave',async()=>{
    const settings=env(),request=vi.fn(async()=>{throw Object.assign(Error('rate'),{code:'GITHUB_RETRY_LATER',retryAt:now+7200000})})
    await expect(sendClockPulse(settings,{request,now:()=>now})).rejects.toMatchObject({code:'GITHUB_RETRY_LATER'})
    expect(settings.CLOCK_STATE.put).toHaveBeenCalledWith('notBefore',String(now+7200000),{expirationTtl:7260})
    await expect(sendClockPulse(settings,{request,now:()=>now+15*60000})).resolves.toEqual({skipped:true,notBefore:new Date(now+7200000).toISOString()})
    expect(request).toHaveBeenCalledTimes(1)
    const resumed=vi.fn(async()=>({slug:'other'}))
    await expect(sendClockPulse(settings,{request:resumed,now:()=>now+7200000})).rejects.toThrow(/App/)
    expect(resumed).toHaveBeenCalledTimes(1)
  })
  it.each(['error','corrupto'])('no consultaGitHub cuando KV está%s',async mode=>{
    const settings=env(),request=vi.fn()
    if(mode==='error')settings.CLOCK_STATE.get.mockRejectedValue(Error('KV unavailable'))
    else settings.CLOCK_STATE.get.mockResolvedValue('not-a-date')
    await expect(sendClockPulse(settings,{request,now:()=>now})).rejects.toThrow()
    expect(request).not.toHaveBeenCalled()
  })
  it('un fallo al guardar la espera interrumpe el pulso sin más consultas',async()=>{
    const settings=env(),request=vi.fn(async()=>{throw Object.assign(Error('rate'),{code:'GITHUB_RETRY_LATER',retryAt:now+7200000})})
    settings.CLOCK_STATE.put.mockRejectedValue(Error('KV unavailable'))
    await expect(sendClockPulse(settings,{request,now:()=>now})).rejects.toThrow(/KV/)
    expect(request).toHaveBeenCalledTimes(1)
  })
})

describe('límites de API y reintentos',()=>{
  it('envía la petición con el modo compatible con Workers y lee la respuesta',async()=>{
    const fetcher=vi.fn(async(_url:string,init:RequestInit)=>{
      if(init.redirect==='error')throw new TypeError('Unsupported redirect mode: error')
      return Response.json({id:123})
    })
    await expect(githubDataRequest('/app',{token:'test'},{fetch:fetcher})).resolves.toEqual({id:123})
    expect(fetcher).toHaveBeenCalledWith('https://api.github.com/app',expect.objectContaining({redirect:'manual'}))
  })
  it.each([301,302,303,307,308])('rechaza HTTP%s sin seguir el destino ni reenviar credenciales',async status=>{
    const sleep=vi.fn(),response=new Response('redirect',{status,headers:{Location:'https://otro.example/token','Retry-After':'1'}})
    const fetcher=vi.fn().mockResolvedValue(response)
    await expect(githubDataRequest('/app',{token:'test'},{fetch:fetcher,sleep})).rejects.toMatchObject({code:'GITHUB_REDIRECT_REJECTED',status})
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher).toHaveBeenCalledWith('https://api.github.com/app',expect.objectContaining({redirect:'manual'}))
    expect(sleep).not.toHaveBeenCalled()
    expect(response.bodyUsed).toBe(true)
  })
  it('espera todo Retry-After y conserva el destino',async()=>{
    const sleep=vi.fn(async()=>{}),fetcher=vi.fn().mockResolvedValueOnce(new Response('{}',{status:429,headers:{'Retry-After':'7'}})).mockResolvedValueOnce(new Response('{}',{status:200}))
    await githubDataRequest('/test',{token:'test'},{fetch:fetcher,sleep,now:()=>now})
    expect(sleep).toHaveBeenCalledWith(7000);expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('aplaza una espera larga sin recortarla ni insistir',async()=>{
    const sleep=vi.fn(),fetcher=vi.fn().mockResolvedValue(new Response('{}',{status:429,headers:{'Retry-After':'120'}}))
    await expect(githubDataRequest('/test',{token:'test'},{fetch:fetcher,sleep,now:()=>now})).rejects.toMatchObject({code:'GITHUB_RETRY_LATER',retryAt:now+120000})
    expect(sleep).not.toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('no duplica POST cuando el servidor no confirma su resultado',async()=>{
    for(const fail of ['network','500']){
      const fetcher=vi.fn(fail==='network'?async()=>{throw Error('timeout')}:async()=>new Response('{}',{status:500}))
      await expect(githubDataRequest('/dispatches',{token:'test',method:'POST',body:{}},{fetch:fetcher})).rejects.toThrow()
      expect(fetcher).toHaveBeenCalledTimes(1)
    }
  })
})

describe('publicación protegida del reloj',()=>{
  const runId='47888663749'
  const workflowId=262866815
  const fixture={
    id:Number(runId),workflow_id:workflowId,repository:{full_name:DATA_REPOSITORY},
    head_repository:{full_name:DATA_REPOSITORY},head_sha:sha,head_branch:'main',
    event:'push',status:'completed',conclusion:'success',
  }
  const responder=(path:string,cambio:Partial<typeof fixture>={})=>{
    if(path.endsWith('/actions/workflows/ci.yml')) return {id:workflowId,path:'.github/workflows/ci.yml'}
    if(path.endsWith('/actions/runs/'+runId)) return {...fixture,...cambio}
    throw Error('Se esperaba el run exacto, no una lista: '+path)
  }
  it.each([
    {workflow_id:1},{id:1},{head_sha:'b'.repeat(40)},{head_branch:'preview'},{event:'pull_request'},
    {conclusion:'failure'},{status:'in_progress'},{head_repository:{full_name:'otro/fork'}},
  ])('no toca Cloudflare si el run no cumple los controles: %o',async cambio=>{
    const run=vi.fn()
    const exists=vi.fn()
    const request=async(path:string)=>path.includes('/commits/')?{sha}:responder(path,cambio)
    await expect(deployDataClock({...env(),DATA_CLOCK_ENABLED:'true',GITHUB_REPOSITORY:DATA_REPOSITORY,VALIDATED_SHA:sha,VALIDATED_CI_RUN_ID:runId,GH_TOKEN:'test'},{request,run,exists})).rejects.toThrow(/Falta CI verde/)
    expect(exists).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })
  it('sólo transporta la clave por stdin entre instalación sincron y activación',async()=>{
    const calls:any[]=[]
    const request=async(path:string)=>path.includes('/commits/')?{sha}:responder(path)
    const run=(executable:string,args:string[],options:any)=>{
      calls.push({executable,args,options})
      if(calls.length===1){const config=readFileSync(args.at(-1),'utf8');expect(config).not.toContain('PRIVATE KEY');expect(JSON.parse(config).triggers.crons).toEqual([])}
      return {status:0}
    }
    await deployDataClock({...env(),DATA_APP_PRIVATE_KEY:pkcs1,DATA_CLOCK_ENABLED:'true',GITHUB_REPOSITORY:DATA_REPOSITORY,VALIDATED_SHA:sha,VALIDATED_CI_RUN_ID:runId,GH_TOKEN:'test'},{request,run,exists:async()=>false})
    expect(calls.map(c=>c.args[1])).toEqual(['deploy','secret','deploy'])
    for(const c of calls){expect(c.args.join(' ')).not.toContain('PRIVATE KEY');expect(c.options.env.DATA_APP_PRIVATE_KEY).toBeUndefined();expect(c.options.env.GH_TOKEN).toBeUndefined();expect(c.options.env.WRANGLER_WRITE_LOGS).toBe('false')}
    expect(calls[0].options.input).toBeUndefined();expect(calls[2].options.input).toBeUndefined()
    expect(JSON.parse(calls[1].options.input)).toEqual({DATA_APP_CLIENT_ID:client,DATA_APP_PRIVATE_KEY:pkcs8})
  })
  it('no tocaCloudflare si no coincideCI o main',async()=>{
    const run=vi.fn()
    await expect(deployDataClock({...env(),DATA_CLOCK_ENABLED:'true',GITHUB_REPOSITORY:DATA_REPOSITORY,VALIDATED_SHA:sha,VALIDATED_CI_RUN_ID:runId,GH_TOKEN:'test'},{request:async()=>({sha:'b'.repeat(40)}),run})).rejects.toThrow(/Main/)
    expect(run).not.toHaveBeenCalled()
  })
  it('no activa cron si main avanza después de preparar secretos',async()=>{
    let mainReads=0
    const request=async(path:string)=>path.includes('/commits/')?{sha:++mainReads===1?sha:'b'.repeat(40)}:responder(path)
    const run=vi.fn(()=>({status:0}))
    await expect(deployDataClock({...env(),DATA_CLOCK_ENABLED:'true',GITHUB_REPOSITORY:DATA_REPOSITORY,VALIDATED_SHA:sha,VALIDATED_CI_RUN_ID:runId,GH_TOKEN:'test'},{request,run,exists:async()=>false})).rejects.toThrow(/Main/)
    expect(run).toHaveBeenCalledTimes(2)
  })
  it('conserva el cron existente si main avanza durante la actualización',async()=>{
    let mainReads=0
    const request=async(path:string)=>path.includes('/commits/')?{sha:++mainReads===1?sha:'b'.repeat(40)}:responder(path)
    const run=vi.fn(()=>({status:0}))
    await expect(deployDataClock({...env(),DATA_CLOCK_ENABLED:'true',GITHUB_REPOSITORY:DATA_REPOSITORY,VALIDATED_SHA:sha,VALIDATED_CI_RUN_ID:runId,GH_TOKEN:'test'},{request,run,exists:async()=>true})).rejects.toThrow(/Main/)
    expect(run).toHaveBeenCalledTimes(1)
    expect((run.mock.calls[0] as any)[1].slice(1,3)).toEqual(['secret','bulk'])
  })
  it('distingue ausencia deWorker de un fallo de acceso sin consultar secretos',async()=>{
    const settings={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'test'}
    for(const present of [false,true])await expect(clockExists(settings,async()=>Response.json({success:true,result:present?[{id:'espana-util-data-clock'}]:[]}))).resolves.toBe(present)
    await expect(clockExists(settings,async()=>new Response('{}',{status:403}))).rejects.toThrow(/403/)
    await expect(clockExists(settings,async()=>Response.json({success:false,result:null}))).rejects.toThrow(/Inventario/)
  })
  it('deja un solo calendario, conserva manuales y el vigilante26h',()=>{
    const yaml=createRequire(import.meta.url)('js-yaml')
    for(const name of ['prices','chargers','guardias','tiempo','itv','politica','deportes','servicios','transporte','servicios-publicos','aparcamientos']){
      const config=yaml.load(readFileSync('.github/workflows/fetch-'+name+'.yml','utf8'))
      expect(Object.hasOwn(config.on,'workflow_dispatch')).toBe(true)
      expect(config.on.schedule).toEqual(name==='prices'?[{cron:'30 */12 * * *'}]:undefined)
    }
    const coordinator=yaml.load(readFileSync('.github/workflows/data-recovery.yml','utf8'))
    expect(coordinator.on.repository_dispatch.types).toEqual([DATA_CLOCK_EVENT])
    expect(coordinator.jobs.recover.permissions).toEqual({contents:'read',actions:'write'})
    expect(coordinator.jobs.recover.steps[0].with.ref).toBe('${{ github.sha }}')
    expect(readFileSync('.github/workflows/fetch-prices.yml','utf8')).toContain('MAX=$(( 26 * 3600 ))')
    const config=JSON.parse(readFileSync('wrangler.data-clock.jsonc','utf8'))
    expect(config.workers_dev).toBe(true);expect(config.placement).toEqual({region:'aws:eu-south-2'});expect(config.preview_urls).toBe(false)
    expect(config.kv_namespaces).toEqual([{binding:'CLOCK_STATE',id:'8c2b4b797347450984def55bc0d1c2ac'}])
  })
})
