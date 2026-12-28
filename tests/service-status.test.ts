import { describe, expect, it, vi } from 'vitest'
import { evaluateServices, type ServiceManifest, type ServiceId } from '../src/lib/service-status'
import { serviceStatusHtml } from '../src/html/service-status'
import { monitorMessage } from '../scripts/lib/monitor-message.mjs'
import { movilidadItems } from '../scripts/lib/movilidad-estado.mjs'
import { instanteLocal } from '../scripts/lib/fechas.mjs'
const now = Date.parse('2026-11-03T20:00:00Z')
function fixture(): ServiceManifest { return { schema: 1, services: (['gasolineras', 'farmacias', 'tiempo', 'itv', 'politica', 'deportes', 'servicios', 'transporte', 'municipios', 'servicios-municipales'] as ServiceId[]).map(id => ({ id, name: id, maxAgeHours: 99999, items: [{ name: 'Fuente', updatedAt: new Date(now - 3600000).toISOString(), count: 1 }] })) } }
describe('estado de los servicios', () => {
  it('no considera suficiente que solo gasolineras esté al día', () => {
    const m = fixture(); m.services[1].items[0].updatedAt = '2026-10-01T00:00:00Z'
    const s = evaluateServices(m, now)
    expect(s.ok).toBe(false); expect(s.services[0].ok).toBe(true)
    expect(s.services[1].issues[0].problem).toBe('Actualización atrasada')
    expect(serviceStatusHtml(s, 'nonce')).toContain('Farmacias: con incidencias')
    expect(serviceStatusHtml(s, 'nonce')).toContain('data-service-status="degraded"')
    expect(monitorMessage([], s, 'hoy', 'https://example.test')).toContain('⚠ Farmacias: 1 incidencia\n')
  })
  it('usa umbrales por servicio y no acepta fechas futuras, inválidas, vacíos o fuentes ausentes', () => {
    const m = fixture()
    m.services[0].items[0].updatedAt = 'ayer'
    m.services[1].items[0].updatedAt = new Date(now + 3600000).toISOString()
    m.services[2].items[0].count = 0
    m.services[3].items[0].updatedAt = new Date(now - 41 * 86400000).toISOString()
    m.services.splice(4)
    expect(evaluateServices(m, now).services.every(s => !s.ok)).toBe(true)
    expect(evaluateServices(null, now).ok).toBe(false)
    expect(evaluateServices(fixture(), now).ok).toBe(true)
    expect(serviceStatusHtml(evaluateServices(fixture(), now), 'nonce')).toContain('data-service-status="ok"')
  })
  it('una copia atrasada con causa deja esa causa en la incidencia', () => {
    const m = fixture()
    m.services[1].items[0].name = 'barcelona'
    m.services[1].items[0].updatedAt = '2026-12-03T09:02:28.483Z'
    m.services[1].items[0].issue = 'Farmaguia responde 404 en /desktop/data.html.'
    const s = evaluateServices(m, Date.parse('2026-12-04T18:00:00Z'))
    expect(s.services[1].ok).toBe(false)
    expect(s.services[1].issues[0].problem).toBe('Actualización atrasada. Farmaguia responde 404 en /desktop/data.html.')
    expect(serviceStatusHtml(s, 'nonce')).toContain('Farmaguia responde 404 en /desktop/data.html.')
  })
  it('conserva avisos parciales y escapa los textos de fuentes externas', () => {
    const m = fixture(); m.services[1].items[0].issue = '<script>malo()</script>'
    const s = evaluateServices(m, now)
    expect(s.ok).toBe(false)
    expect(serviceStatusHtml(s, 'nonce')).toContain('&lt;script&gt;')
    expect(serviceStatusHtml(s, 'nonce')).not.toContain('<script>malo')
  })
  it('explica los datos parciales de Bizi Zaragoza y Metro Bilbao sin dar por buena su comprobación', () => {
    const m = fixture(), consultado = new Date(now).toISOString()
    const fuentes = ['bizi-zaragoza', 'metro-bilbao'].map(id => ({
      id, estado: 'parcial', total: 42, consultado, fechaDatos: consultado, error: 'Parte de los datos no se ha podido comprobar.',
    }))
    const transporte = m.services.find(s => s.id === 'transporte')!
    transporte.items = movilidadItems({ schema: 1, consultado, fuentes }, null, now).filter(i => i.name.includes(' · '))
    const s = evaluateServices(m, now).services.find(s => s.id === 'transporte')!
    expect(s.healthy).toBe(0)
    for (const nombre of ['Bizi Zaragoza', 'Metro Bilbao']) {
      expect(s.issues.find(i => i.name.includes(nombre))).toMatchObject({ count: 0, problem: fuentes[0].error })
    }
  })
  it.each([null, 'ayer', '2026-11-03T22:00:00Z'])('mantiene la explicación aunque la fecha sea %s', updatedAt => {
    const m = fixture()
    m.services[1].items = [{ name: 'Guardias', updatedAt, count: 0, issue: 'Falta <confirmación>' }]
    const s = evaluateServices(m, now)
    expect(s.services[1].issues[0].problem).toContain('Fecha de actualización')
    expect(serviceStatusHtml(s, 'nonce')).toContain('Falta &lt;confirmación&gt;')
    expect(serviceStatusHtml(s, 'nonce')).not.toContain('Falta <confirmación>')
  })
  it('avisa de la recarga solo al superar las 24 horas', () => {
    const m = fixture()
    m.services[0].items = [{ name: 'Directorio de recarga eléctrica', updatedAt: new Date(now - 86400000).toISOString(), count: 5 }]
    expect(evaluateServices(m, now).services[0].ok).toBe(true)
    expect(evaluateServices(m, now + 1).services[0].ok).toBe(false)
  })
  it('exige los diez servicios distintos al día aunque el resumen recibido diga que todo está bien', () => {
    const estado = evaluateServices(fixture(), now)
    const aviso = (services: typeof estado.services) => monitorMessage([], { ok: true, services }, 'hoy', 'https://example.test')
    const todos = estado.services
    expect(aviso(todos)).toMatch(/^✅/)
    expect(aviso(todos.slice(0, 6))).toMatch(/^⚠️/)
    expect(aviso([...todos.slice(1), todos[1]])).toMatch(/^⚠️/)
    expect(aviso([...todos, todos[0]])).toMatch(/^⚠️/)
    expect(aviso([...todos.slice(1), { ...todos[0], ok: false }])).toMatch(/^⚠️/)
    expect(monitorMessage([{count: 1, message: 'fallo'}], estado, 'hoy', 'https://example.test')).toContain('1 error nuevo o recurrente pendiente de aviso.')
  })
  it('reserva sitio al resumen de los diez servicios y al enlace aunque los detalles sean muy largos', () => {
    const m = fixture()
    for (const s of m.services) s.items = Array.from({ length: 4 }, () => ({
      name: 'Nombre'.repeat(500), updatedAt: null, count: 0, issue: 'Aviso'.repeat(500),
    }))
    const estado = evaluateServices(m, now)
    const texto = monitorMessage([], estado, 'hoy', 'https://example.test')
    expect(texto.length).toBeLessThanOrEqual(4000)
    for (const s of estado.services) expect(texto).toContain(s.name + ': 4 incidencias')
    expect(texto.endsWith('\nhttps://example.test/status')).toBe(true)
  })
  it('ITV requiere una comprobación diaria aunque el documento oficial no haya cambiado', () => {
    const m = fixture(); m.services[3].items[0].updatedAt = new Date(now - 31 * 3600000).toISOString()
    expect(evaluateServices(m, now).services[3].ok).toBe(false)
  })
  it('no envía confirmación verde si falta el estado ni si hay errores recurrentes', () => {
    expect(monitorMessage([], null, 'hoy', 'https://example.test')).toMatch(/^⚠️/)
    expect(monitorMessage([{ count: 2, message: 'fallo' }], evaluateServices(fixture(), now), 'hoy', 'https://example.test')).toMatch(/^⚠️/)
    expect(() => monitorMessage(null, null, 'hoy', '')).toThrow()
  })
  it('interpreta las horas oficiales peninsulares en invierno y verano', () => {
    expect(instanteLocal('2026-11-03T13:00:00')).toBe(Date.parse('2026-11-03T12:00:00Z'))
    expect(instanteLocal('2026-07-03T13:00:00')).toBe(Date.parse('2026-07-03T11:00:00Z'))
    expect(Number.isNaN(instanteLocal('2026-03-29T02:30:00'))).toBe(true)
  })
  it('API y página comparten el resultado de todas las fuentes', async () => {
    vi.resetModules()
    const app = (await import('../src/index')).default
    const m = fixture(); m.services[4].items[0].updatedAt = null
    const ASSETS = { fetch: async () => Response.json(m) }
    const api = await app.request('/api/status', {}, { ASSETS })
    expect(api.status).toBe(503)
    expect((await api.json() as { services: unknown[] }).services).toHaveLength(10)
    const page = await app.request('/status', {}, { ASSETS })
    expect(page.status).toBe(503)
    expect(await page.text()).toContain('Política: con incidencias')
  })
})

it('limita el HTML a 40 incidencias por sección sin alterar el estado ni el total del JSON', () => {
  const m = fixture(), sport = m.services.find(s => s.id === 'deportes')!
  sport.items = Array.from({ length: 83 }, (_, n) => ({
    name: 'Prueba de aviso ' + (n + 1), updatedAt: new Date(now).toISOString(), count: 1, issue: 'Sin verificar',
  }))
  const s = evaluateServices(m, now), inicial = serviceStatusHtml(s, 'nonce')
  expect(s.ok).toBe(false)
  expect(s.services.find(x => x.id === 'deportes')?.issues).toHaveLength(83)
  expect(inicial).toContain('Ver incidencias (83)')
  expect(inicial).toContain('Prueba de aviso 40</strong>')
  expect(inicial).not.toContain('Prueba de aviso 41</strong>')
  expect(inicial).toContain('/status?servicio=deportes&amp;pagina=2#deportes')
  const ultima = serviceStatusHtml(s, 'nonce', new URLSearchParams('servicio=deportes&pagina=500'))
  expect(ultima).toContain('Página 3 de 3')
  expect(ultima).toContain('Prueba de aviso 83</strong>')
  expect(ultima).not.toContain('Prueba de aviso 80</strong>')
})
