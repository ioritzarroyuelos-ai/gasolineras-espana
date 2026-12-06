import { afterEach, describe, expect, it, vi } from 'vitest'
import { execFileSync, process } from './helpers/process.mjs'
vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }))
vi.mock('node:fs', () => ({ appendFileSync: vi.fn() }))
vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn().mockResolvedValue(undefined) }))
const calls: string[][] = []
const listaPR = (args: string[]) => args[0] === 'api' && args.includes('repos/test/repo/pulls')
const borrador = (number: number, user = { login: 'espanautildatos-ioritzarroyuelos[bot]', id: 352320937, type: 'Bot' }) => ({
  number, user, state: 'open', html_url: 'https://github.com/test/repo/pull/' + number,
  head: { ref: 'datos/itv', repo: { full_name: 'test/repo' } },
  base: { ref: 'main', repo: { full_name: 'test/repo' } },
})
async function ejecuta({ ref = 'refs/heads/main', files = 'public/data/itv.json', result = 'success', baseCambio = false, retrasoHead = 0, abiertos = [] as any[], remoto = '', auto = false, duplicate = false, falloHttp = null as null | { codigo: number, veces: number } } = {}) {
  vi.resetModules()
  vi.stubEnv('GITHUB_REPOSITORY', 'test/repo')
  vi.stubEnv('GITHUB_REF', ref)
  vi.stubEnv('GITHUB_RUN_ID', '1234')
  vi.stubEnv('GITHUB_RUN_ATTEMPT', '1')
  vi.stubEnv('GITHUB_OUTPUT', '')
  vi.stubEnv('GH_TOKEN', 'identidad-simulada-no-secreta')
  vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'publish-data.mjs', 'itv'])
  vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('fin correcto') })
  calls.length = 0
  let reconciliado = false
  let consultasHead = 0
  let consultasPR = 0
  let fallos = falloHttp?.veces ?? 0
  vi.mocked(execFileSync).mockImplementation(((cmd: string, args: string[]) => {
    calls.push([cmd, ...args])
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
    if (args[0] === 'api') return auto ? 'true' : 'false'
    if (args[0] === 'pr' && args[1] === 'create') {
      if (duplicate) throw Error('A pull request for branch already exists')
      return 'https://github.com/test/repo/pull/1'
    }
    if (args[0] === 'pr' && args[1] === 'update-branch') reconciliado = true
    if (args[0] === 'pr' && args[1] === 'view') return JSON.stringify({baseRefOid:baseCambio?'nuevo-main':'sha-validado',headRefOid:reconciliado && consultasHead++ >= retrasoHead?'sha-reconciliado':'sha-validado'})
    if (args[0] === 'run' && args[1] === 'list') return JSON.stringify([{ status: 'completed', conclusion: reconciliado?'success':result, databaseId: 12 }])
    return ''
  }) as any)
  // Importación del ejecutable: aquí GitHub/git están simulados; la verificación
  // end-to-end del flujo se hace con una actualización real tras publicar el código.
  // @ts-expect-error Ejecutable Node sin API TypeScript pública.
  return import('../scripts/publish-data.mjs')
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })
describe('robot de datos protegido', () => {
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
