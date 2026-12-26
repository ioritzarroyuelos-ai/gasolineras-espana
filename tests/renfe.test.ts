import { describe, expect, it, vi } from 'vitest'
import { lineaDeRuta, normalizaRenfe } from '../scripts/lib/renfe.mjs'
import { cargaRenfe } from '../src/lib/renfe'
import { buildRenfePage } from '../src/html/renfe'

// Forma real de los feeds GTFS-RT de Renfe Data verificada el 2026-12-26:
// avisos de Cercanías con routeId/stopId, trip_updates de Cercanías sin
// campo delay y trip_updates_LD con delay comunicado y paradas suprimidas.
const AHORA = Date.parse('2026-12-26T10:46:00Z')
const seg = (iso: string) => String(Date.parse(iso) / 1000)
const feed = (entity: unknown[], timestamp = seg('2026-12-26T10:45:00Z')) => ({ header: { gtfsRealtimeVersion: '2.0', timestamp }, entity })

const avisos = feed([
  { id: 'AVISO_1', alert: { activePeriod: [{ start: seg('2026-12-20T00:00:00Z') }], informedEntity: [{ routeId: '10T0109C9' }, { routeId: '10T0110C9' }], descriptionText: { translation: [{ text: 'Servicio suspendido entre Cercedilla y Los Cotos por obras.', language: 'es' }] } } },
  { id: 'AVISO_2', alert: { activePeriod: [{ start: seg('2026-12-25T00:00:00Z') }], informedEntity: [{ stopId: '18005' }], descriptionText: { translation: [{ text: 'Ascensor fuera de servicio.', language: 'es' }] } } },
  { id: 'AVISO_FUTURO', alert: { activePeriod: [{ start: seg('2027-01-10T00:00:00Z') }], informedEntity: [{ routeId: '51T0001R1' }], descriptionText: { translation: [{ text: 'Aviso que aún no ha empezado.', language: 'es' }] } } },
  { id: 'AVISO_TERMINADO', alert: { activePeriod: [{ start: seg('2026-12-01T00:00:00Z'), end: seg('2026-12-10T00:00:00Z') }], informedEntity: [], descriptionText: { translation: [{ text: 'Aviso terminado.', language: 'es' }] } } },
])
const cercanias = feed([
  { id: 'TU_1', tripUpdate: { trip: { tripId: '3059S23717C5', scheduleRelationship: 'SCHEDULED' }, stopTimeUpdate: [{ arrival: { time: seg('2026-12-26T11:20:00Z') }, stopId: '43004' }] } },
  { id: 'TU_2', tripUpdate: { trip: { tripId: 'x', scheduleRelationship: 'CANCELED' }, stopTimeUpdate: [] } },
])
const largaDistancia = feed([
  { id: 'TU_LD_1', tripUpdate: { trip: { tripId: '0029912026-12-26', scheduleRelationship: 'SCHEDULED' }, stopTimeUpdate: [{ arrival: { delay: 5100, time: seg('2026-12-26T12:00:00Z') }, stopId: '35200' }, { scheduleRelationship: 'SKIPPED', stopId: '35300' }], delay: 5100 } },
  { id: 'TU_LD_2', tripUpdate: { trip: { tripId: 'y', scheduleRelationship: 'SCHEDULED' }, stopTimeUpdate: [], delay: -120 } },
  { id: 'TU_LD_3', tripUpdate: { trip: { tripId: 'z', scheduleRelationship: 'CANCELED' }, stopTimeUpdate: [], delay: 3600 } },
])

describe('Renfe y Cercanías (GTFS-RT Renfe Data)', () => {
  it('extrae la línea del routeId sin adivinarla', () => {
    expect(lineaDeRuta('10T0109C9')).toBe('C9')
    expect(lineaDeRuta('51T0110RT2')).toBe('RT2')
    expect(lineaDeRuta('otra-cosa')).toBeNull()
    expect(lineaDeRuta(undefined)).toBeNull()
  })

  it('avisos vigentes con línea, sin futuros ni terminados', () => {
    const parte = normalizaRenfe({ avisos, cercanias, largaDistancia }, AHORA)!
    expect(parte.avisos.total).toBe(2)
    expect(parte.avisos.avisos[0].texto).toContain('Ascensor')
    expect(parte.avisos.avisos[1].lineas).toEqual(['C9'])
    expect(parte.fechaDatos).toBe('2026-12-26T10:45:00.000Z')
  })

  it('Cercanías sin retraso deducido y larga distancia solo con el comunicado', () => {
    const parte = normalizaRenfe({ avisos, cercanias, largaDistancia }, AHORA)!
    expect(parte.cercanias).toMatchObject({ trenes: 2, cancelados: 1 })
    expect(parte.cercanias.conRetrasoComunicado).toBeUndefined()
    expect(parte.largaDistancia).toMatchObject({
      trenes: 3, cancelados: 1, paradasSuprimidas: 1,
      conRetrasoComunicado: 2, masDe5Min: 1, masDe15Min: 1, maximoMin: 85,
    })
  })

  it('falla cerrado si falta o no valida un feed', () => {
    expect(normalizaRenfe({ avisos, cercanias }, AHORA)).toBeNull()
    expect(normalizaRenfe({ avisos: { entity: [] }, cercanias, largaDistancia }, AHORA)).toBeNull()
    expect(normalizaRenfe({ avisos, cercanias: feed([]), largaDistancia }, AHORA)).toBeNull()
  })

  it('cargaRenfe descarga los tres feeds oficiales y etiqueta los límites', async () => {
    const cuerpos: Record<string, unknown> = { 'alerts.json': avisos, 'trip_updates.json': cercanias, 'trip_updates_LD.json': largaDistancia }
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      const nombre = Object.keys(cuerpos).find(n => url.endsWith(n))!
      return new Response(JSON.stringify(cuerpos[nombre]), { headers: { 'Content-Type': 'application/json' } })
    })
    const data = await cargaRenfe({ fetch: fetchMock as never, now: AHORA })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(data.schema).toBe(1)
    expect(data.avisos.total).toBe(2)
    expect(data.warnings.join(' ')).toContain('no trae el retraso')
    expect(data.fuenteUrl).toBe('https://data.renfe.com')
  })

  it('la página muestra parte, avisos y límites; sin datos no inventa cifras', async () => {
    const cuerpos: Record<string, unknown> = { 'alerts.json': avisos, 'trip_updates.json': cercanias, 'trip_updates_LD.json': largaDistancia }
    const data = await cargaRenfe({ now: AHORA, fetch: (async (input: string) => new Response(JSON.stringify(cuerpos[Object.keys(cuerpos).find(n => String(input).endsWith(n))!]))) as never })
    const html = buildRenfePage({ nonce: 'test-nonce', canonical: 'https://example.test/transporte/renfe', data })
    expect(html).toContain('Renfe y Cercanías')
    expect(html).toContain('Línea C9')
    expect(html).toContain('85 min')
    expect(html).toContain('no lo deducimos')
    expect(html).toContain('href="/cerca?categorias=trenes"')
    expect(html).not.toMatch(/\sstyle="/)
    const sinDatos = buildRenfePage({ nonce: 'test-nonce', canonical: 'https://example.test/transporte/renfe', data: null })
    expect(sinDatos).toContain('No se puede comprobar el parte de Renfe ahora')
    expect(sinDatos).not.toContain('avisos de Cercanías en curso,')
  })
})
