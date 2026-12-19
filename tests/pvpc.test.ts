import { describe, expect, it } from 'vitest'
import { normalizaPvpc, rangoPvpc } from '../scripts/lib/pvpc.mjs'
import { cargaPvpc } from '../src/lib/pvpc'

// Forma real de REData verificada el 2026-12-19: serie PVPC (id 1001) con
// 24 valores horarios en €/MWh y la serie spot cuarto-horaria al lado.
const AHORA = Date.parse('2026-12-19T10:40:00Z') // 11:40 peninsular
function respuesta(dias: Record<string, number[]>) {
  const values = Object.entries(dias).flatMap(([fecha, precios]) =>
    precios.map((value, h) => ({
      value,
      datetime: fecha + 'T' + String(h).padStart(2, '0') + ':00:00.000+01:00',
    })))
  return {
    data: { type: 'Precios mercado peninsular en tiempo real', id: 'mer13' },
    included: [
      { type: 'PVPC', id: '1001', attributes: { title: 'PVPC', magnitude: 'price', 'last-update': '2026-12-18T20:46:16.000+01:00', values } },
      { type: 'Precio mercado spot', id: '600', attributes: { title: 'Precio mercado spot', values: [{ value: 115, datetime: '2026-12-19T00:00:00.000+01:00' }] } },
    ],
  }
}
const HOY = [161.16, 132.64, 136.53, 105.98, 89.43, 82.53, 77.74, 108.23, 114.05, 132.47, 114.91, 98.42, 68.56, 67.3, 65.86, 69.56, 94.26, 128.46, 148.58, 154.81, 163.34, 148.79, 143.03, 124.34]

describe('precio de la luz PVPC (Red Eléctrica)', () => {
  it('pide hoy y mañana peninsulares', () => {
    expect(rangoPvpc(AHORA)).toEqual({
      hoy: '2026-12-19', manana: '2026-12-20',
      start: '2026-12-19T00:00', end: '2026-12-20T23:59',
    })
  })

  it('convierte €/MWh a €/kWh y elige actual, barata y cara de hoy', () => {
    const parte = normalizaPvpc(respuesta({ '2026-12-19': HOY }), AHORA)
    expect(parte?.hoy.horas).toHaveLength(24)
    expect(parte?.actual?.hora).toBe('11:00')
    expect(parte?.actual?.precioKwh).toBeCloseTo(0.09842, 10)
    expect(parte?.hoy.barata).toMatchObject({ hora: '14:00', precioKwh: 0.06586 })
    expect(parte?.hoy.cara).toMatchObject({ hora: '20:00', precioKwh: 0.16334 })
    expect(parte?.proximaBarata?.hora).toBe('14:00')
    // Antes de las ~20:15 mañana no está publicado: se declara, no se inventa.
    expect(parte?.manana).toBeNull()
    expect(parte?.publicado).toBe('2026-12-18T20:46:16.000+01:00')
  })

  it('incluye mañana solo si viene el día completo', () => {
    const manana = Array.from({ length: 24 }, (_, h) => 100 + h)
    const parte = normalizaPvpc(respuesta({ '2026-12-19': HOY, '2026-12-20': manana }), AHORA)
    expect(parte?.manana?.barata).toMatchObject({ hora: '00:00', precioKwh: 0.1 })
    const aMedias = normalizaPvpc(respuesta({ '2026-12-19': HOY, '2026-12-20': manana.slice(0, 10) }), AHORA)
    expect(aMedias?.manana).toBeNull()
  })

  it('falla cerrado sin serie PVPC, con hoy a medias o valores imposibles', () => {
    expect(normalizaPvpc(null, AHORA)).toBeNull()
    expect(normalizaPvpc({ included: [] }, AHORA)).toBeNull()
    expect(normalizaPvpc(respuesta({ '2026-12-19': HOY.slice(0, 12) }), AHORA)).toBeNull()
    expect(normalizaPvpc(respuesta({ '2026-12-18': HOY }), AHORA)).toBeNull()
    const roto = respuesta({ '2026-12-19': HOY })
    roto.included[0].attributes.values[3].value = Number.NaN
    expect(normalizaPvpc(roto, AHORA)).toBeNull()
  })

  it('descarga de REData y declara límites: solo PVPC, sin impuestos, hora peninsular', async () => {
    let url = ''
    const parte = await cargaPvpc({
      now: AHORA,
      fetch: async (input) => {
        url = String(input)
        return new Response(JSON.stringify(respuesta({ '2026-12-19': HOY })), { headers: { 'Content-Type': 'application/json' } })
      },
    })
    expect(url).toContain('apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real')
    expect(url).toContain('start_date=2026-12-19T00:00')
    expect(url).toContain('end_date=2026-12-20T23:59')
    expect(parte.actual?.precioKwh).toBeCloseTo(0.09842, 10)
    expect(parte.fuenteUrl).toContain('ree.es')
    const avisos = parte.warnings.join(' ')
    expect(avisos).toContain('Solo aplica si tu contrato es PVPC')
    expect(avisos).toContain('no impuestos')
    expect(avisos).toContain('hora peninsular')
    expect(avisos).toContain('20:15')
  })

  it('falla si la fuente no responde o redirige fuera del dominio oficial', async () => {
    await expect(cargaPvpc({ now: AHORA, fetch: async () => new Response('no', { status: 503 }) })).rejects.toThrow()
    await expect(cargaPvpc({
      now: AHORA,
      fetch: async () => {
        const response = new Response(JSON.stringify(respuesta({ '2026-12-19': HOY })))
        Object.defineProperty(response, 'url', { value: 'https://ejemplo.invalid/pvpc' })
        return response
      },
    })).rejects.toThrow()
  })
})
