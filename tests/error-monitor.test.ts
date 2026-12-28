import { afterEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error Ejecutable del robot sin tipos públicos.
import { runErrorMonitor } from '../scripts/error-monitor.mjs'

const env = { CRON_TOKEN: 'prueba', TELEGRAM_BOT_TOKEN: 'prueba', TELEGRAM_CHAT_ID: 'prueba', PUBLIC_ORIGIN: 'https://example.test' }
const ts = '2026-12-28T10:14:00Z'
const errors = Array.from({ length: 12 }, (_, i) => ({
  fingerprint: (i + 1).toString(16), count: 2, version: 'v'.repeat(500), message: 'Aviso ' + (i + 1) + ' ' + 'largo'.repeat(200),
}))
afterEach(() => vi.unstubAllGlobals())

describe('entrega de avisos de errores', () => {
  it('confirma solo los diez detalles enviados y deja los demás para la siguiente entrega', async () => {
    const pendientes = new Map(errors.map(e => [e.fingerprint, e]))
    const textos: string[] = [], acuses: string[][] = []
    vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
      const { pathname, searchParams } = new URL(url)
      if (pathname === '/api/admin/errors') return Response.json({ ts, errors: [...pendientes.values()] })
      if (pathname === '/api/status') return Response.json(null, { status: 503 })
      if (pathname.endsWith('/sendMessage')) {
        textos.push(JSON.parse(String(options.body)).text)
        return Response.json({ ok: true })
      }
      if (pathname === '/api/admin/errors/ack' && searchParams.get('before') === String(Date.parse(ts))) {
        const firmas = searchParams.get('fingerprints')!.split(',')
        acuses.push(firmas)
        for (const firma of firmas) pendientes.delete(firma)
        return Response.json({ acknowledged: firmas.length })
      }
      throw Error('Consulta inesperada')
    })
    await runErrorMonitor(env)
    expect(acuses[0]).toEqual(errors.slice(0, 10).map(e => e.fingerprint))
    expect(textos[0].length).toBeLessThanOrEqual(4000)
    expect(textos[0]).toContain('Aviso 10 ')
    expect(textos[0]).not.toContain('Aviso 11 ')
    expect(textos[0]).toContain('(+2 más)')
    expect(textos[0].endsWith('https://example.test/status')).toBe(true)
    await runErrorMonitor(env)
    expect(textos[1]).toContain('Aviso 11 ')
    expect(acuses[1]).toEqual(['b', 'c'])
    await runErrorMonitor(env)
    expect(acuses).toHaveLength(2)
  })
  it.each([200, 503])('si Telegram no confirma la entrega (%s), todos quedan pendientes', async status => {
    const peticiones = vi.fn().mockResolvedValueOnce(Response.json({ ts, errors }))
      .mockResolvedValueOnce(Response.json(null)).mockResolvedValueOnce(Response.json({ ok: false }, { status }))
    vi.stubGlobal('fetch', peticiones)
    await expect(runErrorMonitor(env)).rejects.toThrow('Telegram')
    expect(peticiones).toHaveBeenCalledTimes(3)
  })
})
