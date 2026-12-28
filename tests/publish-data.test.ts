import { afterEach, describe, expect, it, vi } from 'vitest'
import { execFileSync, process } from './helpers/process.mjs'
vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }))
vi.mock('node:fs', () => ({ appendFileSync: vi.fn() }))
const reloj = vi.hoisted(() => ({ ms: 0 }))
vi.mock('node:timers/promises', () => ({ setTimeout: async (ms: number) => { reloj.ms += ms } }))
const calls: string[][] = []
const listaPR = (args: string[]) => args[0] === 'api' && args.includes('repos/test/repo/pulls')
const borrador = (number: number, user = { login: 'espanautildatos-ioritzarroyuelos[bot]', id: 352320937, type: 'Bot' }) => ({
  number, user, state: 'open', html_url: 'https://github.com/test/repo/pull/' + number,
  head: { ref: 'datos/itv', repo: { full_name: 'test/repo' } },
  base: { ref: 'main', repo: { full_name: 'test/repo' } },
})
async function ejecuta({ servicio = 'itv', demora = 0, preparacion = 0, cambioHead = false,
  ref = 'refs/heads/main', files = 'public/data/itv.json', result = 'success', baseCambio = false, retrasoHead = 0, abiertos = [] as any[], remoto = '', auto = false, duplicate = false, falloHttp = null as null | { codigo: number, veces: number } } = {}) {
  vi.resetModules()
  reloj.ms = 0
  const inicio = Date.parse(servicio === 'transporte' ? '2026-12-28T06:49:42Z' : '2026-12-28T06:23:02Z')
  vi.spyOn(Date, 'now').mockImplementation(() => inicio + reloj.ms)
  vi.stubEnv('GITHUB_JOB', 'fetch')
  vi.stubEnv('GITHUB_REPOSITORY', 'test/repo')
  vi.stubEnv('GITHUB_REF', ref)
  vi.stubEnv('GITHUB_RUN_ID', '1234')
  vi.stubEnv('GITHUB_RUN_ATTEMPT', '1')
  vi.stubEnv('GITHUB_OUTPUT', '')
  vi.stubEnv('GH_TOKEN', 'identidad-simulada-no-secreta')
  vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'publish-data.mjs', servicio])
  vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('fin correcto') })
  calls.length = 0
  let reconciliado = false
  let consultasHead = 0
  let consultasPR = 0
  let fallos = falloHttp?.veces ?? 0
  vi.mocked(execFileSync).mockImplementation(((cmd: string, args: string[]) => {
    calls.push([cmd, ...args])
    if (args[0] === 'api' && args.includes('--repo')) throw Error('gh api no admite --repo')
    if (args[0] === 'api' && args[1] === 'repos/test/repo/actions/runs/1234/attempts/1/jobs') {
      return JSON.stringify({ jobs: [{ name: 'fetch', status: 'in_progress', started_at: new Date(inicio - preparacion).toISOString(),
        steps: [{ name: 'Crear identidad temporal del robot', started_at: new Date(inicio - 7000).toISOString() }] }] })
    }
    if (falloHttp && cmd === 'gh' && listaPR(args) && fallos > 0) {
      fallos--
      const error = new Error('HTTP ' + falloHttp.codigo) as Error & { stderr?: string }
      error.stderr = 'HTTP ' + falloHttp.codigo + ': fallo transitorio'
      throw error
    }
    if (args[0] === 'diff') return files
    if (args[0] === 'rev-parse') return 'sha-validado'
    if (args[0] === 'ls-remote') return remoto
    if (listaPR(args)) return JSON.stringify(duplicate && consultasPR++ === 0 ? [] : abiertos)
    if (args[0] === 'api' && args.slice(1).join(' ') === 'repos/test/repo --jq .allow_auto_merge') return auto ? 'true' : 'false'
    if (args[0] === 'pr' && args[1] === 'create') {
      if (duplicate) throw Error('A pull request for branch already exists')
      return 'https://github.com/test/repo/pull/1'
    }
    if (args[0] === 'pr' && args[1] === 'update-branch') reconciliado = true
    if (cambioHead && args[0] === 'pr' && args[1] === 'view') return JSON.stringify({ headRefOid: 'otro-sha', baseRefOid: 'nuevo-main' })
    if (args[0] === 'pr' && args[1] === 'view') return JSON.stringify({
      baseRefOid: baseCambio ? 'nuevo-main' : 'sha-validado',
      headRefOid: reconciliado && consultasHead++ >= retrasoHead ? 'sha-reconciliado' : 'sha-validado',
      mergeStateStatus: baseCambio && !reconciliado ? 'BEHIND' : 'CLEAN',
    })
    if (args[0] === 'run' && args[1] === 'list') {
      if (args.includes('security.yml') && reloj.ms < demora) return JSON.stringify([{ status: 'in_progress' }])
      return JSON.stringify([{ status: 'completed', conclusion: reconciliado || args.includes('ci.yml') ? 'success' : result, databaseId: 12 }])
    }
    return ''
  }) as any)
  // Importación del ejecutable: aquí GitHub/git están simulados; la verificación
  // end-to-end del flujo se hace con una actualización real tras publicar el código.
  // @ts-expect-error Ejecutable Node sin API TypeScript pública.
  return import('../scripts/publish-data.mjs')
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })
describe('robot de datos protegido', () => {
  it.each([{ servicio: 'itv', segundos: 25 }, { servicio: 'transporte', segundos: 39 }])('espera a Seguridad más de 42 minutos en $servicio', async ({ servicio, segundos }) => {
    const demora = (42 * 60 + segundos) * 1000
    await expect(ejecuta({ servicio, demora })).rejects.toThrow('fin correcto')
    expect(reloj.ms).toBeGreaterThanOrEqual(demora)
    expect(calls.filter(c => c.includes('merge'))).toHaveLength(1)
    expect(calls.filter(c => c[1] === 'api').every(c => !c.includes('--repo'))).toBe(true)
  })
  it('hace la última consulta al agotar el tiempo disponible de la identidad', async () => {
    const demora = 58 * 60000 - 7000
    await expect(ejecuta({ demora })).rejects.toThrow('fin correcto')
    expect(reloj.ms).toBe(demora)
  })
  it('descuenta la preparación del trabajo y no publica si sigue pendiente', async () => {
    await expect(ejecuta({ servicio: 'transporte', preparacion: 45 * 60000, demora: 44 * 60000 })).rejects.toThrow('dentro del plazo')
    expect(reloj.ms).toBe(43 * 60000)
    expect(calls.some(c => c.includes('merge'))).toBe(false)
  })
  it('si la base cambia en la última consulta no fusiona con las pruebas de la base anterior', async () => {
    await expect(ejecuta({ demora: 58 * 60000 - 7000, baseCambio: true })).rejects.toThrow('La base ha cambiado')
    expect(calls.some(c => c.includes('update-branch') || c.includes('merge'))).toBe(false)
  })
  it.each(['failure', 'cancelled'])('detiene la publicación tras 42 minutos si Seguridad termina con %s', async result => {
    await expect(ejecuta({ result, auto: true, demora: 42 * 60000 + 39000 })).rejects.toThrow(result)
    expect(calls.some(c => c.includes('--disable-auto'))).toBe(true)
    expect(calls.some(c => c.includes('--squash') && !c.includes('--auto'))).toBe(false)
  })
  it('no incorpora una propuesta que ha cambiado durante la espera', async () => {
    await expect(ejecuta({ cambioHead: true, demora: 42 * 60000 })).rejects.toThrow('Ha cambiado la propuesta')
    expect(calls.some(c => c.includes('update-branch') || c.includes('merge'))).toBe(false)
  })
  it('no publica desde una rama de código', async () => {
    await expect(ejecuta({ ref: 'refs/heads/fix/codigo' })).rejects.toThrow('partiendo de main')
    expect(calls).toEqual([])
  })
  it('rechaza cambios de código aunque estuvieran preparados por error', async () => {
    await expect(ejecuta({ files: 'public/data/itv.json\nsrc/index.tsx' })).rejects.toThrow('fuera de public/data')
    expect(calls.some(c => c.includes('push'))).toBe(false)
  })
  it('deja el PR sin fusionar si falla una comprobación', async () => {
    await expect(ejecuta({ result: 'failure' })).rejects.toThrow('quedan en el PR')
    expect(calls.some(c => c.includes('merge'))).toBe(false)
  })
  it('fusiona solo el commit comprobado por CI y Security', async () => {
    await expect(ejecuta()).rejects.toThrow('fin correcto')
    expect(calls.filter(c => c[1] === 'workflow' && c[2] === 'run')).toHaveLength(0)
    const comprobaciones = calls.filter(c => c[1] === 'run' && c[2] === 'list')
    expect(comprobaciones).toHaveLength(2)
    expect(comprobaciones.every(c => c.includes('pull_request') && c.includes('sha-validado'))).toBe(true)
    expect(calls.some(c => c[1] === 'auth' && c[2] === 'setup-git')).toBe(true)
    expect(calls.find(c => c[1] === 'pr' && c[2] === 'merge')).toContain('--match-head-commit')
    expect(calls.find(c => c[1] === 'pr' && c[2] === 'merge')).toContain('sha-validado')
    expect(calls.some(c => c.includes('datos/itv'))).toBe(true)
    expect(calls.some(c => c.some(a => String(a).includes('datos/itv-1234')))).toBe(false)
    expect(calls.some(c => c.includes('--auto'))).toBe(false)
    expect(calls.some(c => c[0] === 'git' && c[1] === 'push' && c.at(-1) === 'main')).toBe(false)
  })
  it('si main cambia durante la lectura, reconcilia sin conflictos y repite ambos controles sobre el SHA nuevo', async () => {
    await expect(ejecuta({result:'failure',baseCambio:true})).rejects.toThrow('fin correcto')
    expect(calls.filter(c=>c[1]==='pr'&&c[2]==='update-branch')).toHaveLength(1)
    expect(calls.filter(c=>c[1]==='run'&&c[2]==='list'&&c.includes('sha-reconciliado'))).toHaveLength(2)
    expect(calls.find(c=>c[1]==='pr'&&c[2]==='merge')).toContain('sha-reconciliado')
    expect(calls.flat()).not.toContain('--admin')
  })
  it('espera a que GitHub confirme el SHA nuevo cuando el rebase es asíncrono', async () => {
    await expect(ejecuta({result:'failure',baseCambio:true,retrasoHead:3})).rejects.toThrow('fin correcto')
    expect(calls.filter(c=>c[1]==='pr'&&c[2]==='update-branch')).toHaveLength(1)
    expect(calls.filter(c=>c[1]==='run'&&c[2]==='list'&&c.includes('sha-reconciliado'))).toHaveLength(2)
    expect(calls.find(c=>c[1]==='pr'&&c[2]==='merge')).toContain('sha-reconciliado')
  })
  it('conserva el PR sin fusionar si GitHub no llega a confirmar el rebase', async () => {
    await expect(ejecuta({result:'failure',baseCambio:true,retrasoHead:100})).rejects.toThrow('aún no confirma')
    expect(calls.some(c=>c[1]==='pr'&&c[2]==='merge')).toBe(false)
  })
  it('reutiliza la rama datos/<servicio> y el PR abierto del robot', async () => {
    const remoto = 'a'.repeat(40) + '\trefs/heads/datos/itv'
    await expect(ejecuta({ remoto, abiertos: [borrador(7)] })).rejects.toThrow('fin correcto')
    expect(calls.some(c => c[1] === 'pr' && c[2] === 'create')).toBe(false)
    expect(calls.some(c => c[1] === 'pr' && c[2] === 'edit' && c.includes('7'))).toBe(true)
    expect(calls.find(c => c[0] === 'git' && c[1] === 'push')).toContain('--force-with-lease=refs/heads/datos/itv:' + 'a'.repeat(40))
    expect(calls.find(c => c[1] === 'pr' && c[2] === 'merge')).toContain('https://github.com/test/repo/pull/7')
    expect(calls.some(c => c[0] === 'git' && c[1] === 'push' && c.at(-1) === 'main')).toBe(false)
  })
  it('si otro proceso abrió el PR entre consultas, reutiliza ese mismo PR', async () => {
    await expect(ejecuta({ duplicate: true, abiertos: [borrador(7)] })).rejects.toThrow('fin correcto')
    expect(calls.filter(c => listaPR(c.slice(1)))).toHaveLength(2)
    expect(calls.filter(c => c[1] === 'pr' && c[2] === 'create')).toHaveLength(1)
    expect(calls.find(c => c[1] === 'pr' && c[2] === 'merge')).toContain('https://github.com/test/repo/pull/7')
  })
  it('no reescribe una rama de datos ocupada por otra persona', async () => {
    await expect(ejecuta({ abiertos: [borrador(9, {login: 'ioritzarroyuelos-ai', id: 3, type: 'User'})] })).rejects.toThrow('no es del robot')
    expect(calls.some(c => c[0] === 'git' && c[1] === 'push')).toBe(false)
    expect(calls.some(c => c[1] === 'pr' && c[2] === 'create')).toBe(false)
  })
  it('arma la fusión automática solo cuando el repositorio la permite y aun así fusiona el SHA comprobado', async () => {
    await expect(ejecuta({ auto: true })).rejects.toThrow('fin correcto')
    const fusiones = calls.filter(c => c[1] === 'pr' && c[2] === 'merge')
    expect(fusiones.some(c => c.includes('--auto') && c.includes('sha-validado'))).toBe(true)
    expect(fusiones.some(c => c.includes('--squash') && !c.includes('--auto') && c.includes('sha-validado'))).toBe(true)
    expect(calls.flat()).not.toContain('--admin')
  })
  it('desarma la fusión automática si un check falla, y no fusiona', async () => {
    await expect(ejecuta({ auto: true, result: 'failure' })).rejects.toThrow('quedan en el PR')
    const fusiones = calls.filter(c => c[1] === 'pr' && c[2] === 'merge')
    expect(fusiones.some(c => c.includes('--disable-auto'))).toBe(true)
    expect(fusiones.some(c => c.includes('--squash') && !c.includes('--auto'))).toBe(false)
  })
  it('reintenta un HTTP 5xx de gh', async () => {
    await expect(ejecuta({ falloHttp: { codigo: 502, veces: 2 } })).rejects.toThrow('fin correcto')
    expect(calls.filter(c => listaPR(c.slice(1)))).toHaveLength(3)
  })
  it('no reintenta un HTTP 4xx de gh', async () => {
    await expect(ejecuta({ falloHttp: { codigo: 422, veces: 1 } })).rejects.toThrow('HTTP 422')
    expect(calls.filter(c => listaPR(c.slice(1)))).toHaveLength(1)
    expect(calls.some(c => c[0] === 'git' && c[1] === 'push')).toBe(false)
  })
})
