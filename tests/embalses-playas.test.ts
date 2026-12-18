import { describe, expect, it, vi } from 'vitest'
import { normalizaEmbalses, normalizaPlayas, validaFuentePublica } from '../scripts/lib/servicios-publicos.mjs'
import { descargaEmbalses, descargaPlayas } from '../scripts/fetch-servicios-publicos.mjs'

const now = Date.parse('2026-12-18T12:00:00Z')
const fecha = Date.parse('2026-12-15T00:00:00Z')
// Forma real de las capas oficiales de MITECO (ArcGIS GeoJSON).
const embalses = (n = 375) => ({ type: 'FeatureCollection', features: Array.from({ length: n }, (_, i) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [-5.77 + i * 0.001, 36.3] },
  properties: { EMBALSE_ID: i + 1, embalse_nombre: 'Celemín ' + i, agua_total: 45, agua_actual: 33,
    ambito_nombre: 'Guadalete-Barbate', fecha, Uso: 'Consuntivo' },
})) })
const playas = (n = 2304) => ({ type: 'FeatureCollection', features: Array.from({ length: n }, (_, i) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [2.567, 41.5802] },
  properties: { localId: 'ES511M' + String(6624 + i).padStart(6, '0'), nameTxtInt: 'PLAYA DE CAVAIO PM1',
    spZoneType: 'coastalBathingWater', cYear: 2025,
    link: 'https://nayadeciudadano.sanidad.gob.es/Splayas/ciudadano/ciudadanoDownloadAction.do?tipoEntidad=4&tipo=1&codigoEntidad=17758' },
})) })

describe('embalses del Boletín Hidrológico Semanal', () => {
  it('normaliza reserva y capacidad con fecha del parte, sin decir en directo', () => {
    const data = normalizaEmbalses(embalses(), now)
    expect(data.total).toBe(375)
    expect(data.fechaDatos).toBe('2026-12-15T00:00:00.000Z')
    expect(data.items[0]).toMatchObject({ id: 'embalse-1', categoria: 'embalses', municipio: 'Ámbito Guadalete-Barbate' })
    expect(data.items[0].tipo).toContain('Reserva 33 hm³ de 45 hm³ (73,3 %)')
    expect(data.items[0].tipo).toContain('parte semanal provisional del 15/12/2026')
    expect(data.avisos.join(' ')).toContain('no es un dato en directo')
    expect(validaFuentePublica(data, now)).toBe(data)
  })
  it('rechaza partes mezclados, caducados o parciales', () => {
    const mezclado = embalses(); mezclado.features[0].properties.fecha = fecha - 7 * 86400000
    expect(() => normalizaEmbalses(mezclado, now)).toThrow()
    expect(() => normalizaEmbalses(embalses(), now + 60 * 86400000)).toThrow()
    expect(() => normalizaEmbalses(embalses(10), now)).toThrow()
    const imposible = embalses(); imposible.features[0].properties.agua_actual = 999
    expect(() => normalizaEmbalses(imposible, now)).toThrow()
    // La capa real redondea capacidades e incluye embalses de 5 hm³ o menos:
    // se omiten, no tumban la fuente entera.
    const redondeado = embalses(); redondeado.features[0].properties.agua_total = 5; redondeado.features[0].properties.agua_actual = 3
    expect(normalizaEmbalses(redondeado, now).total).toBe(374)
  })
})

describe('playas del censo de zonas de aguas de baño', () => {
  it('normaliza el censo anual sin inventar bandera ni estado del día', () => {
    const data = normalizaPlayas(playas(), now)
    expect(data.total).toBe(2304)
    expect(data.items[0]).toMatchObject({ nombre: 'Playa de Cavaio PM1', categoria: 'playas', municipio: 'Barcelona', provincia: 'Barcelona' })
    expect(data.items[0].tipo).toBe('Zona de baño costera · censo 2025')
    expect(data.items[0].web).toContain('nayadeciudadano.sanidad.gob.es')
    expect(data.avisos.join(' ')).toContain('no el estado de hoy')
    expect(data.avisos.join(' ')).not.toMatch(/bandera verde/i)
    expect(validaFuentePublica(data, now)).toBe(data)
  })
  it('rechaza años mezclados y códigos territoriales desconocidos', () => {
    const mezclado = playas(); mezclado.features[0].properties.cYear = 2024
    expect(() => normalizaPlayas(mezclado, now)).toThrow()
    const raro = playas(); raro.features[0].properties.localId = 'ES999M000001'
    expect(() => normalizaPlayas(raro, now)).toThrow()
    // El censo real trae algunos localId con letra final (p. ej. ES511M194670A).
    const conLetra = playas(); conLetra.features[0].properties.localId = 'ES511M194670A'
    expect(normalizaPlayas(conLetra, now).items.some(p => p.id === 'playa-es511m194670a')).toBe(true)
    expect(() => normalizaPlayas(playas(10), now)).toThrow()
  })
})

describe('descarga paginada de las capas oficiales', () => {
  it('une páginas hasta agotar exceededTransferLimit', async () => {
    const fetcher = vi.fn(async (url: any) => {
      const u = new URL(String(url)), offset = Number(u.searchParams.get('resultOffset'))
      const all = u.pathname.includes('Embalses') ? embalses() : playas()
      const page = all.features.slice(offset, offset + 2000)
      return Response.json({ type: 'FeatureCollection', properties: { exceededTransferLimit: offset + page.length < all.features.length }, features: page })
    }) as unknown as typeof fetch
    expect((await descargaEmbalses({ fetch: fetcher, now })).total).toBe(375)
    const data = await descargaPlayas({ fetch: fetcher, now })
    expect(data.total).toBe(2304)
    expect((fetcher as any).mock.calls.length).toBe(3)
  })
})
