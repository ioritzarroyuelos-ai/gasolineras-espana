import { describe, expect, it, vi } from 'vitest'
import { fetchFuelSnapshot, parseFuelSnapshot } from '../scripts/lib/fetch-fuel-snapshot.mjs'

const now = Date.parse('2026-12-10T12:00:00Z')
const response = (date = '10/12/2026 12:00:00', status = 'OK', count = 1001) => JSON.stringify({
  Fecha: date, ResultadoConsulta: status, ListaEESSPrecio: Array.from({ length: count }, () => ({ IDEESS: '1' })),
})

describe('descarga de carburantes', () => {
  it('acepta fecha oficial y rechaza respuesta parcial, caducada, futura o regresiva', () => {
    expect(parseFuelSnapshot(response(), { now }).Fecha).toBe('10/12/2026 12:00:00')
    expect(() => parseFuelSnapshot(response().slice(0, -12), { now })).toThrow(/incompleta/)
    expect(() => parseFuelSnapshot(response(undefined, 'ERROR'), { now })).toThrow(/no válida/)
    expect(() => parseFuelSnapshot(response(undefined, 'OK', 12), { now })).toThrow(/no válida/)
    expect(() => parseFuelSnapshot(response('09/12/2026 12:59:59'), { now })).toThrow(/caducada/)
    expect(() => parseFuelSnapshot(response('10/12/2026 13:06:00'), { now })).toThrow(/futura/)
    expect(() => parseFuelSnapshot(response(), { now, previousAt: now })).toThrow(/anterior/)
  })

  it('cae al proxy del Worker después de un fallo y un respaldo caducado', async () => {
    const read = vi.fn<(url: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error('transporte curl: 28'))
      .mockResolvedValueOnce(response('09/12/2026 12:00:00'))
      .mockResolvedValueOnce(response())
    const sleep = vi.fn(async (_ms: number) => {})
    const warn = vi.fn()
    expect((await fetchFuelSnapshot({ read, sleep, warn, clock: () => now })).Fecha).toBe('10/12/2026 12:00:00')
    expect(read.mock.calls.map(([url]) => new URL(url).hostname)).toEqual([
      'energia.serviciosmin.gob.es', 'sedeaplicaciones.minetur.gob.es', 'espana-util-data-clock.ioritz-arroyuelos.workers.dev',
    ])
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([4000, 8000])
    expect(warn.mock.calls.flat().join(' ')).toContain('transporte curl: 28')
  })

  it('termina con error después de tres fallos y no puede devolver una captura inválida', async () => {
    const read = vi.fn(async () => 'no es JSON')
    await expect(fetchFuelSnapshot({ read, sleep: async () => {}, warn: () => {}, clock: () => now })).rejects.toThrow(/incompleta/)
    expect(read).toHaveBeenCalledTimes(3)
  })
})
