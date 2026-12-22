import { describe, expect, it } from 'vitest'
import {
  ZBE_CATEGORIA,
  ZBE_FICHEROS,
  combinaZbe,
  normalizaZbeMunicipio,
  validaInventarioZbe,
} from '../scripts/lib/zbe.mjs'
import { cargaZbe } from '../src/lib/zbe'

// Registros con la forma real del XML del NAP (verificada el 2026-12-22):
// ControlledZoneTablePublication DATEX2 v3, un fichero por municipio, con
// perímetro poligonal OpenLR, estado, enlace municipal y condiciones de
// distintivo en un conjunto negado.
const AHORA = Date.parse('2026-12-22T11:45:00Z')
function zona(id: string, nombre: string, extra = '', lat = 43.267, lon = -2.944): string {
  return `<conz:controlledZone id="${id}">
    <conz:name><com:values><com:value lang="ES">${nombre}</com:value></com:values></conz:name>
    <conz:controlledZoneDescription><com:values><com:value lang="ES">Restricciones de acceso</com:value></com:values></conz:controlledZoneDescription>
    <conz:controlledZoneRecordVersionTime>2025-09-24T11:38:52.493Z</conz:controlledZoneRecordVersionTime>
    <conz:urlForFurtherInformation>https://www.bilbao.eus/zbe</conz:urlForFurtherInformation>
    <conz:status>active</conz:status>
    <conz:trafficRegulationOrder><tra:trafficRegulation>
      <tra:condition xsi:type="tra:ConditionSet"><tra:operator>and</tra:operator>
        <tra:conditions xsi:type="tra:LocationCondition"><tra:implementedLocation>
          <loc:locationContainedInGroup><loc:openlrAreaLocationReference><loc:openlrPolygonCorners>
            <loc:openlrCoordinates><loc:latitude>${lat}</loc:latitude><loc:longitude>${lon}</loc:longitude></loc:openlrCoordinates>
            <loc:openlrCoordinates><loc:latitude>${lat + 0.01}</loc:latitude><loc:longitude>${lon + 0.01}</loc:longitude></loc:openlrCoordinates>
          </loc:openlrPolygonCorners></loc:openlrAreaLocationReference></loc:locationContainedInGroup>
        </tra:implementedLocation></tra:conditions>
        <tra:conditions xsi:type="tra:ConditionSet"><tra:negate>true</tra:negate><tra:operator>or</tra:operator>
          <tra:conditions xsi:type="conz:NonCodableCondition"><tra:active>true</tra:active>
            <conz:condition><com:values><com:value lang="ES">Sin distintivo</com:value></com:values></conz:condition>
            <conz:type>stickerCondition</conz:type></tra:conditions>
        </tra:conditions>
      </tra:condition>
    </tra:trafficRegulation></conz:trafficRegulationOrder>${extra}
  </conz:controlledZone>`
}
function xml(zonas: string, publicado = '2025-09-30T11:19:48.079Z'): string {
  return `<?xml version="1.0" encoding="UTF-8"?><payload xsi:type="conz:ControlledZoneTablePublication">
    <com:publicationTime>${publicado}</com:publicationTime>
    <conz:controlledZoneTable>${zonas}</conz:controlledZoneTable></payload>`
}

describe('zonas de bajas emisiones DGT (NAP)', () => {
  it('normaliza nombre, estado, enlace, distintivos citados y centro del perímetro', () => {
    const parte = normalizaZbeMunicipio(xml(zona('48020_ZBE Bilbao', 'ZBE Bilbao')), 'Bilbao.xml', AHORA)
    expect(parte?.fechaPublicacion).toBe('2025-09-30T11:19:48.079Z')
    expect(parte?.zonas).toHaveLength(1)
    expect(parte?.zonas[0]).toMatchObject({
      id: 'zbe-bilbao-1', nombre: 'ZBE Bilbao', estado: 'activa',
      urlInfo: 'https://www.bilbao.eus/zbe', distintivosCitados: ['Sin distintivo'],
      puntosPerimetro: 2,
    })
    // Pin en el centro del perímetro publicado, no una delimitación.
    expect(parte?.zonas[0].lat).toBeCloseTo(43.272, 5)
    expect(parte?.zonas[0].lon).toBeCloseTo(-2.939, 5)
    // Descripción genérica fuera y nunca un veredicto de acceso.
    expect(parte?.zonas[0]).not.toHaveProperty('descripcion')
    expect(JSON.stringify(parte)).not.toMatch(/puedesEntrar|accesoPermitido|permitido/)
  })

  it('descarta el enlace «null», no sitúa coordenadas UTM y conserva la descripción útil', () => {
    const utm = zona('3014_Anillo', 'Anillo 1 Casco Histórico', '', 4247251.5, 720159.58)
      .replace('https://www.bilbao.eus/zbe', 'null')
      .replace('<conz:status>active</conz:status>', '<conz:status>inactive</conz:status>')
    const util = zona('46250_Valencia', 'Valencia')
      .replace('Restricciones de acceso', 'Se aplican restricciones de acceso a los vehículos sin Distintivo Ambiental.')
    const parte = normalizaZbeMunicipio(xml(utm + util), 'Alicante.xml', AHORA)
    expect(parte?.sinCoordenadas).toBe(1)
    expect(parte?.zonas).toHaveLength(1)
    expect(parte?.zonas[0].descripcion).toContain('sin Distintivo Ambiental')
  })

  it('falla cerrado ante vacío, otra publicación o fecha futura', () => {
    expect(normalizaZbeMunicipio('', 'Bilbao.xml', AHORA)).toBeNull()
    expect(normalizaZbeMunicipio('<x><com:publicationTime>2025-09-30T11:19:48Z</com:publicationTime></x>', 'Bilbao.xml', AHORA)).toBeNull()
    expect(normalizaZbeMunicipio(xml(zona('1_X', 'X'), '2027-09-30T11:19:48Z'), 'Bilbao.xml', AHORA)).toBeNull()
  })

  it('combina municipios, omite la duplicada ajena y etiqueta los faltantes', () => {
    const partes = ZBE_FICHEROS.map(({ fichero, municipio }, i) => ({
      fichero, municipio,
      resultado: normalizaZbeMunicipio(
        xml(zona(i + '_Z', municipio === 'Terrassa' || municipio === 'Lleida' ? 'ZBE Terrassa' : 'ZBE ' + municipio, '', 40 + i / 100, -3)),
        fichero, AHORA),
    }))
    const inventario = combinaZbe(partes, [])
    expect(inventario?.municipiosComprobados).toBe(ZBE_FICHEROS.length)
    expect(inventario?.duplicadasOmitidas).toBe(1)
    // La Terrassa conservada es la de su propio fichero, no la de Lleida.xml.
    expect(inventario?.items.find(z => z.nombre === 'ZBE Terrassa')?.id).toBe('zbe-terrasa-1')
    const parcial = combinaZbe(partes.slice(0, 40), ['Valencia', 'Valladolid'])
    expect(parcial?.estado).toBe('parcial')
    expect(parcial?.faltantes).toEqual(['Valencia', 'Valladolid'])
    expect(combinaZbe(partes.slice(0, 10), [])).toBeNull()
  })

  it('valida el inventario en el cliente y lo convierte en fichas del mapa', () => {
    const parte = normalizaZbeMunicipio(xml(zona('48020_ZBE Bilbao', 'ZBE Bilbao')), 'Bilbao.xml', AHORA)!
    const validado = validaInventarioZbe({
      schema: 1, estado: 'actual', fechaDatos: parte.fechaPublicacion, total: 1,
      municipiosComprobados: 46, municipiosPublicados: 46, faltantes: [], items: parte.zonas,
    })
    expect(validado?.items[0]).toMatchObject({ proveedor: 'zbe-dgt', categorias: [ZBE_CATEGORIA], guardable: false })
    expect(validaInventarioZbe({ schema: 1, estado: 'actual', fechaDatos: parte.fechaPublicacion, items: [{ ...parte.zonas[0], lat: 48.85 }] })).toBeNull()
    expect(validaInventarioZbe(null)).toBeNull()
  })

  it('descarga los XML oficiales y declara cobertura parcial, licencia y límites', async () => {
    const inventario = await cargaZbe({
      now: AHORA,
      fetch: async (input: string | URL | Request) => {
        const fichero = decodeURIComponent(String(input).split('/').pop() || '')
        const municipio = ZBE_FICHEROS.find(f => f.fichero === fichero)?.municipio || fichero
        return new Response(xml(zona('1_Z', 'ZBE ' + municipio)), { headers: { 'Content-Type': 'text/xml' } })
      },
    })
    expect(inventario.municipiosComprobados).toBe(ZBE_FICHEROS.length)
    expect(inventario.cobertura).toContain('cobertura parcial')
    expect(inventario.fuenteUrl).toBe('https://nap.dgt.es/dataset/zonas-de-bajas-emisiones')
    expect(inventario.licenciaUrl).toContain('creativecommons.org/licenses/by/4.0')
    expect(inventario.warnings.join(' ')).toContain('no significa que no tenga ZBE ni que puedas entrar')
    expect(inventario.warnings.join(' ')).toContain('no delimita la zona')
  })

  it('sirve parcial etiquetado si un municipio falla y falla si faltan demasiados', async () => {
    const parcial = await cargaZbe({
      now: AHORA,
      fetch: async (input: string | URL | Request) => {
        if (String(input).includes('Madrid')) return new Response('no', { status: 503 })
        const fichero = decodeURIComponent(String(input).split('/').pop() || '')
        const municipio = ZBE_FICHEROS.find(f => f.fichero === fichero)?.municipio || fichero
        return new Response(xml(zona('1_Z', 'ZBE ' + municipio)))
      },
    })
    expect(parcial.estado).toBe('parcial')
    expect(parcial.faltantes).toEqual(['Madrid'])
    await expect(cargaZbe({ now: AHORA, fetch: async () => new Response('no', { status: 503 }) })).rejects.toThrow()
  })
})
