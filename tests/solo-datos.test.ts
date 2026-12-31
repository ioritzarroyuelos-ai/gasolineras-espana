// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { execFileSync } from 'node:child_process'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { tmpdir } from 'node:os'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { dirname, join, resolve } from 'node:path'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { env as entorno, execPath } from 'node:process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error Ejecutable Node sin API TypeScript pública.
import { cambioSoloDatos, gitEn, soloDatos } from '../scripts/solo-datos.mjs'

let repo = ''
const env = Object.fromEntries(Object.entries(entorno).filter(([k]) => !k.startsWith('GIT_')))
const git = (...args: string[]): string => execFileSync('git', ['-c', 'user.name=Prueba', '-c', 'user.email=prueba@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, env, encoding: 'utf8' }).trim()
const escribe = (nombre: string, texto = nombre) => { mkdirSync(dirname(join(repo, nombre)), { recursive: true }); writeFileSync(join(repo, nombre), texto) }
const commit = (mensaje: string, ...ficheros: string[]) => {
  for (const f of ficheros) escribe(f, mensaje + f)
  git('add', '-A'); git('commit', '-q', '--no-verify', '-m', mensaje)
  return git('rev-parse', 'HEAD')
}
// Deja HEAD como lo deja GitHub en un PR: la fusión de la rama con main.
const fusionDe = (rama: string) => { git('checkout', '-q', '--detach', main); git('merge', '-q', '--no-ff', '--no-verify', '-m', 'fusión', rama) }
const decide = (evento: string, base?: string): boolean => cambioSoloDatos({ evento, base }, gitEn(repo, env))
let main = ''

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), 'solo-datos-'))
  git('init', '-q', '-b', 'main')
  commit('inicio', 'src/app.ts', 'src/queda.ts', 'package-lock.json', 'public/data/precios.json', 'public/static/logo.svg')
  git('checkout', '-q', '-b', 'datos'); commit('datos', 'public/data/precios.json', 'public/data/nuevo/á b.json')
  git('checkout', '-q', '-b', 'mixto', 'main'); commit('mixto', 'public/data/precios.json', 'package-lock.json')
  git('checkout', '-q', '-b', 'movido', 'main'); git('mv', 'src/app.ts', 'public/data/app.ts'); git('commit', '-q', '--no-verify', '-m', 'movido')
  git('checkout', '-q', '-b', 'estatico', 'main'); commit('estatico', 'public/static/logo.svg')
  git('checkout', '-q', '-b', 'vacio', 'main'); git('commit', '-q', '--no-verify', '--allow-empty', '-m', 'vacío')
  // main avanza con código mientras los PR esperan: no cuenta como cambio del PR.
  git('checkout', '-q', 'main'); main = commit('main avanza', 'src/queda.ts')
}, 60000)
afterAll(() => rmSync(repo, { recursive: true, force: true }))

describe('qué cambios son solo de datos', () => {
  it('la lista de ficheros', () => {
    expect(soloDatos(['public/data/a.json', 'public/data/b/c.json'])).toBe(true)
    for (const otros of [[], ['public/data/a.json', 'src/a.ts'], ['public/database.json'], ['public/datax/a.json'], ['x/public/data/a.json'], ['package-lock.json']]) expect(soloDatos(otros)).toBe(false)
  })
  it('un PR de datos lo es aunque main haya avanzado con código', () => {
    fusionDe('datos')
    expect(decide('pull_request')).toBe(true)
  })
  it.each(['mixto', 'movido', 'estatico', 'vacio'])('un PR «%s» no lo es', rama => {
    fusionDe(rama)
    expect(decide('pull_request')).toBe(false)
  })
  it('sin la fusión del PR no se puede saber: no lo es', () => {
    git('checkout', '-q', '--detach', 'datos')
    expect(decide('pull_request')).toBe(false)
  })
  it('un push a main que solo trae datos lo es; con código, no', () => {
    git('checkout', '-q', '--detach', main)
    const antes = main, datos = commit('push de datos', 'public/data/precios.json')
    expect(decide('push', antes)).toBe(true)
    commit('push de código', 'src/app.ts')
    expect(decide('push', datos)).toBe(false)
    expect(decide('push', antes)).toBe(false)
  })
  it('un push sin base conocida o que reescribe el historial no lo es', () => {
    git('checkout', '-q', '--detach', 'datos')
    for (const base of [undefined, '', '0'.repeat(40), 'f'.repeat(40), 'main', main]) expect(decide('push', base)).toBe(false)
  })
  it.each(['schedule', 'workflow_dispatch', ''])('en «%s» nunca lo es', evento => {
    fusionDe('datos')
    expect(decide(evento, main)).toBe(false)
  })
  it('el comando escribe la salida que leen los flujos', () => {
    fusionDe('datos')
    const script = resolve('scripts/solo-datos.mjs')
    const ejecuta = (EVENTO: string) => execFileSync(execPath, [script], { cwd: repo, env: { ...env, EVENTO, BASE_SHA: '' }, encoding: 'utf8' })
    expect(ejecuta('pull_request')).toBe('solo_datos=true\n')
    expect(ejecuta('schedule')).toBe('solo_datos=false\n')
  })
  it('los flujos lo usan con la fusión a la vista y siguen parando el código', () => {
    const ci = readFileSync(resolve('.github/workflows/ci.yml'), 'utf8'), seguridad = readFileSync(resolve('.github/workflows/security.yml'), 'utf8')
    for (const flujo of [ci, seguridad]) {
      expect(flujo).toContain('node scripts/solo-datos.mjs >> "$GITHUB_OUTPUT"')
      expect(flujo).toContain("BASE_SHA: ${{ github.event.before }}")
    }
    // Cada trabajo que consulta el cambio descarga también el commit anterior.
    for (const [flujo, veces] of [[ci, 1], [seguridad, 2]] as const) {
      expect(flujo.split('node scripts/solo-datos.mjs').length - 1).toBe(veces)
      expect(flujo.split('fetch-depth: 2').length - 1).toBe(veces)
    }
  })
})
