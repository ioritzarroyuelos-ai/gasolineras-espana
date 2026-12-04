// Cierra solo PR chore(data) del robot espanautildatos superados por una copia
// posterior del mismo servicio que ya está en main.
// Sin --aplicar no cierra nada. Este cambio no programa ni activa el cierre real.
import { execFileSync } from 'node:child_process'
import { setTimeout as pausa } from 'node:timers/promises'
import { DATA_REPOSITORY } from './lib/data-clock-protocol.mjs'
import { NUNCA_CERRAR, esPRDelRobot, planear, lineaCierre, quiereAplicar, conReintentos } from './lib/prs-datos.mjs'

const repo = process.env.GITHUB_REPOSITORY || DATA_REPOSITORY
if (repo !== DATA_REPOSITORY) throw Error('La limpieza solo opera en el repositorio autorizado')
const aplicar = quiereAplicar(process.argv)
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const gh = args => conReintentos(() => Promise.resolve(run('gh', args).trim()), { esperar: pausa })

async function listarAbiertos() {
  const prs = []
  for (let page = 1; page <= 30; page++) {
    const lote = JSON.parse(await gh(['api', '--method', 'GET', `repos/${repo}/pulls?state=open&per_page=100&page=${page}`, '--jq', '[.[] | {number,title,user:{login:.user.login,id:.user.id,type:.user.type},headRef:.head.ref,baseRef:.base.ref,headRepo:.head.repo.full_name,baseRepo:.base.repo.full_name}]']))
    if (!Array.isArray(lote)) throw Error('Listado de PR inválido')
    prs.push(...lote)
    if (lote.length < 100) return prs
  }
  throw Error('Demasiados PR abiertos; no se simula un cierre parcial')
}

await run('git', ['fetch', '--no-tags', 'origin', 'main'])
const asuntos = run('git', ['log', 'origin/main', '--grep=^chore(data): actualizar ', '--pretty=%s']).split('\n').filter(Boolean)
const abiertos = await listarAbiertos()
const plan = planear(abiertos, asuntos)
for (const decision of plan.cerrar) {
  if (NUNCA_CERRAR.has(decision.pr.number) || !esPRDelRobot(decision.pr)) throw Error('La selección incluyó un PR que no se puede cerrar')
}
const vigentes = plan.decisiones.filter(d => d.motivo === 'vigente')
const protegidos = abiertos.filter(pr => NUNCA_CERRAR.has(pr.number)).map(pr => pr.number).sort((a, b) => a - b)
console.log('modo=' + (aplicar ? 'aplicar' : 'simulación'))
console.log('abiertos=' + abiertos.length)
console.log('superados=' + plan.cerrar.length)
console.log('vigentes=' + vigentes.length)
console.log('protegidos=' + (protegidos.map(n => '#' + n).join(' ') || '(ninguno)'))
console.log('---')
for (const decision of plan.cerrar) console.log(lineaCierre(decision))
if (!aplicar) {
  console.log('Simulación: no se ha cerrado ningún PR.')
  process.exit(0)
}
for (const decision of plan.cerrar) {
  const comentario = `Main ya tiene una copia posterior de ${decision.kind} (${decision.ultima}Z). Esta propuesta (${decision.marca}Z) queda superada y se cierra sin fusionar.`
  await gh(['pr', 'close', String(decision.pr.number), '--repo', repo, '--comment', comentario])
  console.log('cerrado #' + decision.pr.number)
  await pausa(300)
}
