#!/usr/bin/env node
// Escribe las opciones de «git log» con las que gitleaks elige qué revisar: solo
// los commits nuevos en un PR o un push, y el historial completo en lo demás.
// Ante cualquier duda, completo.
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const SHA = /^[0-9a-f]{40}$/
// Git no enseña por defecto lo que se añade al fusionar: sin esto, una clave
// escrita al resolver un conflicto no la vería nadie.
const FUSIONES = '--diff-merges=first-parent'
export const COMPLETO = `--full-history --all --diff-filter=tuxdb ${FUSIONES}`

/**
 * @param {{evento?: string, base?: string, cabeza?: string}} datos
 * @param {(...args: string[]) => boolean} git Ejecuta git y dice si terminó bien.
 */
export function opcionesSecretos({ evento, base, cabeza }, git) {
  if (evento !== 'pull_request' && evento !== 'push') return COMPLETO
  for (const sha of [base, cabeza]) {
    // Rama nueva (ceros), dato ausente o commit que ya no está.
    if (!sha || !SHA.test(sha) || /^0+$/.test(sha) || !git('cat-file', '-e', `${sha}^{commit}`)) return COMPLETO
  }
  // En un PR es normal que main haya avanzado; en un push, es historial reescrito.
  if (evento === 'push' && !git('merge-base', '--is-ancestor', base, cabeza)) return COMPLETO
  return `${FUSIONES} ${base}..${cabeza}`
}

export const gitEn = (cwd, env = process.env) => (...args) => {
  try { execFileSync('git', args, { cwd, env, stdio: 'ignore' }); return true }
  catch { return false }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(opcionesSecretos({ evento: process.env.EVENTO, base: process.env.BASE_SHA, cabeza: process.env.HEAD_SHA }, gitEn(process.cwd())))
}
