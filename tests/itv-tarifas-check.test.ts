import {describe,it,expect,vi} from 'vitest'
import {compruebaTextoTarifa,compruebaFuenteTarifa,descargaTextoTarifa,textoTarifas,COMPROBACIONES_TARIFAS} from '../scripts/lib/itv-tarifas-check.mjs'
import {tarifaComprobadaHoy,comprobacionItvReciente,type EstadoTarifasItv} from '../src/lib/itv-tarifas-estado'
import {buildItvPreciosPage} from '../src/html/itv'
import {TARIFAS,desglosa} from '../src/lib/itv-tarifas'
import {ITV_PUBLIC_SOURCES} from '../src/lib/itv-relay'
const ahora = new Date('2026-11-10T12:00:00Z')
const cantabria = 'Desplegará sus efectos el 1 de enero de 2027. 1.1. Vehículos ligeros MMA menor o igual a 3500 kg: 35,49 euros. c. Vehículos con motor de encendido por chispa catalizados: 8,87 euros. a. Vehículos con motor de encendido por compresión ligeros MMA menor o igual a 3500 kg: 14,71 euros. Ruido: las tarifas anteriores se verán incrementadas en 10,47 euros.'
describe('verificación diaria de las tarifas',()=>{
  it('contrasta los componentes de la fila, no sólo que la web responda',()=>{
    expect(compruebaTextoTarifa('cantabria',cantabria,ahora)).toBe(true)
    expect(compruebaTextoTarifa('cantabria',cantabria.replace('35,49 euros','36,49 euros')+' Otro trámite 35,49 euros',ahora)).toBe(false)
    expect(compruebaTextoTarifa('cantabria',cantabria.replace('8,87','8,97'),ahora)).toBe(false)
    expect(compruebaTextoTarifa('cantabria',cantabria.replace('14,71','14,81'),ahora)).toBe(false)
    expect(compruebaTextoTarifa('cantabria',cantabria,new Date('2027-12-31'))).toBe(true)
    expect(compruebaTextoTarifa('cantabria',cantabria,new Date('2028-01-01'))).toBe(false)
  })
  it('ignora cambios de menús y conserva los signos de las tablas PDF',()=>{
    expect(compruebaTextoTarifa('cantabria','<nav>Noticias nuevas</nav><p>'+cantabria+'</p>',ahora)).toBe(true)
    expect(textoTarifas('MMA <3500 kg, año >2020')).toBe('mma <3500 kg, ano >2020')
  })
  it('decodifica entidades en una sola pasada y no acepta capas anidadas',()=>{
    expect(textoTarifas('&amp;#65; &#38;#65; &#x26;#65; &amp;nbsp;')).toBe('&#65; &#65; &#65; &nbsp;')
    expect(textoTarifas('&#65; &#x41; &Aacute; &euro; &amp;')).toBe('a a a € &')
    expect(textoTarifas('&#1114112; &#55296;')).toBe('\ufffd \ufffd')
    expect(compruebaTextoTarifa('cantabria',cantabria.replace('35,49 euros','35,49 &#x26;#101;uros'),ahora)).toBe(false)
  })
  it('no confunde filas, categorías ni importes que sólo terminan igual',async()=>{
    const ok=async(id:string,texto:string)=>compruebaTextoTarifa(id,texto,ahora)
    const aragon='ORDEN ECE/1851/2026. 1.2 De turismo con motor de encendido por chispa 39,34 1.3 De remolque. 1.5 De turismo con motor de encendido por compresión 49,05 1.6 De tractocamión.'
    expect(await ok('aragon',aragon)).toBe(true)
    expect(await ok('aragon',aragon.replace('39,34','139,34'))).toBe(false)
    expect(await ok('aragon',aragon.replace('49,05','149,05'))).toBe(false)
    expect(await ok('cantabria',cantabria.replace('chispa catalizados: 8,87','chispa no catalizados: 8,87 euros. Catalizados: 9,87'))).toBe(false)
    const cyl='Estas tarifas entrarán en vigor el 1 de enero de 2027. Vehículos de hasta 3500 Kg. 32,47 € Vehículos con control de emisiones catalizados 8,28 € Vehículos diésel de hasta 3500 Kg. 16,36 €'
    expect(await ok('castilla-y-leon',cyl)).toBe(true)
    expect(await ok('castilla-y-leon',cyl.replace('emisiones catalizados 8,28 €','emisiones no catalizados 8,28 € Vehículos con control de emisiones catalizados 9,28 €'))).toBe(false)
    expect(await ok('castilla-y-leon',cyl.replace('32,47','32,475'))).toBe(false)
    const valencia='ELECTRICO NO CATALIZADO GASOLINA CATALIZADO DIESEL REMOLQUE ELECTRICO NO CATALIZADO GASOLINA CATALIZADO DIESEL REMOLQUE PRIMERAS INSPECCIONES PERIODICA 10,66 + 14,84 ESPECIALES primera inspeccion mecanica, gases y ruido (ruido obligado para 2 ruedas) 14,84 - 36,50 56,15 0 75,64 - - 34,49 fuera de planta REFORMAS +CONTAMINANTES 30,31 + 41,47 39,71 + 50,87 VEHICULO NUEVO 10,66 + 36,50 30,31 + 56,15 39,71 + 75,64 10,66 + 33,07 - - DESDE 01 ENERO 2023 5 TIPO DE INSPECCION TIPO DE SERVICIO TIPO CONTAMINANTE TIPO VEHICULO 1 2 Y 3 4 AGRICOLAS TURISMOS-FURGONETAS VEHICULOS <3500 KGS CICLOMOTORES Incluyen IVA y tasa de Tráfico de 4,18 € (BOE 312 29/12/2021 art-66) 43,89 13,12 43,89 26,09 43,89 33,07 21,82 41,47 50,87 14,84 34,49 REMATRICULACION'
    expect(await ok('comunitat-valenciana',valencia)).toBe(true)
    expect(await ok('comunitat-valenciana',valencia.replace('NO CATALIZADO GASOLINA CATALIZADO DIESEL','NO CATALIZADO DIESEL GASOLINA CATALIZADO'))).toBe(false)
    expect(await ok('comunitat-valenciana',valencia.replace('33,07 21,82 41,47 50,87','33,07 21,82 43,47 50,87'))).toBe(false)
    expect(await ok('comunitat-valenciana',valencia.replace('36,50 56,15 0','36,50 58,15 0'))).toBe(false)
  })
  it('todas las cifras comparables tienen comprobación de componentes y total',()=>{
    for(const t of TARIFAS.filter(t=>t.estado==='verificada')) {
      expect(COMPROBACIONES_TARIFAS[t.slug].total).toEqual([desglosa(t,t.gasolina!).total,desglosa(t,t.diesel!).total])
    }
  })
  it('señala una fuente caída y una página de error HTTP200 sin confirmar precios',async()=>{
    const f = {id:'cantabria',url:'https://boc.example/tarifa.pdf'}
    expect((await compruebaFuenteTarifa(f,ahora,async()=>{throw Error('caída')})).estado).toBe('no_disponible')
    expect((await compruebaFuenteTarifa(f,ahora,async()=>'<h1>Error</h1>')).estado).toBe('cambiada')
    expect((await compruebaFuenteTarifa(f,ahora,async()=>cantabria)).estado).toBe('verificada')
  })
  it('recupera un corte temporal y limita a tres intentos una caída persistente',async()=>{
    const f={id:'cantabria',url:'https://boc.example/tarifa.pdf'}
    const esperar=vi.fn(async()=>{})
    const caida=Object.assign(new TypeError('mensaje privado'),{cause:{code:'ECONNRESET'}})
    const recuperada=vi.fn().mockRejectedValueOnce(caida).mockResolvedValue(cantabria)
    expect(await compruebaFuenteTarifa(f,ahora,recuperada,{esperar})).toMatchObject({estado:'verificada',intentos:2})
    expect(esperar).toHaveBeenCalledWith(1000)
    esperar.mockClear()
    const persistente=vi.fn().mockRejectedValue(caida)
    const resultado=await compruebaFuenteTarifa(f,ahora,persistente,{esperar})
    expect(resultado).toMatchObject({estado:'no_disponible',intentos:3,codigo:'ECONNRESET'})
    expect(persistente).toHaveBeenCalledTimes(3)
    expect(esperar.mock.calls).toEqual([[1000],[2000]])
    expect(JSON.stringify(resultado)).not.toContain('mensaje privado')
  })
  it.each([403,404,429])('no insiste ante HTTP%s sin permiso de reintento',async status=>{
    const fetcher=vi.fn(async()=>new Response('Error',{status}))
    const esperar=vi.fn(async()=>{})
    const resultado=await compruebaFuenteTarifa({id:'cantabria',url:'https://example.com'},ahora,(url,pages)=>descargaTextoTarifa(url,pages,fetcher),{esperar})
    expect(resultado).toMatchObject({estado:'no_disponible',codigo:'HTTP_'+status,intentos:1})
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(esperar).not.toHaveBeenCalled()
  })
  it.each(['60','invalid','-1'])('no reintenta HTTP429 con Retry-After no asumible: %s',async retryAfter=>{
    const fetcher=vi.fn(async()=>new Response('',{status:429,headers:{'Retry-After':retryAfter}}))
    const esperar=vi.fn(async()=>{})
    const resultado=await compruebaFuenteTarifa({id:'cantabria',url:'https://example.com'},ahora,(url,pages)=>descargaTextoTarifa(url,pages,fetcher),{esperar})
    expect(resultado).toMatchObject({codigo:'HTTP_429',intentos:1})
    expect(esperar).not.toHaveBeenCalled()
  })
  it('respeta Retry-After al recuperar un HTTP429 y confirma el contenido descargado',async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(new Response('',{status:429,headers:{'Retry-After':'3'}})).mockResolvedValueOnce(new Response(cantabria+' '.repeat(300)))
    const esperar=vi.fn(async()=>{})
    const resultado=await compruebaFuenteTarifa({id:'cantabria',url:'https://example.com'},ahora,(url,pages)=>descargaTextoTarifa(url,pages,fetcher),{esperar})
    expect(resultado).toMatchObject({estado:'verificada',intentos:2})
    expect(esperar).toHaveBeenCalledExactlyOnceWith(3000)
  })
  it('explica TLS y errores desconocidos sin filtrar mensajes ni insistir',async()=>{
    for (const code of ['UNABLE_TO_VERIFY_LEAF_SIGNATURE','unknown-secret-code']) {
      const descargar=vi.fn().mockRejectedValue(Object.assign(new Error('secreto'),{cause:{code}}))
      const resultado=await compruebaFuenteTarifa({id:'cantabria',url:'https://example.com'},ahora,descargar)
      expect(resultado).toMatchObject({intentos:1,codigo:code==='UNABLE_TO_VERIFY_LEAF_SIGNATURE'?code:'NETWORK_ERROR'})
      expect(JSON.stringify(resultado)).not.toMatch(/secreto|unknown-secret-code/)
    }
  })
  it('usa el respaldo fijo sólo tras agotar una conexión y vuelve a comprobar los importes',async()=>{
    const fuente={id:'cantabria',url:ITV_PUBLIC_SOURCES.cantabria}
    const descargar=vi.fn().mockRejectedValue(new DOMException('timeout','TimeoutError'))
    const esperar=async()=>{}
    const respaldo=vi.fn(async()=>new TextEncoder().encode(cantabria+' '.repeat(300)))
    expect(await compruebaFuenteTarifa(fuente,ahora,descargar,{esperar,respaldo})).toMatchObject({estado:'verificada',via:'respaldo',intentos:3,codigoDirecto:'TIMEOUT'})
    expect(respaldo).toHaveBeenCalledExactlyOnceWith('cantabria',fuente.url)
    const cambiado=async()=>new TextEncoder().encode(cantabria.replace('35,49 euros','36,49 euros')+' '.repeat(300))
    expect(await compruebaFuenteTarifa(fuente,ahora,descargar,{esperar,respaldo:cambiado})).toMatchObject({estado:'cambiada',via:'respaldo'})
  })
  it('nunca usa el respaldo para saltar HTTP403, HTTP429 o un certificado inválido',async()=>{
    const fuente={id:'cantabria',url:ITV_PUBLIC_SOURCES.cantabria}
    const respaldo=vi.fn(async()=>new TextEncoder().encode(cantabria))
    for (const status of [403,429]) {
      const descargar=(url:string,pages?:number[])=>descargaTextoTarifa(url,pages,async()=>new Response('',{status}))
      expect((await compruebaFuenteTarifa(fuente,ahora,descargar,{respaldo})).estado).toBe('no_disponible')
    }
    const error=Object.assign(new Error('TLS'),{cause:{code:'CERT_HAS_EXPIRED'}})
    expect((await compruebaFuenteTarifa(fuente,ahora,async()=>{throw error},{respaldo})).estado).toBe('no_disponible')
    expect(respaldo).not.toHaveBeenCalled()
  })
  it('comprueba las filas del BOA tras un reinicio de conexión de Aragón',async()=>{
    const fuente={id:'aragon',url:ITV_PUBLIC_SOURCES.aragon}
    const texto='ORDEN ECE/1851/2026. 1.2 De turismo con motor de encendido por chispa 39,34 1.3 De remolque. 1.5 De turismo con motor de encendido por compresión 49,05 1.6 De tractocamión.'
    const descargar=vi.fn().mockRejectedValue(Object.assign(Error('conexión'),{cause:{code:'ECONNRESET'}}))
    const respaldo=vi.fn(async()=>new TextEncoder().encode(texto+' '.repeat(300)))
    expect(await compruebaFuenteTarifa(fuente,ahora,descargar,{esperar:async()=>{},respaldo}))
      .toMatchObject({estado:'verificada',via:'respaldo',codigoDirecto:'ECONNRESET',intentos:3})
    expect(respaldo).toHaveBeenCalledExactlyOnceWith('aragon','https://www.boa.aragon.es/cgi-bin/EBOA/BRSCGI?CMD=VEROBJ&MLKOB=1481890881515')
    expect(await compruebaFuenteTarifa(fuente,ahora,descargar,{esperar:async()=>{},respaldo:async()=>new TextEncoder().encode(texto.replace('39,34','40,00')+' '.repeat(300))}))
      .toMatchObject({estado:'cambiada',via:'respaldo'})
  })
  it('no confirma sin revisión reciente de la tarifa y todos sus suplementos',()=>{
    const estado: EstadoTarifasItv = {v:1,checkedAt:ahora.toISOString(),estado:'verificada',
      fuentes:['cantabria','tasa-dgt'].map(id=>({id,url:'https://example.com',checkedAt:ahora.toISOString(),estado:'verificada'})),
      tarifas:[{slug:'cantabria',estado:'verificada',fuentes:['cantabria','tasa-dgt']}]}
    expect(tarifaComprobadaHoy('cantabria',estado,ahora.getTime())).toBe(true)
    expect(tarifaComprobadaHoy('cantabria',estado,ahora.getTime()+31*3600000)).toBe(false)
    estado.fuentes[1].estado='cambiada'
    expect(tarifaComprobadaHoy('cantabria',estado,ahora.getTime())).toBe(false)
    expect(comprobacionItvReciente('2099-01-01',ahora.getTime())).toBe(false)
    expect(tarifaComprobadaHoy('cantabria',null,ahora.getTime())).toBe(false)
    const html=buildItvPreciosPage('n','https://example.com/itv/precios','gasolina',null)
    expect(html).toContain('Comprobación diaria pendiente')
    expect(html).not.toContain('<b>33,28 €</b>')
    const asturias=TARIFAS.find(t=>t.slug==='asturias')!
    expect([asturias.estado,asturias.gasolina,asturias.diesel]).toEqual(['pendiente',undefined,undefined])
    expect(COMPROBACIONES_TARIFAS).not.toHaveProperty('asturias')
    expect(buildItvPreciosPage('n','https://example.com/itv/precios','gasolina',null)).toContain('Tarifa pendiente de confirmar')
    expect(html).not.toContain('Para 1.600 cc o más, 43,52 €')
  })
})
