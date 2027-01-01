import { afterAll, beforeAll, expect, it } from 'vitest'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { spawnSync } from 'node:child_process'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { tmpdir } from 'node:os'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { join, resolve } from 'node:path'
import * as tarifas from '../src/lib/itv-tarifas'
import * as estados from '../src/lib/itv-tarifas-estado'
import { COMPROBACIONES_TARIFAS } from '../scripts/lib/itv-tarifas-check.mjs'
// @ts-expect-error Lógica del robot, sin API TypeScript pública.
import { definicionesItv } from '../scripts/lib/itv-comparacion.mjs'

// El comando real del flujo: la web actual aporta su código y los datos que publicó
// el robot; el cambio, el informe de sus comprobaciones. La fecha va
// fija porque las tarifas contrastadas vencen con el año.
const AHORA = Date.parse('2027-01-20T08:00:00Z')
const reloj = '--import=data:text/javascript,' + encodeURIComponent('Date.now=()=>' + AHORA)
declare const process: { cwd(): string; execPath: string; env: Record<string, string | undefined> }
let carpeta = ''
beforeAll(() => { carpeta = mkdtempSync(join(tmpdir(), 'itv-comando-')) })
afterAll(() => { rmSync(carpeta, { recursive: true, force: true }) })

const { urls } = definicionesItv({ ...tarifas, ...estados }, COMPROBACIONES_TARIFAS, null, AHORA)
type Fallos = Record<string, string>
let serie = 0
function datos(fallos: Fallos, generadorRoto = false, momento = AHORA) {
  const checkedAt = new Date(momento).toISOString()
  const estado = (id: string) => fallos[id] ?? 'verificada'
  return JSON.stringify({ v: 1, checkedAt,
    fuentes: Object.keys(COMPROBACIONES_TARIFAS).map(id => ({ id, url: urls[id], checkedAt, estado: estado(id) })),
    tarifas: Object.keys(COMPROBACIONES_TARIFAS).filter(id => !id.startsWith('tasa-')).map(slug => {
      const fuentes = [slug, 'tasa-dgt', ...(slug === 'castilla-la-mancha' ? ['tasa-clm'] : [])]
      return { slug, fuentes, estado: !generadorRoto && fuentes.every(id => estado(id) === 'verificada') ? 'verificada' : 'pendiente' }
    }) })
}
const itvasa = (estado: string, consultado = AHORA) => ({ itvasa: { estado, url: 'https://www.itvasa.es/citas/', consultado: new Date(consultado).toISOString() } })
function webActual(fallos: Fallos = {}, cita = 'actualizada', hace = 0) {
  const ruta = join(carpeta, String(++serie)), publicos = join(ruta, 'public', 'data')
  mkdirSync(join(publicos, 'itv-fuentes'), { recursive: true })
  for (const codigo of ['src', 'scripts']) symlinkSync(resolve(codigo), join(ruta, codigo), 'junction')
  writeFileSync(join(publicos, 'itv-tarifas-estado.json'), datos(fallos, false, AHORA - hace))
  writeFileSync(join(publicos, 'itv-fuentes', 'operadores.json'), JSON.stringify(itvasa(cita, AHORA - hace)))
  return ruta
}
function informe(fallos: Fallos = {}, cita = 'actualizada', generadorRoto = false) {
  const ruta = join(carpeta, String(++serie))
  mkdirSync(ruta)
  writeFileSync(join(ruta, 'itv-tarifas-estado.json'), datos(fallos, generadorRoto))
  writeFileSync(join(ruta, 'itv-citas-verificacion.json'), JSON.stringify({ perfiles: itvasa(cita) }))
  return ruta
}
const compara = (...rutas: string[]) => spawnSync(process.execPath, [reloj, 'scripts/compara-itv-verificacion.mjs', ...rutas], { encoding: 'utf8' })
const DIA = 86400000

it.each([
  ['todo funciona', () => [webActual(), informe()], 0],
  ['falla sólo con el cambio', () => [webActual(), informe({ cantabria: 'cambiada' })], 1],
  ['un portal ya caído según el último informe publicado', () => [webActual({ galicia: 'no_disponible' }, 'conservada'), informe({ galicia: 'no_disponible' }, 'conservada')], 0],
  ['un informe publicado hace más de tres días no excusa una caída', () => [webActual({ galicia: 'no_disponible' }, 'actualizada', 4 * DIA), informe({ galicia: 'no_disponible' })], 1],
  ['un informe publicado con fecha futura tampoco', () => [webActual({ galicia: 'no_disponible' }, 'actualizada', -30 * DIA), informe({ galicia: 'no_disponible' })], 1],
  ['generador roto con la DGT caída', () => [webActual({ 'tasa-dgt': 'no_disponible' }), informe({}, undefined, true)], 1],
  ['generador roto con todo funcionando', () => [webActual(), informe({}, undefined, true)], 1],
  ['falta el informe del cambio', () => [webActual(), carpeta], 1],
] as Array<[string, () => string[], number]>)('%s', (_, rutas, sale) => {
  const res = compara(...rutas())
  expect(res.status, res.stdout + res.stderr).toBe(sale)
}, 30000)
