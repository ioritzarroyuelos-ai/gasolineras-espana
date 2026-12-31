// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { execFileSync } from 'node:child_process'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { tmpdir } from 'node:os'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { join, resolve } from 'node:path'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { env as entorno, execPath } from 'node:process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error Ejecutable Node sin API TypeScript pública.
import { consulta, veredicto, verifica } from '../scripts/verifica-fuente-guardias.mjs'

const comando = resolve('scripts/verifica-fuente-guardias.mjs')
let raiz = '', cambio = '', web = ''
// Cada fuente falsa apunta su consulta y termina según un fichero «ok» a su lado.
const FUENTE = `import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const bien = existsSync('ok') || (existsSync('ok-a-la-segunda') && existsSync('visto'))
writeFileSync('visto', '')
appendFileSync(join(process.env.REGISTRO), [process.cwd(), process.env.GUARDIAS_RELAY_ORIGIN ?? '-', process.env.GUARDIAS_OUT_DIR ?? '-'].join('|') + '\\n')
if (bien && process.env.GUARDIAS_OUT_DIR) { mkdirSync(process.env.GUARDIAS_OUT_DIR, { recursive: true }); writeFileSync(join(process.env.GUARDIAS_OUT_DIR, 'x.json'), '{}') }
process.exit(bien ? 0 : 1)
`
const prepara = (dir: string, estado: 'ok' | 'ok-a-la-segunda' | 'falla' | 'sin-fuente') => {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(join(dir, 'scripts'), { recursive: true })
  if (estado !== 'sin-fuente') writeFileSync(join(dir, 'scripts', 'fetch-guardias-prueba.mjs'), FUENTE)
  if (estado === 'ok' || estado === 'ok-a-la-segunda') writeFileSync(join(dir, estado), '')
}
const ejecuta = (conWeb = true) => {
  const registro = join(raiz, 'registro'), salida = join(raiz, 'salida'), github = join(raiz, 'github')
  for (const f of [registro, salida, `${salida}-web-actual`, github]) rmSync(f, { recursive: true, force: true })
  const env = { ...entorno, REGISTRO: registro, GUARDIAS_OUT_DIR: salida, GUARDIAS_RELAY_ORIGIN: 'https://preview.example.test', GITHUB_OUTPUT: github, WEB_ACTUAL: conWeb ? web : '' }
  let codigo = 0, texto = ''
  try { texto = execFileSync(execPath, [comando, 'prueba'], { cwd: cambio, env, encoding: 'utf8' }) }
  catch (error: any) { codigo = error.status; texto = error.stdout }
  const consultas = existsSync(registro) ? readFileSync(registro, 'utf8').trim().split('\n').map((l: string) => l.split('|')) : []
  return { codigo, texto, consultas, fallo: readFileSync(github, 'utf8').trim(), salida }
}

beforeAll(() => { raiz = mkdtempSync(join(tmpdir(), 'verifica-guardias-')); cambio = join(raiz, 'cambio'); web = join(raiz, 'web-actual') })
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

describe('comprobación de una fuente de guardias', () => {
  it('decide con lo que el cambio estropea', () => {
    expect(veredicto({ cambio: true })).toBe('bien')
    expect(veredicto({ cambio: true, actual: false })).toBe('bien')
    expect(veredicto({ cambio: false })).toBe('falla')
    expect(veredicto({ cambio: false, actual: false })).toBe('ya-fallaba')
    expect(veredicto({ cambio: false, actual: true })).toBe('estropeada')
    expect(veredicto({ cambio: false, actual: true, repeticion: false })).toBe('estropeada')
    expect(veredicto({ cambio: false, actual: true, repeticion: true })).toBe('pasajero')
  })
  it('si la fuente responde no consulta la web actual', () => {
    prepara(cambio, 'ok'); prepara(web, 'falla')
    const r = ejecuta()
    expect(r).toMatchObject({ codigo: 0, fallo: 'fallo=false' })
    expect(r.texto).not.toContain('::')
    expect(r.consultas).toHaveLength(1)
    expect(existsSync(join(r.salida, 'x.json'))).toBe(true)
  })
  it('una fuente que ya fallaba en la web actual solo avisa', () => {
    prepara(cambio, 'falla'); prepara(web, 'falla')
    const r = ejecuta()
    expect(r).toMatchObject({ codigo: 0, fallo: 'fallo=true' })
    expect(r.texto).toContain('::warning::prueba: La fuente falla también con la web actual')
    expect(r.consultas).toHaveLength(2)
  })
  it('una fuente que el cambio estropea bloquea, tras repetir la consulta', () => {
    prepara(cambio, 'falla'); prepara(web, 'ok')
    const r = ejecuta()
    expect(r).toMatchObject({ codigo: 1, fallo: 'fallo=true' })
    expect(r.texto).toContain('::error::prueba: La fuente funciona con la web actual y falla con este cambio')
    expect(r.consultas.map((c: string[]) => c[0].endsWith('web-actual'))).toEqual([false, true, false])
    // La web actual usa su respaldo de producción y no escribe en el informe del cambio.
    expect(r.consultas[1].slice(1)).toEqual(['-', `${r.salida}-web-actual`])
    expect(r.consultas[0].slice(1)).toEqual(['https://preview.example.test', r.salida])
    expect(existsSync(r.salida)).toBe(false)
  })
  it('un fallo pasajero no bloquea y deja el informe de la repetición', () => {
    prepara(cambio, 'ok-a-la-segunda'); prepara(web, 'ok')
    const r = ejecuta()
    expect(r).toMatchObject({ codigo: 0, fallo: 'fallo=true' })
    expect(r.texto).toContain('::warning::prueba: La fuente falló una vez')
    expect(r.consultas).toHaveLength(3)
    // La repetición vuelve a usar el respaldo y el informe del cambio.
    expect(r.consultas[2].slice(1)).toEqual(['https://preview.example.test', r.salida])
    expect(existsSync(join(r.salida, 'x.json'))).toBe(true)
  })
  it('la web actual usa sus propias dependencias si las tiene instaladas', () => {
    // Como en el flujo: la web actual dentro de la carpeta del cambio.
    const dentro = join(cambio, '.tmp', 'web-actual')
    const fuente = (dir: string) => { mkdirSync(join(dir, 'scripts'), { recursive: true }); writeFileSync(join(dir, 'scripts', 'fetch-guardias-prueba.mjs'), "import('dep').then(m => process.exit(m.default), () => process.exit(1))\n") }
    const dependencia = (dir: string, codigo: string) => { mkdirSync(join(dir, 'node_modules', 'dep'), { recursive: true }); writeFileSync(join(dir, 'node_modules', 'dep', 'package.json'), '{"name":"dep","type":"module","main":"index.js"}'); writeFileSync(join(dir, 'node_modules', 'dep', 'index.js'), codigo) }
    rmSync(cambio, { recursive: true, force: true }); fuente(cambio); fuente(dentro)
    dependencia(cambio, 'throw Error("dependencia rota por el cambio")')
    const consultaReal = (extra: Record<string, string>) => verifica('prueba', { cwd: cambio, env: { ...entorno, WEB_ACTUAL: '.tmp/web-actual', GUARDIAS_OUT_DIR: join(raiz, 'salida'), ...extra } })
    // Sin instalar las suyas, la web actual carga la dependencia rota del cambio y parece un fallo antiguo…
    expect(consultaReal({}).resultado).toBe('ya-fallaba')
    // …con las suyas responde, y el cambio queda señalado.
    dependencia(dentro, 'export default 0')
    expect(consultaReal({}).resultado).toBe('estropeada')
  })
  it('una consulta que no llega a ejecutarse o se corta es un error, no un «ya fallaba»', () => {
    expect(() => consulta('.', 'x.mjs', {}, () => ({ error: Object.assign(Error('spawn'), { code: 'ENOENT' }), status: null, signal: null }))).toThrow('No se pudo ejecutar x.mjs: ENOENT')
    expect(() => consulta('.', 'x.mjs', {}, () => ({ status: null, signal: 'SIGTERM' }))).toThrow('x.mjs terminó de forma anómala (SIGTERM)')
    expect(() => consulta('.', 'x.mjs', {}, () => ({ status: null, signal: null }))).toThrow('sin código de salida')
    expect(consulta('.', 'x.mjs', {}, () => ({ status: 0, signal: null }))).toBe(true)
    expect(consulta('.', 'x.mjs', {}, () => ({ status: 3, signal: null }))).toBe(false)
    // El error corta la comprobación entera: la segunda consulta no decide nada.
    prepara(cambio, 'falla'); prepara(web, 'falla')
    let veces = 0
    expect(() => verifica('prueba', { cwd: cambio, env: { WEB_ACTUAL: web }, ejecuta: () => { if (++veces === 2) throw Error('No se pudo ejecutar'); return false } })).toThrow('No se pudo ejecutar')
    expect(veces).toBe(2)
  })
  it('una fuente nueva que no responde bloquea', () => {
    prepara(cambio, 'falla'); prepara(web, 'sin-fuente')
    const r = ejecuta()
    expect(r.codigo).toBe(1)
    expect(r.texto).toContain('::error::prueba: La fuente no responde con este cambio')
    expect(r.consultas).toHaveLength(1)
  })
  it('lanzada a mano, sin web actual, exige que la fuente responda', () => {
    prepara(cambio, 'falla'); prepara(web, 'falla')
    const r = ejecuta(false)
    expect(r.codigo).toBe(1)
    expect(r.consultas).toHaveLength(1)
  })
  it('rechaza un territorio que no sea un nombre sencillo', () => {
    for (const malo of ['', '../x', 'a b', 'A', 'x;y']) expect(() => verifica(malo, { ejecuta: () => true })).toThrow('Territorio no válido')
  })
  it('el flujo compara con la web actual solo en un PR', () => {
    const flujo = readFileSync(resolve('.github/workflows/verify-guardias.yml'), 'utf8')
    expect(flujo).toContain('fetch-depth: 2')
    expect(flujo).toContain('git worktree add --detach .tmp/web-actual HEAD^1')
    expect(flujo).toContain('node scripts/verifica-fuente-guardias.mjs ${{ matrix.territorio }}')
    expect(flujo).toContain("- 'scripts/verifica-fuente-guardias.mjs'")
    expect(flujo).not.toContain('node scripts/fetch-guardias-${{ matrix.territorio }}.mjs')
    // Si el cambio toca las dependencias, la web actual instala las suyas; si falla, se bloquea.
    const n = flujo.replaceAll('\r\n', '\n')
    expect(n).toContain("          set -euo pipefail\n          git worktree add --detach .tmp/web-actual HEAD^1\n")
    expect(n).toContain("          if ! git diff --quiet HEAD^1 HEAD -- package.json package-lock.json; then\n            (cd .tmp/web-actual && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)\n          fi\n")
    // Sin preview solo se sigue si el cambio no toca el respaldo.
    expect(n).toContain("          if [ \"$CON_PREVIEW\" != 'true' ]; then\n            if ! git diff --quiet HEAD^1 HEAD -- $RESPALDO; then\n")
  })
})
