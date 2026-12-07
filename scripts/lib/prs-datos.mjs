// Identidad del robot de datos y reglas para reutilizar o cerrar sus PR.
import { DATA_APP_BOT_ID, DATA_APP_SLUG, DATA_REPOSITORY } from './data-clock-protocol.mjs'

export const SERVICIOS_DATOS = ['prices', 'guardias', 'politica', 'tiempo', 'itv', 'chargers', 'municipios', 'deportes', 'servicios', 'transporte', 'servicios-publicos', 'aparcamientos', 'servicios-municipales']
export const LOGIN_BOT = DATA_APP_SLUG + '[bot]'
export const LOGIN_APP = 'app/' + DATA_APP_SLUG
// Números que no son chore(data) del robot. La identidad ya los excluye;
// esta lista es una segunda barrera por si un dato viniera mal formado.
export const NUNCA_CERRAR = new Set([2, 1665, 1666, 22, 24, 25, 32, 33, 512, 514, 621])
const TITULO = /^chore\(data\): actualizar ([a-z0-9-]+) (\d{4}-\d{2}-\d{2}T\d{2}:\d{2})Z(?: \(#\d+\))?$/

export function ramaDatos(kind) {
  return 'datos/' + kind
}

export function esHttp5xx(texto) {
  return /\bHTTP[\s/]+5\d\d\b/.test(String(texto))
}

export function textoError(error) {
  return [error?.stderr, error?.stdout, error?.message].map(v => Buffer.isBuffer(v) ? v.toString('utf8') : String(v ?? '')).join('\n')
}

export function yaFusionado(texto) {
  return /already merged|has already been merged/i.test(String(texto))
}

export function autoYaArmado(texto) {
  return /already (?:enabled|set to auto-merge)|auto-merge is already enabled/i.test(String(texto))
}

export function autoNoPermitido(texto) {
  return /auto[- ]?merge/i.test(String(texto)) && /not allowed|isn't allowed|is not enabled|disabled for this repository/i.test(String(texto))
}

export function quiereAplicar(argv) {
  return Array.isArray(argv) && argv.includes('--aplicar')
}

/** Reintenta solo respuestas HTTP 5xx. Un 4xx sale al primer intento. */
export async function conReintentos(accion, opciones = {}) {
  const intentos = opciones.intentos ?? 4
  const esperar = opciones.esperar ?? (async () => {})
  let ultimo
  for (let i = 1; i <= intentos; i++) {
    try { return await accion() }
    catch (error) {
      ultimo = error
      if (!esHttp5xx(textoError(error)) || i === intentos) break
      console.log(`gh respondió 5xx; reintento ${i} de ${intentos - 1}`)
      await esperar(2000 * i)
    }
  }
  throw ultimo
}

export function esPRDelRobot(pr) {
  const user = pr?.user
  const author = pr?.author
  const tieneUser = user?.login !== undefined || user?.id !== undefined || user?.type !== undefined
  const tieneAuthor = author?.login !== undefined || author?.is_bot !== undefined
  if (!tieneUser && !tieneAuthor) return false
  if (tieneUser && (user.login !== LOGIN_BOT || user.id !== DATA_APP_BOT_ID || user.type !== 'Bot')) return false
  if (tieneAuthor && (author.login !== LOGIN_APP || author.is_bot !== true)) return false
  return true
}

// La API REST admite propietario:rama, a diferencia de gh pr list --head.
export function consultaPRDatos(repo, branch) {
  return ['api', '--method', 'GET', 'repos/' + repo + '/pulls',
    '-f', 'state=open', '-f', 'base=main', '-f', 'head=' + repo.split('/')[0] + ':' + branch,
    '-F', 'per_page=100']
}

export function seleccionarPRDatos(lista, repo, branch) {
  if (!Array.isArray(lista) || lista.length >= 100) throw Error('Listado incompleto de propuestas de datos')
  const exactos = lista.filter(pr => pr?.state === 'open' &&
    pr.head?.ref === branch && pr.head.repo?.full_name === repo &&
    pr.base?.ref === 'main' && pr.base.repo?.full_name === repo)
  if (exactos.some(pr => !esPRDelRobot({ user: pr.user }) || !Number.isSafeInteger(pr.number) || pr.number <= 0))
    throw Error('La rama de datos tiene un PR abierto que no es del robot; no se reutiliza ni se crea otro')
  if (exactos.length > 1) throw Error('Hay más de un PR abierto del robot en la rama de datos')
  return exactos[0] || null
}

function ramaCoincide(head, kind) {
  if (typeof head !== 'string' || !SERVICIOS_DATOS.includes(kind)) return false
  if (head === ramaDatos(kind)) return true
  const kindEsc = kind.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('^datos/' + kindEsc + '-\\d+-\\d+$').test(head)
}

export function analizarTitulo(titulo) {
  const coincidencia = TITULO.exec(String(titulo ?? ''))
  if (!coincidencia) return null
  return { kind: coincidencia[1], marca: coincidencia[2] }
}

export function ultimaMarcaPorServicio(asuntos) {
  const marcas = {}
  for (const asunto of asuntos) {
    const titulo = analizarTitulo(asunto)
    if (!titulo || !SERVICIOS_DATOS.includes(titulo.kind)) continue
    if (!marcas[titulo.kind] || titulo.marca > marcas[titulo.kind]) marcas[titulo.kind] = titulo.marca
  }
  return marcas
}

export function decidirCierre(pr, ultimaPorServicio) {
  if (NUNCA_CERRAR.has(pr?.number)) return { cerrar: false, motivo: 'protegido' }
  if (!esPRDelRobot(pr)) return { cerrar: false, motivo: 'no-es-el-robot' }
  const titulo = analizarTitulo(pr.title)
  if (!titulo) return { cerrar: false, motivo: 'titulo' }
  if (!SERVICIOS_DATOS.includes(titulo.kind)) return { cerrar: false, motivo: 'servicio' }
  const head = pr.headRef || pr.head?.ref
  const base = pr.baseRef || pr.base?.ref
  const headRepo = pr.headRepo || pr.head?.repo?.full_name
  const baseRepo = pr.baseRepo || pr.base?.repo?.full_name
  if (base !== 'main' || headRepo !== DATA_REPOSITORY || baseRepo !== DATA_REPOSITORY) return { cerrar: false, motivo: 'destino' }
  if (!ramaCoincide(head, titulo.kind)) return { cerrar: false, motivo: 'rama' }
  const ultima = ultimaPorServicio?.[titulo.kind]
  if (!ultima || titulo.marca >= ultima) return { cerrar: false, motivo: 'vigente', kind: titulo.kind, marca: titulo.marca, ultima: ultima || '' }
  return { cerrar: true, motivo: 'superado', kind: titulo.kind, marca: titulo.marca, ultima }
}

export function planear(prs, asuntos) {
  const marcas = ultimaMarcaPorServicio(asuntos)
  const decisiones = prs.map(pr => ({ pr, ...decidirCierre(pr, marcas) }))
  const cerrar = decisiones.filter(d => d.cerrar).sort((a, b) => a.pr.number - b.pr.number)
  return { marcas, decisiones, cerrar }
}

export function lineaCierre(decision) {
  const head = decision.pr.headRef || decision.pr.head?.ref || ''
  return '#' + decision.pr.number + ' ' + decision.kind + ' ' + decision.marca + 'Z ' + head
}
