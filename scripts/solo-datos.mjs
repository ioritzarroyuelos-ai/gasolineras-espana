#!/usr/bin/env node
// Dice si un cambio solo trae datos (JSON de public/data/). Un aviso de seguridad
// de una dependencia no lo trae ese cambio: ya está en main y la web publicada lo
// tiene igual. Por eso no debe parar la actualización de datos; el código sí se para.
// Ante cualquier duda, no es «solo datos».
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const SHA = /^[0-9a-f]{40}$/
// JSON que no son datos: los leen los gestores de paquetes y OSV-Scanner (lockfiles
// de npm y .NET, su formato propio y los inventarios CycloneDX y SPDX).
const MANIFIESTOS = new Set(['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'packages.lock.json', 'deps.json', 'composer.json',
  'osv-scanner.json', 'osv-scanner-custom.json', 'bom.json', 'cdx.json', 'spdx.json'])
const SUFIJOS_MANIFIESTO = ['.spdx.json', '.cdx.json', '.deps.json', '.lock.json']
// Historial que se va descargando hasta encontrar la base de un push.
const PROFUNDIDADES = [50, 250, 1000]

/** @param {string} ruta */
export function esDato(ruta) {
  if (!ruta.startsWith('public/data/')) return false
  const nombre = ruta.slice(ruta.lastIndexOf('/') + 1).toLowerCase()
  return /\.(json|geojson)$/.test(nombre) && !MANIFIESTOS.has(nombre) && !nombre.includes('osv-scanner') && !SUFIJOS_MANIFIESTO.some(s => nombre.endsWith(s))
}

/**
 * Solo ficheros normales (o borrados): ni enlaces, ni ejecutables, ni submódulos.
 * @param {{ruta: string, modo: string}[]} cambios `modo` es el que deja el cambio; ceros si borra.
 */
export const soloDatos = cambios => cambios.length > 0 && cambios.every(c => esDato(c.ruta) && (c.modo === '100644' || c.modo === '000000'))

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
    // Rama nueva (ceros) o dato ausente.
    if (!base || !SHA.test(base) || /^0+$/.test(base)) return false
    // Un push con varios commits deja la base fuera de una descarga superficial.
    // Se descarga más historial, poco a poco y al final entero, hasta encontrarla.
    const falta = () => git('cat-file', '-e', `${base}^{commit}`) === null
    const cabeza = (git('rev-parse', 'HEAD') ?? '').trim()
    if (SHA.test(cabeza)) {
      for (const profundidad of PROFUNDIDADES) {
        if (!falta() || git('rev-parse', '--is-shallow-repository')?.trim() !== 'true') break
        git('fetch', '--no-tags', `--depth=${profundidad + 1}`, 'origin', cabeza)
      }
      if (falta() && git('rev-parse', '--is-shallow-repository')?.trim() === 'true') git('fetch', '--no-tags', '--unshallow', 'origin', cabeza)
    }
    // Commit que no está o historial reescrito.
    if (git('merge-base', '--is-ancestor', base, 'HEAD') === null) return false
    desde = base
  } else return false
  // Sin detección de renombrados: mover un fichero de código a public/data lo borra del código.
  const crudo = git('diff', '--raw', '--no-abbrev', '--no-renames', '-z', desde, 'HEAD')
  if (crudo === null) return false
  const partes = crudo.split('\0').filter(Boolean), cambios = []
  if (partes.length % 2) return false
  for (let i = 0; i < partes.length; i += 2) {
    const campos = partes[i].split(' ')
    if (campos.length !== 5 || !campos[0].startsWith(':')) return false
    cambios.push({ modo: campos[1], ruta: partes[i + 1] })
  }
  return soloDatos(cambios)
}

export const gitEn = (cwd, env = process.env) => (...args) => {
  try { return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }) }
  catch { return null }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`solo_datos=${cambioSoloDatos({ evento: process.env.EVENTO, base: process.env.BASE_SHA }, gitEn(process.cwd()))}\n`)
}
