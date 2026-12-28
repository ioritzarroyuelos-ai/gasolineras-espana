import { describe, expect, it } from 'vitest'
import {
  RADAR_CATEGORIA,
  normalizaRadares,
  validaInventarioRadares,
} from '../scripts/lib/radares.mjs'
import { cargaRadares } from '../src/lib/radares'

// Registros con la forma real del XML del NAP (verificada el 2026-12-21):
// cabinas puntuales y cinemómetros de velocidad media lineales, con
// nombre publicado a veces de localidad y sentido ausente en parte de ellos.
const AHORA = Date.parse('2026-12-21T11:40:00Z')
function cabina(id: number, extra = ''): string {
  return `<_0:predefinedLocation id="GUID_CABINACINEMOMETRO_${id}">
    <_0:predefinedLocationName><_0:value lang="es">CABINACINEMOMETRO_${id}</_0:value></_0:predefinedLocationName>
    <_0:predefinedLocation xsi:type="_0:Point"><_0:tpegpointLocation>
      <_0:point><_0:pointCoordinates><_0:latitude>41.30326</_0:latitude><_0:longitude>-1.94488</_0:longitude></_0:pointCoordinates>
      <_0:name><_0:descriptor><_0:value>A-2</_0:value></_0:descriptor><_0:tpegDescriptorType>linkName</_0:tpegDescriptorType></_0:name>
      <_0:name><_0:descriptor><_0:value>ZARAGOZA</_0:value></_0:descriptor><_0:tpegDescriptorType>townName</_0:tpegDescriptorType></_0:name></_0:point>
    </_0:tpegpointLocation>
    <_0:referencePoint><_0:administrativeArea><_0:value>ZARAGOZA</_0:value></_0:administrativeArea>
      <_0:roadNumber>A-2</_0:roadNumber><_0:referencePointDistance>202330.0</_0:referencePointDistance>
      <_0:referencePointExtension><_0:ExtendedReferencePoint>${extra}<_0:provinceINEIdentifier>50</_0:provinceINEIdentifier></_0:ExtendedReferencePoint></_0:referencePointExtension>
    </_0:referencePoint></_0:predefinedLocation></_0:predefinedLocation>`
}
function xml(): string {
  const relleno = Array.from({ length: 120 }, (_, i) => cabina(200000 + i)).join('')
  return `<?xml version="1.0" encoding="UTF-8"?><d2LogicalModel><payloadPublication>
    <_0:publicationTime>2025-12-18T09:56:52.406+01:00</_0:publicationTime>
    <_0:predefinedLocationSet id="GUID_Inventario_CinemometrosVelocidadMedia">
      <_0:predefinedLocationSetName><_0:value lang="es">CinemometrosVelocidadMedia</_0:value></_0:predefinedLocationSetName>
      <_0:predefinedLocation id="GUID_CVM_161274">
        <_0:predefinedLocationName><_0:value lang="es">CVM_161274</_0:value></_0:predefinedLocationName>
        <_0:predefinedLocation xsi:type="_0:Linear"><_0:tpeglinearLocation>
          <_0:to><_0:pointCoordinates><_0:latitude>41.6192</_0:latitude><_0:longitude>-0.9496</_0:longitude></_0:pointCoordinates>
          <_0:name><_0:descriptor><_0:value>ZARAGOZA</_0:value></_0:descriptor><_0:tpegDescriptorType>townName</_0:tpegDescriptorType></_0:name></_0:to>
          <_0:from><_0:pointCoordinates><_0:latitude>41.6088</_0:latitude><_0:longitude>-0.915697</_0:longitude></_0:pointCoordinates></_0:from>
        </_0:tpeglinearLocation>
        <_0:referencePointLinear>
          <_0:referencePointPrimaryLocation><_0:referencePoint><_0:administrativeArea><_0:value>ZARAGOZA</_0:value></_0:administrativeArea>
            <_0:roadNumber>Z-40</_0:roadNumber><_0:referencePointDistance>26600.0</_0:referencePointDistance>
            <_0:referencePointExtension><_0:ExtendedReferencePoint><_0:directionNamed>MADRID</_0:directionNamed><_0:provinceINEIdentifier>50</_0:provinceINEIdentifier></_0:ExtendedReferencePoint></_0:referencePointExtension>
          </_0:referencePoint></_0:referencePointPrimaryLocation>
          <_0:referencePointSecondaryLocation><_0:referencePoint><_0:administrativeArea><_0:value>ZARAGOZA</_0:value></_0:administrativeArea>
            <_0:roadNumber>Z-40</_0:roadNumber><_0:referencePointDistance>29700.0</_0:referencePointDistance>
          </_0:referencePoint></_0:referencePointSecondaryLocation>
        </_0:referencePointLinear></_0:predefinedLocation></_0:predefinedLocation>
    </_0:predefinedLocationSet>
    <_0:predefinedLocationSet id="GUID_Inventario_CabinasCinemometro">
      <_0:predefinedLocationSetName><_0:value lang="es">CabinasCinemometro</_0:value></_0:predefinedLocationSetName>
      ${cabina(120001, '<_0:directionNamed>ZARAGOZA</_0:directionNamed>')}
      ${cabina(120010).replace('CABINACINEMOMETRO_120010</_0:value>', 'O CORGO</_0:value>')}
      ${relleno}
    </_0:predefinedLocationSet>
  </payloadPublication></d2LogicalModel>`
}

describe('radares fijos y de tramo DGT (inventario NAP)', () => {
  it('distingue fijo y tramo, con carretera, pk, sentido y fecha del inventario', () => {
    const inventario = normalizaRadares(xml(), AHORA)
    expect(inventario?.fechaDatos).toBe('2025-12-18T08:56:52.406Z')
    expect(inventario?.tramos).toBe(1)
    expect(inventario?.fijos).toBe(122)
    const tramo = inventario?.items.find(i => i.tipo === 'tramo')
    expect(tramo).toMatchObject({
      id: 'radar-cvm_161274', nombre: 'Radar de tramo en la Z-40', carretera: 'Z-40',
      kmInicio: 26.6, kmFin: 29.7, sentido: 'sentido Madrid', municipio: 'Zaragoza', provincia: 'Zaragoza',
    })
    // Pin en el punto medio entre los extremos publicados.
    expect(tramo?.lat).toBeCloseTo((41.6192 + 41.6088) / 2, 5)
    const fija = inventario?.items.find(i => i.id === 'radar-cabinacinemometro_120001')
    expect(fija).toMatchObject({ tipo: 'fijo', carretera: 'A-2', kmInicio: 202.3, sentido: 'sentido Zaragoza' })
    expect(fija).not.toHaveProperty('kmFin')
    // Nombre publicado de localidad: la clave es el GUID y no se inventa sentido.
    const corgo = inventario?.items.find(i => i.id === 'radar-cabinacinemometro_120010')
    expect(corgo).toBeDefined()
    expect(corgo).not.toHaveProperty('sentido')
    // Nunca límite de velocidad ni estado activo: la fuente no los da.
    expect(JSON.stringify(inventario)).not.toMatch(/limite|velocidadMaxima|activo/)
  })

  it('no sitúa un tramo sin dos extremos completos y válidos', () => {
    const original = xml()
    for (const incompleto of [
      original.replace(/<_0:from>[\s\S]*?<\/_0:from>/, ''),
      original.replace('41.6088', '0'),
      original.replace('-0.9496', '80'),
      original.replace('<_0:latitude>41.6192</_0:latitude>', '').replace('<_0:longitude>-0.915697</_0:longitude>', ''),
      original.replace('<_0:from>', '<_0:to>').replace('</_0:from>', '</_0:to>'),
    ]) {
      expect(normalizaRadares(incompleto, AHORA)).toMatchObject({ tramos: 0, fijos: 122, total: 122 })
    }
  })

  it('falla cerrado ante vacío, otra publicación o inventario truncado', () => {
    expect(normalizaRadares('', AHORA)).toBeNull()
    expect(normalizaRadares('<x><_0:publicationTime>2025-12-18T09:56:52+01:00</_0:publicationTime></x>', AHORA)).toBeNull()
    expect(normalizaRadares(xml().replace('2025-12-18', '2027-12-18'), AHORA)).toBeNull()
  })

  it('valida el inventario en el cliente y lo convierte en fichas del mapa', () => {
    const inventario = normalizaRadares(xml(), AHORA)!
    const validado = validaInventarioRadares({ schema: 1, ...inventario })
    expect(validado?.total).toBe(inventario.total)
    expect(validado?.items[0]).toMatchObject({ proveedor: 'radares-dgt', categorias: [RADAR_CATEGORIA], guardable: false })
    expect(validaInventarioRadares({ schema: 1, ...inventario, items: [{ ...inventario.items[0], tipo: 'movil' }] })).toBeNull()
    expect(validaInventarioRadares({ schema: 1, ...inventario, items: [{ ...inventario.items[0], lat: 48.85 }] })).toBeNull()
    expect(validaInventarioRadares(null)).toBeNull()
  })

  it('descarga el XML oficial y declara cobertura, licencia y límites', async () => {
    const inventario = await cargaRadares({
      now: AHORA,
      fetch: async () => new Response(xml(), { headers: { 'Content-Type': 'text/xml' } }),
    })
    expect(inventario.cobertura).toContain('excepto Cataluña y País Vasco')
    expect(inventario.fuenteUrl).toBe('https://nap.dgt.es/dataset/radares-fijos-dgt')
    expect(inventario.licenciaUrl).toContain('creativecommons.org/licenses/by/4.0')
    expect(inventario.warnings.join(' ')).toContain('No incluye radares móviles')
    expect(inventario.warnings.join(' ')).toContain('no significa que no haya radares')
  })

  it('falla si la fuente no responde o redirige fuera del dominio oficial', async () => {
    await expect(cargaRadares({ now: AHORA, reintentoMs: 0, fetch: async () => new Response('no', { status: 503 }) })).rejects.toThrow()
    await expect(cargaRadares({
      now: AHORA, reintentoMs: 0,
      fetch: async () => {
        const response = new Response(xml())
        Object.defineProperty(response, 'url', { value: 'https://ejemplo.invalid/radares.xml' })
        return response
      },
    })).rejects.toThrow()
  })
})

