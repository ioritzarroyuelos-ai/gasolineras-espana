import { pathToFileURL } from 'node:url'

const repo = 'ioritzarroyuelos-ai/gasolineras-espana'
const prefix = /^espana-util-guardias-pr-([1-9][0-9]{0,8})$/
const maxRemovals = 10
const graceMs = 60 * 60 * 1000
const automaticEvents = new Set(['schedule', 'push'])

function olderThan(timestamp, cutoff) {
  return typeof timestamp === 'string' && Date.parse(timestamp) <= cutoff
}

function isClosedPreview(pr, number, cutoff) {
  return pr?.number === number && pr.state === 'closed' &&
    pr.base?.ref === 'main' && pr.base?.repo?.full_name === repo &&
    pr.head?.repo?.full_name === repo && olderThan(pr.closed_at, cutoff)
}

function inventory(workers) {
  if (!Array.isArray(workers)) throw new Error('Inventario de Workers inválido')
  const rows = new Map()
  for (const worker of workers) {
    if (!prefix.test(worker?.id ?? '')) continue
    if (rows.has(worker.id)) throw new Error('Inventario de Workers duplicado')
    rows.set(worker.id, worker)
  }
  return rows
}

export async function reconcile({ list, getPR, remove, apply = false, now = Date.now(), log = console.log }) {
  if (typeof apply !== 'boolean' || !Number.isFinite(now)) throw new Error('Modo o fecha inválidos')
  const cutoff = now - graceMs
  const candidates = inventory(await list())
  const eligible = []
  for (const [id, worker] of candidates) {
    if (!olderThan(worker.modified_on, cutoff)) continue
    const number = Number(prefix.exec(id)[1])
    if (isClosedPreview(await getPR(number), number, cutoff)) eligible.push({ id, number, modified: worker.modified_on })
  }

  const batch = eligible.slice(0, maxRemovals)
  log(JSON.stringify({ mode: apply ? 'apply' : 'report', matchingWorkers: candidates.size, eligible: eligible.length, batch: batch.map(x => x.number) }))
  const result = { eligible: eligible.length, removed: 0, absent: 0, preserved: 0 }
  if (!apply || batch.length === 0) return result

  // Validate both the current Worker and PR again before making any change.
  const current = inventory(await list())
  for (const { id, number, modified } of batch) {
    if (current.get(id)?.modified_on !== modified ||
        !isClosedPreview(await getPR(number), number, cutoff)) {
      result.preserved++
      log('Conservado PR #' + number + ': cambió el recurso o la propuesta')
      continue
    }
    const removed = await remove(id)
    result[removed ? 'removed' : 'absent']++
    log((removed ? 'Retirado' : 'Ya ausente') + ': ' + id)
  }
  return result
}

export function cleanupApply(event, args) {
  if (args.length > 1 || (args[0] && args[0] !== '--apply')) throw new Error('Argumentos de limpieza inválidos')
  const apply = args[0] === '--apply'
  if (apply && !automaticEvents.has(event)) throw new Error('La ejecución manual solo permite inventario')
  return apply
}

export function previewAPI({ env, fetcher = fetch }) {
  const { GITHUB_TOKEN, CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID } = env
  if (env.GITHUB_REPOSITORY !== repo || env.GITHUB_REF !== 'refs/heads/main' ||
      (!automaticEvents.has(env.GITHUB_EVENT_NAME) && env.GITHUB_EVENT_NAME !== 'workflow_dispatch') ||
      !/^[a-f0-9]{32}$/.test(CLOUDFLARE_ACCOUNT_ID ?? '') || !GITHUB_TOKEN || !CLOUDFLARE_API_TOKEN) {
    throw new Error('Contexto de limpieza inválido')
  }

  const cf = 'https://api.cloudflare.com/client/v4/accounts/' + CLOUDFLARE_ACCOUNT_ID + '/workers/scripts'
  const request = (url, token, method = 'GET') => fetcher(url, {
    method,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })

  return {
    async list() {
      const response = await request(cf, CLOUDFLARE_API_TOKEN)
      if (!response.ok) throw new Error('Error al listar Workers (HTTP ' + response.status + ')')
      const data = await response.json()
      if (data.success !== true || (data.result_info?.total_pages ?? 1) > 1) {
        throw new Error('Inventario de Cloudflare incompleto')
      }
      return data.result
    },
    async getPR(number) {
      if (!Number.isSafeInteger(number) || number < 1) throw new Error('Número de PR inválido')
      const response = await request('https://api.github.com/repos/' + repo + '/pulls/' + number, GITHUB_TOKEN)
      if (response.status === 404) return null
      if (!response.ok) throw new Error('Error al consultar PR #' + number + ' (HTTP ' + response.status + ')')
      return response.json()
    },
    async remove(id) {
      if (!prefix.test(id)) throw new Error('Falta el nombre exacto de un Worker temporal')
      const response = await request(cf + '/' + id + '?force=false', CLOUDFLARE_API_TOKEN, 'DELETE')
      if (response.status === 204) return true
      const data = await response.json()
      if (response.status === 404 && data.errors?.length && data.errors.every(error => error.code === 10007)) return false
      if (!response.ok || data.success !== true) throw new Error('Error al retirar ' + id + ' (HTTP ' + response.status + ')')
      return true
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const apply = cleanupApply(process.env.GITHUB_EVENT_NAME, process.argv.slice(2))
  const result = await reconcile({ ...previewAPI({ env: process.env }), apply })
  console.log(JSON.stringify(result))
}
