import { describe, expect, it } from 'vitest'
import { CARGADORES_CATEGORIA, cargadorDesdeFila, cargadoresDesdeSnapshot } from '../scripts/lib/cargadores-ui.mjs'

describe('cargadores eléctricos en el mapa único (directorio estático)', () => {
  it('convierte una fila oficial en ficha con operador, conector y potencia', () => {
    const poi = cargadorDesdeFila([40.4168, -3.7038, 'Recarga Centro', 'Operador Ejemplo', 150, 'CCS,T2', 4, 'dgt'])
    expect(poi).toMatchObject({
      nombre: 'Recarga Centro', operador: 'Operador Ejemplo', lat: 40.4168, lon: -3.7038,
      potenciaKw: 150, conectores: ['CCS', 'T2'], puntos: 4, fuente: 'dgt',
      proveedor: 'cargadores-oficiales', categorias: [CARGADORES_CATEGORIA],
    })
    // Nunca se inventa disponibilidad ni precio: la ficha no los lleva.
    expect(poi).not.toHaveProperty('disponible')
    expect(poi).not.toHaveProperty('precio')
    expect(poi).not.toHaveProperty('gratis')
  })

  it('descarta filas sin coordenadas comprobables o fuera de España', () => {
    expect(cargadorDesdeFila([0, 0, 'X', '', 22, 'T2', 1, 'dgt'])).toBeNull()
    expect(cargadorDesdeFila([48.85, 2.35, 'París', '', 22, 'T2', 1, 'dgt'])).toBeNull()
    expect(cargadorDesdeFila(['40.4', -3.7, 'X', '', 22, 'T2', 1, 'dgt'])).toBeNull()
    expect(cargadorDesdeFila(null)).toBeNull()
    expect(cargadorDesdeFila([40.4, -3.7])).toBeNull()
  })

  it('conserva huecos como huecos: sin operador, potencia ni conector publicados', () => {
    const poi = cargadorDesdeFila([28.29, -16.63, '', '', 0, '', 0, 'ocm'])
    expect(poi).toMatchObject({ nombre: 'Punto de recarga', operador: '', potenciaKw: 0, conectores: [], puntos: 0, fuente: 'ocm' })
  })

  it('valida el snapshot completo, deduplica y conserva fecha y mezcla de fuentes', () => {
    const fila = [40.4168, -3.7038, 'Recarga Centro', 'Operador', 50, 'CCS', 2, 'dgt']
    const parsed = cargadoresDesdeSnapshot({ ts: '2026-12-13T05:18:00Z', chargers: [fila, fila, [41.38, 2.17, 'Otra', '', 22, 'T2', 1, 'ocm'], ['mal']] })
    expect(parsed?.total).toBe(2)
    expect(parsed?.conOcm).toBe(true)
    expect(parsed?.consultado).toBe('2026-12-13T05:18:00Z')
  })

  it('conserva las dos fichas de VINATEA y distingue cada característica por separado', () => {
    const sitio = [39.47123, -0.37985, 'VINATEA', 'PAVAPARK MOVILIDAD SL']
    const lenta = [...sitio, 22, 'T2', 1, 'dgt']
    const rapida = [...sitio, 50, 'T2,CHAdeMO,CCS', 2, 'dgt']
    const parsed = cargadoresDesdeSnapshot({ chargers: [lenta, rapida, [...lenta]] })!
    expect(parsed.total).toBe(2)
    expect(parsed.items[0]).toMatchObject({ potenciaKw: 22, conectores: ['T2'], puntos: 1 })
    expect(parsed.items[1]).toMatchObject({ potenciaKw: 50, conectores: ['T2', 'CHAdeMO', 'CCS'], puntos: 2 })
    const variantes = [[50, 'T2', 1, 'dgt'], [22, 'CCS', 1, 'dgt'], [22, 'T2', 2, 'dgt'], [22, 'T2', 1, 'ocm']]
    expect(cargadoresDesdeSnapshot({ chargers: [lenta, ...variantes.map(v => [...sitio, ...v])] })?.total).toBe(5)
    expect(cargadoresDesdeSnapshot({ chargers: [[...sitio, 22, 'T2', 1, 'ocm']] })).toMatchObject({ conDgt: false, conOcm: true })
    expect(cargadorDesdeFila([...sitio, 22, 'T2', 1, 'otra'])).toBeNull()
  })

  it('falla cerrado ante un snapshot irreconocible o vacío', () => {
    expect(cargadoresDesdeSnapshot(null)).toBeNull()
    expect(cargadoresDesdeSnapshot({ chargers: 'no' })).toBeNull()
    expect(cargadoresDesdeSnapshot({ ts: 'ayer', chargers: [] })).toBeNull()
    expect(cargadoresDesdeSnapshot({ chargers: [[0, 0, 'X', '', 0, '', 0, 'dgt']] })).toBeNull()
  })
})
