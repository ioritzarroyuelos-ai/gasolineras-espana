import { describe, expect, it, vi } from 'vitest'
import {
  FUENTES_ITV, actualizaFuenteItv, combinaFuentesItv, conservaDatosPreviosItv, coordenadasItv, estacionesGva,
  estacionesIndustria, leeCsvItv, migraCopiaDgt,
} from '../scripts/lib/itv-fuentes.mjs'
import type { MetaItv, EstacionFuente } from '../scripts/lib/itv-fuentes.mjs'
import { actualizaOperadoresItv } from '../scripts/lib/itv-operadores.mjs'
import industria from '../public/data/itv-fuentes/industria.json?raw'
import trafico from '../public/data/itv-fuentes/dgt.json?raw'
import generalitat from '../public/data/itv-fuentes/gva.json?raw'
import directorio from '../public/data/itv.json?raw'
import muestra from './fixtures/itv-sedes-diciembre.json?raw'
import { telefonosItv, type ItvFile } from '../src/lib/itv'
import { normalizaItvServicios } from '../src/lib/servicios-itv'

const ahora = Date.parse('2026-11-07T10:00:00Z')
const consulta = new Date(ahora).toISOString()
const antigua = '2026-08-01T06:22:56.815Z'
const meta = (id:'industria'|'gva'|'dgt'):MetaItv => ({ ...FUENTES_ITV.find(f=>f.id===id)!, consultado:consulta, ultimoExito:consulta, publicado:'2026-07' })
const cabecera = ['RAZÓN SOCIAL','CÓDIGO ESTACIÓN','RÉGIMEN','COM AUTON','PROVINCIA','MUNICIPIO','DIRECCIÓN POSTAL','C. P.','L.T.','LIGEROS','PESADOS','UNIVERSALES','ESPECIALES','SUSPENSIÓN INICIO','SUSPENSIÓN FIN']

function fila(cod:number, municipio:string, cp:number, dir='Polígono La Fábrica, parcela 7'): unknown[] {
  return ['ITVASA',cod,'Empresa pública','Asturias','Asturias',municipio,dir,cp,3,2,1,0,0]
}
function dgt(cod:string, mun:string, cp:string, dir:string): EstacionFuente {
  return { id:'dgt-'+cod, codigo:cod, prov:'33', mun, cp, dir, op:'ITVASA',tel:'985 00 00 00',lat:43.2,lng:-5.8,
    lineas:3,horario:'',fuente:'dgt',verificadoEn:antigua,fuenteUrl:FUENTES_ITV[0].url }
}

describe('ingesta independiente y procedencia ITV', () => {
  it('lee puntos y coma, comillas y saltos dentro de un CSV oficial', () => {
    expect(leeCsvItv('municipio;direccion\n"ONDA";"Calle; ""doblada"""\n')).toEqual([{municipio:'ONDA',direccion:'Calle; "doblada"'}])
    expect(leeCsvItv('a;b\n"uno";"calle ""dos""\ntres"')).toEqual([{a:'uno',b:'calle "dos"\ntres'}])
  })

  it('una caída de DGT conserva su fecha y permite actualizar el directorio GVA', async () => {
    const prev = migraCopiaDgt({ generatedAt:antigua, estaciones:[dgt('3303','MIERES','33600','Parcela 7')] })
    const cab = 'tipo_estacion;provincia;municipio;cp;direccion;num_estacion;horarios;email'
    const csv = cab+'\n'+Array.from({length:20},(_,i)=>['ESTACIÓN FIJA','CASTELLÓN','Municipio '+i,'12006','Calle '+i,String(1201+i),'L.V. 7:00-21:00',''].join(';')).join('\n')
    const fetcher = vi.fn(async (input: RequestInfo|URL) => {
      if (String(input).includes('arcgis')) return new Response('error',{status:403})
      return new Response(csv,{headers:{'Last-Modified':'Sat, 31 Oct 2026 11:58:03 GMT'}})
    }) as typeof fetch
    const [caida, nueva] = await Promise.all([
      actualizaFuenteItv(FUENTES_ITV[0],prev,{ahora,fetcher}),
      actualizaFuenteItv(FUENTES_ITV[2],null,{ahora,fetcher}),
    ])
    expect(caida.estado).toBe('conservada')
    expect(caida.ultimoExito).toBe(antigua)
    expect(caida.estaciones[0].verificadoEn).toBe(antigua)
    expect(nueva.estado).toBe('actualizada')
    expect(nueva.estaciones).toHaveLength(20)
    expect(nueva.estaciones[0]).toMatchObject({verificadoEn:consulta,publicadoEn:'2026-10-31T11:58:03.000Z'})
  })

  it('una respuesta vacía conserva el último catálogo propio sin rejuvenecerlo', async () => {
    const prev = { ...meta('gva'), estado:'actualizada' as const, estaciones:[dgt('1201','CASTELLÓN','12006','Calle')], excluidas:[], ultimoExito:antigua }
    const resultado = await actualizaFuenteItv(FUENTES_ITV[2],prev,{ahora,fetcher:async()=>new Response('tipo_estacion;municipio\n')})
    expect(resultado.estado).toBe('conservada')
    expect(resultado.estaciones).toEqual(prev.estaciones)
    expect(resultado.ultimoExito).toBe(antigua)
  })

  it('incluye fijas valencianas y omite las móviles y agrícolas aunque compartan código', () => {
    const csv = 'tipo_estacion;provincia;municipio;cp;direccion;num_estacion;horarios\n'
      +'ESTACIÓN FIJA;CASTELLÓN;ONDA;12549;CARRETERA APEADERO DE BETXI;1205;7:00-20:30\n'
      +'ESTACIÓN AGRÍCOLA;CASTELLÓN;ONDA;12549;Calle;1205;VARIABLE\n'
      +'ESTACIÓN MÓVIL;CASTELLÓN;VINARÒS;12500;Calle;1251;VARIABLE\n'
    const datos = estacionesGva(csv,meta('gva'))
    expect(datos.estaciones).toHaveLength(1)
    expect(datos.estaciones[0]).toMatchObject({mun:'ONDA',codigo:'1205',horario:'7:00-20:30',lat:null,lng:null})
  })

  it('separa fijas, unidades móviles y suspensiones del registro nacional', () => {
    const suspendida = fila(3304,'SUSPENDIDA',33000)
    suspendida[13] = new Date('2026-07-01T00:00:00Z')
    const datos = estacionesIndustria([cabecera,fila(3302,'RIBADESELLA/RIBESEYA',33569),
      fila(3302,'(MÓVIL)',33569),suspendida],meta('industria'),ahora)
    expect(datos.estaciones.map(e=>e.codigo)).toEqual(['3302'])
    expect(datos.excluidas).toHaveLength(2)
    const combinado = combinaFuentesItv([{id:'industria',...datos},{id:'dgt',excluidas:[],estaciones:[dgt('3304','SUSPENDIDA','33000','Calle')]}])
    expect(combinado.map(e=>e.codigo)).toEqual(['3302'])
  })

  it('corrige la colisión de Mieres y Ribadesella por municipio y CP, conservando la fecha de sus teléfonos', () => {
    const datos = estacionesIndustria([cabecera,fila(3303,'MIERES',33600),
      fila(3302,'RIBADESELLA/RIBESEYA',33569,'Polígono Guadamía')],meta('industria'),ahora)
    const estaciones = combinaFuentesItv([{id:'industria',...datos},{id:'dgt',excluidas:[],estaciones:[
      {...dgt('3302','MIERES','33600','Polígono La Fábrica, parcela 7'),tel:'985451815'},
      {...dgt('3302','RIBADESELLA','33569','Polígono Guadamía'),tel:'985860004'},
    ]}])
    expect(estaciones).toHaveLength(2)
    expect(estaciones.find(e=>e.codigo==='3303')).toMatchObject({tel:'985451815',contactoVerificadoEn:antigua})
    expect(estaciones.find(e=>e.codigo==='3302')).toMatchObject({tel:'985860004',contactoVerificadoEn:antigua})
    expect(new Set(estaciones.map(e=>e.id)).size).toBe(2)
  })

  it('una dirección distinta no hereda coordenadas de la sede anterior', () => {
    const datos = estacionesIndustria([cabecera,fila(3303,'MIERES',33600,'Calle Nueva, 2')],meta('industria'),ahora)
    const estaciones = combinaFuentesItv([{id:'industria',...datos},{id:'dgt',excluidas:[],estaciones:[dgt('3303','MIERES','33600','Calle Vieja, 7')]}])
    expect(estaciones[0]).toMatchObject({dir:'Calle Nueva, 2',lat:null,lng:null})
    expect(coordenadasItv(null,0)).toEqual({lat:null,lng:null})
    expect(coordenadasItv(0,0)).toEqual({lat:null,lng:null})
    expect(coordenadasItv(28.9,-13.5)).toEqual({lat:28.9,lng:-13.5})
  })

  it('conserva los nombres municipales conciliados sin perder el literal de Industria', () => {
    const nuevo = {...dgt('4804','AMOREBIETA','48340','Zubieta'),prov:'48',fuente:'industria'}
    const viejo = {...nuevo,fuente:'dgt',mun:'AMOREBIETA-ETXANO'}
    const [e] = combinaFuentesItv([{id:'industria',estaciones:[nuevo],excluidas:[]},{id:'dgt',estaciones:[viejo],excluidas:[]}])
    expect(e).toMatchObject({mun:'AMOREBIETA-ETXANO',municipioFuente:'AMOREBIETA',aliasMunicipios:['AMOREBIETA','AMOREBIETA-ETXANO']})
  })

  it('un listado autonómico no revoca una suspensión nacional ni abre una estación policial', () => {
    const s={...dgt('1201','CASTELLÓN','12006','Calle'),prov:'12'}
    expect(combinaFuentesItv([{id:'industria',estaciones:[],excluidas:[{codigo:'1201',prov:'12',motivo:'suspendida o no operativa'}]},
      {id:'gva',estaciones:[s],excluidas:[]},{id:'dgt',estaciones:[s],excluidas:[]}])).toEqual([])
    const policial=fila(4820,'ERANDIO',48950)
    policial[4]='VIZCAYA'
    const datos=estacionesIndustria([cabecera,policial],meta('industria'),ahora)
    expect(datos.estaciones).toEqual([])
    expect(datos.excluidas[0].motivo).toContain('flota de Seguridad')
  })

  it('no reabre una estación durante la fecha final de su suspensión', () => {
    const s=fila(3303,'MIERES',33600)
    s[13]=new Date('2026-10-31T00:00:00Z')
    s[14]=new Date('2026-11-07T00:00:00Z')
    expect(estacionesIndustria([cabecera,s],meta('industria'),ahora).estaciones).toEqual([])
    expect(estacionesIndustria([cabecera,s],meta('industria'),ahora+86400000).estaciones).toHaveLength(1)
  })

  it('corrige los tres municipios documentados conservando alias, pero no una sede trasladada', () => {
    const entradas=[
      {...dgt('0441','BERJA','04760','Cruce Balanegra, N-340 km 398'),prov:'04'},
      {...dgt('3703','SALAMANCA','37439','P.I. de Castellanos de Moriscos'),prov:'37'},
      {...dgt('3812','SANTA CRUZ DE TENERIFE','38340','P.I. La Sangradera C/ Guimares'),prov:'38'},
    ]
    const resultado=combinaFuentesItv([{id:'industria',estaciones:entradas,excluidas:[]}])
    expect(resultado.map(e=>e.mun)).toEqual(['BALANEGRA','CASTELLANOS DE MORISCOS','TACORONTE'])
    expect(resultado[0].aliasMunicipios).toContain('BERJA')
    expect(resultado[1]).toMatchObject({municipioVerificadoEn:'2026-11-07',municipioFuenteUrl:'https://www.itevelesa.com/es/nuestras-estaciones/itv-castellanos-de-moriscos'})
    const trasladada={...entradas[0],dir:'Otra dirección',cp:'04750'}
    expect(combinaFuentesItv([{id:'industria',estaciones:[trasladada],excluidas:[]}])[0].mun).toBe('BERJA')
  })

  it('identifica las unidades móviles acreditadas aunque el domicilio no lo diga', () => {
    const base=['APPLUS',2281,'CONCESIÓN','ARAGÓN','HUESCA','HUESCA','Ctra. Zaragoza','22080',1,0,0,0,1]
    const fija=[...base]
    fija[1]=2201
    fija[9]=2
    const resultado=estacionesIndustria([cabecera,fija,base],meta('industria'),ahora)
    expect(resultado.estaciones.map(e=>e.codigo)).toEqual(['2201'])
    expect(resultado.excluidas[0]).toMatchObject({codigo:'2281',motivo:'unidad móvil o agrícola',fuenteUrl:expect.stringContaining('www.enac.es')})
  })

  it('ninguna fuente reintroduce las móviles confirmadas ni Alcañiz con la provincia corregida', () => {
    const entradas=[['22','2281'],['22','2282'],['22','2283'],['22','2284'],['44','4481'],['44','4482'],['50','4482'],['50','5082'],['50','5083'],['50','5084']]
      .map(([prov,cod])=>({...dgt(cod,'ALCAÑIZ','44600','P.I. LAS HORCAS'),prov}))
    const resultado=combinaFuentesItv([{id:'industria',estaciones:[],excluidas:[{prov:'50',codigo:'4482',motivo:'unidad móvil o agrícola'}]},
      {id:'dgt',estaciones:entradas,excluidas:[]}])
    expect(resultado).toEqual([])
  })
})

describe('sedes contrastadas en diciembre', () => {
  const fecha = Date.parse('2026-12-29T12:00:00Z')
  // Copia fija del 29 de diciembre: si una fuente corrige un dato, estas pruebas
  // del error histórico no tienen que cambiar.
  const { fuentes, directorio: previas } = JSON.parse(muestra)
  const estaciones = conservaDatosPreviosItv(combinaFuentesItv(fuentes), previas, fecha)
  const sede = (codigo: string) => estaciones.find(e => e.codigo === codigo)!
  const numeros = (codigo: string) => telefonosItv(sede(codigo).tel).map(t => t.href.slice(4))

  it('conserva sólo las sedes fijas y los números completos del directorio extremeño', () => {
    expect(new Set(estaciones.map(e => e.id)).size).toBe(estaciones.length)
    expect(sede('0615')).toMatchObject({dir:expect.stringContaining('Jerónimo de Valencia, 32'),cp:'06006',tel:'924525905'})
    expect(sede('1013')).toMatchObject({dir:expect.stringContaining('Labradores, 108, nave 21'),cp:'10005',tel:'927212904'})
    expect(sede('0612').cp).toBe('06380')
    expect(sede('1011').cp).toBe('10120')
    expect(sede('0614').tel).toBe('824906659')
    expect(sede('1012').tel).toBe('927122162')
    expect(numeros('0603')).toEqual(['924009800','924009801','924009802'])
    expect(numeros('0605')).toEqual(['924029976','924487630','924487632'])
    expect(numeros('0606')).toEqual(['924021937','924487560','924487561'])
    expect(numeros('1005')).toEqual(['927027617','927274528','927274529'])
    expect(numeros('1006')).toEqual(['927016644','927274532'])
    expect(estaciones.some(e => ['0657','0658','1060','1061','1062','1063'].includes(e.codigo))).toBe(false)
  })

  it('distingue los teléfonos de los centros de Madrid y mantiene los confirmados por su operador', () => {
    expect(sede('2857')).toMatchObject({mun:'ALCALÁ DE HENARES',dir:'C/ Louis Pasteur, s/n',cp:'28806',tel:'918898985'})
    expect(sede('2891')).toMatchObject({cp:'28805',tel:'918838021'})
    expect(sede('2819')).toMatchObject({mun:'MEJORADA DEL CAMPO',tel:'917828168'})
    expect(sede('2831').cp).toBe('28232')
    expect(numeros('2831')).toEqual(['916377161'])
    expect(numeros('2858')).toEqual(['915083361'])
    expect(numeros('2821')).toEqual(['916527177'])
    expect(['2806','2838','2896','2898','2808','2897'].flatMap(numeros))
      .toEqual(['914984400','914215867','910643915','910643930','914242754','910643903'])
  })

  it('no traslada el teléfono a otra sede ni recupera el número sustituido al releer la copia', () => {
    const original: EstacionFuente = fuentes[0].estaciones.find((e: EstacionFuente) => e.codigo === '2858')
    const anterior = {...original,tel:'916527177',contactoFuente:'dgt',contactoFuenteUrl:FUENTES_ITV[0].url,contactoVerificadoEn:antigua}
    const [actual] = conservaDatosPreviosItv([original],[anterior],fecha)
    expect(actual).toMatchObject({tel:'915083361',contactoVerificadoEn:'2026-12-28',contactoFuenteUrl:expect.stringContaining('serviciositv.es')})
    expect(conservaDatosPreviosItv([actual],[anterior],fecha+86400000)[0].contactoVerificadoEn).toBe('2026-12-28')
    for (const cambio of [{prov:'29'},{codigo:'2821'},{cp:'28001'},{dir:'Otra calle'},{op:'Otra empresa'}]) {
      expect(conservaDatosPreviosItv([{...original,...cambio}],[anterior],fecha)[0].tel).toBe('')
    }
    const posterior = {...original,tel:'910000001',contactoVerificadoEn:'2026-12-29',contactoFuente:'operador'}
    expect(conservaDatosPreviosItv([posterior],[anterior],fecha)[0].tel).toBe(posterior.tel)
  })

  it('separa Dos Mares, las sedes de Caravaca y Antigua Morata', () => {
    expect(sede('3049')).toMatchObject({mun:'SAN PEDRO DEL PINATAR',dir:'Avenida Artero Guirao',tel:'699477323',lat:null,lng:null})
    expect(sede('3036')).toMatchObject({mun:'CARAVACA DE LA CRUZ',dir:expect.stringContaining('CALASPARRA'),tel:'868784646'})
    expect(['3024','3030','3031','3042','3013'].flatMap(numeros)).toEqual(['968612000','968122050','868782729','968100025','968677199'])
    expect(sede('3013').contactoVerificadoEn).toBe('2026-11-07')
    const cruzada = {...sede('3049'),dir:'CTRA CALASPARRA, KM 0,2',tel:'868784646',contactoFuente:'dgt',lat:38.1,lng:-1.8}
    expect(conservaDatosPreviosItv([cruzada],[],fecha)[0]).toMatchObject({tel:'699477323',lat:null,lng:null})
  })

  it('guarda los nombres anteriores y separa los datos de contacto de las coordenadas', () => {
    expect(sede('0101')).toMatchObject({mun:'VITORIA-GASTEIZ',cp:'01015',tel:'945292772',lat:null,lng:null})
    expect(sede('0101').aliasMunicipios).toContain('VITORIA')
    expect(sede('4704')).toMatchObject({mun:'MEDINA DE RIOSECO',cp:'47800',tel:'983720579'})
    expect(sede('3510')).toMatchObject({op:'ITV La Pardilla, S.L.',cp:'35212'})
    expect(sede('2858').ubicacionVerificadoEn).toBe(fuentes[1].estaciones.find((e: EstacionFuente) => e.codigo === '2858').verificadoEn)
  })

  // La API sólo sitúa puntos con procedencia comprobable.
  const enMapa = (lista: EstacionFuente[], cuando = fecha) => normalizaItvServicios(
    {v:2,generatedAt:new Date(cuando).toISOString(),total:lista.length,estaciones:lista} as ItvFile,null,cuando).items
  const renueva = (partes: any[], anteriores: EstacionFuente[], cuando = fecha) =>
    conservaDatosPreviosItv(combinaFuentesItv(partes), JSON.parse(JSON.stringify(anteriores)), cuando)
  const sinDgt = (codigo: string) => fuentes.map((f: any) => f.id === 'dgt' ? {...f,estaciones:f.estaciones.filter((e: EstacionFuente) => e.codigo !== codigo)} : f)

  it('corregir el teléfono no quita la estación del mapa de servicios', () => {
    for (const lista of [estaciones,renueva(fuentes,estaciones)]) for (const codigo of ['0606','1005','2858','2896','2898']) {
      const item = enMapa(lista).find(i => i.id.endsWith('-'+codigo))
      expect(item,codigo).toMatchObject({coordenadas:{fuente:'DGT'}})
      expect(item!.coordenadas.verificadoEn,codigo).toBe(fuentes[1].estaciones.find((e: EstacionFuente) => e.codigo === codigo).verificadoEn)
    }
  })

  it('si la DGT retira una fila se recupera el último contacto bueno, también tras otra renovación', () => {
    const una = renueva(sinDgt('2858'),estaciones), dos = renueva(sinDgt('2858'),una,fecha+86400000)
    for (const lista of [una,dos]) {
      const actual = lista.find(e => e.codigo === '2858')!
      expect(actual).toMatchObject({tel:'915083361',lat:sede('2858').lat,lng:sede('2858').lng,ubicacionVerificadoEn:sede('2858').ubicacionVerificadoEn})
      expect(enMapa(lista,fecha+86400000).some(i => i.id === 'itv-28-2858')).toBe(true)
    }
    const nuevo = estaciones.map(e => e.codigo === '2858' ? {...e,tel:'910000001',contactoFuente:'dgt',contactoFuenteUrl:FUENTES_ITV[0].url,contactoVerificadoEn:'2026-12-29T09:00:00.000Z'} : e)
    expect(renueva(sinDgt('2858'),nuevo).find(e => e.codigo === '2858')!.tel).toBe('910000001')
  })

  it('con los datos vigentes, el mapa sitúa todas las estaciones con coordenadas', () => {
    const vigente = JSON.parse(directorio), cuando = Date.parse(vigente.generatedAt)
    const lista = renueva([industria,trafico,generalitat].map(texto => JSON.parse(texto)),vigente.estaciones,cuando)
    const situadas = new Set(enMapa(lista,cuando).map(i => i.id))
    expect(new Set(lista.map(e => e.id)).size).toBe(lista.length)
    expect(lista.filter(e => e.lat !== null && !situadas.has('itv-'+e.prov+'-'+e.codigo)).map(e => e.id)).toEqual([])
  })

  it('Vara de Quart conserva los tramos completos y avisa del cierre sin confirmar', () => {
    const fila = 'tipo_estacion;municipio;cp;direccion;num_estacion;horarios\nFIJA;VALENCIA;46014;Vara de Quart;4610;JULIO Y AGOSTO - L.V. 8:00-21:00 - S 09:00 - '
    const horario = (fin:string) => estacionesGva(fila+fin,meta('gva')).estaciones[0].horario
    for (const texto of [horario('1'),sede('4610').horario]) {
      expect(texto).toContain('8:00-21:00')
      expect(texto).toContain('confirma el horario con la estación')
      expect(texto).not.toMatch(/09:00 - 1$/)
    }
    expect(horario('13:30')).toContain('09:00 - 13:30')
  })
})

describe('canales propios de cita y fichas del operador', () => {
  const sgs={...dgt('4804','AMOREBIETA-ETXANO','48340','Polígono Zubieta'),prov:'48',op:'INSPECCIÓN TÉCNICA LINK, S.A.'}
  const url='https://www.serviciositv.es/cita-previa-itv/vizcaya/amorebieta'
  const pagina=(cp='48340')=>'<title>SGS ITV Amorebieta - Cita previa</title><script type="application/ld+json">'+JSON.stringify({
    '@type':['LocalBusiness','AutomotiveBusiness'],url,name:'ITV Amorebieta',
    address:{postalCode:cp,streetAddress:'San Miguel Dudea Auzoa, 19',addressLocality:'Amorebieta-Etxano'},
    geo:{latitude:43.20055,longitude:-2.7069},telephone:'+34946308833',
  })+'</script><div class="field--name-horarios">Lunes a viernes 7–20:30. Agosto 7–14, sábados cerrado.</div>'

  it('recoge coordenadas, horario completo y teléfono de la estación exacta', async () => {
    const res=await actualizaOperadoresItv([sgs],{}, {ahora,fetcher:async()=>new Response(pagina())})
    expect(res.estaciones[0]).toMatchObject({nombre:'ITV Amorebieta',lat:43.20055,lng:-2.7069,tel:'+34946308833',
      contactoVerificadoEn:consulta,citaVerificadoEn:consulta,fuenteUrl:url,citaUrl:url})
    expect(res.estaciones[0].horario).toContain('Agosto')
    const caida=await actualizaOperadoresItv([sgs],res.perfiles,{ahora:ahora+86400000,fetcher:async()=>new Response('',{status:403})})
    expect(caida.estaciones[0].contactoVerificadoEn).toBe(consulta)
    expect(caida.estaciones[0].citaVerificadoEn).toBe(consulta)
    expect(caida.estaciones[0].lat).toBe(43.20055)
    const traslado=await actualizaOperadoresItv([{...sgs,dir:'Otra calle'}],res.perfiles,{ahora,fetcher:async()=>new Response('',{status:403})})
    expect(traslado.estaciones[0].dir).toBe('Otra calle')
    expect(traslado.estaciones[0].fuenteUrl).not.toBe(url)
  })

  it('separa los párrafos y elimina sólo repeticiones del horario general', async () => {
    const bloques = '<p>Lunes a viernes: 07:00 – 20:30<br>Sábados: 09:00 - 13:30</p><p>Agosto: 07:00 – 13:30 (Sábados cerrado)</p>'
      + '<p>De lunes a viernes: de 07:00 a 20:30. Sábados: 09:00 a 13:30. Agosto: 07:00 a 13:30 (Sábados cerrado)</p>'
      + '<p>Reformas: Lunes a viernes: 08:00 a 20:00. Sábados: 10:00 a 13:00.</p>'
    const html = pagina().replace(/Lunes a viernes[^<]+/,bloques)
    const res = await actualizaOperadoresItv([sgs],{}, {ahora,fetcher:async()=>new Response(html)})
    const { horario } = res.estaciones[0]
    expect(horario).toContain('13:30 Agosto')
    expect(horario.match(/20:30/g)).toHaveLength(1)
    expect(horario).toContain('Sábados cerrado')
    expect(horario).toContain('Reformas: Lunes a viernes: 08:00 a 20:00')
  })

  it('rechaza una ficha con CP diferente y un HTTP 200 que sólo muestra un login', async () => {
    const distinta=await actualizaOperadoresItv([sgs],{},{ahora,fetcher:async()=>new Response(pagina('48950'))})
    expect(distinta.estaciones[0].citaUrl).toBeUndefined()
    const login=await actualizaOperadoresItv([dgt('3303','MIERES','33600','Calle')],{},{
      ahora,fetcher:async()=>new Response('<title>Login - ITVASA</title><p>Cita previa</p>')})
    expect(login.estaciones[0].citaUrl).toBeUndefined()
  })

  it('rechaza una redirección hacia una web ajena aunque incluya el nombre del operador', async () => {
    const respuesta=new Response('<title>ITVASA Cita previa</title>')
    Object.defineProperty(respuesta,'url',{value:'https://tercero.example/citas'})
    const res=await actualizaOperadoresItv([dgt('3303','MIERES','33600','Calle')],{},{ahora,fetcher:async()=>respuesta})
    expect(res.estaciones[0].citaUrl).toBeUndefined()
  })
})
