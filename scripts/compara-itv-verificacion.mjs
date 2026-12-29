#!/usr/bin/env node
// Uso: node scripts/compara-itv-verificacion.mjs <raíz de la web actual> <informes del cambio>
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { comparaItv, definicionesItv } from './lib/itv-comparacion.mjs'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const [raizActual, informesCambio] = process.argv.slice(2).map(ruta => resolve(ruta))
if (!informesCambio) throw Error('Faltan las carpetas que se comparan')

// El mismo instante para las dos versiones: un vencimiento no puede parecer culpa del cambio.
const ahora = Date.now()
const lee = ruta => existsSync(ruta) ? JSON.parse(readFileSync(ruta, 'utf8')) : null
// Lo publicado hace más de tres días, o con fecha futura, no demuestra cómo está hoy un portal.
const reciente = fecha => typeof fecha === 'string' && ahora - Date.parse(fecha) <= 3 * 86400000 && Date.parse(fecha) - ahora <= 300000
async function define(carpeta, tarifas) {
  const modulo = ruta => import(pathToFileURL(resolve(carpeta, ruta)).href)
  const { COMPROBACIONES_TARIFAS } = await modulo('scripts/lib/itv-tarifas-check.mjs')
  return definicionesItv({ ...await modulo('src/lib/itv-tarifas.ts'), ...await modulo('src/lib/itv-tarifas-estado.ts') }, COMPROBACIONES_TARIFAS, tarifas, ahora)
}
const publicadas = lee(resolve(raizActual, 'public/data/itv-tarifas-estado.json')), citas = lee(resolve(raizActual, 'public/data/itv-fuentes/operadores.json'))
const actual = { tarifas: reciente(publicadas?.checkedAt) ? publicadas : null, citas: reciente(citas?.itvasa?.consultado) ? { perfiles: citas } : null }
const cambio = { tarifas: lee(resolve(informesCambio, 'itv-tarifas-estado.json')), citas: lee(resolve(informesCambio, 'itv-citas-verificacion.json')) }
if (!actual.tarifas || !actual.citas) console.log('::warning::No hay un informe publicado reciente: cualquier fuente que falle bloqueará este cambio.')
const { bloqueos, avisos } = comparaItv({ ...actual, definiciones: await define(raizActual, actual.tarifas) }, { ...cambio, definiciones: await define(raiz, cambio.tarifas) })
for (const aviso of avisos) console.log('::warning::' + aviso)
for (const bloqueo of bloqueos) console.log('::error::' + bloqueo)
console.log(bloqueos.length ? `Este cambio no se puede publicar: ${bloqueos.length} problema(s).` : `Este cambio no estropea ninguna fuente que hoy funcione. Avisos: ${avisos.length}.`)
if (bloqueos.length) process.exitCode = 1
