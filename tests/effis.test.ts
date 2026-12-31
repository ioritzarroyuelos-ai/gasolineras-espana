import { describe, expect, it, vi } from 'vitest'
import { normalizaEffis } from '../scripts/lib/effis.mjs'
import { cargaEffis, cargaImagenPeligro } from '../src/lib/effis'
import { buildIncendiosPage } from '../src/html/incendios'

// Forma real del WFS de EFFIS verificada el 2026-12-27: puntos
// ms:all.hs.week.points (id, acq_at, CLASS), capa rica ms:all.hs.query
// (name_0/1/2, satellite, confidence, frp) y áreas quemadas sin
// propiedades. Ejemplo de Cádiz de ese día incluido.
const AHORA = Date.parse('2026-12-27T10:45:00Z')
const punto = (id: number, acq: string, lon: number, lat: number) => ({
  type: 'Feature', id: 'all.hs.week.points.' + id,
  properties: { id, acq_at: acq, CLASS: '7DAYS_B' },
  geometry: { type: 'Point', coordinates: [lon, lat] },
})
const coleccion = (features: unknown[]) => ({ type: 'FeatureCollection', features })
const semanaPen = coleccion([
  punto(12233162, '2026-12-25 11:04:00', -6.10248, 36.54026),
  punto(12233163, '2026-12-26 03:20:00', -8.9, 43.0),
  punto(12233164, '2026-12-26 04:00:00', -3.7, 40.42),
])
const hoyPen = coleccion([punto(12233164, '2026-12-26 04:00:00', -3.7, 40.42)])
const vacia = coleccion([])
const detalle = coleccion([
  { type: 'Feature', properties: { id: 12233162, acq_at: '2026-12-25 11:04:00', frp: 15, confidence: 91, satellite: 'SENTINEL-3A', name_0: 'Spain', name_1: 'Andalucia', name_2: 'Cádiz' }, geometry: { type: 'Point', coordinates: [-6.10248, 36.54026] } },
  { type: 'Feature', properties: { id: 12233163, acq_at: '2026-12-26 03:20:00', frp: 8, confidence: 70, satellite: 'NOAA-20', name_0: 'Portugal', name_1: 'Galicia', name_2: 'Pontevedra' }, geometry: { type: 'Point', coordinates: [-8.9, 43.0] } },
  // 12233164 sin detalle: queda sin confirmar país.
])
const quemadas = [coleccion([{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [-5, 37] } }]), vacia]

describe('Incendios EFFIS (Copernicus)', () => {
  it('solo cuenta como españoles los puntos confirmados por país', () => {
    const parte = normalizaEffis({ hoy: [hoyPen, vacia], semana: [semanaPen, vacia], detalle: [detalle], quemadas })!
    expect(parte.semana).toMatchObject({ totalRectangulo: 3, espana: 1, otrosPaises: 1, sinConfirmar: 1 })
    expect(parte.hoy).toMatchObject({ espana: 0, sinConfirmar: 1 })
    expect(parte.semana.puntos[0]).toMatchObject({ provincia: 'Cádiz', satelite: 'SENTINEL-3A', confianza: 91, frpMw: 15 })
    expect(parte.quemadasSemana).toBe(1)
    expect(parte.ultimaDeteccion).toEqual({ fecha: '2026-12-26', hora: '04:00' })
  })

  it('falla cerrado sin puntos válidos y no inventa cero de quemadas', () => {
    expect(normalizaEffis({ hoy: [vacia], semana: [{ nope: true }], detalle: [], quemadas: [] })).toBeNull()
    const parte = normalizaEffis({ hoy: [vacia, vacia], semana: [vacia, vacia], detalle: [], quemadas: [] })!
    expect(parte.semana.espana).toBe(0)
    expect(parte.quemadasSemana).toBeNull()
  })

  it('cargaEffis pide las capas oficiales y etiqueta los límites', async () => {
    const urls: string[] = []
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input); urls.push(url)
      const cuerpo = url.includes('RESOURCEID') ? detalle
        : url.includes('today.points') ? (url.includes('35.8') ? hoyPen : vacia)
        : url.includes('week.points') ? (url.includes('35.8') ? semanaPen : vacia)
        : url.includes('ba.point.week') ? quemadas[0]
        : vacia
      return new Response(JSON.stringify(cuerpo), { headers: { 'Content-Type': 'application/json' } })
    })
    const data = await cargaEffis({ fetch: fetchMock as never, now: AHORA })
    expect(urls.some(u => u.includes('ms%3Aall.hs.week.points'))).toBe(true)
    expect(urls.some(u => u.includes('BBOX=35.8,-9.6,44.2,4.6,EPSG:4326'))).toBe(true)
    expect(data.schema).toBe(1)
    expect(data.semana.espana).toBe(1)
    expect(data.detalleModo).toBe('resourceid')
    expect(data.temporadaPrincipal).toBe(false)
    expect(data.fechaPeligro).toBe('2026-12-27')
    expect(data.warnings.join(' ')).toContain('no es un incendio confirmado')
    expect(data.warnings.join(' ')).toContain('112')
  })

  it('la imagen de peligro exige PNG de EFFIS, no una excepción XML', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
    const ok = await cargaImagenPeligro({ now: AHORA, fetch: (async () => new Response(png, { headers: { 'Content-Type': 'image/png' } })) as never }, 'mapa')
    expect(ok[0]).toBe(0x89)
    await expect(cargaImagenPeligro({ now: AHORA, fetch: (async () => new Response('<ServiceExceptionReport/>', { headers: { 'Content-Type': 'text/xml' } })) as never }, 'mapa')).rejects.toThrow()
  })

  it('la página muestra 112, límites y temporada; sin datos no inventa cifras', async () => {
    const fetchMock = (async (input: string) => {
      const url = String(input)
      const cuerpo = url.includes('RESOURCEID') ? detalle
        : url.includes('today.points') ? hoyPen
        : url.includes('week.points') ? semanaPen
        : url.includes('ba.point.week') ? quemadas[0] : vacia
      return new Response(JSON.stringify(cuerpo))
    }) as never
    const data = await cargaEffis({ fetch: fetchMock, now: AHORA })
    const html = buildIncendiosPage({ nonce: 'test-nonce', canonical: 'https://example.test/incendios', data })
    expect(html).toContain('Incendios forestales')
    expect(html).toContain('tel:112')
    expect(html).toContain('no es un incendio confirmado')
    expect(html).toContain('Fuera de la temporada principal')
    expect(html).toContain('Cádiz')
    expect(html).toContain('/api/incendios/mapa-peligro.png')
    expect(html).not.toMatch(/\sstyle="/)
    const sinDatos = buildIncendiosPage({ nonce: 'test-nonce', canonical: 'https://example.test/incendios', data: null })
    expect(sinDatos).toContain('No se puede comprobar el parte de EFFIS ahora')
    expect(sinDatos).toContain('tel:112')
    expect(sinDatos).not.toContain('puntos calientes en España en los últimos 7 días (')
  })
})
