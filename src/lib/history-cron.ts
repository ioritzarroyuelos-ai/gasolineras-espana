import { sourceTime } from '../../scripts/lib/fuel-trends.mjs'
import { FUEL_CODES, purgeCutoffDate, snapshotToRows, type PriceRow } from './history'
import type { Env } from '../index'

const madrid = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' })
const MIN_ROWS = 20_000  // Igual que el constructor del histórico estático.
const MAX_ROWS = 42_000  // Tope explícito antes de escribir en la cuota común.
const CHUNK = 1_200     // ≤35 consultas, una cadena JSON por consulta y menos de 100 KB por parámetro.
export const INSERT_BACKUP = `INSERT INTO price_history (station_id, fuel_code, date, price_cents)
  SELECT json_extract(value,'$[0]'), json_extract(value,'$[1]'), ?, json_extract(value,'$[2]')
  FROM json_each(?) WHERE true
  ON CONFLICT (station_id, fuel_code, date) DO NOTHING`
export const PURGE_BATCH = `DELETE FROM price_history WHERE (station_id, fuel_code, date) IN (
  SELECT station_id,fuel_code,date FROM price_history
  WHERE fuel_code = ? AND date < ? ORDER BY date LIMIT ?
)`
const PURGE_LIMIT = 500
const PURGE_BATCHES_PER_FUEL = 2

type Failure = { ok: false; reason: string; detail?: string }
type IngestResult = Failure | { ok: true; date: string; rows: number; batches: number; ms: number; mode: 'static' | 'backup' }
type PurgeResult = Failure | { ok: true; cutoff: string; deleted: number; pending: boolean; ms: number }

export function captureDay(snapshot: { Fecha?: string } | null, now: Date): string | null {
  const ms = sourceTime(snapshot?.Fecha || '')
  if (!Number.isFinite(ms) || ms > now.getTime() + 5 * 60_000) return null
  const date = madrid.format(ms)
  return date === madrid.format(now) ? date : null
}

async function jsonAsset(env: Env, path: string, fetcher: typeof fetch): Promise<Response> {
  const req = new Request(new URL(path, env.PUBLIC_ORIGIN!), { headers: { 'Cache-Control': 'no-cache' } })
  // El binding evita mezclar dos despliegues distintos en las dos lecturas.
  return env.ASSETS ? env.ASSETS.fetch(req) : fetcher(req)
}

export async function runDailyIngest(env: Env, now = new Date(), fetcher = fetch): Promise<IngestResult> {
  const start = Date.now()
  if (!env.PUBLIC_ORIGIN) return { ok: false, reason: 'no_origin' }
  let date: string
  let rows: PriceRow[]
  try {
    const res = await jsonAsset(env, '/data/stations.json', fetcher)
    if (!res.ok) return { ok: false, reason: 'fetch_failed', detail: 'http ' + res.status }
    const snapshot = await res.json() as { Fecha?: string } | null
    const day = captureDay(snapshot, now)
    if (!day) return { ok: false, reason: 'stale_or_invalid_snapshot' }
    date = day
    rows = snapshotToRows(snapshot, date)
    if (rows.length < MIN_ROWS) return { ok: false, reason: 'snapshot_row_bounds', detail: String(rows.length) }
    const index = await jsonAsset(env, '/data/history/index.json', fetcher)
    if (index.ok) {
      const current = await index.json() as { v?: number; to?: string; provinces?: unknown[]; nacional?: { to?: string } }
      if (current?.v !== 1 || typeof current.to !== 'string' || typeof current.nacional?.to !== 'string' || !Array.isArray(current.provinces))
        return { ok: false, reason: 'invalid_static_index' }
      if (current.to === date && current.nacional.to === date && current.provinces.length >= 50)
        return { ok: true, mode: 'static', date, rows: 0, batches: 0, ms: Date.now() - start }
    } else if (index.status !== 404) {
      return { ok: false, reason: 'static_index_unavailable', detail: 'http ' + index.status }
    }
  } catch (error) {
    return { ok: false, reason: 'asset_error', detail: String(error).slice(0, 300) }
  }
  if (!env.DB) return { ok: false, reason: 'no_db' }

  if (rows.length > MAX_ROWS)
    return { ok: false, reason: 'snapshot_row_bounds', detail: String(rows.length) }

  let rowsWritten = 0, batches = 0
  try {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK).map(r => [r.station_id, r.fuel_code, r.price_cents])
      // El histórico estático es el canónico. El respaldo solo rellena las
      // claves que faltan: repetir la misma captura no reescribe nada.
      const result = await env.DB.prepare(INSERT_BACKUP).bind(date, JSON.stringify(chunk)).run()
      const changes = result.meta?.changes
      if (result.success === false || changes == null || !Number.isSafeInteger(changes) || changes < 0 || changes > chunk.length)
        return { ok: false, reason: 'backup_unconfirmed' }
      rowsWritten += changes
      batches++
    }
    return { ok: true, mode: 'backup', date, rows: rowsWritten, batches, ms: Date.now() - start }
  } catch (error) {
    return { ok: false, reason: 'batch_failed', detail: `${batches} tandas confirmadas: ${String(error).slice(0, 240)}` }
  }
}

export async function runWeeklyPurge(env: Env, now = new Date()): Promise<PurgeResult> {
  const start = Date.now()
  if (!env.DB) return { ok: false, reason: 'no_db' }
  const cutoff = purgeCutoffDate(now, 2)
  let deleted = 0
  let pending = false
  try {
    // Conserva los 2 años existentes. Usa el índice por combustible/fecha,
    // borra lotes pequeños y nunca se lleva todo el presupuesto de escrituras.
    for (const fuel of FUEL_CODES) {
      for (let batch = 0; batch < PURGE_BATCHES_PER_FUEL; batch++) {
        const result = await env.DB.prepare(PURGE_BATCH).bind(fuel, cutoff, PURGE_LIMIT).run()
        const changes = result.meta?.changes
        if (result.success === false || changes == null || !Number.isSafeInteger(changes) || changes < 0 || changes > PURGE_LIMIT)
          return { ok: false, reason: 'purge_unconfirmed' }
        deleted += changes
        if (changes < PURGE_LIMIT) break
        if (batch + 1 === PURGE_BATCHES_PER_FUEL) pending = true
      }
    }
    return { ok: true, cutoff, deleted, pending, ms: Date.now() - start }
  } catch (error) {
    return { ok: false, reason: 'delete_failed', detail: String(error).slice(0, 300) }
  }
}
