import { createPrivateKey } from 'node:crypto'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DATA_REPOSITORY } from './lib/data-clock-protocol.mjs'
import { githubDataRequest } from './lib/github-data-api.mjs'

// GitHub entrega normalmente PKCS1. La conversión permanece en memoria;
// el Worker sólo recibe PKCS8, compatible con Web Crypto.
export function secretosReloj(env) {
  if (!/^Iv[0-9A-Za-z_.-]+$/.test(env.DATA_APP_CLIENT_ID||'')) throw Error('Client ID del robot no válido')
  try {
    const key=createPrivateKey(env.DATA_APP_PRIVATE_KEY)
    if (key.asymmetricKeyType!=='rsa' || key.asymmetricKeyDetails?.modulusLength<2048) throw Error('RSA requerido')
    return {DATA_APP_CLIENT_ID:env.DATA_APP_CLIENT_ID,DATA_APP_PRIVATE_KEY:key.export({format:'pem',type:'pkcs8'}).toString()}
  } catch { throw Error('La clave del robot no es RSA válida de al menos2048bits') }
}

export async function clockExists(env,fetcher=fetch) {
  if (!/^[a-f0-9]{32}$/.test(env.CLOUDFLARE_ACCOUNT_ID||'') || !env.CLOUDFLARE_API_TOKEN) throw Error('Cuenta de despliegue no válida')
  let response
  try { response=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/workers/scripts',{headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN},redirect:'error',signal:AbortSignal.timeout(15000)}) }
  catch { throw Error('No se puede comprobar el reloj existente') }
  if (!response.ok) throw Error('No se puede comprobar el reloj existente (HTTP '+response.status+')')
  const data=await response.json()
  if (data.success!==true || !Array.isArray(data.result) || data.result.some(w=>typeof w.id!=='string')) throw Error('Inventario de Workers no válido')
  return data.result.some(w=>w.id==='espana-util-data-clock')
}

// Verifica el run que produjo el artefacto seleccionado, no una búsqueda
// posterior sobre un listado que puede no devolver ese run.
export async function verificarCIExacto(env,api=githubDataRequest) {
  const sha=env.VALIDATED_SHA
  const runId=env.VALIDATED_CI_RUN_ID
  if (!/^[a-f0-9]{40}$/.test(sha||'') || !/^[1-9][0-9]{0,15}$/.test(runId||'')) throw Error('Identidad del CI no válida')
  const raiz='/repos/'+DATA_REPOSITORY+'/actions/'
  const opciones={token:env.GH_TOKEN}
  const [workflow,run]=await Promise.all([
    api(raiz+'workflows/ci.yml',opciones),
    api(raiz+'runs/'+runId,opciones),
  ])
  if (!workflow?.id || workflow.path!=='.github/workflows/ci.yml' ||
    String(run?.id)!==runId || run.workflow_id!==workflow.id ||
    run.repository?.full_name!==DATA_REPOSITORY || run.head_repository?.full_name!==DATA_REPOSITORY ||
    run.head_sha!==sha || run.head_branch!=='main' || run.status!=='completed' ||
    run.conclusion!=='success' || !['push','workflow_run','workflow_dispatch'].includes(run.event)) {
    throw Error('Falta CI verde del commit exacto (run '+runId+')')
  }
}

export async function deployDataClock(env=process.env,io={}) {
  if (env.DATA_CLOCK_ENABLED!=='true' || env.GITHUB_REPOSITORY!==DATA_REPOSITORY || !/^[a-f0-9]{40}$/.test(env.VALIDATED_SHA||'')) throw Error('Despliegue del reloj no autorizado por la configuración')
  const secrets=secretosReloj(env)
  const api=io.request||githubDataRequest
  const assertMain=async()=>{
    const current=await api('/repos/'+DATA_REPOSITORY+'/commits/main',{token:env.GH_TOKEN})
    if (current.sha!==env.VALIDATED_SHA) throw Error('Main avanzó: no se activa el reloj anterior')
  }
  await assertMain()
  await verificarCIExacto(env,api)
  const root=resolve(import.meta.dirname,'..'), config=resolve(root,'wrangler.data-clock.jsonc')
  const raw=JSON.parse(readFileSync(config,'utf8'))
  if (raw.name!=='espana-util-data-clock' || raw.workers_dev!==false || raw.preview_urls!==false) throw Error('Destino del reloj no válido')
  const exists=await (io.exists||clockExists)(env)
  const temp=resolve(root,'.tmp','data-clock-bootstrap.jsonc')
  mkdirSync(resolve(root,'.tmp'),{recursive:true})
  const bootstrap={...raw,main:resolve(root,raw.main),triggers:{crons:[]}}
  delete bootstrap.secrets
  delete bootstrap.$schema
  const cli=resolve(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),'bin/wrangler.js')
  const run=io.run||spawnSync
  const childEnv={...env,CI:'true',WRANGLER_SEND_METRICS:'false',WRANGLER_LOG:'warn',WRANGLER_WRITE_LOGS:'false'}
  delete childEnv.DATA_APP_PRIVATE_KEY
  delete childEnv.DATA_APP_CLIENT_ID
  delete childEnv.GH_TOKEN
  const command=(args,input)=>{
    const result=run(process.execPath,[cli,...args],{cwd:root,env:childEnv,input,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:180000})
    if (result.status!==0) throw Error('No se completó Wrangler ('+args[0]+', salida '+result.status+')')
  }
  try {
    // Sólo la primera instalación necesita bootstrap sin horario. Una
    // actualización conserva el reloj anterior hasta publicar la nueva versión.
    if (!exists) { writeFileSync(temp,JSON.stringify(bootstrap)); command(['deploy','--config',temp]) }
    command(['secret','bulk','--config',exists?config:temp],JSON.stringify(secrets))
    await assertMain()
    command(['deploy','--config',config])
    console.log(JSON.stringify({event:'data-clock-deploy',worker:raw.name,revision:env.VALIDATED_SHA,cron:raw.triggers.crons[0]}))
  } finally { if (!exists) unlinkSync(temp) }
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) await deployDataClock()
