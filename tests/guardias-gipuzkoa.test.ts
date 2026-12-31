import { describe, expect, it } from 'vitest'
import { festivosPorZona } from '../scripts/lib/guardias-gipuzkoa.mjs'

describe('Gipuzkoa: festivos locales', () => {
  it('pide cada zona una sola vez por día y junta las de un municipio', async () => {
    const pedidas: string[] = []
    const festivos = festivosPorZona(async (endpoint, params) => {
      pedidas.push(`${endpoint} ${params.fechaInicio} ${params.fechaFin}`)
      return [{ localidad: endpoint }]
    })
    expect(await festivos.deMunicipio('18,18', '2027-01-01')).toEqual([{ localidad: 'festivos/18' }])
    expect(await festivos.deMunicipio('19,18', '2027-01-01')).toEqual([{ localidad: 'festivos/19' }, { localidad: 'festivos/18' }])
    await festivos.deMunicipio('18,18', '2027-01-02')
    expect(pedidas).toEqual(['festivos/18 2027-01-01 2027-01-01', 'festivos/19 2027-01-01 2027-01-01', 'festivos/18 2027-01-02 2027-01-02'])
    expect(festivos.disponible).toBe(true)
  })

  it('si la consulta no responde sigue sin festivos y no vuelve a preguntar', async () => {
    let llamadas = 0
    const avisos: string[] = []
    const festivos = festivosPorZona(async () => { llamadas++; throw new Error('The operation was aborted due to timeout') }, e => avisos.push((e as Error).message))
    expect(await festivos.deMunicipio('18,18', '2026-12-31')).toEqual([])
    expect(await festivos.deMunicipio('19,12', '2026-12-31')).toEqual([])
    expect(await festivos.deMunicipio('18,18', '2027-01-01')).toEqual([])
    expect(llamadas).toBe(1)
    expect(avisos).toEqual(['The operation was aborted due to timeout'])
    expect(festivos.disponible).toBe(false)
  })

  it('conserva lo ya recibido si la consulta cae a mitad y no acepta respuestas que no son lista', async () => {
    let llamadas = 0
    const festivos = festivosPorZona(async endpoint => { if (++llamadas > 1) return { error: 'x' }; return [{ localidad: endpoint }] })
    expect(await festivos.deMunicipio('18,18', '2027-01-01')).toEqual([{ localidad: 'festivos/18' }])
    expect(await festivos.deMunicipio('19,18', '2027-01-01')).toEqual([{ localidad: 'festivos/18' }])
    expect(festivos.disponible).toBe(false)
    expect(llamadas).toBe(2)
  })
})
