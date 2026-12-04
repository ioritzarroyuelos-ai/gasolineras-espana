import { describe, expect, it } from 'vitest'
import { agrupaGasolinerasPorProvincia } from '../scripts/gen-gasolineras-provincias.mjs'

describe('ficheros provinciales de Gasolineras', () => {
  it('conserva fecha, orden, estaciones y precios al separar provincias', () => {
    const a = { IDProvincia: '04', IDEESS: '1', 'Precio Gasolina 95 E5': '1,205' }
    const b = { IDProvincia: '48', IDEESS: '2', 'Precio Gasolina 95 E5': '1,430' }
    const c = { IDProvincia: '04', IDEESS: '3', 'Precio Gasolina 95 E5': '1,406' }
    const snapshot = { Fecha: '04/12/2026 08:04:07', ResultadoConsulta: 'OK', ListaEESSPrecio: [a, b, c] }
    const partes = agrupaGasolinerasPorProvincia(snapshot)
    for (const id of ['04', '48']) expect(partes.get(id)).toEqual({ ...snapshot, ListaEESSPrecio: snapshot.ListaEESSPrecio.filter(e => e.IDProvincia === id) })
  })
  it('no genera nombres con identificadores no válidos', () => {
    const datos = { Fecha: '04/12/2026 08:04:07', ListaEESSPrecio: [{ IDProvincia: '../x' }, { IDProvincia: '28' }] }
    expect([...agrupaGasolinerasPorProvincia(datos).keys()]).toEqual(['28'])
    expect(() => agrupaGasolinerasPorProvincia({ Fecha: datos.Fecha, ListaEESSPrecio: [] })).toThrow()
  })
})
