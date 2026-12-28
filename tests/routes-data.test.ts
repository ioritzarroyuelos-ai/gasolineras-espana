import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Hono } from 'hono'

// Endpoint tests del core de datos tras dividir en src/routes/data.ts + history.ts (B1).
// Solo rutas SIN red (las que llaman a proxiedFetch pegarían al Ministerio real):
// /api/health (loadSnapshot mock), history/predict (503 sin DB), stats/national y
// export (degradan a 200 sin datos). Prueban matching + el orden data→history.
type AnyApp = Hono<{ Bindings: Record<string, unknown> }>
function assets404() {
  return { fetch: async () => new Response(null, { status: 404 }) }
}

let app: AnyApp
beforeEach(async () => {
  vi.resetModules()
  app = (await import('../src/index')).default as unknown as AnyApp
})

describe('core de datos tras dividir en data.ts + history.ts (B1)', () => {
  it.each([
    ['28/12/2026 10:34:38', '2026-12-28T10:14:00Z', 2362, 200],
    ['28/07/2026 9:34:38', '2026-07-28T08:14:00Z', 2362, 200],
    ['27/12/2026 11:14:00', '2026-12-28T10:14:00Z', 86400, 200],
    ['27/12/2026 11:13:59', '2026-12-28T10:14:00Z', 86401, 503],
    ['28/12/2026 11:19:01', '2026-12-28T10:14:00Z', -301, 503],
  ] as const)('mide la edad de la lectura peninsular %s aunque se acabe de descargar', async (ministryDate, fetchedAt, segundos, estado) => {
    const reloj = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(fetchedAt))
    try {
      const ASSETS = { fetch: async () => Response.json({ ministryDate, fetchedAt }) }
      const res = await app.request('/api/health', {}, { ASSETS })
      expect(res.status).toBe(estado)
      expect(await res.json()).toMatchObject({ snapshotAgeMs: segundos * 1000, stale: estado === 503 })
    } finally { reloj.mockRestore() }
  })

  it.each([[-300, 200], [-301, 503], [86400, 200], [86401, 503]])('sin hora oficial usa la descarga de hace %s segundos', async (segundos, estado) => {
    const now = Date.now(), reloj = vi.spyOn(Date, 'now').mockReturnValue(now)
    try {
      const ASSETS = { fetch: async () => Response.json({ fetchedAt: new Date(now - segundos * 1000).toISOString() }) }
      const res = await app.request('/api/health', {}, { ASSETS })
      expect(res.status).toBe(estado)
      expect(await res.json()).toMatchObject({ snapshotAgeMs: segundos * 1000 })
    } finally { reloj.mockRestore() }
  })

  it('GET /api/health responde (200 fresco / 503 stale) — registrada', async () => {
    const res = await app.request('/api/health', {}, { ASSETS: assets404() })
    expect([200, 503]).toContain(res.status)
  })

  it('GET /api/history/:stationId -> 503 sin DB', async () => {
    const res = await app.request('/api/history/12345', {}, { ASSETS: assets404() })
    expect(res.status).toBe(503)
  })

  it('GET /api/history/province/:id -> < 500 (400 id inválido / 503 sin DB)', async () => {
    const res = await app.request('/api/history/province/28', {}, { ASSETS: assets404() })
    expect(res.status).toBeLessThan(500)
  })

  it('GET /api/stats/national -> 503 sin serie estática (registrada)', async () => {
    const res = await app.request('/api/stats/national', {}, { ASSETS: assets404() })
    expect(res.status).toBe(503)
  })

  it('GET /api/predict/:stationId -> registrada (400 id inválido / 503 sin DB)', async () => {
    const res = await app.request('/api/predict/12345', {}, { ASSETS: assets404() })
    expect([400, 503]).toContain(res.status)
  })

  it('GET /api/export -> 503 sin snapshot (registrada)', async () => {
    const res = await app.request('/api/export', {}, { ASSETS: assets404() })
    expect(res.status).toBe(503)
  })
})

it('sirve un snapshot que no cabe sin memorizarlo ni alterar su contenido', async () => {
  const { loadSnapshot } = await import('../src/lib/runtime')
  let reads = 0
  const assets = { fetch: async (_req: Request) => {
    reads++
    return Response.json({ fecha: '2026-12-04', contenido: 'áé' }, { headers: { 'Content-Length': String(15 * 1024 * 1024) } })
  } }
  for (let i = 0; i < 2; i++) expect(await loadSnapshot('https://sitio.example/', 'prueba-snapshot-grande.json', assets)).toEqual({ fecha: '2026-12-04', contenido: 'áé' })
  expect(reads).toBe(2)
})
