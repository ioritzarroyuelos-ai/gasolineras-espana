import { describe, expect, it, vi } from 'vitest'
import { normalizaSalud, validaFuentePublica, SALUD_CATALOGO_FECHA } from '../scripts/lib/servicios-publicos.mjs'
import { descargaSalud } from '../scripts/fetch-servicios-publicos.mjs'
import { coincideDireccionSalud, preparaDireccionSalud, ubicacionesSaludEuskadi } from '../scripts/lib/salud-geocodificacion.mjs'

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
      if (u.hostname === 'opendata.euskadi.eus') return new Response('', { status: 503 })
      if (u.hostname === 'dana.sanidad.gob.es') {
        return new Response(u.searchParams.get('metodo') === 'dispositivosCSV' ? urgencias() : primaria(), { headers: { 'content-type': 'text/csv' } })
      }
      const portal = Number(u.searchParams.get('q')?.match(/EJEMPLO (\d+) Sevilla/i)?.[1])
      return Response.json([{ id: '1', type: 'portal', lat: 37.3891, lng: -5.9845, muni: 'Sevilla', postalCode: '41001', countryCode: '011', address: 'CALLE EJEMPLO ' + portal + ', Sevilla', portalNumber: portal }])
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

  it('normaliza la consulta de Durango y sólo acepta un portal coincidente', () => {
    const ficha = { direccion: 'BARRIO ARRIPAUSUETA, Nº 1', municipio: 'Durango', cp: '48200' }
    const expected = preparaDireccionSalud(ficha)!
    expect(expected.query).toBe('BARRIO ARRIPAUSUETA 1 Durango')
    const hit = { type: 'portal', address: 'AUZUNEA ARRIPAUSUETA 1, Durango', muni: 'Durango', postalCode: '48200', portalNumber: 1, noNumber: false, countryCode: '011' }
    expect(coincideDireccionSalud(ficha, expected, hit)).toBe(true)
    for (const bad of [{ portalNumber: 2 }, { postalCode: '48000' }, { muni: 'Iurreta' },
      { address: 'AUZUNEA OTRO 1, Durango' }, { type: 'Codpost' }, { noNumber: true }]) {
      expect(coincideDireccionSalud(ficha, expected, { ...hit, ...bad })).toBe(false)
    }
    const otra = { direccion: 'CALLE DE LAS CALESAS, Nº 12', municipio: 'Cabaco, El', cp: '48200' }
    const otraDireccion = preparaDireccionSalud(otra)!
    expect(otraDireccion.query).toBe('CALLE DE LAS CALESAS 12 El Cabaco')
    expect(coincideDireccionSalud(otra, otraDireccion, { ...hit, address: 'CALLE CALESAS 12, El Cabaco', muni: 'El Cabaco', portalNumber: 12 })).toBe(true)
    expect(preparaDireccionSalud({ ...ficha, direccion: null })).toBeNull()
  })

  it('separa atención primaria, PAC y salud mental al reutilizar coordenadas oficiales', async () => {
    const data = await normalizaSalud({ primariaCsv: primaria(), urgenciasCsv: urgencias() }, SALUD_CATALOGO_FECHA, now)
    const ap = { ...data.items[0], municipio: 'Durango', provincia: 'Vizcaya', direccion: 'BARRIO ARRIPAUSUETA, Nº 1', cp: '48200', tipo: 'CENTRO SALUD' }
    const pac = { ...ap, id: 'salud-urg-4144', nombre: 'CENTRO SALUD LANDAKO', direccion: null, cp: null, tipo: 'PUNTO DE ATENCIÓN CONTINUADA (PAC)' }
    const make = (codigodelcentro: string, tipodecentro: string, lat = 43.1718617957375) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [-2.627061650069456, lat] },
      properties: { codigodelcentro, tipodecentro, municipio: 'Durango', codigopostal: '48200', direccion: 'Barrio Arripausueta, 1, 48200 Durango (Bizkaia)' } })
    const feature = make('primary', 'Centro de Salud'), extras = Array.from({ length: 250 }, (_, i) => make('other-' + i, 'Otros'))
    const features = [feature, make('entity89760C09', 'PAC'), make('mental', 'Centro de Salud Mental'), ...extras]
    const hits = ubicacionesSaludEuskadi([ap, pac, { ...pac, id: 'salud-urg-9999' }], { type: 'FeatureCollection', features })
    expect([...hits.keys()]).toEqual([ap.id, pac.id])
    expect(hits.get(pac.id)).toMatchObject({ precisionUbicacion: 'oficial-euskadi' })
    expect(pac.direccion).toBeNull()
    expect(ubicacionesSaludEuskadi([ap], { type: 'FeatureCollection', features: [feature] }).size).toBe(0)
    expect(ubicacionesSaludEuskadi([ap], { type: 'FeatureCollection', features: [...features, make('ambiguous', 'Centro de Salud', 43.2)] }).size).toBe(0)
  })

  it('sin resultado fiable queda sin pin, no en el centro del municipio', async () => {
    const fetcher = vi.fn(async (url: any) => {
      const u = new URL(String(url))
      if (u.hostname === 'opendata.euskadi.eus') return new Response('', { status: 503 })
      if (u.hostname === 'dana.sanidad.gob.es') {
        return new Response(u.searchParams.get('metodo') === 'dispositivosCSV' ? urgencias() : primaria(), { headers: { 'content-type': 'text/csv' } })
      }
      return Response.json([{ id: '2', type: 'Codpost', lat: 37.38, lng: -5.98, muni: 'Sevilla', postalCode: '41001', countryCode: '011' }])
    }) as unknown as typeof fetch
    const data = await descargaSalud({ fetch: fetcher, now, geocodeLimit: 2 })
    expect(data.conCoordenadas).toBe(0)
    expect(data.items.filter(p => p.direccion && p.precisionUbicacion === 'sin-ubicar')).toHaveLength(2)
    const old = { ...data, versionGeocodificador: undefined }
    const retried = await descargaSalud({ fetch: fetcher, now, geocodeLimit: 2 }, old)
    expect(retried.items.filter(p => p.direccion && p.precisionUbicacion === 'sin-ubicar')).toHaveLength(2)
    const advanced = await descargaSalud({ fetch: fetcher, now, geocodeLimit: 2 }, retried)
    expect(advanced.items.filter(p => p.direccion && p.precisionUbicacion === 'sin-ubicar')).toHaveLength(4)
  })
})
