import { describe, expect, it } from 'vitest'
import fixture from './fixtures/guardias/barcelona-api.json'
import {
  barrerDirectorio, consultaPausada, BBOX, distanciaM, rejillaProvincia, copiaConIncidencia, DETALLE_COBERTURA, esGuardia, INCIDENCIA_COBERTURA, leerDirectorio, mapearGuardias, motivoCobertura, textoIncidencia,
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

describe('Farmaguia: recorrido de la provincia por zonas', () => {
  // Provincia de prueba: una ciudad muy densa, su área metropolitana y el resto.
  function provincia(total = 2243) {
    let semilla = 7
    const azar = () => (semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648
    const campana = () => Math.sqrt(-2 * Math.log(azar() || 1e-9)) * Math.cos(2 * Math.PI * azar())
    const fichas: Array<{ numeroFarmacia: string; latitud: number; longitud: number; guardia: string | null }> = []
    const pon = (n: number, lat: number, lng: number, sd: number) => {
      for (let i = 0; i < n; i++) {
        const a = lat + campana() * sd, b = lng + campana() * sd * 1.33
        if (a > BBOX.minLat && a < BBOX.maxLat && b > BBOX.minLng && b < BBOX.maxLng) fichas.push({ numeroFarmacia: String(fichas.length + 1), latitud: a, longitud: b, guardia: fichas.length % 40 ? null : '1' })
      }
    }
    pon(Math.round(total * .46), 41.39, 2.16, 0.025); pon(Math.round(total * .3), 41.45, 2.1, 0.09); pon(Math.round(total * .24), 41.7, 2.0, 0.3)
    return fichas
  }
  const servicio = (fichas: ReturnType<typeof provincia>, cambia = (f: Record<string, unknown>) => f) => {
    const puntos: Array<[number, number]> = []
    const consulta = async (lat: number, lng: number) => {
      puntos.push([lat, lng])
      const data = fichas.map(f => ({ ...f, distancia: Math.round(distanciaM(lat, lng, f.latitud, f.longitud)) })).sort((a, b) => a.distancia - b.distancia).slice(0, 500).map(cambia)
      return { data, total: data.length }
    }
    return { consulta, puntos }
  }

  it('reúne todas las farmacias aunque cada consulta solo entregue las 500 más cercanas', async () => {
    const fichas = provincia(), { consulta, puntos } = servicio(fichas)
    const r = await barrerDirectorio(consulta)
    expect(r.total).toBe(fichas.length)
    expect(new Set(r.data.map(f => (f as { numeroFarmacia: string }).numeroFarmacia)).size).toBe(fichas.length)
    expect(r.consultas).toBe(puntos.length)
    expect(r.consultas).toBeGreaterThan(4)
    expect(r.consultas).toBeLessThan(30)
    // El resultado pasa las comprobaciones de siempre y conserva las guardias.
    expect(leerDirectorio(r).filas).toHaveLength(fichas.filter(f => f.guardia === '1').length)
  })

  it('termina en una consulta si el servicio entrega el directorio entero', async () => {
    const fichas = provincia().slice(0, 300), { consulta } = servicio(fichas)
    expect(await barrerDirectorio(consulta)).toMatchObject({ total: 300, consultas: 1 })
  })

  it('no da por cubierta la provincia si se agota el tope de consultas', async () => {
    const { consulta, puntos } = servicio(provincia())
    await expect(barrerDirectorio(consulta, { maxConsultas: 3 })).rejects.toThrow('no ha cubierto la provincia en 3 consultas')
    expect(puntos).toHaveLength(3)
  })

  it('se detiene si no puede demostrar la cobertura o la consulta falla', async () => {
    const fichas = provincia()
    // Distancias que no corresponden al punto pedido: el radio no demuestra nada.
    await expect(barrerDirectorio(servicio(fichas, f => ({ ...f, distancia: 10 })).consulta)).rejects.toThrow('no confirma la distancia')
    await expect(barrerDirectorio(servicio(fichas, f => ({ ...f, distancia: undefined })).consulta)).rejects.toThrow('no confirma la distancia')
    await expect(barrerDirectorio(async () => ({ error: 'x' }))).rejects.toThrow('no trae el directorio')
    await expect(barrerDirectorio(async () => ({ data: Array.from({ length: 501 }, () => ({})) }))).rejects.toThrow('Respuesta inesperada')
    // Un fallo de red o un 403 no se reintenta: el error llega tal cual.
    let veces = 0
    await expect(barrerDirectorio(async () => { veces++; throw new Error('HTTP 403.') })).rejects.toThrow('HTTP 403.')
    expect(veces).toBe(1)
  })

  it('no publica un directorio parcial si una respuesta posterior llega corta, vacía o desordenada', async () => {
    const fichas = provincia()
    const trasCuatro = (altera: (r: { data: Record<string, unknown>[]; total: number }) => unknown) => {
      const { consulta, puntos } = servicio(fichas)
      return { puntos, consulta: async (lat: number, lng: number) => { const r = await consulta(lat, lng); return puntos.length === 5 ? altera(r) : r } }
    }
    const vacia = trasCuatro(() => ({ data: [], total: 0 }))
    await expect(barrerDirectorio(vacia.consulta)).rejects.toThrow('Respuesta corta inesperada: 0 farmacias')
    expect(vacia.puntos).toHaveLength(5)
    await expect(barrerDirectorio(trasCuatro(r => ({ data: r.data.slice(0, 499), total: 499 })).consulta)).rejects.toThrow('Respuesta corta inesperada: 499 farmacias')
    await expect(barrerDirectorio(trasCuatro(r => ({ data: r.data.slice(0, 499), total: 500 })).consulta)).rejects.toThrow('declara total 500 y trae 499')
    // Una farmacia lejana colada al principio: la lista ya no va de cerca a lejos.
    await expect(barrerDirectorio(trasCuatro(r => ({ data: [r.data[499], ...r.data.slice(0, 499)], total: 500 })).consulta)).rejects.toThrow('no entrega los resultados por cercanía')
    // También en la primera consulta se respeta el total declarado.
    await expect(barrerDirectorio(async () => ({ data: [], total: 500 }))).rejects.toThrow('declara total 500 y trae 0')
  })

  it('lee cada respuesta antes de esperar y va más despacio si queda poco cupo', async () => {
    const pasos: string[] = []
    const restantes = [40, 19, 30, null]
    const consulta = consultaPausada(async (lat, lng) => { pasos.push(`pide ${lat},${lng}`); return { payload: { n: pasos.length }, restante: restantes.shift() } },
      { espera: async ms => { pasos.push('espera ' + ms) } })
    expect(await consulta(1, 2)).toEqual({ n: 1 })
    expect(pasos).toEqual(['pide 1,2'])
    await consulta(3, 4); await consulta(5, 6); await consulta(7, 8)
    // Sin espera antes de la primera ni después de la última; 45 s tras ver cupo 19.
    expect(pasos).toEqual(['pide 1,2', 'espera 4000', 'pide 3,4', 'espera 45000', 'pide 5,6', 'espera 4000', 'pide 7,8'])
  })

  it('la rejilla cubre el recuadro provincial con celdas de unos 550 metros', () => {
    const puntos = rejillaProvincia()
    expect(puntos[0]).toEqual([BBOX.minLat, BBOX.minLng])
    expect(Math.max(...puntos.map(p => p[0]))).toBeGreaterThan(BBOX.maxLat - 0.005)
    expect(Math.max(...puntos.map(p => p[1]))).toBeGreaterThan(BBOX.maxLng - 0.007)
    expect(distanciaM(puntos[0][0], puntos[0][1], puntos[1][0], puntos[1][1])).toBeLessThan(600)
    expect(Math.round(distanciaM(41.39, 2.17, 41.825, 2.15))).toBe(48398)
  })
})
