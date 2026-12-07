import { describe, expect, it } from 'vitest'
import { LOGIN_APP, LOGIN_BOT, NUNCA_CERRAR, SERVICIOS_DATOS, analizarTitulo, autoNoPermitido, conReintentos, consultaPRDatos, seleccionarPRDatos, decidirCierre, esHttp5xx, esPRDelRobot, lineaCierre, planear, quiereAplicar, ultimaMarcaPorServicio, yaFusionado } from '../scripts/lib/prs-datos.mjs'

const repo = 'ioritzarroyuelos-ai/gasolineras-espana'
const bot = { login: LOGIN_BOT, id: 352320937, type: 'Bot' as const }
const marcas = { itv: '2026-12-04T08:21', deportes: '2026-12-04T16:40' }
function propuesta(parcial: Record<string, unknown> = {}) {
  return { number: 100, title: 'chore(data): actualizar itv 2026-12-01T00:00Z', user: bot, headRef: 'datos/itv-10-1', baseRef: 'main', headRepo: repo, baseRepo: repo, ...parcial }
}

describe('limpieza de PR de datos superados', () => {
  it('solo simula el cierre salvo --aplicar explícito', () => {
    expect(quiereAplicar(['node', 'limpiar-prs-datos.mjs'])).toBe(false)
    expect(quiereAplicar(['node', 'limpiar-prs-datos.mjs', '--dry-run'])).toBe(false)
    expect(quiereAplicar(['node', 'limpiar-prs-datos.mjs', '--aplicar'])).toBe(true)
  })
  it('reconoce al robot y una copia posterior del mismo servicio', () => {
    expect(esPRDelRobot({ number: 1, user: bot })).toBe(true)
    expect(esPRDelRobot({ number: 1, author: { login: LOGIN_APP, is_bot: true } })).toBe(true)
    expect(esPRDelRobot({ number: 1, author: { login: 'app/dependabot', is_bot: true } })).toBe(false)
    expect(esPRDelRobot({ number: 1, author: { login: 'ioritzarroyuelos-ai', is_bot: false } })).toBe(false)
    expect(esPRDelRobot({ number: 1, user: { login: bot.login, id: bot.id + 1, type: 'Bot' } })).toBe(false)
    expect(decidirCierre(propuesta(), marcas)).toMatchObject({ cerrar: true, kind: 'itv', marca: '2026-12-01T00:00', ultima: '2026-12-04T08:21' })
    expect(decidirCierre(propuesta({ headRef: 'datos/itv' }), marcas).cerrar).toBe(true)
    expect(decidirCierre(propuesta({ title: 'chore(data): actualizar itv 2026-12-04T18:00Z', headRef: 'datos/itv' }), marcas)).toMatchObject({ cerrar: false, motivo: 'vigente' })
    expect(decidirCierre(propuesta({ title: 'chore(data): actualizar itv 2026-12-04T08:21Z' }), marcas).cerrar).toBe(false)
    expect(analizarTitulo('chore(data): actualizar deportes 2026-12-04T16:40Z (#1663)')).toEqual({ kind: 'deportes', marca: '2026-12-04T16:40' })
  })
  it('no cierra humanos, Dependabot, los números protegidos ni otro servicio', () => {
    const asuntos = ['chore(data): actualizar itv 2026-12-04T08:21Z (#1635)', 'chore(data): actualizar deportes 2026-12-04T16:40Z (#1663)', 'chore(data): publicar guardias oficiales de Girona del 4 de diciembre (#1637)']
    const abiertos = [
      propuesta(),
      propuesta({ number: 1668, title: 'chore(data): actualizar deportes 2026-12-04T17:48Z', headRef: 'datos/deportes-99-1' }),
      propuesta({ number: 1669, title: 'fix(runtime): otra cosa', user: { login: 'ioritzarroyuelos-ai', id: 267720959, type: 'User' }, headRef: 'fix/otra' }),
      propuesta({ number: 22, title: 'ci(deps): bump actions/checkout from 5 to 6', user: { login: 'dependabot[bot]', id: 49699333, type: 'Bot' }, headRef: 'dependabot/npm_and_yarn/checkout-6' }),
      ...[...NUNCA_CERRAR].map(number => propuesta({ number })),
      propuesta({ number: 50, title: 'chore(data): actualizar precios 2020-01-01T00:00Z', headRef: 'datos/precios-1-1' }),
      propuesta({ number: 51, headRepo: 'otro/repo' }),
      propuesta({ number: 52, baseRef: 'develop' }),
      propuesta({ number: 53, headRef: 'feature/itv' }),
      propuesta({ number: 54, title: 'chore(data): actualizar servicios-publicos 2026-12-01T00:00Z', headRef: 'datos/servicios-publicos-3-1' }),
    ]
    const plan = planear(abiertos, asuntos)
    expect(plan.cerrar.map(d => d.pr.number)).toEqual([100])
    expect(plan.cerrar.map(lineaCierre)).toEqual(['#100 itv 2026-12-01T00:00Z datos/itv-10-1'])
    expect(plan.decisiones.find(d => d.pr.number === 1668)?.motivo).toBe('vigente')
    expect(plan.decisiones.find(d => d.pr.number === 1669)?.cerrar).toBe(false)
    expect(plan.decisiones.filter(d => NUNCA_CERRAR.has(d.pr.number)).every(d => d.motivo === 'protegido' && !d.cerrar)).toBe(true)
    expect(SERVICIOS_DATOS).toContain('servicios-publicos')
    expect(ultimaMarcaPorServicio(asuntos).guardias).toBeUndefined()
    expect(decidirCierre(propuesta({ number: 54, title: 'chore(data): actualizar servicios-publicos 2026-12-01T00:00Z', headRef: 'datos/servicios-publicos-3-1' }), { 'servicios-publicos': '2026-12-04T09:04' }).cerrar).toBe(true)
  })
  it('reintenta un 5xx y distingue una fusión ya hecha', async () => {
    expect(esHttp5xx('HTTP 503: Bad Gateway')).toBe(true)
    expect(esHttp5xx('HTTP 422: Validation Failed')).toBe(false)
    expect(yaFusionado('Pull Request has already been merged')).toBe(true)
    expect(yaFusionado('Pull Request is not mergeable')).toBe(false)
    expect(autoNoPermitido('Auto merge is not allowed for this repository')).toBe(true)
    let n = 0
    await expect(conReintentos(() => { n++; const error = new Error('no') as Error & { stderr?: string }; error.stderr = 'HTTP 422'; throw error }, { intentos: 4 })).rejects.toThrow('no')
    expect(n).toBe(1)
    n = 0
    await expect(conReintentos(() => {
      n++
      if (n < 3) { const error = new Error('caida') as Error & { stderr?: string }; error.stderr = 'HTTP 502: Bad Gateway'; throw error }
      return 'ok'
    }, { intentos: 4, esperar: async () => {} })).resolves.toBe('ok')
    expect(n).toBe(3)
  })
})

describe('reutilización del PR abierto por el publicador', () => {
  const branch = 'datos/chargers'
  const exacto = {
    number: 1735, state: 'open', user: bot, html_url: 'https://github.com/' + repo + '/pull/1735',
    head: { ref: branch, repo: { full_name: repo } },
    base: { ref: 'main', repo: { full_name: repo } },
  }
  it('usa la API REST con GET y el filtro propietario:rama', () => {
    expect(consultaPRDatos(repo, branch)).toEqual([
      'api', '--method', 'GET', 'repos/' + repo + '/pulls',
      '-f', 'state=open', '-f', 'base=main', '-f', 'head=ioritzarroyuelos-ai:datos/chargers',
      '-F', 'per_page=100',
    ])
  })
  it('ignora ramas con sufijo, forks, otras bases y PR cerrados', () => {
    expect(seleccionarPRDatos([
      { ...exacto, number: 1522, head: { ...exacto.head, ref: branch + '-46941600641-1' } },
      { ...exacto, head: { ...exacto.head, repo: { full_name: 'otra/persona' } } },
      { ...exacto, base: { ...exacto.base, ref: 'staging' } },
      { ...exacto, state: 'closed' },
      exacto,
    ], repo, branch)).toEqual(exacto)
  })
  it('falla sin tocar propuestas de otras personas o respuestas ambiguas', () => {
    expect(seleccionarPRDatos([], repo, branch)).toBeNull()
    expect(() => seleccionarPRDatos({}, repo, branch)).toThrow()
    expect(() => seleccionarPRDatos([{ ...exacto, user: { ...bot, id: 1 } }], repo, branch)).toThrow()
    expect(() => seleccionarPRDatos([exacto, { ...exacto, number: 1 }], repo, branch)).toThrow()
  })
})
