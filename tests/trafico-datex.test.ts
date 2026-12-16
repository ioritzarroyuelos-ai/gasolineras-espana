import { describe, expect, it } from 'vitest'
import {
  TRAFICO_CATEGORIA,
  normalizaDatex,
  validaParteTrafico,
} from '../scripts/lib/trafico-datex.mjs'
import { cargaTraficoDatex } from '../src/lib/trafico-datex'

// Fragmentos con la forma real de los feeds del Punto de Acceso Nacional,
// verificados el 2026-12-16: DGT DATEX II v3.7 (red estatal) y DT-GV
// DATEX II v1 (País Vasco, con registros sin coordenadas).
const AHORA = Date.parse('2026-12-16T10:42:00+01:00')

const XML_DGT = `<?xml version="1.0" encoding="UTF-8"?>
<d2:payload xmlns:d2="http://levelC/schema/3/d2Payload" xmlns:com="http://levelC/schema/3/common" xmlns:loc="http://levelC/schema/3/locationReferencing" xmlns:lse="http://levelC/schema/3/locationReferencingSpanishExtension" xmlns:sit="http://levelC/schema/3/situation">
<com:publicationTime>2026-12-16T10:40:52.708+01:00</com:publicationTime>
<sit:situation id="2816645"><sit:situationRecord xsi:type="sit:RoadOrCarriagewayOrLaneManagement" id="18811074" version="2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<sit:situationRecordVersionTime>2026-12-16T09:10:21.000+01:00</sit:situationRecordVersionTime>
<sit:validity><com:validityStatus>active</com:validityStatus><com:validityTimeSpecification>
<com:overallStartTime>2026-12-16T09:10:00.000+01:00</com:overallStartTime>
<com:overallEndTime>2026-12-16T18:00:00.000+01:00</com:overallEndTime>
</com:validityTimeSpecification></sit:validity>
<sit:cause><sit:causeType>roadMaintenance</sit:causeType><sit:detailedCauseType><sit:roadMaintenanceType>roadworks</sit:roadMaintenanceType></sit:detailedCauseType></sit:cause>
<sit:locationReference xsi:type="loc:SingleRoadLinearLocation">
<loc:supplementaryPositionalDescription><loc:roadInformation><loc:roadName>A-1</loc:roadName></loc:roadInformation></loc:supplementaryPositionalDescription>
<loc:tpegLinearLocation><loc:to xsi:type="loc:TpegNonJunctionPoint">
<loc:pointCoordinates><loc:latitude>40.53455</loc:latitude><loc:longitude>-3.6143653</loc:longitude></loc:pointCoordinates>
<loc:_tpegNonJunctionPointExtension><loc:extendedTpegNonJunctionPoint>
<lse:kilometerPoint>15.8</lse:kilometerPoint><lse:municipality>Alcobendas</lse:municipality><lse:province>Madrid</lse:province>
</loc:extendedTpegNonJunctionPoint></loc:_tpegNonJunctionPointExtension></loc:to>
<loc:from xsi:type="loc:TpegNonJunctionPoint">
<loc:pointCoordinates><loc:latitude>40.54</loc:latitude><loc:longitude>-3.62</loc:longitude></loc:pointCoordinates>
<loc:_tpegNonJunctionPointExtension><loc:extendedTpegNonJunctionPoint>
<lse:kilometerPoint>17.5</lse:kilometerPoint><lse:municipality>Alcobendas</lse:municipality><lse:province>Madrid</lse:province>
</loc:extendedTpegNonJunctionPoint></loc:_tpegNonJunctionPointExtension></loc:from>
<loc:_tpegLinearLocationExtension><loc:extendedTpegLinearLocation><lse:tpegDirectionRoad>both</lse:tpegDirectionRoad></loc:extendedTpegLinearLocation></loc:_tpegLinearLocationExtension>
</loc:tpegLinearLocation></sit:locationReference>
<sit:roadOrCarriagewayOrLaneManagementType>laneClosures</sit:roadOrCarriagewayOrLaneManagementType>
</sit:situationRecord></sit:situation>
<sit:situation id="999"><sit:situationRecord xsi:type="sit:GenericSituationRecord" id="caducada" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<sit:validity><com:validityStatus>active</com:validityStatus><com:validityTimeSpecification>
<com:overallStartTime>2026-12-15T09:00:00.000+01:00</com:overallStartTime>
<com:overallEndTime>2026-12-16T09:00:00.000+01:00</com:overallEndTime>
</com:validityTimeSpecification></sit:validity>
</sit:situationRecord></sit:situation>
</d2:payload>`

const XML_GV = `<?xml version="1.0" encoding="UTF-8"?>
<d2LogicalModel xmlns="http://datex2.eu/schema/1_0/1_0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<payloadPublication lang="es" xsi:type="_0:SituationPublication" xmlns:_0="http://datex2.eu/schema/1_0/1_0">
<_0:publicationTime>2026-12-16T10:35:18.515+01:00</_0:publicationTime>
<_0:situation id="GUID_765276"><_0:situationRecord id="GUID_765276_sr" xsi:type="_0:ConstructionWorks">
<_0:situationRecordVersionTime>2026-12-16T05:06:41.000+01:00</_0:situationRecordVersionTime>
<_0:validity><_0:validityStatus>active</_0:validityStatus><_0:validityTimeSpecification>
<_0:overallStartTime>2026-12-16T05:06:41.000+01:00</_0:overallStartTime>
</_0:validityTimeSpecification></_0:validity>
<_0:impact><_0:impactOnTraffic>congested</_0:impactOnTraffic><_0:delays><_0:delaysType>longDelays</_0:delaysType></_0:delays></_0:impact>
<_0:groupOfLocations><_0:locationContainedInGroup xsi:type="_0:Linear">
<_0:referencePointLinear>
<_0:referencePointPrimaryLocation><_0:referencePoint>
<_0:administrativeArea><_0:value>GIPUZKOA</_0:value></_0:administrativeArea>
<_0:roadNumber>GI-631</_0:roadNumber><_0:referencePointDistance>23000.0</_0:referencePointDistance>
<_0:referencePointExtension><_0:ExtendedReferencePoint><_0:directionNamed>AMBOS</_0:directionNamed></_0:ExtendedReferencePoint></_0:referencePointExtension>
</_0:referencePoint></_0:referencePointPrimaryLocation>
<_0:referencePointSecondaryLocation><_0:referencePoint>
<_0:administrativeArea><_0:value>GIPUZKOA</_0:value></_0:administrativeArea>
<_0:roadNumber>GI-631</_0:roadNumber><_0:referencePointDistance>24000.0</_0:referencePointDistance>
</_0:referencePoint></_0:referencePointSecondaryLocation>
</_0:referencePointLinear>
</_0:locationContainedInGroup></_0:groupOfLocations>
<_0:constructionWorkType>constructionWork</_0:constructionWorkType>
</_0:situationRecord></_0:situation>
<_0:situation id="GUID_811563"><_0:situationRecord id="GUID_811563_sr" xsi:type="_0:ConstructionWorks">
<_0:situationRecordVersionTime>2026-12-16T09:36:35.000+01:00</_0:situationRecordVersionTime>
<_0:validity><_0:validityStatus>active</_0:validityStatus><_0:validityTimeSpecification>
<_0:overallStartTime>2026-12-16T09:36:35.000+01:00</_0:overallStartTime>
</_0:validityTimeSpecification></_0:validity>
<_0:impact><_0:impactOnTraffic>freeFlow</_0:impactOnTraffic></_0:impact>
<_0:groupOfLocations><_0:locationContainedInGroup xsi:type="_0:Linear">
<_0:tpeglinearLocation><_0:to xsi:type="_0:TPEGNonJunctionPoint">
<_0:pointCoordinates><_0:latitude>43.0709</_0:latitude><_0:longitude>-2.9243</_0:longitude></_0:pointCoordinates>
<_0:name><_0:descriptor><_0:value>Orozko</_0:value></_0:descriptor><_0:tpegDescriptorType>townName</_0:tpegDescriptorType></_0:name>
</_0:to></_0:tpeglinearLocation>
<_0:referencePointLinear><_0:referencePointPrimaryLocation><_0:referencePoint>
<_0:administrativeArea><_0:value>BIZKAIA</_0:value></_0:administrativeArea>
<_0:roadNumber>AP-68</_0:roadNumber><_0:referencePointDistance>19000.0</_0:referencePointDistance>
<_0:referencePointExtension><_0:ExtendedReferencePoint><_0:directionNamed>ZARAGOZA</_0:directionNamed></_0:ExtendedReferencePoint></_0:referencePointExtension>
</_0:referencePoint></_0:referencePointPrimaryLocation></_0:referencePointLinear>
</_0:locationContainedInGroup></_0:groupOfLocations>
<_0:constructionWorkType>constructionWork</_0:constructionWorkType>
</_0:situationRecord></_0:situation>
</payloadPublication></d2LogicalModel>`

describe('tráfico DATEX II (DGT red estatal y DT-GV País Vasco)', () => {
  it('normaliza el parte DGT con carretera, km, municipio, tipo y efecto en lenguaje llano', () => {
    const parte = normalizaDatex(XML_DGT, 'dgt', AHORA)
    expect(parte?.estado).toBe('actual')
    expect(parte?.fechaDatos).toBe('2026-12-16T09:40:52.708Z')
    // La incidencia caducada queda fuera.
    expect(parte?.total).toBe(1)
    expect(parte?.items[0]).toMatchObject({
      id: 'dgt-18811074', carretera: 'A-1', kmInicio: 15.8, kmFin: 17.5,
      municipio: 'Alcobendas', provincia: 'Madrid', sentido: 'ambos sentidos',
      tipo: 'Obras de mantenimiento', efecto: 'Carril o carriles cortados',
      lat: 40.53455, lon: -3.6143653,
    })
  })

  it('conserva en el listado el registro vasco sin coordenadas, sin inventar su posición', () => {
    const parte = normalizaDatex(XML_GV, 'dt-gv', AHORA)
    expect(parte?.estado).toBe('actual')
    expect(parte?.total).toBe(2)
    expect(parte?.conCoordenadas).toBe(1)
    expect(parte?.sinCoordenadas).toBe(1)
    const sinPunto = parte?.items.find(i => i.carretera === 'GI-631')
    expect(sinPunto).toMatchObject({
      kmInicio: 23, kmFin: 24, provincia: 'Gipuzkoa', sentido: 'ambos sentidos',
      tipo: 'Obras', efecto: 'Circulación congestionada', lat: null, lon: null,
    })
    const conPunto = parte?.items.find(i => i.carretera === 'AP-68')
    expect(conPunto).toMatchObject({ municipio: 'Orozko', provincia: 'Bizkaia', kmInicio: 19, sentido: 'sentido Zaragoza' })
  })

  it('oculta las incidencias cuando el parte caducó y falla cerrado ante XML inesperado', () => {
    const viejo = normalizaDatex(XML_DGT, 'dgt', Date.parse('2026-12-16T11:00:00+01:00'))
    expect(viejo?.estado).toBe('sin_actualizar')
    expect(viejo?.items).toEqual([])
    expect(normalizaDatex('', 'dgt', AHORA)).toBeNull()
    expect(normalizaDatex('<html>no</html>', 'dgt', AHORA)).toBeNull()
    expect(normalizaDatex(XML_DGT, 'dt-gv', AHORA)?.total).toBe(1)
  })

  it('valida el parte en el cliente y solo pone pin donde hay coordenadas reales', () => {
    const parte = normalizaDatex(XML_GV, 'dt-gv', AHORA)!
    const validado = validaParteTrafico({ schema: 1, fuente: 'dt-gv', ...parte }, 'dt-gv')
    expect(validado?.total).toBe(2)
    expect(validado?.sinCoordenadas).toBe(1)
    expect(validado?.items).toHaveLength(1)
    expect(validado?.items[0]).toMatchObject({ proveedor: 'dt-gv', categorias: [TRAFICO_CATEGORIA], guardable: false })
    expect(validaParteTrafico({ schema: 1, fuente: 'dgt', ...parte }, 'dt-gv')).toBeNull()
    expect(validaParteTrafico({ schema: 1, fuente: 'dt-gv', ...parte, estado: 'sin_actualizar' }, 'dt-gv')).toBeNull()
    expect(validaParteTrafico(null, 'dgt')).toBeNull()
  })

  it('descarga el feed oficial y declara cobertura, fuente y licencia', async () => {
    const parte = await cargaTraficoDatex('dt-gv', {
      now: AHORA,
      fetch: async () => new Response(XML_GV, { headers: { 'Content-Type': 'application/xml' } }),
    })
    expect(parte.estado).toBe('actual')
    expect(parte.cobertura).toContain('País Vasco')
    expect(parte.atribucion).toContain('Gobierno Vasco')
    expect(parte.licenciaUrl).toContain('creativecommons.org/licenses/by/4.0')
    expect(parte.warnings.join(' ')).toContain('sin pin en el mapa')
  })

  it('reintenta una vez ante un error esporádico de la fuente', async () => {
    let intentos = 0
    const parte = await cargaTraficoDatex('dt-gv', {
      now: AHORA,
      fetch: async () => ++intentos === 1
        ? new Response('no', { status: 503 })
        : new Response(XML_GV, { headers: { 'Content-Type': 'application/xml' } }),
    })
    expect(intentos).toBe(2)
    expect(parte.estado).toBe('actual')
  })

  it('falla si la fuente no responde o redirige fuera del dominio oficial', async () => {
    await expect(cargaTraficoDatex('dgt', { now: AHORA, fetch: async () => new Response('no', { status: 503 }) })).rejects.toThrow()
    await expect(cargaTraficoDatex('dgt', {
      now: AHORA,
      fetch: async () => {
        const response = new Response(XML_DGT)
        Object.defineProperty(response, 'url', { value: 'https://ejemplo.invalid/datex.xml' })
        return response
      },
    })).rejects.toThrow()
  })
})
