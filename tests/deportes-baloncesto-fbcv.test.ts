import { describe, expect, it, vi } from 'vitest'
import { basePublicaFbcv, basePublicaBaleares, categoriasFbcv, obtieneBaloncestoFbcv, esLigaNacionalOW } from '../scripts/lib/deportes-baloncesto-fbcv.mjs'
const ahora = Date.parse('2026-11-07T14:00:00Z')
const pagina = '<script>var owbasket = {"owbasket-apis":[{"esb":{"url":"https://esb.optimalwayconsulting.com/fbcv/1/configPublicaDePrueba"},"fede":{"url":"fbcv"},"system":{"url":"esb"}}]};</script>'
describe('descubrimiento territorial de la Comunitat Valenciana', () => {
  it('evita duplicar ligas FEB sin perder las copas territoriales de esas mismas categorías', () => {
    expect(esLigaNacionalOW('PRIMERA FEB')).toBe(true)
    expect(esLigaNacionalOW('TERCERA FEB')).toBe(true)
    expect(esLigaNacionalOW('COPA CANTABRIA')).toBe(false)
    expect(esLigaNacionalOW('Copa Aragón Tercera FEB')).toBe(false)
    expect(esLigaNacionalOW('AMISTOSOS')).toBe(false)
  })
  it('solo acepta la conexión de resultados publicada por FBCV', () => {
    expect(basePublicaFbcv(pagina)).toContain('/fbcv/')
    expect(() => basePublicaFbcv(pagina.replace('esb.optimalwayconsulting.com', 'otro.example'))).toThrow()
    expect(() => basePublicaFbcv(pagina.replace('"esb"}}', '"opendata"}}'))).toThrow()
  })
  it('comprueba la conexión y ruta balear sin ejecutar el programa publicado', () => {
    const script = 'const url="https://esb.optimalwayconsulting.com/fbib/1/configPublicaDePrueba";const grupo="https://www.fbib.es/competicion/{id}/{round}"'
    expect(basePublicaBaleares(script)).toContain('/fbib/')
    expect(() => basePublicaBaleares(script.replace('/fbib/', '/fbcv/'))).toThrow()
    expect(() => basePublicaBaleares(script.replace('/competicion/', '/privado/'))).toThrow()
    expect(() => basePublicaBaleares(script + ';const otra="https://esb.optimalwayconsulting.com/fbib/1/otraConfigPublica"')).toThrow()
  })
  it('separa territorio y temporada, conservando el nombre mixto que publica la federación', () => {
    const d = [{ idCategoryRegistred: '507', season: '2026', zone: '1', sex: 'M', categoryRegisteredName: 'Benjamín Mixto IR Nivel Autonómico' }]
    expect(categoriasFbcv(d, '2026', '1', 'M')[0]).toMatchObject({ codigo: '01507', nombre: d[0].categoryRegisteredName, familia: 'M/1' })
    expect(() => categoriasFbcv(d, '2025', '1', 'M')).toThrow('otra temporada')
    expect(() => categoriasFbcv(d, '2026', '3', 'M')).toThrow('territorio')
    expect(() => categoriasFbcv(d, '2026', '1', 'F')).toThrow()
  })
  it('reintenta una sola vez un fallo transitorio de apertura y cuenta ambas peticiones', async () => {
    const timeout = Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } })
    const fetcher = vi.fn(async () => { throw timeout }), guardar = vi.fn(), duerme = vi.fn(async () => {})
    const datos = await obtieneBaloncestoFbcv({ ahora, relojFbcv: () => ahora, duermeFbcv: duerme, fetcher, guardarEstadoNovanet: guardar })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(duerme).toHaveBeenCalledWith(2000)
    expect(guardar.mock.calls.at(-1)?.[1].ventana.peticiones).toBe(2)
    expect(datos.competiciones).toEqual([])
  })
  it('tras recuperar la portada sigue con la API sin repetir un rechazo HTTP', async () => {
    const html = pagina.replace(']};', '],"owbasket-urls":[{"es":{"group":{"url":"https://www.fbcv.es/competicion/"}}}]};')
    const fetcher = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('the other side closed'), { cause: { code: 'UND_ERR_SOCKET' } }))
      .mockResolvedValueOnce(new Response(html))
      .mockResolvedValueOnce(new Response('', { status: 403 }))
    await obtieneBaloncestoFbcv({ ahora, relojFbcv: () => ahora, duermeFbcv: vi.fn(async () => {}), fetcher })
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(fetcher.mock.calls[0][0]).toBe(fetcher.mock.calls[1][0])
    expect(fetcher.mock.calls[2][0]).toMatch(/\/Season\/getActiveWebVisibility$/)
  })
  it('registra la etapa y un código seguro en el lote normal sin cambiar datos ni peticiones', async () => {
    const advertencia = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const html = pagina.replace(']};', '],"owbasket-urls":[{"es":{"group":{"url":"https://www.fbcv.es/competicion/"}}}]};')
      const causa = Object.assign(new Error('URL con configPublicaDePrueba'), { code: 'ENETUNREACH' })
      const fallo = new TypeError('fetch failed', { cause: new AggregateError([causa]) })
      const fetcher = vi.fn()
        .mockResolvedValueOnce(new Response(html))
        .mockResolvedValueOnce(new Response(Buffer.from(JSON.stringify({ result: 'OK', messageData: [{ idSeason: '2026', name: '2026/2027', active: '1', beginDate: '2026-07-01', finalDate: '2027-06-30' }] })).toString('base64')))
        .mockRejectedValueOnce(fallo)
      const r = await obtieneBaloncestoFbcv({ ahora, relojFbcv: () => ahora, duermeFbcv: async () => {}, fetcher })
      expect(fetcher).toHaveBeenCalledTimes(3)
      expect(fetcher.mock.calls[2][0].endsWith("/Zone/getVisibleWeb")).toBe(true)
      expect(advertencia.mock.calls).toEqual([['[Deportes OW] fbcv · territorios · ENETUNREACH']])
      expect(r.competiciones).toEqual([])
      expect(r.incidencias[0].motivo).toBe('fetch failed')
    } finally { advertencia.mockRestore() }
  })
  it.each([401, 403, 404, 429, 503])('no vuelve a intentar una respuesta HTTP %s', async status => {
    const fetcher = vi.fn(async () => new Response('', { status }))
    await obtieneBaloncestoFbcv({ ahora, relojFbcv: () => ahora, fetcher })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('no consulta durante una pausa y guarda el Retry-After antes de salir', async () => {
    const fetcher = vi.fn(async () => new Response('', { status: 429, headers: { 'Retry-After': '3600' } })), guardar = vi.fn()
    const pausa = { version: 1, noConsultarAntes: new Date(ahora + 3600000).toISOString() }
    await obtieneBaloncestoFbcv({ ahora, relojFbcv: () => ahora, fetcher, estadoNovanet: { 'basket-fbcv': pausa } })
    expect(fetcher).not.toHaveBeenCalled()
    await obtieneBaloncestoFbcv({ ahora, relojFbcv: () => ahora, fetcher, guardarEstadoNovanet: guardar })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(guardar.mock.calls.at(-1)?.[1].noConsultarAntes).toBe(pausa.noConsultarAntes)
  })
})
