import { describe, expect, it } from 'vitest'
import schema from '../migrations/0001_price_history.sql?raw'
import { localDB } from './helpers/sqlite.mjs'
import { captureDay, PURGE_BATCH, runDailyIngest, runWeeklyPurge } from '../src/lib/history-cron'
import type { Env } from '../src/index'

const now = new Date('2026-12-07T09:00:00Z')
const today = '2026-12-07'
const fixture = { Fecha: '07/12/2026 9:55:00', ListaEESSPrecio: Array.from({ length: 5_200 }, (_, i) => ({
  IDEESS: String(i + 1), 'Precio Gasolina 95 E5': '1,415', 'Precio Gasolina 98 E5': '1,625',
  'Precio Gasoleo A': '1,450', 'Precio Gasoleo Premium': '1,550',
})) }
const origin = 'https://example.test'
const currentIndex = { v: 1, to: today, nacional: { to: today }, provinces: Array.from({ length: 52 }, (_, i) => String(i + 1)) }
function assets(snapshot: unknown, index: unknown = currentIndex, status = 200): NonNullable<Env['ASSETS']> {
  return { fetch: async req => new URL(req.url).pathname.endsWith('stations.json') ?
    Response.json(snapshot) : Response.json(index, { status }) }
}
function dbFixture(failOn = 0) {
  const db = localDB([schema])
  let calls = 0
  const binding: Env['DB'] = {
    prepare: sql => ({ bind: (...params: unknown[]) => ({ run: async () => {
      if (++calls === failOn) throw Error('fallo de D1 simulado')
      return db.prepare(sql).bind(...params as Array<string | number>).run()
    } }) } as ReturnType<NonNullable<Env['DB']>['prepare']>),
    batch: async () => { throw Error('No debe llamarse a batch') },
    exec: async () => { throw Error('No debe llamarse a exec') },
  }
  return { db, binding, calls: () => calls }
}

describe('respaldo del histórico de precios', () => {
  it('usa la fecha de origen en Madrid y rechaza atrasadas, futuras e inválidas', () => {
    expect(captureDay(fixture, now)).toBe(today)
    expect(captureDay({ Fecha: '06/12/2026 23:55:00' }, now)).toBeNull()
    expect(captureDay({ Fecha: '07/12/2026 11:00:00' }, now)).toBeNull()
    expect(captureDay({ Fecha: '31/11/2026 8:00:00' }, now)).toBeNull()
    expect(captureDay({ Fecha: '07/12/2026 0:05:00' }, new Date('2026-12-06T23:10:00Z'))).toBe(today)
  })
  it('no toca D1 con histórico vigente, fecha atrasada, foto truncada ni índice inaccesible', async () => {
    const { db, binding, calls } = dbFixture()
    try {
      expect(await runDailyIngest({ DB: binding, PUBLIC_ORIGIN: origin, ASSETS: assets(fixture) }, now)).toMatchObject({ ok: true, mode: 'static', rows: 0, batches: 0 })
      expect(await runDailyIngest({ DB: binding, PUBLIC_ORIGIN: origin, ASSETS: assets({ ...fixture, Fecha: '06/12/2026 9:55:00' }) }, now)).toMatchObject({ ok: false, reason: 'stale_or_invalid_snapshot' })
      expect(await runDailyIngest({ DB: binding, PUBLIC_ORIGIN: origin, ASSETS: assets({ ...fixture, ListaEESSPrecio: [] }) }, now)).toMatchObject({ ok: false, reason: 'snapshot_row_bounds' })
      expect(await runDailyIngest({ DB: binding, PUBLIC_ORIGIN: origin, ASSETS: assets(fixture, {}, 503) }, now)).toMatchObject({ ok: false, reason: 'static_index_unavailable' })
      expect(calls()).toBe(0)
    } finally { db.close() }
  })
  it('reanuda un fallo parcial y un replay no vuelve a escribir ni duplica', async () => {
    const { db, binding, calls } = dbFixture(3)
    const env = { DB: binding, PUBLIC_ORIGIN: origin, ASSETS: assets(fixture, null, 404) }
    try {
      expect(await runDailyIngest(env, now)).toMatchObject({ ok: false, reason: 'batch_failed' })
      expect((await db.prepare('SELECT count(*) n FROM price_history').bind().all()).results[0]).toEqual({ n: 2400 })
      expect(await runDailyIngest(env, now)).toMatchObject({ ok: true, mode: 'backup', date: today, rows: 18400, batches: 18 })
      expect(await runDailyIngest(env, now)).toMatchObject({ ok: true, rows: 0, batches: 18 })
      expect((await db.prepare('SELECT count(*) n, min(date) as d FROM price_history').bind().all()).results[0]).toMatchObject({ n: 20800, d: today })
      expect(calls()).toBe(39)
    } finally { db.close() }
  })
  it('purga por el índice y solo en tandas, conservando el corte de dos años', async () => {
    const { db, binding, calls } = dbFixture()
    try {
      const insert = db.prepare('INSERT INTO price_history VALUES (?,?,?,?)')
      for (let i = 0; i < 1_001; ++i) await insert.bind(String(i), '95', '2024-12-06', 1450).run()
      await insert.bind('1', '95', '2024-12-07', 1500).run()
      await insert.bind('1', 'diesel', today, 1500).run()
      expect(JSON.stringify((await db.prepare('EXPLAIN QUERY PLAN ' + PURGE_BATCH).bind('95', '2024-12-07', 500).all()).results)).toContain('idx_fuel_date')
      expect(await runWeeklyPurge({ DB: binding }, now)).toMatchObject({ ok: true, cutoff: '2024-12-07', deleted: 1000, pending: true })
      expect(calls()).toBe(5)
      expect(await runWeeklyPurge({ DB: binding }, now)).toMatchObject({ ok: true, deleted: 1, pending: false })
      expect((await db.prepare('SELECT date FROM price_history ORDER BY date').bind().all()).results).toEqual([{ date: '2024-12-07' }, { date: today }])
    } finally { db.close() }
  })
})
