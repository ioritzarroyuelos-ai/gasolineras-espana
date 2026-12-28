#!/usr/bin/env node
// Diagnóstico de una captura oficial; jamás escribe el histórico publicado.
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {verificaArchivo} from './lib/historico-descarga.mjs'
const day=process.env.HISTORY_CHECK_DAY || new Date(Date.now()-86400000).toISOString().slice(0,10)
const informe=await verificaArchivo(day)
if (informe.estado!=='verificada') process.exitCode=1
const directory=resolve('.tmp/historico-verificacion')
mkdirSync(directory,{recursive:true})
writeFileSync(resolve(directory,'informe.json'),JSON.stringify(informe))
console.log(JSON.stringify(informe))
