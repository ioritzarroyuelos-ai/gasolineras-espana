// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { execFile, execFileSync } from 'node:child_process'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { createServer } from 'node:http'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { tmpdir } from 'node:os'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { dirname, join, resolve } from 'node:path'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { pathToFileURL } from 'node:url'
// @ts-expect-error Los tests usan Node; la aplicación usa tipos de Workers.
import { env as entorno, execPath } from 'node:process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error Ejecutable Node sin API TypeScript pública.
import { cambioSoloDatos, esDato, gitEn, soloDatos } from '../scripts/solo-datos.mjs'
// @ts-expect-error Ejecutable Node sin API TypeScript pública.
import { avisoSeguridad } from '../scripts/aviso-seguridad.mjs'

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
const fusionDe = (rama: string) => { git('checkout', '-q', '-f', '--detach', main); git('merge', '-q', '--no-ff', '--no-verify', '-m', 'fusión', rama) }
const decide = (evento: string, base?: string): boolean => cambioSoloDatos({ evento, base }, gitEn(repo, env))
let main = ''

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), 'solo-datos-'))
  git('init', '-q', '-b', 'main')
  commit('inicio', 'src/app.ts', 'src/queda.ts', 'package-lock.json', 'public/data/precios.json', 'public/data/viejo.json', 'public/static/logo.svg')
  git('checkout', '-q', '-b', 'datos'); commit('datos', 'public/data/precios.json', 'public/data/nuevo/á b.json', 'public/data/mapa.geojson'); git('rm', '-q', 'public/data/viejo.json'); git('commit', '-q', '--no-verify', '-m', 'borra un dato')
  git('checkout', '-q', '-b', 'mixto', 'main'); commit('mixto', 'public/data/precios.json', 'package-lock.json')
  git('checkout', '-q', '-b', 'movido', 'main'); git('mv', 'src/app.ts', 'public/data/app.ts'); git('commit', '-q', '--no-verify', '-m', 'movido')
  git('checkout', '-q', '-b', 'estatico', 'main'); commit('estatico', 'public/static/logo.svg')
  git('checkout', '-q', '-b', 'vacio', 'main'); git('commit', '-q', '--no-verify', '--allow-empty', '-m', 'vacío')
  // Lo que no es un dato aunque esté en la carpeta de datos.
  for (const [rama, fichero] of [['programa', 'public/data/mod.js'], ['pagina', 'public/data/index.html'], ['lockfile', 'public/data/x/package-lock.json'], ['sbom', 'public/data/web.cdx.json'], ['osv', 'public/data/x/osv-scanner-custom.json'], ['sin-extension', 'public/data/json']]) {
    git('checkout', '-q', '-b', rama, 'main'); commit(rama, 'public/data/precios.json', fichero)
  }
  // El índice cambia sin tocar el disco: se descarta la diferencia antes de cambiar de rama.
  git('checkout', '-q', '-b', 'ejecutable', 'main'); git('update-index', '--chmod=+x', 'public/data/precios.json'); git('commit', '-q', '--no-verify', '-m', 'ejecutable'); git('reset', '-q', '--hard')
  git('checkout', '-q', '-f', '-b', 'enlace', 'main')
  git('update-index', '--add', '--cacheinfo', `120000,${git('rev-parse', 'HEAD:src/app.ts')},public/data/enlace.json`); git('commit', '-q', '--no-verify', '-m', 'enlace'); git('reset', '-q', '--hard')
  git('checkout', '-q', '-f', 'main')
  // main avanza con código mientras los PR esperan: no cuenta como cambio del PR.
  git('checkout', '-q', 'main'); main = commit('main avanza', 'src/queda.ts')
}, 60000)
afterAll(() => rmSync(repo, { recursive: true, force: true }))

describe('qué cambios son solo de datos', () => {
  it('qué ficheros son datos', () => {
    for (const dato of ['public/data/a.json', 'public/data/b/c.JSON', 'public/data/mapa.geojson', 'public/data/deportes/manifest.json', 'public/data/bloqueos.json']) expect(esDato(dato)).toBe(true)
    for (const otro of ['src/a.ts', 'public/database.json', 'public/datax/a.json', 'x/public/data/a.json', 'package-lock.json',
      'public/data/mod.js', 'public/data/index.html', 'public/data/a.json.js', 'public/data/json', 'public/data/a.svg',
      'public/data/package.json', 'public/data/x/Package-Lock.json', 'public/data/npm-shrinkwrap.json', 'public/data/packages.lock.json',
      'public/data/composer.json', 'public/data/bom.json', 'public/data/x/osv-scanner-custom.json', 'public/data/osv-scanner.json', 'public/data/mi-osv-scanner-custom.json', 'public/data/deps.json', 'public/data/cdx.json', 'public/data/spdx.json', 'public/data/web.cdx.json', 'public/data/web.spdx.json', 'public/data/app.deps.json']) expect(esDato(otro)).toBe(false)
  })
  it('la lista de cambios: solo ficheros normales de datos', () => {
    const dato = { ruta: 'public/data/a.json', modo: '100644' }
    expect(soloDatos([dato, { ruta: 'public/data/b.json', modo: '000000' }])).toBe(true)
    for (const otros of [[], [dato, { ruta: 'src/a.ts', modo: '100644' }], [dato, { ruta: 'public/data/mod.js', modo: '100644' }],
      [{ ...dato, modo: '100755' }], [{ ...dato, modo: '120000' }], [{ ...dato, modo: '160000' }]]) expect(soloDatos(otros)).toBe(false)
  })
  it('un PR de datos lo es aunque main haya avanzado con código', () => {
    fusionDe('datos')
    expect(decide('pull_request')).toBe(true)
  })
  it.each(['mixto', 'movido', 'estatico', 'vacio', 'programa', 'pagina', 'lockfile', 'sbom', 'osv', 'sin-extension', 'ejecutable', 'enlace'])('un PR «%s» no lo es', rama => {
    fusionDe(rama)
    expect(decide('pull_request')).toBe(false)
  })
  it('sin la fusión del PR no se puede saber: no lo es', () => {
    git('checkout', '-q', '-f', '--detach', 'datos')
    expect(decide('pull_request')).toBe(false)
  })
  it('un push a main que solo trae datos lo es; con código, no', () => {
    git('checkout', '-q', '-f', '--detach', main)
    const antes = main, datos = commit('push de datos', 'public/data/precios.json')
    expect(decide('push', antes)).toBe(true)
    commit('push de código', 'src/app.ts')
    expect(decide('push', datos)).toBe(false)
    expect(decide('push', antes)).toBe(false)
  })
  it('un push de varios commits de datos lo es aunque la descarga sea superficial', () => {
    git('checkout', '-q', '-f', '-B', 'varios', main)
    const antes = commit('antes', 'public/data/precios.json')
    commit('datos 1', 'public/data/precios.json'); commit('datos 2', 'public/data/otro.json'); commit('datos 3', 'public/data/precios.json')
    git('config', 'uploadpack.allowAnySHA1InWant', 'true')
    const copia = mkdtempSync(join(tmpdir(), 'solo-datos-copia-'))
    try {
      execFileSync('git', ['clone', '-q', '--depth', '2', '--branch', 'varios', pathToFileURL(repo).href, join(copia, 'r')], { env })
      const decideEn = (base: string): boolean => cambioSoloDatos({ evento: 'push', base }, gitEn(join(copia, 'r'), env))
      expect(gitEn(join(copia, 'r'), env)('cat-file', '-e', `${antes}^{commit}`)).toBeNull()
      expect(decideEn(antes)).toBe(true)
      // Con código en medio sigue sin serlo, y una base que no existe tampoco.
      expect(decideEn(git('rev-parse', 'main~1'))).toBe(false)
      expect(decideEn('f'.repeat(40))).toBe(false)
    } finally { rmSync(copia, { recursive: true, force: true }) }
  })
  it('un push de más de cincuenta commits encuentra su base, y ve el código que haya en medio', () => {
    git('checkout', '-q', '-f', '-B', 'muchos', main)
    const antesDeTodo = commit('código antes', 'src/queda.ts'), antes = commit('antes', 'public/data/precios.json')
    // 60 commits de datos encadenados sin tocar el disco.
    const arbol = git('rev-parse', `${commit('datos', 'public/data/precios.json')}^{tree}`)
    let cabeza = git('rev-parse', 'HEAD')
    for (let i = 0; i < 60; i++) cabeza = git('commit-tree', arbol, '-p', cabeza, '-m', `datos ${i}`)
    git('reset', '-q', '--hard', cabeza)
    git('config', 'uploadpack.allowAnySHA1InWant', 'true')
    const copia = mkdtempSync(join(tmpdir(), 'solo-datos-copia-'))
    try {
      execFileSync('git', ['clone', '-q', '--depth', '2', '--branch', 'muchos', pathToFileURL(repo).href, join(copia, 'r')], { env })
      const enCopia = gitEn(join(copia, 'r'), env)
      expect(enCopia('cat-file', '-e', `${antes}^{commit}`)).toBeNull()
      expect(cambioSoloDatos({ evento: 'push', base: antes }, enCopia)).toBe(true)
      expect(cambioSoloDatos({ evento: 'push', base: antesDeTodo }, enCopia)).toBe(true)
      expect(cambioSoloDatos({ evento: 'push', base: git('rev-parse', `${antesDeTodo}~1`) }, enCopia)).toBe(false)
    } finally { rmSync(copia, { recursive: true, force: true }) }
  }, 60000)
  it('un push sin base conocida o que reescribe el historial no lo es', () => {
    git('checkout', '-q', '-f', '--detach', 'datos')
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
    const lee = (flujo: string): string => readFileSync(resolve('.github/workflows', flujo), 'utf8').replaceAll('\r\n', '\n')
    const ci = lee('ci.yml'), seguridad = lee('security.yml')
    for (const flujo of [ci, seguridad]) {
      expect(flujo).toContain('node scripts/solo-datos.mjs >> "$GITHUB_OUTPUT"')
      expect(flujo).toContain("BASE_SHA: ${{ github.event.before }}")
    }
    // Cada trabajo que consulta el cambio descarga también el commit anterior.
    for (const [flujo, veces] of [[ci, 1], [seguridad, 2]] as const) {
      expect(flujo.split('node scripts/solo-datos.mjs').length - 1).toBe(veces)
      expect(flujo.split('fetch-depth: 2').length - 1).toBe(veces)
      // npm audit solo se perdona con la respuesta del paso anterior.
      expect(flujo.split("SOLO_DATOS: ${{ steps.cambio.outputs.solo_datos }}").length - 1).toBe(1)
      expect(flujo).toContain(`          if npm audit --omit=dev --audit-level=moderate; then exit 0; fi\n          if [ "$SOLO_DATOS" = 'true' ]; then\n            echo '::warning::`)
      expect(flujo.split("            exit 0\n          fi\n          exit 1\n").length - 1).toBe(1)
    }
    expect(seguridad).toContain("      - name: Run OSV-Scanner\n        # En un cambio que solo trae datos el hallazgo queda como aviso.\n        continue-on-error: ${{ steps.cambio.outputs.solo_datos == 'true' }}\n        uses: google/osv-scanner-action/")
    // Los nombres de los controles obligatorios no cambian.
    for (const nombre of ['name: npm audit (moderate+ runtime)', 'name: gitleaks (secret scan)', 'name: OSV-Scanner (CVE lockfile)']) expect(seguridad).toContain(nombre)
    expect(ci).toContain('name: typecheck · test · build')
    // Un solo aviso diario, que espera a los tres controles y se ejecuta aunque fallen.
    expect(seguridad).toContain("\n  avisar:\n    name: Aviso de la revisión diaria\n    # Un solo mensaje con los controles que han fallado, sea cual sea.\n    needs: [npm-audit, gitleaks, osv-scan]\n    if: always() && github.event_name == 'schedule'\n")
    expect(seguridad).toContain('RESULTADOS: ${{ toJSON(needs) }}')
    expect(seguridad.split('secrets.TELEGRAM_BOT_TOKEN').length - 1).toBe(1)
  })
  it('el aviso diario nombra cada control que falla, y calla si todo va bien', () => {
    const bien = { result: 'success' }, mal = { result: 'failure' }
    expect(avisoSeguridad({ 'npm-audit': bien, gitleaks: bien, 'osv-scan': bien })).toBeNull()
    expect(avisoSeguridad({})).toBeNull()
    const soloOsv = avisoSeguridad({ 'npm-audit': bien, gitleaks: bien, 'osv-scan': mal }, 'https://example.test/run')
    expect(soloOsv).toContain('ha fallado en OSV-Scanner.')
    expect(soloOsv).not.toContain('npm audit')
    expect(soloOsv.endsWith('\nhttps://example.test/run')).toBe(true)
    expect(avisoSeguridad({ 'npm-audit': mal, gitleaks: bien, 'osv-scan': bien })).toContain('ha fallado en npm audit.')
    expect(avisoSeguridad({ 'npm-audit': mal, gitleaks: { result: 'cancelled' }, 'osv-scan': mal })).toContain('ha fallado en npm audit, gitleaks, OSV-Scanner.')
  })
  it('el aviso se envía una vez y un rechazo de Telegram no rompe la revisión', async () => {
    const recibidos: string[] = []
    let estado = 200
    const servidor = createServer((req: any, res: any) => { let cuerpo = ''; req.on('data', (d: any) => cuerpo += d); req.on('end', () => { recibidos.push(req.url + ' ' + cuerpo); res.statusCode = estado; res.end('{}') }) })
    await new Promise<void>(listo => servidor.listen(0, '127.0.0.1', listo))
    const script = resolve('scripts/aviso-seguridad.mjs')
    const ejecuta = (RESULTADOS: string, extra: Record<string, string> = {}) => new Promise<string>((bien, mal) => execFile(execPath, [script], { env: { ...env, RESULTADOS, RUN_URL: 'https://example.test/run', TELEGRAM_BOT_TOKEN: 'ficha', TELEGRAM_CHAT_ID: '7', TELEGRAM_API: `http://127.0.0.1:${servidor.address().port}`, ...extra }, encoding: 'utf8' }, (error: any, salida: string) => error ? mal(error) : bien(salida)))
    try {
      const falla = JSON.stringify({ 'npm-audit': { result: 'success' }, gitleaks: { result: 'success' }, 'osv-scan': { result: 'failure' } })
      expect(await ejecuta(falla)).toContain('Aviso enviado.')
      expect(recibidos).toHaveLength(1)
      expect(recibidos[0]).toContain('/botficha/sendMessage chat_id=7&text=')
      expect(decodeURIComponent(recibidos[0].replace(/\+/g, ' '))).toContain('ha fallado en OSV-Scanner.')
      estado = 403
      expect(await ejecuta(falla)).toContain('::warning::No se pudo enviar el aviso por Telegram: HTTP 403')
      expect(await ejecuta(JSON.stringify({ 'npm-audit': { result: 'success' } }))).toContain('no hay aviso')
      expect(await ejecuta(falla, { TELEGRAM_BOT_TOKEN: '' })).toContain('::warning::TELEGRAM_* no configurado')
      expect(recibidos).toHaveLength(2)
    } finally { servidor.close() }
  })
})
