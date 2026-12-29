// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { execFileSync } from 'node:child_process'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { tmpdir } from 'node:os'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { join, resolve } from 'node:path'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { env as entorno } from 'node:process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error Ejecutable Node sin API TypeScript pública.
import { COMPLETO, gitEn, opcionesSecretos } from '../scripts/rango-secretos.mjs'

let repo = ''
const env = Object.fromEntries(Object.entries(entorno).filter(([k]) => !k.startsWith('GIT_')))
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Prueba', '-c', 'user.email=prueba@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, env, encoding: 'utf8' }).trim()
const commit = (nombre: string) => {
  writeFileSync(join(repo, nombre), nombre)
  git('add', nombre); git('commit', '-q', '--no-verify', '-m', nombre)
  return git('rev-parse', 'HEAD')
}
const decide = (evento: string, base?: string, cabeza?: string): string => opcionesSecretos({ evento, base, cabeza }, gitEn(repo, env))
const revisa = (opciones: string) => git('log', '-p', '-U0', ...opciones.split(' '))
let base = '', cabeza = '', divergente = '', fusion = ''

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), 'rango-secretos-'))
  git('init', '-q')
  commit('viejo'); base = commit('base')
  commit('nuevo-1'); cabeza = commit('nuevo-2')
  git('checkout', '-q', '-b', 'otra', base)
  divergente = commit('divergente')
  git('merge', '-q', '--no-commit', '--no-ff', cabeza)
  fusion = commit('solo-en-la-fusion')
}, 60000)
afterAll(() => rmSync(repo, { recursive: true, force: true }))

describe('qué commits revisa la búsqueda de claves', () => {
  it.each(['pull_request', 'push'])('en %s revisa todos los commits nuevos y ninguno antiguo', evento => {
    const visto = revisa(decide(evento, base, cabeza))
    for (const nuevo of ['+nuevo-1', '+nuevo-2']) expect(visto).toContain(nuevo)
    for (const antiguo of ['+viejo', '+base']) expect(visto).not.toContain(antiguo)
  })
  it('ve lo que se añade al fusionar, en lo nuevo y en el historial completo', () => {
    expect(revisa(decide('pull_request', base, fusion))).toContain('+solo-en-la-fusion')
    expect(revisa(COMPLETO)).toContain('+solo-en-la-fusion')
  })
  it('un PR revisa sus commits aunque main haya avanzado', () => {
    const visto = revisa(decide('pull_request', cabeza, divergente))
    expect(visto).toContain('+divergente')
    expect(visto).not.toContain('+nuevo-1')
  })
  it.each(['schedule', 'workflow_dispatch', ''])('en «%s» revisa el historial completo', evento => {
    expect(decide(evento, base, cabeza)).toBe(COMPLETO)
    expect(revisa(COMPLETO)).toContain('+viejo')
  })
  it('un push que reescribe o retrocede el historial se revisa completo', () => {
    expect(decide('push', cabeza, divergente)).toBe(COMPLETO)
    expect(decide('push', cabeza, base)).toBe(COMPLETO)
  })
  it.each([
    ['rama nueva', '0'.repeat(40)], ['commit que ya no está', 'a'.repeat(40)], ['dato ausente', undefined],
    ['texto vacío', ''], ['opción de git', '--max-count=0'],
  ])('ante %s revisa el historial completo', (_, dudoso) => {
    expect(decide('push', dudoso, cabeza)).toBe(COMPLETO)
    expect(decide('push', base, dudoso)).toBe(COMPLETO)
  })
})

describe('flujo de Seguridad', () => {
  const flujo = readFileSync(resolve('.github/workflows/security.yml'), 'utf8').replace(/\r\n/g, '\n')
  it('conserva la revisión diaria completa y ninguna ejecución cancela a otra', () => {
    expect(flujo).toMatch(/schedule:[\s\S]*?cron: '0 5 \* \* \*'/)
    expect(flujo).not.toMatch(/^\s*concurrency:/m)
    expect(flujo).toContain('fetch-depth: 0')
    expect(flujo).toContain('--log-opts="$OPCIONES"')
  })
})
