import { afterEach, describe, expect, it, vi } from 'vitest'
import { descargarJSON, descargarJSONConRespaldo, descargarRespaldo } from '../scripts/lib/guardias-fetch.mjs'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('descarga JSON de fuentes oficiales', () => {
  it('recupera una página de error HTTP 200 sin cambiar la consulta', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('<h1>Error temporal</h1>'))
      .mockResolvedValueOnce(Response.json({ success: true, fecha: '2026-11-04' }))
    vi.stubGlobal('fetch', fetchMock)
    const options = { method: 'POST', body: new URLSearchParams({ fecha: '2026-11-04' }) }
    const result = descargarJSON('https://www.cofalmeria.com/wp-admin/admin-ajax.php', options)
    await vi.runAllTimersAsync()
    await expect(result).resolves.toEqual({ success: true, fecha: '2026-11-04' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    for (const [url, request] of fetchMock.mock.calls) {
      expect(url).toBe('https://www.cofalmeria.com/wp-admin/admin-ajax.php')
      expect(request.method).toBe('POST')
      expect(request.body).toBe(options.body)
    }
  })

  it('rechaza una respuesta ilegible persistente tras tres intentos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const fetchMock = vi.fn().mockImplementation(async () => new Response('<h1>Error</h1>'))
    vi.stubGlobal('fetch', fetchMock)
    const rejection = expect(descargarJSON('https://www.cofalmeria.com/listado')).rejects.toThrow('Respuesta JSON inválida de www.cofalmeria.com')
    await vi.runAllTimersAsync()
    await rejection
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('no repite una denegación de acceso HTTP 403', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('Forbidden', { status: 403 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(descargarJSON('https://www.cofalmeria.com/listado')).rejects.toThrow('HTTP 403')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it.each([
    { source: 'https://example.test', age: 0 },
    { source: 'https://www.cofalmeria.com/', age: 16 * 60_000 },
    { source: 'https://www.cofalmeria.com/', age: -6 * 60_000 },
  ])('rechaza un respaldo con origen o fecha inválidos: %j', async ({ source, age }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ source, fetchedAt: new Date(Date.now() - age).toISOString(), data: {} })))
    await expect(descargarRespaldo('almeria', 'https://www.cofalmeria.com/')).rejects.toThrow('Respaldo sin origen o fecha válidos')
  })
  it('Navarra usa el respaldo solo si la consulta directa falla, y exige el mismo documento', async () => {
    const url = 'https://datosabiertos.navarra.es/es/datastore/dump/e309e89e-d62e-4222-b6fa-e81d0924a086?format=json'
    const calendario = { fields: [], records: [] }
    // La prueba no depende del respaldo que tenga configurado el entorno.
    vi.stubEnv('GUARDIAS_RELAY_ORIGIN', '')
    const directa = vi.fn().mockResolvedValue(Response.json(calendario))
    vi.stubGlobal('fetch', directa)
    expect(await descargarJSONConRespaldo('navarra', url)).toEqual(calendario)
    expect(directa).toHaveBeenCalledTimes(1)
    const respaldo = (cuerpo: unknown) => vi.fn(async (destino: string | URL) => String(destino).startsWith('https://datosabiertos.navarra.es/')
      ? new Response('Forbidden', { status: 403 }) : Response.json(cuerpo))
    const caida = respaldo({ source: url, fetchedAt: new Date().toISOString(), data: calendario })
    vi.stubGlobal('fetch', caida)
    expect(await descargarJSONConRespaldo('navarra', url)).toEqual(calendario)
    expect(caida.mock.calls.map(c => String(c[0]))).toEqual([url, 'https://espana-util-guardias.ioritz-arroyuelos.workers.dev/navarra'])
    vi.stubGlobal('fetch', respaldo({ source: 'https://example.test', fetchedAt: new Date().toISOString(), data: calendario }))
    await expect(descargarJSONConRespaldo('navarra', url)).rejects.toThrow('Respaldo sin origen o fecha válidos')
    vi.stubGlobal('fetch', respaldo({ source: url, fetchedAt: new Date().toISOString() }))
    await expect(descargarJSONConRespaldo('navarra', url)).rejects.toThrow('Respaldo sin datos')
    await expect(descargarJSONConRespaldo('palencia', url)).rejects.toThrow('Territorio de respaldo no permitido')
    // Con el respaldo de un cambio en pruebas se consulta ese, y uno ajeno se rechaza.
    const preview = respaldo({ source: url, fetchedAt: new Date().toISOString(), data: calendario })
    vi.stubGlobal('fetch', preview)
    vi.stubEnv('GUARDIAS_RELAY_ORIGIN', 'https://espana-util-guardias-pr-98.ioritz-arroyuelos.workers.dev')
    expect(await descargarJSONConRespaldo('navarra', url)).toEqual(calendario)
    expect(String(preview.mock.calls[1][0])).toBe('https://espana-util-guardias-pr-98.ioritz-arroyuelos.workers.dev/navarra')
    vi.stubEnv('GUARDIAS_RELAY_ORIGIN', 'https://example.test')
    await expect(descargarJSONConRespaldo('navarra', url)).rejects.toThrow('Origen de respaldo no permitido')
    vi.unstubAllEnvs()
  })
})
