import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanupApply, previewAPI, reconcile } from './cleanup-preview.mjs'

const repo = 'ioritzarroyuelos-ai/gasolineras-espana'
const now = Date.parse('2026-12-08T10:00:00Z')
const old = '2026-12-08T08:55:00Z'
const recent = '2026-12-08T09:05:00Z'
const worker = (n, modified_on = old) => ({ id: 'espana-util-guardias-pr-' + n, modified_on })
const pr = (n, extra = {}) => ({
  number: n,
  state: 'closed',
  closed_at: old,
  base: { ref: 'main', repo: { full_name: repo } },
  head: { repo: { full_name: repo } },
  ...extra,
})

function fake({ workers = [worker(1)], list, getPR = async n => pr(n), ...extra } = {}) {
  const calls = []
  const result = () => reconcile({
    now, log() {}, list: list ?? (async () => workers), getPR,
    remove: async name => { calls.push(name); return true },
    ...extra,
  })
  return { calls, result }
}

test('inventory mode makes no changes even with an eligible Worker', async () => {
  const f = fake()
  assert.equal((await f.result()).eligible, 1)
  assert.deepEqual(f.calls, [])
})

test('apply removes only exact temporary names from old closed same-repo proposals', async () => {
  const prs = {
    2: pr(2, { state: 'open' }),
    3: pr(3, { closed_at: recent }),
    4: pr(4, { closed_at: 'invalid' }),
    5: pr(5, { head: { repo: { full_name: 'someone/fork' } } }),
    6: pr(6, { base: { ref: 'preview', repo: { full_name: repo } } }),
    7: pr(70),
    8: null,
  }
  const f = fake({
    workers: [
      ...Array.from({ length: 8 }, (_, i) => worker(i + 1)),
      worker(9, recent), worker(10, 'invalid'),
      { ...worker(11), modified_on: undefined },
      { id: 'espana-util-guardias', modified_on: old },
      { id: 'espana-util-guardias-pr-1-backup', modified_on: old },
      { id: 'espana-util-guardias-pr-01', modified_on: old },
    ],
    getPR: async n => n === 1 ? pr(1) : prs[n],
    apply: true,
  })
  assert.deepEqual(await f.result(), { eligible: 1, removed: 1, absent: 0, preserved: 0 })
  assert.deepEqual(f.calls, [worker(1).id])
})

test('preserves a reopened PR, recently modified Worker, and missing Worker at recheck', async () => {
  let inventories = 0
  let lookups = 0
  const f = fake({
    apply: true,
    list: async () => inventories++ === 0 ? [worker(1), worker(2), worker(3)] : [worker(1), worker(2, recent)],
    getPR: async n => n === 1 && lookups++ > 0 ? pr(n, { state: 'open' }) : pr(n),
  })
  assert.deepEqual(await f.result(), { eligible: 3, removed: 0, absent: 0, preserved: 3 })
  assert.deepEqual(f.calls, [])
})

test('caps the number of removals per scheduled execution', async () => {
  const f = fake({ apply: true, workers: Array.from({ length: 25 }, (_, i) => worker(i + 1)) })
  assert.equal((await f.result()).eligible, 25)
  assert.equal(f.calls.length, 10)
})

test('initial lookup failure and ambiguous inventory fail before deletion', async () => {
  for (const f of [
    fake({ apply: true, workers: [worker(1), worker(2)], getPR: async n => { if (n === 2) throw Error('API error'); return pr(n) } }),
    fake({ apply: true, workers: [worker(1), worker(1)] }),
    fake({ apply: true, list: async () => null }),
  ]) {
    await assert.rejects(f.result)
    assert.deepEqual(f.calls, [])
  }
})

const env = {
  GITHUB_REPOSITORY: repo,
  GITHUB_REF: 'refs/heads/main',
  GITHUB_EVENT_NAME: 'schedule',
  GITHUB_TOKEN: 'test-github',
  CLOUDFLARE_API_TOKEN: 'test-cloudflare',
  CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
}

test('only scheduled runs and trusted main pushes can apply; manual inventory still works', () => {
  for (const event of ['schedule', 'push']) {
    assert.equal(cleanupApply(event, ['--apply']), true)
    assert.doesNotThrow(() => previewAPI({ env: { ...env, GITHUB_EVENT_NAME: event } }))
  }
  assert.equal(cleanupApply('workflow_dispatch', []), false)
  assert.doesNotThrow(() => previewAPI({ env: { ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' } }))
  for (const event of ['workflow_dispatch', 'pull_request', 'pull_request_target']) {
    assert.throws(() => cleanupApply(event, ['--apply']), /solo permite inventario/)
  }
  assert.throws(() => previewAPI({ env: { ...env, GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/another' } }), /inválido/)
  assert.throws(() => previewAPI({ env: { ...env, GITHUB_EVENT_NAME: 'push', GITHUB_REPOSITORY: 'someone/fork' } }), /inválido/)
})

test('unknown repos, non-main refs, PR events and missing credentials fail closed', () => {
  for (const extra of [
    { GITHUB_REPOSITORY: 'someone/fork' },
    { GITHUB_REF: 'refs/heads/another' },
    { GITHUB_EVENT_NAME: 'pull_request_target' },
    { CLOUDFLARE_ACCOUNT_ID: '/' },
    { GITHUB_TOKEN: '' },
  ]) assert.throws(() => previewAPI({ env: { ...env, ...extra } }), /inválido/)
})

test('Cloudflare deletion always uses force=false, never accepts the production name', async () => {
  const requests = []
  const api = previewAPI({
    env,
    fetcher: async (url, opts) => { requests.push([url, opts.method, opts.redirect]); return new Response(null, { status: 204 }) },
  })
  await assert.rejects(() => api.remove('espana-util-guardias'), /nombre exacto/)
  assert.equal(await api.remove(worker(1).id), true)
  assert.deepEqual(requests, [[
    'https://api.cloudflare.com/client/v4/accounts/' + 'a'.repeat(32) + '/workers/scripts/' + worker(1).id + '?force=false',
    'DELETE', 'error',
  ]])
})

test('distinguishes confirmed idempotence from forbidden and incorrect 404 responses', async () => {
  const checks = [
    { status: 404, code: 10007, absent: true },
    { status: 404, code: 10001, absent: false },
    { status: 403, code: 10007, absent: false },
  ]
  for (const { status, code, absent } of checks) {
    const api = previewAPI({ env, fetcher: async () => Response.json({ success: false, errors: [{ code }] }, { status }) })
    if (absent) assert.equal(await api.remove(worker(1).id), false)
    else await assert.rejects(() => api.remove(worker(1).id), /Error al retirar/)
  }
})

test('incomplete listing fails and unknown GitHub proposal is preserved', async () => {
  const api = previewAPI({
    env,
    fetcher: async url => new URL(url).hostname === 'api.github.com'
      ? new Response(null, { status: 404 })
      : Response.json({ success: true, result: [worker(1)], result_info: { total_pages: 2 } }),
  })
  await assert.rejects(api.list, /incompleto/)
  assert.equal(await api.getPR(1), null)
})
