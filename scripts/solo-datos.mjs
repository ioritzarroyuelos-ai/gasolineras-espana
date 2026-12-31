#!/usr/bin/env node
// Dice si un cambio solo trae datos (public/data/). Un aviso de seguridad de una
// dependencia no lo trae ese cambio: ya está en main y la web publicada lo tiene
// igual. Por eso no debe parar la actualización de datos; el código sí se para.
// Ante cualquier duda, no es «solo datos».
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const SHA = /^[0-9a-f]{40}$/

/** @param {string[]} ficheros */
export const soloDatos = ficheros => ficheros.length > 0 && ficheros.every(f => f.startsWith('public/data/'))

/**
 * @param {{evento?: string, base?: string}} datos
 * @param {(...args: string[]) => string | null} git Devuelve la salida de git, o null si falla.
 */
export function cambioSoloDatos({ evento, base }, git) {
  let desde
  if (evento === 'pull_request') {
    // En un PR se comprueba su fusión con main: el primer padre es main.
    if ((git('rev-list', '--parents', '-n', '1', 'HEAD') ?? '').trim().split(' ').length !== 3) return false
    desde = 'HEAD^1'
  } else if (evento === 'push') {
    // Rama nueva (ceros), dato ausente, commit que no está o historial reescrito.
    if (!base || !SHA.test(base) || /^0+$/.test(base) || git('merge-base', '--is-ancestor', base, 'HEAD') === null) return false
    desde = base
  } else return false
  // Sin detección de renombrados: mover un fichero de código a public/data lo borra del código.
  const cambios = git('diff', '--name-only', '--no-renames', '-z', desde, 'HEAD')
  return cambios !== null && soloDatos(cambios.split('\0').filter(Boolean))
}

export const gitEn = (cwd, env = process.env) => (...args) => {
  try { return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }) }
  catch { return null }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`solo_datos=${cambioSoloDatos({ evento: process.env.EVENTO, base: process.env.BASE_SHA }, gitEn(process.cwd()))}\n`)
}
