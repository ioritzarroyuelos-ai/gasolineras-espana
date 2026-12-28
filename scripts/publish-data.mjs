// Publica únicamente datos mediante un PR reutilizable y pruebas reales.
// Una rama estable datos/<servicio> y, si ya está abierta, su mismo PR.
// Un fallo o un tiempo agotado no abre otra propuesta: la siguiente ejecución la actualiza.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { setTimeout as pausa } from 'node:timers/promises'
import { SERVICIOS_DATOS, ramaDatos, consultaPRDatos, seleccionarPRDatos, conReintentos, textoError, yaFusionado, autoYaArmado, autoNoPermitido } from './lib/prs-datos.mjs'

const repo = process.env.GITHUB_REPOSITORY
const inicioPublicacion = Date.now()
const kind = process.argv[2]
if (process.env.GITHUB_REF !== 'refs/heads/main') throw Error('Los robots solo pueden publicar partiendo de main')
if (!repo || !SERVICIOS_DATOS.includes(kind) || !/^\d+$/.test(process.env.GITHUB_RUN_ID || '')) throw Error('Contexto de publicación no válido')
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const git = args => run('git', args)
const gh = (args, opciones) => conReintentos(() => Promise.resolve(run('gh', opciones?.repo === false ? args : [...args, '--repo', repo])), { esperar: pausa })
const files = git(['diff', '--cached', '--name-only']).split('\n').filter(Boolean)
const output = value => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'changed=' + value + '\n') }
if (!files.length) { output(false); console.log('Sin cambios en los datos'); process.exit(0) }
if (files.some(f => !f.startsWith('public/data/'))) throw Error('El robot intentó publicar un fichero fuera de public/data')
if (!process.env.GH_TOKEN) throw Error('Falta la identidad de la aplicación del robot')

const branch = ramaDatos(kind)
const title = `chore(data): actualizar ${kind} ${new Date().toISOString().slice(0, 16)}Z`
const body = 'Actualización automática de los datos de las fuentes publicadas. Solo se incorpora tras superar CI (tipos, pruebas, navegador y rendimiento) y Security. Si falla una fuente, se conserva su última copia válida.'
async function buscarPR() {
  const lista = JSON.parse(await gh(consultaPRDatos(repo, branch), { repo: false }))
  return seleccionarPRDatos(lista, repo, branch)
}

function shaRemota(salida) {
  const linea = salida.split('\n').map(l => l.trim()).find(Boolean)
  if (!linea) return ''
  const shaRemoto = linea.split(/\s+/)[0]
  if (!/^[0-9a-f]{40}$/.test(shaRemoto)) throw Error('Referencia remota de la rama de datos no válida')
  return shaRemoto
}

const propia = await buscarPR()
git(['config', 'user.name', 'github-actions[bot]'])
git(['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'])
// El índice ya trae solo public/data, preparado sobre main. La rama queda en ese commit.
git(['switch', '-C', branch])
let baseSha = git(['rev-parse', 'HEAD'])
git(['commit', '-m', title])
let sha = git(['rev-parse', 'HEAD'])
// checkout no conserva GITHUB_TOKEN. Git y gh usan la misma identidad de la App.
await gh(['auth', 'setup-git', '--hostname', 'github.com'], { repo: false })
const esperado = shaRemota(git(['ls-remote', '--heads', 'origin', 'refs/heads/' + branch]))
git(['push', '--set-upstream', '--force-with-lease=refs/heads/' + branch + ':' + esperado, 'origin', branch])

let url
if (propia) {
  await gh(['pr', 'edit', String(propia.number), '--title', title])
  url = propia.html_url || `https://github.com/${repo}/pull/${propia.number}`
  console.log('PR de datos reutilizado: ' + url)
} else {
  try {
    url = await gh(['pr', 'create', '--base', 'main', '--head', branch, '--title', title, '--body', body])
  } catch (error) {
    if (!/already exists/i.test(textoError(error))) throw error
    const otra = await buscarPR()
    if (!otra) throw error
    await gh(['pr', 'edit', String(otra.number), '--title', title])
    url = otra.html_url || `https://github.com/${repo}/pull/${otra.number}`
  }
  console.log('Propuesta de datos: ' + url)
}

// La fusión automática solo se arma si el repositorio la permite. Si no se puede
// leer o no está habilitada, se conserva la fusión explícita al terminar los checks.
let auto = false
try { auto = (await gh(['api', 'repos/' + repo, '--jq', '.allow_auto_merge'], { repo: false })).trim() === 'true' }
catch { console.log('No se pudo leer allow_auto_merge; se mantiene la fusión explícita.') }
let shaArmado = ''
async function asegurarAuto() {
  if (!auto || shaArmado === sha) return
  try {
    await gh(['pr', 'merge', url, '--auto', '--squash', '--delete-branch', '--match-head-commit', sha])
    shaArmado = sha
  } catch (error) {
    const texto = textoError(error)
    if (yaFusionado(texto) || autoYaArmado(texto)) { shaArmado = sha; return }
    if (autoNoPermitido(texto)) { auto = false; console.log('La fusión automática no está permitida; se mantiene la fusión explícita.'); return }
    throw error
  }
}
async function desarmarAuto() {
  if (!shaArmado) return
  try { await gh(['pr', 'merge', url, '--disable-auto']) }
  catch (error) { console.log('No se pudo desarmar la fusión automática: ' + textoError(error).split('\n')[0]) }
  shaArmado = ''
}

let actualizacionesBase = 0
async function actualizaBaseSiCambio(soloSiNecesario = false) {
  const pr = JSON.parse(await gh(['pr', 'view', url, '--json', 'baseRefOid,headRefOid,mergeStateStatus,state']))
  if (pr.headRefOid !== sha) {
    await desarmarAuto()
    throw Error('Ha cambiado la propuesta durante las comprobaciones. Se detiene la publicación.')
  }
  if (pr.state === 'MERGED') return 'fusionado'
  if (soloSiNecesario && pr.mergeStateStatus !== 'BEHIND') return false
  if (soloSiNecesario && (Date.now() >= limite || actualizacionesBase >= 2 || !pr.baseRefOid || pr.baseRefOid === baseSha)) {
    await desarmarAuto()
    throw Error('La base ha cambiado y no se puede volver a comprobar la propuesta dentro del plazo.')
  }
  if (!pr.baseRefOid || pr.baseRefOid === baseSha || actualizacionesBase >= 2) return false
  // Un robot largo puede empezar antes de que se publique otro bloque o arreglo.
  // GitHub solo reconcilia cambios sin conflictos; volvemos a comprobar el SHA
  // resultante completo. Nunca se fuerza la fusión ni se omite CI.
  await gh(['pr', 'update-branch', url, '--rebase'])
  let actualizado
  for (let intento = 0; intento < 12; intento++) {
    actualizado = JSON.parse(await gh(['pr', 'view', url, '--json', 'baseRefOid,headRefOid']))
    if (actualizado.headRefOid && actualizado.headRefOid !== sha) break
    if (intento < 11) await pausa(5000)
  }
  if (!actualizado?.headRefOid || actualizado.headRefOid === sha) throw Error('GitHub aún no confirma la actualización de la rama; el PR se conserva sin fusionar.')
  sha = actualizado.headRefOid
  baseSha = actualizado.baseRefOid
  actualizacionesBase++
  console.log('Main avanzó: se repiten las comprobaciones sobre la propuesta actualizada.')
  return true
}
function incorporado() {
  output(true)
  console.log('Datos incorporados tras pasar todas las pruebas. CI → Deploy verificará y publicará main.')
  process.exit(0)
}
async function plazoComprobaciones() {
  // Límites de los trabajos de descarga. Los demás duran más que la identidad
  // temporal, que se crea en el paso inmediatamente anterior a publicar.
  const minutos = { 'servicios-municipales': 60, 'servicios-publicos': 75, aparcamientos: 75,
    transporte: 90, deportes: 90, servicios: 120 }
  const { GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, GITHUB_JOB } = process.env
  let limite = inicioPublicacion + 60 * 60000
  try {
    const ruta = `repos/${repo}/actions/runs/${GITHUB_RUN_ID}/attempts/${GITHUB_RUN_ATTEMPT}/jobs`
    const { jobs } = JSON.parse(await gh(['api', ruta], { repo: false }))
    const trabajo = jobs.find(j => j.name === GITHUB_JOB && j.status === 'in_progress')
    const inicio = Date.parse(trabajo?.started_at)
    const identidad = Date.parse(trabajo?.steps?.find(s => s.name === 'Crear identidad temporal del robot')?.started_at)
    if (Number.isFinite(inicio) && minutos[kind]) limite = Math.min(limite, inicio + minutos[kind] * 60000)
    if (Number.isFinite(identidad)) limite = Math.min(limite, identidad + 60 * 60000)
  } catch { console.log('No se pudo consultar el inicio del trabajo. Se usa el plazo de la identidad temporal.') }
  // Reservar tiempo para la última consulta, revisar la base y fusionar.
  return limite - 2 * 60000
}
const limite = await plazoComprobaciones()
// La App dispara pull_request de forma nativa. Los checks de workflow_dispatch
// no satisfacen las reglas de una rama protegida, aunque salgan verdes.
while (true) {
  const ultimaConsulta = Date.now() >= limite
  await asegurarAuto()
  const checks = []
  for (const workflow of ['ci.yml', 'security.yml']) {
    const rows = JSON.parse(await gh(['run', 'list', '--workflow', workflow, '--branch', branch, '--commit', sha, '--event', 'pull_request', '--limit', '1', '--json', 'status,conclusion,databaseId']))
    checks.push(rows[0])
  }
  const failed = checks.find(c => c?.status === 'completed' && c.conclusion !== 'success')
  if (failed) {
    const reconciliado = failed.conclusion === 'failure' && Date.now() < limite && await actualizaBaseSiCambio()
    if (reconciliado === 'fusionado') incorporado()
    if (reconciliado) { await desarmarAuto(); continue }
    // Un check rojo no debe fusionarse aunque alguien relance el mismo commit.
    await desarmarAuto()
    throw Error(`Los datos quedan en el PR: comprobación ${failed.databaseId} ${failed.conclusion}`)
  }
  if (checks.every(c => c?.status === 'completed' && c.conclusion === 'success')) {
    const reconciliado = await actualizaBaseSiCambio(true)
    if (reconciliado === 'fusionado') incorporado()
    if (reconciliado) { await desarmarAuto(); continue }
    try {
      await gh(['pr', 'merge', url, '--squash', '--delete-branch', '--match-head-commit', sha])
    } catch (error) {
      if (!yaFusionado(textoError(error))) throw error
      console.log('El PR ya estaba fusionado.')
    }
    incorporado()
  }
  if (ultimaConsulta) break
  const restante = limite - Date.now()
  if (restante > 0) await pausa(Math.min(20000, restante))
}
if (shaArmado) console.log('La fusión automática sigue armada por si las comprobaciones terminan en verde.')
throw Error('Las comprobaciones no terminaron dentro del plazo. Se conserva el PR sin publicar datos sin validar.')
