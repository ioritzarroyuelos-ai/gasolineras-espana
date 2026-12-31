#!/usr/bin/env node
// Consulta una fuente de guardias con el código de este cambio. Si falla en un PR,
// la consulta también con la web actual (WEB_ACTUAL): solo se bloquea lo que el
// cambio estropea. Una fuente que ya fallaba queda como aviso.
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * @param {{cambio: boolean, actual?: boolean, repeticion?: boolean}} r `actual` falta si
 *   no hay web actual con la que comparar o la fuente es nueva.
 * @returns {'bien' | 'pasajero' | 'ya-fallaba' | 'falla' | 'estropeada'}
 */
export function veredicto({ cambio, actual, repeticion }) {
  if (cambio) return 'bien'
  if (actual === undefined) return 'falla'
  if (!actual) return 'ya-fallaba'
  return repeticion ? 'pasajero' : 'estropeada'
}

const MENSAJES = {
  pasajero: ['warning', 'La fuente falló una vez con este cambio y respondió al repetir: fallo pasajero.'],
  'ya-fallaba': ['warning', 'La fuente falla también con la web actual: este cambio no la estropea. Sigue pendiente de arreglo.'],
  falla: ['error', 'La fuente no responde con este cambio y no hay web actual con la que compararla.'],
  estropeada: ['error', 'La fuente funciona con la web actual y falla con este cambio.'],
}

/** @param {string} territorio @param {{cwd?: string, env?: Record<string, string | undefined>, ejecuta?: Function}} [opciones] */
export function verifica(territorio, { cwd = process.cwd(), env = process.env, ejecuta = consulta } = {}) {
  if (!/^[a-z][a-z-]*$/.test(territorio ?? '')) throw Error('Territorio no válido')
  const script = join('scripts', `fetch-guardias-${territorio}.mjs`)
  const salida = env.GUARDIAS_OUT_DIR
  const cambio = ejecuta(cwd, script, env)
  let actual, repeticion
  if (!cambio && env.WEB_ACTUAL) {
    const web = resolve(cwd, env.WEB_ACTUAL)
    if (existsSync(join(web, script))) {
      // La web actual usa su respaldo de producción y no escribe en el informe del cambio.
      const { GUARDIAS_RELAY_ORIGIN: _respaldo, ...sinRespaldo } = env
      actual = ejecuta(web, script, { ...sinRespaldo, GUARDIAS_OUT_DIR: salida ? `${salida}-web-actual` : join(web, '.tmp', 'guardias') })
      if (actual) repeticion = ejecuta(cwd, script, env)
    }
  }
  return { resultado: veredicto({ cambio, actual, repeticion }), cambio }
}

/**
 * Dice si la consulta terminó bien. Si no llegó a ejecutarse o la cortó una señal
 * no se sabe nada de la fuente: es un error de la comprobación, no un «ya fallaba».
 */
export function consulta(cwd, script, env, lanza = spawnSync) {
  const r = lanza(process.execPath, [script], { cwd, env, stdio: 'inherit' })
  if (r.error) throw Error(`No se pudo ejecutar ${script}: ${r.error.code ?? r.error.message}`)
  if (r.signal || typeof r.status !== 'number') throw Error(`${script} terminó de forma anómala (${r.signal ?? 'sin código de salida'})`)
  return r.status === 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { resultado, cambio } = verifica(process.argv[2])
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `fallo=${!cambio}\n`)
  const mensaje = MENSAJES[resultado]
  if (mensaje) console.log(`::${mensaje[0]}::${process.argv[2]}: ${mensaje[1]}`)
  process.exit(mensaje?.[0] === 'error' ? 1 : 0)
}
