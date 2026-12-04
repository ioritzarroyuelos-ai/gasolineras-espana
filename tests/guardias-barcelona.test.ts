import { describe, expect, it } from 'vitest'
import fixture from './fixtures/guardias/barcelona-api.json'
import {
  copiaConIncidencia, DETALLE_COBERTURA, esGuardia, INCIDENCIA_COBERTURA, leerDirectorio, mapearGuardias, motivoCobertura, textoIncidencia,
} from '../scripts/lib/guardias-barcelona.mjs'

function motivo(payload: Parameters<typeof motivoCobertura>[0]): string {
  const texto = motivoCobertura(payload)
  if (!texto) throw new Error('se esperaba un motivo de cobertura')
  return texto
}

describe('Farmaguia: parser del directorio nuevo', () => {
  it('mapea guardia, adreca y horari y descarta lo que no es guardia provincial', () => {
    const { filas, descartadasCoord } = mapearGuardias(fixture.data)
    expect(descartadasCoord).toBe(1)
    expect(filas).toEqual([
      [41.38242, 2.1725, 'A. Exemple Prova · CL EXEMPLE, 1', 'Barcelona', '930000001', '08001', 'Guardia de 24 horas', ''],
      [41.93, 2.25, 'B. Segona Prova · RB DEL CARME, 1', 'Vic', '930000002', '08500', '', ''],
    ])
  })

  it('acepta los nombres de campo antiguos y el booleano de guardia', () => {
    expect(esGuardia({ guardia: null })).toBe(false)
    expect(esGuardia({ guardia: false })).toBe(false)
    expect(esGuardia({ Guardia: '1' })).toBe(true)
    expect(esGuardia({ guardia: true })).toBe(true)
    const { filas } = mapearGuardias([{
      NumeroFarmacia: '9', Nom: 'E. LLEGAT', Latitud: '41.50000', Longitud: '2.20000',
      Adreca: 'CL RAMBLES,98  , 08002, BARCELONA', Telefon: '933 000 009', Guardia: '1', Horari: '24h',
    }])
    expect(filas).toEqual([
      [41.5, 2.2, 'E. Llegat · CL RAMBLES, 98', 'Barcelona', '933000009', '08002', 'Guardia de 24 horas', ''],
    ])
  })

  it('no publica un recorte de 500 ni un total que no coincide con la lista', () => {
    const corto = { data: fixture.data, total: 5 }
    expect(motivoCobertura(corto)).toMatch(/solo ha devuelto 5/)
    expect(() => leerDirectorio(corto)).toThrow(/directorio provincial/)
    const quinientas = { data: Array.from({ length: 500 }, () => ({})), total: 500 }
    expect(textoIncidencia(motivo(quinientas))).toMatch(/404/)
    expect(textoIncidencia(motivo(quinientas))).toMatch(/422/)
    expect(textoIncidencia(motivo(quinientas))).toMatch(/no se publica un listado parcial/)
    expect(() => leerDirectorio({ data: Array.from({ length: 500 }, () => ({})), total: 2389 })).toThrow(/cortado/)
  })

  it('sí lee un directorio provincial entero y exige un mínimo de guardias', () => {
    const lista = Array.from({ length: 1000 }, (_, i) => ({
      numeroFarmacia: String(i + 1),
      nom: 'FARMÀCIA PROVA',
      latitud: 41.4,
      longitud: 2.15,
      adreca: 'CL PROVA, 1, 08001, BARCELONA',
      telefon: '930000000',
      guardia: i < 12 ? '1' : null,
      horari: i === 0 ? '24H' : '09:00-20:00',
    }))
    const { filas } = leerDirectorio({ data: lista, total: 1000 })
    expect(filas).toHaveLength(12)
    expect(filas[0][6]).toBe('Guardia de 24 horas')
    expect(filas[1][6]).toBe('')
    expect(() => leerDirectorio({
      data: lista.map((f, i) => ({ ...f, guardia: i < 4 ? '1' : null })),
      total: 1000,
    })).toThrow(/Abortamos/)
  })

  it('la incidencia no sustituye la copia ni su fecha', () => {
    const file = { ts: '2026-12-03T09:02:28.483Z', fecha: '2026-12-03', count: 1, guardias: [[41.38, 2.17, 'A · CL', 'Barcelona', '', '08001', '', '']] }
    const causa = motivo({ data: Array.from({ length: 500 }, () => ({})), total: 500 })
    const next = copiaConIncidencia(file, causa)
    expect(next.ts).toBe(file.ts)
    expect(next.fecha).toBe(file.fecha)
    expect(next.guardias).toEqual(file.guardias)
    expect(next.incidencias).toEqual([textoIncidencia(causa)])
    expect(next.incidencias[0].match(/404/g)).toHaveLength(1)
    expect(INCIDENCIA_COBERTURA).toBe(textoIncidencia(DETALLE_COBERTURA))
    expect(INCIDENCIA_COBERTURA).toMatch(/404/)
    expect(INCIDENCIA_COBERTURA).not.toMatch(/Cuota/)
    expect(() => copiaConIncidencia({ guardias: [] }, 'x')).toThrow(/copia válida/)
  })
})
