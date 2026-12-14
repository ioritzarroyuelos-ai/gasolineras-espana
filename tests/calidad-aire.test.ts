import { describe, expect, it } from 'vitest'
import {
  AIRE_CATEGORIA,
  estacionAireCercana,
  normalizaIcaCsv,
  validaParteAire,
} from '../scripts/lib/calidad-aire.mjs'
import { cargaCalidadAire } from '../src/lib/calidad-aire'

// Filas con la forma real del CSV de MITECO (verificada el 2026-12-14),
// incluida la duplicada vacía que la fuente publica junto a la con índice.
const CABECERA = 'cod_estacion,nombre,tipo,latitud,longitud,activa,fecha,indice,debido_a'
const AHORA = Date.parse('2026-12-14T09:42:00Z')
function csv(filas: string[]): string {
  // Rellena hasta superar el mínimo defensivo de estaciones con índice.
  const relleno = Array.from({ length: 60 }, (_, i) =>
    `${2807900 + i},ESTACION ${i},FONDO,40.4${i % 10},-3.7${i % 10},true,2026-12-14T08:00:00,1,O3`)
  return [CABECERA, ...filas, ...relleno].join('\n') + '\n'
}

describe('calidad del aire (ICA horario provisional de MITECO)', () => {
  it('deduplica la fila vacía, interpreta el índice parcial ×10 y el contaminante', () => {
    const parte = normalizaIcaCsv(csv([
      '1022001,EL CIEGO,TRAFICO,42.51833,-2.61944,true,2026-12-14T08:00:00,,',
      '1022001,EL CIEGO,TRAFICO,42.51833,-2.61944,true,2026-12-14T08:00:00,1,O3',
      '3014008,"ALACANT-FLORIDA, BABEL",FONDO,38.34028,-0.50667,true,2026-12-14T08:00:00,20,NO2',
      '4066003,RODALQUILAR,INDUSTRIAL,36.84745,-2.03819,true,2026-12-14T08:00:00,0,',
      '2003001,ALBACETE,FONDO,38.9793,-1.8521,false,2026-12-14T08:00:00,,',
    ]), AHORA)
    expect(parte?.estado).toBe('actual')
    expect(parte?.fechaDatos).toBe('2026-12-14T08:00:00.000Z')
    expect(parte?.sinDatos).toBe(1)
    const elCiego = parte?.items.find(i => i.codigo === '1022001')
    expect(elCiego).toMatchObject({ nombre: 'EL CIEGO', tipo: 'tráfico', indice: 1, etiqueta: 'Buena', parcial: false, debidoA: ['O3'] })
    const alicante = parte?.items.find(i => i.codigo === '3014008')
    expect(alicante).toMatchObject({ nombre: 'ALACANT-FLORIDA, BABEL', indice: 2, etiqueta: 'Razonablemente buena', parcial: true, debidoA: ['NO2'] })
    // Inactiva y sin datos no muestran índice; nunca se inventa polen.
    expect(parte?.items.some(i => i.codigo === '2003001')).toBe(false)
    expect(parte?.items.some(i => i.codigo === '4066003')).toBe(false)
    expect(JSON.stringify(parte)).not.toContain('polen')
  })

  it('oculta los índices cuando la hora del dato caducó', () => {
    const parte = normalizaIcaCsv(csv([]), Date.parse('2026-12-14T11:00:01Z'))
    expect(parte?.estado).toBe('sin_actualizar')
    expect(parte?.items).toEqual([])
    expect(parte?.fechaDatos).toBe('2026-12-14T08:00:00.000Z')
  })

  it('falla cerrado ante cabecera distinta, vacío o coordenadas imposibles', () => {
    expect(normalizaIcaCsv('', AHORA)).toBeNull()
    expect(normalizaIcaCsv('otra,cabecera\n1,2', AHORA)).toBeNull()
    expect(normalizaIcaCsv(csv(['9999999,PARIS,FONDO,48.85,2.35,true,2026-12-14T08:00:00,1,O3']), AHORA)?.items
      .some(i => i.codigo === '9999999')).toBe(false)
    expect(normalizaIcaCsv([CABECERA, '1022001,X,FONDO,42.5,-2.6,true,2026-12-14T08:00:00,7,O3'].join('\n'), AHORA)).toBeNull()
  })

  it('valida el parte en el cliente y lo convierte en fichas del mapa', () => {
    const parte = normalizaIcaCsv(csv([]), AHORA)!
    const validado = validaParteAire({ schema: 1, ...parte })
    expect(validado?.total).toBe(parte.total)
    expect(validado?.items[0]).toMatchObject({ proveedor: 'calidad-aire-oficial', categorias: [AIRE_CATEGORIA], guardable: false })
    expect(validaParteAire({ schema: 1, ...parte, items: [{ ...parte.items[0], indice: 9 }] })).toBeNull()
    expect(validaParteAire({ schema: 1, ...parte, estado: 'sin_actualizar' })).toBeNull()
    expect(validaParteAire(null)).toBeNull()
  })

  it('elige la estación más cercana en línea recta', () => {
    const parte = normalizaIcaCsv(csv([
      '1022001,EL CIEGO,TRAFICO,42.51833,-2.61944,true,2026-12-14T08:00:00,1,O3',
    ]), AHORA)!
    const cercana = estacionAireCercana(parte.items, 42.52, -2.62)
    expect(cercana?.item.codigo).toBe('1022001')
    expect(cercana?.distanciaKm).toBeLessThan(1)
    expect(estacionAireCercana([], 42.52, -2.62)).toBeNull()
  })

  it('descarga el CSV oficial y declara fuente, licencia y carácter provisional', async () => {
    const parte = await cargaCalidadAire({
      now: AHORA,
      fetch: async () => new Response(csv([]), { headers: { 'Content-Type': 'text/csv' } }),
    })
    expect(parte.estado).toBe('actual')
    expect(parte.fuenteUrl).toBe('https://ica.miteco.es')
    expect(parte.licenciaUrl).toContain('creativecommons.org/licenses/by/4.0')
    expect(parte.warnings.join(' ')).toContain('provisional')
    expect(parte.warnings.join(' ')).toContain('No incluye polen')
  })

  it('falla si la fuente no responde o redirige fuera del dominio oficial', async () => {
    await expect(cargaCalidadAire({ now: AHORA, fetch: async () => new Response('no', { status: 503 }) })).rejects.toThrow()
    await expect(cargaCalidadAire({
      now: AHORA,
      fetch: async () => {
        const response = new Response(csv([]))
        Object.defineProperty(response, 'url', { value: 'https://ejemplo.invalid/ica.csv' })
        return response
      },
    })).rejects.toThrow()
  })
})
