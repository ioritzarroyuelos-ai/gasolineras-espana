import { describe, expect, it, vi } from 'vitest'
import { normalizaSalud, validaFuentePublica, SALUD_CATALOGO_FECHA } from '../scripts/lib/servicios-publicos.mjs'
import { descargaSalud } from '../scripts/fetch-servicios-publicos.mjs'

const now = Date.parse('2026-12-17T12:00:00Z')
// Forma real de los CSV del Ministerio: primaria con código CCN, tipo,
// dirección, CP, teléfono, localidad y municipio; urgencias con ID, nombre
// del dispositivo y «Dirección» como centro donde se ubica, sin horario.
const primaria = (n = 9001) => [
  'Código CCN;Nombre;Tipo de Centro;Dirección;Código Postal;Teléfono;Localidad;Municipio;Provincia;Comunidad Autónoma;Zona Básica;Área de Salud',
  ...Array.from({ length: n }, (_, i) => `01${String(410000000 + i)};CENTRO ${i};CENTRO SALUD;CALLE EJEMPLO, Nº ${i + 1};41001;9540000${String(i % 100).padStart(2, '0')};SEVILLA;Sevilla;Sevilla;Andalucía;ZONA ${i};DAP SEVILLA`),
].join('\n')
const urgencias = (n = 1001) => [
  'ID;Nombre;Teléfono;Localidad;Provincia;Comunidad Autónoma;Código Postal;Dirección',
  ...Array.from({ length: n }, (_, i) => `${2600 + i};PUNTO DE ATENCIÓN CONTINUADA (PAC);;SEVILLA;Sevilla;Andalucía;;CENTRO SALUD EJEMPLO ${i}`),
].join('\n')

describe('centros de salud y urgencias del Ministerio de Sanidad', () => {
  it('normaliza ambos catálogos sin inventar coordenadas ni horarios', async () => {
    const data = await normalizaSalud({ primariaCsv: primaria(), urgenciasCsv: urgencias() }, SALUD_CATALOGO_FECHA, now)
    expect(data.total).toBe(10002)
    expect(data.conCoordenadas).toBe(0)
    expect(data.fechaDatos).toBe('2025-12-31T00:00:00.000Z')
    const ap = data.items.find(p => p.id.startsWith('salud-ap-'))!
    expect(ap).toMatchObject({ nombre: 'CENTRO 0', tipo: 'CENTRO SALUD', direccion: 'CALLE EJEMPLO, Nº 1', cp: '41001', municipio: 'Sevilla', provincia: 'Sevilla', lat: null, horarioTexto: null })
    expect(ap.telefono).toMatch(/^\d{9}$/)
    const urg = data.items.find(p => p.id === 'salud-urg-2600')!
    expect(urg).toMatchObject({ nombre: 'CENTRO SALUD EJEMPLO 0', tipo: 'PUNTO DE ATENCIÓN CONTINUADA (PAC)', direccion: null, municipio: 'SEVILLA', horarioTexto: null, telefono: null })
    expect(data.avisos.join(' ')).toContain('no un dato en vivo')
    expect(data.avisos.join(' ')).toContain('112')
    expect(validaFuentePublica(data, now)).toBe(data)
  })

  it('rechaza cabeceras desconocidas y catálogos parciales', async () => {
    await expect(normalizaSalud({ primariaCsv: 'Foo;Bar\n1;2', urgenciasCsv: urgencias() }, SALUD_CATALOGO_FECHA, now)).rejects.toThrow()
    await expect(normalizaSalud({ primariaCsv: primaria(100), urgenciasCsv: urgencias() }, SALUD_CATALOGO_FECHA, now)).rejects.toThrow()
    await expect(normalizaSalud({ primariaCsv: primaria(), urgenciasCsv: urgencias(10) }, SALUD_CATALOGO_FECHA, now)).rejects.toThrow()
  })

  it('geocodifica en importación con precisión y reutiliza la caché anterior', async () => {
    const fetcher = vi.fn(async (url: any) => {
      const u = new URL(String(url))
      if (u.hostname === 'dana.sanidad.gob.es') {
        return new Response(u.searchParams.get('metodo') === 'dispositivosCSV' ? urgencias() : primaria(), { headers: { 'content-type': 'text/csv' } })
      }
      const q = u.searchParams.get('q') || ''
      // Forma real comprobada contra CartoCiudad: con CP, provincia o «Nº»
      // en la consulta devuelve []; responde a «CALLE EJEMPLO 1, Sevilla».
      expect(q).toMatch(/^CALLE EJEMPLO \d+, Sevilla$/)
      return Response.json([{ id: '1', type: 'portal', lat: 37.3891, lng: -5.9845, muni: 'Sevilla', postalCode: '41001', portalNumber: Number(q.match(/ (\d+),/)![1]), noNumber: false, countryCode: '011' }])
    }) as unknown as typeof fetch
    const data = await descargaSalud({ fetch: fetcher, now, geocodeLimit: 3 })
    expect(data.conCoordenadas).toBe(3)
    expect(data.items.filter(p => p.precisionUbicacion === 'portal')).toHaveLength(3)
    expect(data.avisos.at(-1)).toContain('a nivel de portal')
    expect(data.avisos.at(-1)).toContain('aún por geocodificar')
    // Segunda pasada: la caché de la copia anterior evita repetir CartoCiudad
    // para las mismas direcciones y avanza con las siguientes.
    const callsBefore = (fetcher as any).mock.calls.filter(([u]: any[]) => String(u).includes('cartociudad')).length
    const again = await descargaSalud({ fetch: fetcher, now, geocodeLimit: 3 }, data)
    expect(again.conCoordenadas).toBe(6)
    const callsAfter = (fetcher as any).mock.calls.filter(([u]: any[]) => String(u).includes('cartociudad')).length
    expect(callsAfter - callsBefore).toBe(3)
  })

  it('sin resultado fiable queda sin pin, no en el centro del municipio', async () => {
    const fetcher = vi.fn(async (url: any) => {
      const u = new URL(String(url))
      if (u.hostname === 'dana.sanidad.gob.es') {
        return new Response(u.searchParams.get('metodo') === 'dispositivosCSV' ? urgencias() : primaria(), { headers: { 'content-type': 'text/csv' } })
      }
      return Response.json([{ id: '2', type: 'Codpost', lat: 37.38, lng: -5.98, muni: 'Sevilla', postalCode: '41001', countryCode: '011' }])
    }) as unknown as typeof fetch
    const data = await descargaSalud({ fetch: fetcher, now, geocodeLimit: 2 })
    expect(data.conCoordenadas).toBe(0)
    // Las 2 intentadas y urgencias, que no publica dirección postal y no se
    // busca por nombre de centro: sin pin, solo en el listado.
    expect(data.items.filter(p => p.precisionUbicacion === 'sin-ubicar')).toHaveLength(1003)
    expect((fetcher as any).mock.calls.filter(([u]: any[]) => String(u).includes('cartociudad'))).toHaveLength(2)
  })

  it('reintenta los sin-ubicar tras los nuevos y no etiqueta portal si el número no coincide', async () => {
    let responde = false
    const fetcher = vi.fn(async (url: any) => {
      const u = new URL(String(url))
      if (u.hostname === 'dana.sanidad.gob.es') {
        return new Response(u.searchParams.get('metodo') === 'dispositivosCSV' ? urgencias() : primaria(), { headers: { 'content-type': 'text/csv' } })
      }
      if (!responde) return Response.json([])
      // Portal más cercano, no el pedido: precisión de calle, no de portal.
      return Response.json([{ id: '3', type: 'portal', lat: 37.3891, lng: -5.9845, muni: 'Sevilla', postalCode: '41001', portalNumber: 99, noNumber: false, countryCode: '011' }])
    }) as unknown as typeof fetch
    const primera = await descargaSalud({ fetch: fetcher, now, geocodeLimit: 2 })
    expect(primera.items.filter(p => p.direccion && p.precisionUbicacion === 'sin-ubicar')).toHaveLength(2)
    responde = true
    const segunda = await descargaSalud({ fetch: fetcher, now, geocodeLimit: 9001 }, primera)
    // Los 2 marcados sin-ubicar por la pasada anterior se reintentan y
    // consiguen punto; ninguno queda bloqueado por la caché.
    expect(segunda.conCoordenadas).toBe(9001)
    expect(segunda.items.filter(p => p.precisionUbicacion === 'portal')).toHaveLength(0)
    expect(segunda.items.filter(p => p.precisionUbicacion === 'calle')).toHaveLength(9001)
  })
})
