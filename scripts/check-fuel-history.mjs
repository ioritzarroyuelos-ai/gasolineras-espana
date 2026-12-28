#!/usr/bin/env node
// Diagnóstico de una captura oficial; jamás escribe el histórico publicado.
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fechaSnapshot,filasSnapshot} from './lib/historico-estatico.mjs'
import {HISTORICO_TIMEOUT_MS,urlsHistorico} from './lib/historico-descarga.mjs'
const day=process.env.HISTORY_CHECK_DAY || new Date(Date.now()-86400000).toISOString().slice(0,10)
// Recorre los mismos orígenes que el robot y anota qué pasó en cada uno. Vale
// el primero que entrega el archivo completo de ese día; si no lo da ninguno, falla.
async function mide(url) {
  const started=performance.now()
  const result={host:url.hostname,estado:'pendiente'}
  let phase='conexion'
  try {
    const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(HISTORICO_TIMEOUT_MS)})
    result.headerMs=Math.round(performance.now()-started)
    result.status=response.status
    if (!response.ok) { await response.body?.cancel(); throw Error('HTTP_'+response.status) }
    phase='cuerpo'
    const raw=await response.text()
    result.bodyMs=Math.round(performance.now()-started-result.headerMs)
    result.bytes=Buffer.byteLength(raw)
    phase='contenido'
    const snapshot=JSON.parse(raw)
    result.sourceDate=fechaSnapshot(snapshot)
    result.stations=snapshot.ListaEESSPrecio?.length || 0
    result.prices=filasSnapshot(snapshot).length
    if (result.sourceDate!==day || result.prices<20000) throw Error('CONTENIDO_INCOMPLETO')
    result.estado='verificada'
  } catch (error) {
    result.phase=phase
    result.code=error.name==='TimeoutError'?'TIMEOUT':/^HTTP_[1-5]\d\d$|^CONTENIDO_INCOMPLETO$/.test(error.message)?error.message:'DESCARGA_NO_DISPONIBLE'
    result.estado='fallida'
  }
  result.elapsedMs=Math.round(performance.now()-started)
  return result
}
const informe={checkedAt:new Date().toISOString(),day,timeoutMs:HISTORICO_TIMEOUT_MS,estado:'fallida',origenes:[]}
for (const url of urlsHistorico(day)) {
  const result=await mide(url)
  informe.origenes.push(result)
  if (result.estado==='verificada') { informe.estado='verificada'; break }
}
if (informe.estado!=='verificada') process.exitCode=1
const directory=resolve('.tmp/historico-verificacion')
mkdirSync(directory,{recursive:true})
writeFileSync(resolve(directory,'informe.json'),JSON.stringify(informe))
console.log(JSON.stringify(informe))
