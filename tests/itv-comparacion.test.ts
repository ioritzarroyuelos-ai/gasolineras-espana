import { describe, expect, it } from 'vitest'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { readFileSync } from 'node:fs'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { dirname, relative, resolve } from 'node:path'
import * as tarifas from '../src/lib/itv-tarifas'
import * as estados from '../src/lib/itv-tarifas-estado'
import { COMPROBACIONES_TARIFAS } from '../scripts/lib/itv-tarifas-check.mjs'
// @ts-expect-error Lógica del robot, sin API TypeScript pública.
import { comparaItv, definicionesItv } from '../scripts/lib/itv-comparacion.mjs'

const AHORA = Date.parse('2027-01-20T08:00:00Z')
const WEB = { ...tarifas, ...estados }
const definiciones = (informe: any = null, ahora = AHORA) => definicionesItv(WEB, COMPROBACIONES_TARIFAS, informe, ahora)
type Fallos = Record<string, string>
const web = (fallos: Fallos = {}, cita = 'actualizada', url = 'https://www.itvasa.es/citas/', cambia = (_informe: any) => {}, ahora = AHORA) => {
  const base = definiciones(), checkedAt = new Date(AHORA).toISOString()
  const estado = (id: string) => fallos[id] ?? 'verificada'
  const informe: any = {
    v: 1, checkedAt,
    fuentes: Object.keys(base.fuentes).map(id => ({ id, url: base.urls[id], checkedAt, estado: estado(id) })),
    tarifas: Object.entries(base.tarifas).map(([slug, t]: [string, any]) => ({ slug, estado: t.depende.every((id: string) => estado(id) === 'verificada') ? 'verificada' : 'pendiente', fuentes: [...t.depende] })),
  }
  cambia(informe)
  return { definiciones: definiciones(informe, ahora), tarifas: informe, citas: { perfiles: { itvasa: { estado: cita, url } } } as any }
}
const con = (cambia: (informe: any) => void, fallos: Fallos = {}, ahora = AHORA) => web(fallos, undefined, undefined, cambia, ahora)
const caidas = { 'tasa-dgt': 'no_disponible', 'comunitat-valenciana': 'cambiada' }

describe('un cambio frente a la web actual', () => {
  it('contrasta los 16 documentos y todos los importes actuales', () => {
    expect(Object.keys(definiciones().fuentes)).toHaveLength(16)
    expect(Object.values(definiciones().tarifas).every((t: any) => t.correcta)).toBe(true)
  })
  it('pasa sin avisos cuando todo funciona', () => {
    expect(comparaItv(web(), web())).toEqual({ bloqueos: [], avisos: [] })
  })
  it('avisa, sin bloquear, de los portales que ya estaban caídos', () => {
    const { bloqueos, avisos } = comparaItv(web(caidas), web(caidas))
    expect(bloqueos).toEqual([])
    expect(avisos).toHaveLength(2)
  })
  it('bloquea si deja de funcionar una fuente que hoy funciona, aunque otra ya estuviera caída', () => {
    const { bloqueos, avisos } = comparaItv(web(caidas), web({ ...caidas, galicia: 'cambiada' }))
    expect(bloqueos).toEqual([expect.stringMatching(/^galicia: funciona en la web actual y falla/)])
    expect(avisos).toHaveLength(2)
  })
  it('no aprovecha una caída para colar una fuente o unos importes sin verificar', () => {
    const cambio = web(caidas)
    cambio.definiciones.fuentes['comunitat-valenciana'] += ' otra dirección'
    expect(comparaItv(web(caidas), cambio).bloqueos).toEqual([expect.stringMatching(/^comunitat-valenciana: este cambio modifica la fuente/)])
  })
  it('bloquea una fuente nueva que no se puede verificar', () => {
    const cambio = web({ nueva: 'no_disponible' })
    cambio.definiciones.fuentes.nueva = 'huella'; cambio.definiciones.urls.nueva = 'https://nueva.example/'
    cambio.tarifas.fuentes.push({ id: 'nueva', url: 'https://nueva.example/', estado: 'no_disponible', checkedAt: new Date(AHORA).toISOString() })
    expect(comparaItv(web(), cambio).bloqueos).toHaveLength(1)
  })
  it('bloquea importes que no cuadran, y solo avisa si ya estaban vencidos sin tocarlos', () => {
    const pendiente = () => { const w = web(); w.definiciones.tarifas.galicia.correcta = false; w.tarifas.tarifas.find((t: any) => t.slug === 'galicia').estado = 'pendiente'; return w }
    expect(comparaItv(web(), pendiente()).bloqueos).toEqual([expect.stringMatching(/^galicia: los importes/)])
    const vencida = pendiente()
    expect(comparaItv(vencida, structuredClone(vencida))).toEqual({ bloqueos: [], avisos: [expect.stringMatching(/^galicia/)] })
  })
  it('bloquea si falta un informe del cambio o de la web actual con fallos', () => {
    expect(comparaItv(web(), { ...web(), tarifas: null }).bloqueos.length).toBeGreaterThanOrEqual(17)
    expect(comparaItv(web(), { ...web(), citas: null }).bloqueos).toHaveLength(1)
    expect(comparaItv({ ...web(), definiciones: definiciones(), tarifas: null }, web(caidas)).bloqueos).toHaveLength(2)
  })
  it('aplica el mismo criterio a las citas', () => {
    expect(comparaItv(web(), web({}, 'conservada')).bloqueos).toHaveLength(1)
    expect(comparaItv(web({}, 'conservada'), web({}, 'conservada'))).toEqual({ bloqueos: [], avisos: [expect.stringMatching(/^Citas/)] })
  })
  it('bloquea si la web pierde un precio aunque sus documentos sigan bien', () => {
    const cambio = web(); cambio.tarifas.tarifas.find((t: any) => t.slug === 'galicia').estado = 'pendiente'
    expect(comparaItv(web(), cambio).bloqueos).toEqual([expect.stringMatching(/^galicia: el informe/)])
  })
  it('bloquea si una tarifa deja de depender de sus fuentes', () => {
    const cambio = web(caidas); const galicia = cambio.tarifas.tarifas.find((t: any) => t.slug === 'galicia')
    galicia.fuentes = ['galicia']; galicia.estado = 'verificada'
    expect(comparaItv(web(caidas), cambio).bloqueos).toHaveLength(1)
  })
  it('no confunde una fuente caída con una que no se ha comprobado, ni admite repetidas', () => {
    const parcial = web(caidas); parcial.tarifas.fuentes = parcial.tarifas.fuentes.filter((f: any) => f.id !== 'tasa-dgt')
    expect(comparaItv(web(caidas), parcial).bloqueos).toEqual([expect.stringMatching(/^tasa-dgt: este cambio no ha llegado/)])
    const doble = web(); doble.tarifas.fuentes.push(structuredClone(doble.tarifas.fuentes.find((f: any) => f.id === 'galicia')))
    expect(comparaItv(web(), doble).bloqueos).toHaveLength(1)
  })
  it('bloquea retirar una fuente que funciona y avisa si ya estaba pendiente', () => {
    const retira = (w: ReturnType<typeof web>, id: string) => {
      delete w.definiciones.fuentes[id]; delete w.definiciones.tarifas[id]
      w.tarifas.fuentes = w.tarifas.fuentes.filter((f: any) => f.id !== id); w.tarifas.tarifas = w.tarifas.tarifas.filter((t: any) => t.slug !== id)
      return w
    }
    expect(comparaItv(web(), retira(web(), 'galicia')).bloqueos).toEqual([expect.stringMatching(/^galicia: este cambio retira/)])
    expect(comparaItv(web(caidas), retira(web(caidas), 'comunitat-valenciana')).bloqueos).toEqual([])
  })
  it('sin constancia de que ya fallara, retirar una fuente bloquea', () => {
    const sin = con(i => { i.fuentes = i.fuentes.filter((f: any) => f.id !== 'galicia'); i.tarifas = i.tarifas.filter((t: any) => t.slug !== 'galicia') })
    delete sin.definiciones.fuentes.galicia; delete sin.definiciones.tarifas.galicia
    expect(comparaItv({ ...web(), tarifas: null }, sin).bloqueos).toEqual([expect.stringMatching(/^galicia: este cambio retira una fuente sin que conste/)])
    const parcial = con(i => { i.fuentes = i.fuentes.filter((f: any) => f.id !== 'galicia') })
    expect(comparaItv(parcial, sin).bloqueos).toHaveLength(1)
  })
  it.each([['todo funciona', {}], ['un portal ya está caído', caidas]])('bloquea un informe que la web no sabría leer cuando %s', (_, fallos) => {
    // Las 14 tarifas y el informe en sí.
    for (const cambia of [(i: any) => { delete i.checkedAt }, (i: any) => { i.v = 2 }]) expect(comparaItv(web(fallos), con(cambia, fallos)).bloqueos).toHaveLength(15)
    const vieja = con(i => { i.fuentes.find((f: any) => f.id === 'galicia').checkedAt = '2026-12-01T00:00:00Z' }, fallos)
    expect(comparaItv(web(fallos), vieja).bloqueos).toEqual([expect.stringMatching(/^galicia: la web no podría leer/)])
  })
  it('bloquea un informe con estados ausentes o desconocidos, aunque falte una fuente', () => {
    for (const estado of [undefined, 'desconocido']) {
      const fuente = con(i => { i.fuentes.find((f: any) => f.id === 'galicia').estado = estado; i.tarifas.find((t: any) => t.slug === 'galicia').estado = 'pendiente' })
      expect(comparaItv(web(), fuente).bloqueos).toContainEqual(expect.stringMatching(/^galicia: este cambio no ha llegado/))
      const tarifa = con(i => { i.tarifas.find((t: any) => t.slug === 'galicia').estado = estado }, { galicia: 'cambiada' })
      expect(comparaItv(web({ galicia: 'cambiada' }), tarifa).bloqueos).toContainEqual(expect.stringMatching(/^galicia: el informe de este cambio no refleja/))
      const cita = web(); cita.citas.perfiles.itvasa.estado = estado
      expect(comparaItv(web({}, 'conservada'), cita).bloqueos).toEqual([expect.stringMatching(/comprobación de citas de este cambio no ha terminado/)])
    }
  })
  it.each([
    ['tarifas', { slug: 'ceuta', fuentes: ['tasa-dgt'] }], ['tarifas', { slug: 'ceuta', estado: 'pendiente' }], ['tarifas', { slug: 'la-rioja', estado: 'pendiente', fuentes: [null] }],
    ['tarifas', null], ['fuentes', { id: 'ceuta', estado: 'verificada' }], ['fuentes', null],
  ])('bloquea una fila adicional en %s que haría descartar el informe: %o', (campo, fila) => {
    const solo = { 'comunitat-valenciana': 'cambiada' }, cambio = con(i => { i[campo].push(fila) }, solo)
    expect(comparaItv(web(solo), cambio).bloqueos).toEqual(['El informe de este cambio tiene datos que la web no entiende.'])
  })
  it('una fecha dentro de una lista haría descartar el informe entero', () => {
    const solo = { 'comunitat-valenciana': 'cambiada' }, cambio = web(solo)
    cambio.tarifas.checkedAt = [cambio.tarifas.checkedAt]
    expect(comparaItv(web(solo), cambio).bloqueos).toContain('El informe de este cambio tiene datos que la web no entiende.')
  })
  it.each([undefined, 'https://otra.example/'])('consultar otra dirección (%s) no pasa por una caída conocida', url => {
    const cambia = (i: any) => { i.fuentes.find((f: any) => f.id === 'tasa-dgt').url = url }
    expect(comparaItv(web(caidas), con(cambia, caidas)).bloqueos).toEqual([expect.stringMatching(/^tasa-dgt: este cambio ha consultado otra dirección/)])
    expect(comparaItv(con(cambia, caidas), web(caidas)).bloqueos).toEqual([expect.stringMatching(/^tasa-dgt: no consta en la web actual/)])
  })
  it('una fuente caída no puede ocultar los demás precios comprobados', () => {
    const solo = { 'comunitat-valenciana': 'cambiada' }, cambio = web(solo)
    const todoONada = (slug: string, i: any, ahora: number) => i?.fuentes.every((f: any) => f.estado === 'verificada') && estados.tarifaComprobadaHoy(slug, i, ahora)
    cambio.definiciones = definicionesItv({ ...WEB, tarifaComprobadaHoy: todoONada }, COMPROBACIONES_TARIFAS, cambio.tarifas, AHORA)
    expect(comparaItv(web(solo), cambio).bloqueos).toHaveLength(13)
    expect(comparaItv(web(solo), web(solo)).bloqueos).toEqual([])
  })
  it.each([['todo funciona', {}], ['un portal ya está caído', caidas]])('bloquea si la web pasara a enseñar precios sin comprobar cuando %s', (_, fallos) => {
    const cambio = web(fallos)
    cambio.definiciones = definicionesItv({ ...WEB, tarifaComprobadaHoy: () => true }, COMPROBACIONES_TARIFAS, cambio.tarifas, AHORA)
    expect(comparaItv(web(fallos), cambio).bloqueos).toHaveLength(14)
  })
  it('reordenar comprobaciones o propiedades no cuenta como cambio', () => {
    const vuelta = (o: any): any => Object.fromEntries(Object.entries(o).reverse())
    const checks = Object.fromEntries(Object.entries(COMPROBACIONES_TARIFAS).map(([id, c]: [string, any]) => [id, { ...c, checks: [...c.checks].reverse() }]))
    const otro = definicionesItv({ ...WEB, TARIFAS: tarifas.TARIFAS.map(vuelta) }, checks, null, AHORA)
    expect(otro.fuentes).toEqual(definiciones().fuentes)
    expect(Object.values(otro.tarifas).map((t: any) => t.huella)).toEqual(Object.values(definiciones().tarifas).map((t: any) => t.huella))
  })
  it('admite las mismas fuentes en otro orden', () => {
    expect(comparaItv(web(), con(i => i.tarifas.forEach((t: any) => t.fuentes.reverse())))).toEqual({ bloqueos: [], avisos: [] })
  })
  it('el vencimiento de fin de año en Madrid no parece culpa del cambio', () => {
    // Revisadas en diciembre: lo único que las retira es el cambio de año.
    const diciembre = { ...WEB, TARIFAS: tarifas.TARIFAS.map(t => ({ ...t, revisada: '2027-12-01', ...(t.vigenteHasta ? { vigenteHasta: '2027-12-31' } : {}) })) }
    const reciente = (i: any) => { const f = '2027-12-31T22:59:00Z'; i.checkedAt = f; i.fuentes.forEach((x: any) => { x.checkedAt = f }) }
    const en = (ahora: number) => { const w = con(reciente, {}, ahora); w.definiciones = definicionesItv(diciembre, COMPROBACIONES_TARIFAS, w.tarifas, ahora); return w }
    const antes = Date.parse('2027-12-31T22:59:30Z'), despues = Date.parse('2027-12-31T23:01:00Z')
    expect(comparaItv(en(antes), en(antes))).toEqual({ bloqueos: [], avisos: [] })
    const resultado = comparaItv(en(despues), en(despues))
    expect(resultado.bloqueos).toEqual([])
    expect(resultado.avisos).toHaveLength(14)
  })
  it('no deja cambiar la dirección de citas mientras no se pueda verificar', () => {
    const actual = web({}, 'conservada')
    expect(comparaItv(actual, web({}, 'conservada', 'https://otra.example/')).bloqueos).toHaveLength(1)
    expect(comparaItv(actual, web({}, 'actualizada', 'https://otra.example/')).bloqueos).toEqual([])
  })
})

describe('flujo de verificación ITV', () => {
  const flujo = readFileSync(resolve('.github/workflows/verify-itv-tarifas.yml'), 'utf8').replace(/\r\n/g, '\n')
  const respaldo = /RESPALDO: (.+)/.exec(flujo)?.[1].split(' ') ?? []
  it('todo lo que define el respaldo activa la comprobación y exige su preview', () => {
    expect(respaldo).toEqual(expect.arrayContaining(['workers/guardias.mjs', 'wrangler.guardias.jsonc', 'src/lib/itv-relay.ts']))
    for (const fichero of respaldo) expect(flujo).toContain("      - '" + fichero + "'\n")
    const vistos = new Set<string>()
    const recorre = (fichero: string) => {
      if (vistos.has(fichero)) return
      vistos.add(fichero)
      for (const [, ruta] of readFileSync(resolve(fichero), 'utf8').matchAll(/from\s*['"](\.[^'"]+)['"]/g)) recorre(relative(resolve('.'), resolve(dirname(fichero), ruta)).replaceAll('\\', '/'))
    }
    recorre('workers/guardias.mjs')
    expect(vistos.size).toBeGreaterThanOrEqual(5)
    expect(respaldo).toEqual(expect.arrayContaining([...vistos]))
  })
  it('no vuelve a consultar los portales para saber cómo estaban', () => {
    expect(flujo.match(/check-itv-tarifas\.mjs$/gm)).toHaveLength(1)
    expect(flujo.match(/node scripts\/check-itv-citas\.mjs.*$/gm)).toEqual(['node scripts/check-itv-citas.mjs'])
    expect(flujo).toContain('git worktree add --detach .tmp/web-actual HEAD^1')
  })
})
