import {describe,it,expect,vi,afterEach} from 'vitest'
// @ts-expect-error Tests Node; la aplicación se compila con tipos Workers.
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises'
// @ts-expect-error Tests Node; la aplicación se compila con tipos Workers.
import {join,resolve} from 'node:path'
// @ts-expect-error Tests Node; la aplicación se compila con tipos Workers.
import {tmpdir} from 'node:os'
import {categoriasServicio,SERVICIOS_IDS} from '../scripts/lib/servicios-catalogo.mjs'
import {normalizaServicio,validaServicio,validaServiciosIndex,validaServiciosTile,servicioTileId,servicioTileBbox,servicioContienePunto,webServicio,SERVICIOS_LIMITE_URL,SERVICIOS_LIMITE_ATRIBUCION} from '../scripts/lib/servicios.mjs'
import type {ServicioFuente} from '../scripts/lib/servicios.mjs'
import {SERVICIOS_FUENTES,urlExtractoPermitida,mismoExtractoPublicado,peticionExtracto,descargaExtracto,descargaLimiteTerritorial,leePois,preparaSnapshot,leeSnapshot,guardaSnapshot,coberturaRegionalServicios,validaContinuidadServicios} from '../scripts/fetch-servicios.mjs'

const ts='2026-11-21T10:00:00.000Z',now=Date.parse(ts),fecha='2026-11-19T21:22:20.000Z'
const fuente:ServicioFuente={id:'espana',url:'https://download.geofabrik.de/europe/spain/spain-261119.osm.pbf',fechaDatos:fecha,consultado:ts,bytes:1504079862}
const raw=(tags:Record<string,string>={},extra:Record<string,unknown>={})=>({type:'node',id:'123',lat:40.4168,lon:-3.7038,tags:{amenity:'toilets',name:'Baños de la plaza',...tags},timestamp:'2020-01-10T12:00:00Z',...extra})
const poi=(tags:Record<string,string>={},extra:Record<string,unknown>={})=>normalizaServicio(raw(tags,extra))!
const paths:string[]=[]
async function temporary(){const path=await mkdtemp(join(tmpdir(),'servicios-test-'));paths.push(path);return path}
afterEach(async()=>{vi.restoreAllMocks();for(const path of paths.splice(0)){if(!resolve(path).startsWith(resolve(tmpdir()))||!path.includes('servicios-test-'))throw Error('Ruta de prueba inválida');await rm(path,{recursive:true,force:true})}})

describe('clasificación conservadora de servicios',()=>{
  it('no convierte una fuente decorativa ni agua no potable en agua de beber',()=>{
    expect(categoriasServicio({amenity:'fountain'})).not.toContain('agua-potable')
    expect(categoriasServicio({amenity:'drinking_water',drinking_water:'no'})).not.toContain('agua-potable')
    expect(categoriasServicio({amenity:'drinking_water'})).toContain('agua-potable')
    expect(categoriasServicio({amenity:'fountain',drinking_water:'yes'})).toContain('agua-potable')
  })
  it('no inventa urgencias, guardias ni piscinas públicas',()=>{
    expect(categoriasServicio({amenity:'hospital'})).toEqual(['hospitales'])
    expect(categoriasServicio({amenity:'hospital',emergency:'yes'})).toEqual(['hospitales','urgencias'])
    expect(categoriasServicio({amenity:'veterinary',opening_hours:'24/7'})).toEqual(['veterinarios'])
    expect(categoriasServicio({amenity:'pharmacy'})).toEqual(['farmacias'])
    expect(categoriasServicio({leisure:'swimming_pool'})).toEqual([])
    expect(categoriasServicio({leisure:'swimming_pool',access:'yes'})).toEqual(['piscinas'])
  })
  it('no confunde agencias privadas ni redes con oficinas públicas o wifi gratuito',()=>{
    expect(categoriasServicio({office:'employment_agency'})).toEqual([])
    expect(categoriasServicio({office:'government',government:'employment_agency'})).toEqual(['sepe'])
    expect(categoriasServicio({internet_access:'wlan'})).toEqual([])
    expect(categoriasServicio({internet_access:'wlan','internet_access:fee':'no',access:'yes'})).toEqual(['wifi'])
    expect(SERVICIOS_IDS.has('puntos-violeta')).toBe(true)
    expect(categoriasServicio({name:'Punto Violeta'})).toEqual([])
  })
  it.each(['no','private','permit','military'])('descarta acceso %s',access=>expect(normalizaServicio(raw({access}))).toBeNull())
  it.each<Record<string,string>>([{disused:'yes'},{abandoned:'building'},{construction:'shop'},{'disused:amenity':'toilets'},{end_date:'2025'}])('descarta equipamientos retirados %j',tags=>expect(normalizaServicio(raw(tags))).toBeNull())
  it('conserva lo desconocido y un horario literal sin prometer apertura',()=>{
    const p=poi({opening_hours:'Mo-Fr 09:00-18:00; PH off'})
    expect(p.gratis).toBeNull();expect(p.accesible).toBe('desconocido');expect(p.acceso).toBe('desconocido')
    expect(p.horario).toBe('Mo-Fr 09:00-18:00; PH off');expect(p).not.toHaveProperty('abierto')
    expect(p).not.toHaveProperty('municipio');expect(p).not.toHaveProperty('direccion')
    expect(p.fechaEdicion).toBe('2020-01-10T12:00:00Z')
    expect(poi({fee:'no','fee:conditional':'yes @ (Mo-Fr)'}).gratis).toBeNull()
    expect(poi({fee:'no',wheelchair:'limited',access:'customers'})).toMatchObject({gratis:true,accesible:'limitado',acceso:'clientes'})
  })
  it('nunca corta una condición del horario ni presenta acceso condicional como libre',()=>{
    const long='Mo-Fr 09:00-18:00; '.repeat(14)+'PH off'
    expect(long.length).toBeGreaterThan(240)
    expect(poi({opening_hours:long})).not.toHaveProperty('horario')
    expect(poi({opening_hours:'24/7',access:'yes','access:conditional':'no @ (PH)'})).toMatchObject({acceso:'desconocido'})
    expect(poi({opening_hours:'24/7',access:'yes','access:conditional':'no @ (PH)'})).not.toHaveProperty('horario')
    expect(poi({wheelchair:'yes','wheelchair:conditional':'no @ (Mo)'}).accesible).toBe('desconocido')
    expect(poi({phone:'1'.repeat(81)})).not.toHaveProperty('telefono')
  })
  it('identifica el objeto original y los recintos sin inventar una entrada',()=>{
    const p=poi({'addr:street':'Calle Mayor','addr:housenumber':'7','addr:city':'Madrid','addr:postcode':'28001'}, {type:'way',id:'456'})
    expect(p).toMatchObject({id:'osm-way-456',fuenteUrl:'https://www.openstreetmap.org/way/456',ubicacion:'recinto',direccion:'Calle Mayor, 7',municipio:'Madrid',cp:'28001'})
    expect(normalizaServicio(raw({'addr:country':'PT'}))).toBeNull()
    expect(normalizaServicio(raw({}, {lat:0,lon:0}))).toBeNull()
    expect(poi({}, {lat:28.1248,lon:-15.43}).id).toBe('osm-node-123')
  })
  it.each(['javascript:alert(1)','https://user:pass@example.com','http://127.0.0.1','http://2130706433','http://192.168.1.1','http://0.0.0.0','http://[::1]','http://site.local','https://evil.test'])('descarta enlaces inseguros %s',url=>expect(webServicio(url)).toBeUndefined())
  it.each(['token','access_token','refreshToken','id-token','api_key','ApiKey','x-goog-api-key','key','password','passwd','pwd','session','PHPSESSID','JSESSIONID','session_id','signature','sig','client_secret','clientSecret','authorization','auth','bearer','jwt','X-Amz-Credential','X-Amz-Security-Token','AWSAccessKeyId'])('omite enlaces con el parámetro privado %s sin borrar el lugar',key=>{
    const url='https://example.com/redir.php?'+encodeURIComponent(key)+'=demo'
    expect(webServicio(url)).toBeUndefined()
    const item=poi({website:url})
    expect(item).toMatchObject({id:'osm-node-123',nombre:'Baños de la plaza'})
    expect(item).not.toHaveProperty('web')
    expect(()=>validaServicio({...item,web:url},now)).toThrow('web inválida')
  })
  it.each([
    'https://example.com/?%74%6f%6b%65%6e=demo',
    'https://example.com/?%2574%256f%256b%2565%256e=demo',
    'https://example.com/?%E0%A4%A&%74oken=demo',
    'https://example.com/?next=https%3A%2F%2Fother.example.com%2F%3Ftoken%3Ddemo',
    'https://example.com/?next=https%253A%252F%252Fother.example.com%252F%253Fclient_secret%253Ddemo',
    'https://example.com/?next=token%3Ddemo',
    'https://example.com/?data=%7B%22token%22%3A%22demo%22%7D',
    'https://example.com/?next=https%3A%2F%2Fuser%3Ademo%40other.example.com%2F',
    'https://example.com/#access_token=demo',
    'https://example.com/#/login?sessionId=demo',
    'https://example.com/#token%253Ddemo',
    'https://example.com/path;jsessionid=demo',
    'https://example.com/token/demo',
    'https://example.com/?session%20id=demo',
    'https://example.com/?auth[token]=demo',
    'https://example.com/?lang=es&token=',
  ])('rechaza credenciales en codificación, redirección, ruta o fragmento: %s',url=>{
    expect(webServicio(url)).toBeUndefined()
    expect(poi({'contact:website':url})).not.toHaveProperty('web')
    expect(()=>validaServicio({...poi(),web:url},now)).toThrow('web inválida')
  })
  it.each([
    'https://example.com/?lang=es&id=12',
    'https://example.com/?id=12&lang=ca#horarios',
    'https://example.com/?keyword=parque&monkey=12',
    'https://example.com/?q=token&lang=es',
    'https://example.com/?q=password%20reset',
    'https://example.com/?redirect=https%3A%2F%2Fother.example.com%2Fficha%3Fid%3D12%26lang%3Des',
    'https://example.com/#/ficha?id=12&lang=es',
    'https://example.com/ficha?nombre=Pe%C3%B1a',
    'https://example.com/guia-del-token-de-transporte',
    'https://secretosdelapalma.wordpress.com/rutas-de-la-isla/',
    'https://secretosdelapalma.wordpress.com:443/rutas-de-la-isla/',
    'https://example.com/sesiones-y-secretos-del-museo/visitas',
  ])('conserva parámetros públicos y anclas normales: %s',url=>{
    expect(webServicio(url)).toBe(new URL(url).href)
    expect(()=>validaServicio(poi({website:url}),now)).not.toThrow()
  })
  it('escoge una web completa tanto al preparar como al leer las fichas anteriores',()=>{
    const web='https://atalaiacamperpark.com/', lista=web+';http://www.atalaiacamperpark.com'
    const p=poi({website:lista,phone:'+34 922 55 52 22;+34 674 04 71 38','addr:postcode':'11140'})
    expect(p).toMatchObject({web,telefono:'+34 922 55 52 22;+34 674 04 71 38',cp:'11140'})
    const anterior={...p,web:lista}
    expect(validaServiciosTile({schema:1,id:servicioTileId(p.lat,p.lon),pois:[anterior]},now).pois[0].web).toBe(web)
    expect(()=>validaServicio({...anterior,fechaEdicion:'2027-01-01T00:00:00Z'},now)).toThrow('fecha de edición')
    expect(webServicio('http://www.example.org/; '+web)).toBe(web)
    expect(webServicio('https://user:pass@example.org/;'+web)).toBe(web)
    expect(()=>validaServicio({...p,web:'https://user:pass@example.org/;'+web},now)).toThrow('web inválida')
    expect(webServicio('https://site.local/;https://example.org/?token=privado')).toBeUndefined()
    expect(webServicio('https://example.org/a%20;%20https://example.org/b')).toBe('https://example.org/a')
  })
  it.each(['ficha;lang=es','?rutas=una;https://otra.es/','#datos,https://otra.es/'])('respeta los separadores internos de %s',ruta=>{
    const web='http://example.org/'+ruta
    expect(webServicio(web)).toBe(web)
  })
  it('el límite de decodificación falla cerrado y nunca filtra el valor por el error',()=>{
    let value='token=demo'
    for(let n=0;n<9;n++)value=encodeURIComponent(value)
    const url='https://example.com/?next='+value
    expect(webServicio(url)).toBeUndefined()
    expect(()=>validaServicio({...poi(),web:url},now)).toThrow(/^Servicios: web inválida$/)
  })
  it('valida también los textos al leer JSON ajeno al robot',()=>{
    expect(webServicio('https://www.madrid.es')).toBe('https://www.madrid.es/')
    expect(webServicio('https://www.madrid.es/'+'á'.repeat(100))).toBeUndefined()
    expect(poi({phone:'javascript:alert(1)'}).telefono).toBeUndefined()
    expect(()=>validaServicio({...poi(),telefono:'javascript:alert(1)'},now)).toThrow()
    expect(()=>validaServicio({...poi(),nombre:'Nombre\u0000oculto'},now)).toThrow()
    expect(()=>validaServicio({...poi(),acceso:'privado'},now)).toThrow()
    expect(()=>validaServicio({...poi(),fechaEdicion:'2026-11-22T00:00:00Z'},now)).toThrow()
  })
})

describe('copias completas y fechas honestas',()=>{
  const coverage=(rows:[string,number][])=>({total:rows.reduce((n,[,count])=>n+count,0),tiles:rows.map(([id,count])=>({id,bbox:servicioTileBbox(id),count,bytes:1000,sha256:'a'.repeat(64)}))})
  it('una pérdida del90% en Canarias aborta aunque el total apenas cambie',()=>{
    const old=coverage([['521-705',10000],['525-728',10000],['472-658',1000]])
    const next=coverage([['521-705',10000],['525-728',10000],['472-658',100]])
    expect(next.total/old.total).toBeGreaterThan(0.95)
    expect(()=>validaContinuidadServicios(old,next)).toThrow('Canarias')
    expect(()=>validaContinuidadServicios(coverage([['521-705',1000],['472-658',10000],['473-654',10000]]),coverage([['521-705',100],['472-658',10000],['473-654',10000]]))).toThrow('España sin Canarias')
  })
  it('dividir o desplazar hojas dentro de la región no cambia su recuento',()=>{
    const old=coverage([['521-705',1000],['472-658',1000]])
    const next=coverage([['521-705.0',400],['521-706',600],['472-658.0.0',250],['472-658.0.1',250],['473-654.3',500]])
    expect(coberturaRegionalServicios(old)).toEqual({espana:1000,canarias:1000})
    expect(coberturaRegionalServicios(next)).toEqual(coberturaRegionalServicios(old))
    expect(()=>validaContinuidadServicios(old,next)).not.toThrow()
    expect(()=>validaContinuidadServicios(old,coverage([['521-705',1000],['472-658',700]]))).not.toThrow()
    expect(()=>validaContinuidadServicios(old,coverage([['521-705',1000],['472-658',699]]))).toThrow('Canarias')
    expect(()=>validaContinuidadServicios(null,next)).not.toThrow()
  })
  it('cada punto queda en su cuadrícula y un identificador nunca puede ser ruta',()=>{
    const p=poi(),id=servicioTileId(p.lat,p.lon)
    expect(servicioTileBbox(id)).toEqual([-3.75,40.25,-3.5,40.5])
    expect(()=>validaServiciosTile({schema:1,id,pois:[p,{...p}]},now)).toThrow()
    expect(()=>validaServiciosTile({schema:1,id,pois:[{...p,lon:-4.2}]},now)).toThrow()
    expect(()=>servicioTileBbox('../index')).toThrow()
    expect(()=>servicioTileBbox('720-1000')).toThrow()
  })
  it('los límites semiabiertos no duplican puntos entre cuatro hojas vecinas',()=>{
    expect(servicioTileBbox('521-705.0')).toEqual([-3.75,40.25,-3.625,40.375])
    expect(servicioTileBbox('521-705.3')).toEqual([-3.625,40.375,-3.5,40.5])
    expect(servicioTileId(40.375,-3.625,1)).toBe('521-705.3')
    expect([0,1,2,3].filter(q=>servicioContienePunto('521-705.'+q,40.375,-3.625))).toEqual([3])
    expect(()=>servicioTileBbox('521-705.4')).toThrow()
    expect(()=>servicioTileBbox('521-705.0.1.2.3.0')).toThrow()
  })
  it('divide sólo las zonas grandes y conserva todos los puntos bajo2MB por fichero',()=>{
    const points=Array.from({length:6000},(_,i)=>poi({name:'Lugar '+String(i).padStart(6,'0')+' '+ 'x'.repeat(160)},{id:String(i+1),lat:i%4<2?40.3:40.45,lon:i%2?-3.55:-3.7}))
    const copy=preparaSnapshot(points,[fuente],ts)
    expect(copy.index.total).toBe(6000);expect(copy.index.tiles).toHaveLength(4)
    expect(copy.index.tiles.every(t=>t.id.startsWith('521-705.')&&t.bytes<=2*1024*1024)).toBe(true)
    expect(copy.index.tiles.reduce((n,t)=>n+t.count,0)).toBe(6000)
    for(const content of copy.files.values())expect(()=>validaServiciosTile(JSON.parse(content),now)).not.toThrow()
    const bad={...copy.index,total:7500,categorias:{banos:7500},tiles:[...copy.index.tiles,{...copy.index.tiles[0],id:'521-705',bbox:servicioTileBbox('521-705')}]}
    expect(()=>validaServiciosIndex(bad,now)).toThrow('solapadas')
  })
  it('una nueva consulta no rejuvenece el PBF ni los lugares ni reescribe tiles',()=>{
    const first=preparaSnapshot([poi()],[fuente],ts)
    const second=preparaSnapshot([poi()],[{...fuente,consultado:'2026-11-22T10:00:00.000Z'}],'2026-11-22T10:00:00.000Z')
    expect(first.files).toEqual(second.files)
    expect(first.index.tiles).toEqual(second.index.tiles)
    expect(first.index.fechaDatos).toBe(second.index.fechaDatos)
    expect(first.index.fechaDatos).toBe(fecha)
    expect([...second.files.values()][0]).toContain('2020-01-10T12:00:00Z')
  })
  it('deduplica fronteras de extractos conservando la edición más nueva',()=>{
    const old=poi(),latest={...old,nombre:'Nombre corregido',fechaEdicion:'2026-10-01T00:00:00Z'}
    const copy=preparaSnapshot([latest,old],[fuente],ts)
    expect(copy.index.total).toBe(1)
    expect([...copy.files.values()][0]).toContain('Nombre corregido')
  })
  it('rechaza índices adulterados, fuentes cambiadas y recuentos imposibles',()=>{
    const index=preparaSnapshot([poi()],[fuente],ts).index
    expect(validaServiciosIndex(index,now)).toBe(index)
    for(const bad of [
      {...index,total:2}, {...index,fechaDatos:ts}, {...index,ts:'2026-11-22T00:00:00Z'},
      {...index,fuentes:[{...fuente,url:'https://example.com/espana.osm.pbf'}]},
      {...index,fuentes:[{...fuente,id:'canarias'}]},
      {...index,tiles:[{...index.tiles[0],id:'../../index'}]},
      {...index,tiles:[{...index.tiles[0],sha256:'no-es-un-hash'}]},
      {...index,tiles:[{...index.tiles[0],bytes:3*1024*1024}]},
    ])expect(()=>validaServiciosIndex(bad,now)).toThrow()
  })
  it('conserva atribución y consulta IGN separadas de la fecha OSM',()=>{
    const limite={fuenteUrl:SERVICIOS_LIMITE_URL,atribucion:SERVICIOS_LIMITE_ATRIBUCION,licencia:'CC-BY-4.0' as const,consultado:ts,bytes:156860166,sha256:'a'.repeat(64),administraciones:19 as const}
    const copy=preparaSnapshot([poi()],[fuente],ts,limite)
    expect(copy.index.limiteTerritorial).toEqual(limite);expect(copy.index.fechaDatos).toBe(fecha)
    expect(()=>validaServiciosIndex({...copy.index,limiteTerritorial:{...limite,administraciones:20}},now)).toThrow()
  })
  it('no sustituye una copia válida si la nueva tiene un fichero corrupto',async()=>{
    vi.spyOn(Date,'now').mockReturnValue(now)
    const folder=join(await temporary(),'servicios'),copy=preparaSnapshot([poi()],[fuente],ts)
    await guardaSnapshot(copy,folder)
    const before=await readFile(join(folder,'index.json'),'utf8')
    const broken={...copy,files:new Map(copy.files)};broken.files.set(copy.index.tiles[0].id,'{"incorrecto":true}')
    await expect(guardaSnapshot(broken,folder)).rejects.toThrow()
    expect(await readFile(join(folder,'index.json'),'utf8')).toBe(before)
    expect((await leeSnapshot(folder,now))?.total).toBe(1)
    await expect(guardaSnapshot(copy,join(folder,'..','otro-destino'))).rejects.toThrow()
  })
  it('detecta corrupción posterior por hash antes de reutilizar la copia',async()=>{
    vi.spyOn(Date,'now').mockReturnValue(now)
    const folder=join(await temporary(),'servicios'),copy=preparaSnapshot([poi()],[fuente],ts)
    await guardaSnapshot(copy,folder)
    await writeFile(join(folder,'tiles',copy.index.tiles[0].id+'.json'),'{}')
    await expect(leeSnapshot(folder,now)).rejects.toThrow('corrupta')
  })
  it('rechaza JSON roto y datos futuros en lugar de publicar una parte',async()=>{
    const file=join(await temporary(),'raw.ndjson')
    await writeFile(file,[raw(),raw({access:'private'},{id:'456'}),raw({}, {timestamp:'2026-10-01T00:00:00Z'})].map(x=>JSON.stringify(x)).join('\n'))
    const parsed=await leePois(file,now)
    expect(parsed).toMatchObject({lines:3,rejected:1});expect(parsed.pois).toHaveLength(1)
    expect(parsed.pois[0].fechaEdicion).toBe('2026-10-01T00:00:00Z')
    await writeFile(file,JSON.stringify(raw())+'\n{')
    await expect(leePois(file,now)).rejects.toThrow()
  })
  it('un separador Unicode dentro de una dirección no rompe el registro NDJSON',async()=>{
    const file=join(await temporary(),'unicode.ndjson')
    await writeFile(file,JSON.stringify(raw({'addr:street':'Barrio Baolafuente, s/n, Rasines\u2028','name':'Baños\u2029públicos'}))+'\n'+JSON.stringify(raw({}, {id:'456'}))+'\n')
    const parsed=await leePois(file,now)
    expect(parsed.pois).toHaveLength(2);expect(parsed.lines).toBe(2)
    expect(parsed.pois[0].direccion).toBe('Barrio Baolafuente, s/n, Rasines')
    expect(parsed.pois[0].nombre).toBe('Baños públicos')
  })
})

describe('descargas públicas acotadas',()=>{
  const source=SERVICIOS_FUENTES[0]
  it('una URL latest no se considera inmutable aunque conserve tamaño',()=>{
    expect(mismoExtractoPublicado(fuente,fuente)).toBe(true)
    expect(mismoExtractoPublicado(fuente,{...fuente,bytes:fuente.bytes+1})).toBe(false)
    const mutable={...fuente,url:source.url}
    expect(mismoExtractoPublicado(mutable,mutable)).toBe(false)
    expect(mismoExtractoPublicado(undefined,fuente)).toBe(false)
  })
  it('sólo acepta los extractos previstos y redirecciones de esa fuente',async()=>{
    const get=vi.fn().mockResolvedValueOnce(new Response(null,{status:302,headers:{location:fuente.url}})).mockResolvedValueOnce(new Response(null,{headers:{'content-length':'1500000'}}))
    expect((await peticionExtracto(source,'HEAD',{fetch:get})).url).toBe(fuente.url)
    expect(get).toHaveBeenCalledTimes(2)
    expect(urlExtractoPermitida(fuente.url,'canarias')).toBe(false)
    expect(urlExtractoPermitida(fuente.url+'?redirect=evil','espana')).toBe(false)
    const bad=vi.fn().mockResolvedValue(new Response(null,{status:302,headers:{location:'http://127.0.0.1/private'}}))
    await expect(peticionExtracto(source,'HEAD',{fetch:bad})).rejects.toThrow('no permitido')
    expect(bad).toHaveBeenCalledTimes(1)
  })
  it.each(SERVICIOS_FUENTES)('mantiene HTTPS para redirecciones oficiales de $id',async official=>{
    const url=official.url.replace('latest','261203')
    const get=vi.fn().mockResolvedValueOnce(new Response(null,{status:307,headers:{location:url.replace('https://','http://')}})).mockResolvedValueOnce(new Response(null,{headers:{'content-length':'1500000'}}))
    expect((await peticionExtracto(official,'HEAD',{fetch:get})).url).toBe(url)
    expect(get.mock.calls.map(([requested])=>requested)).toEqual([official.url,url])
  })
  it.each([
    'http://download.geofabrik.de/africa/canary-islands/canary-islands-261203.osm.pbf',
    'http://download.geofabrik.de/europe/spain/spain-261203.osm.pbf?otro=1',
    'http://download.geofabrik.de:8080/europe/spain/spain-261203.osm.pbf',
  ])('mantiene el rechazo antes de solicitar %s',async location=>{
    const get=vi.fn().mockResolvedValue(new Response(null,{status:307,headers:{location}}))
    await expect(peticionExtracto(source,'HEAD',{fetch:get})).rejects.toThrow('no permitido')
    expect(get).toHaveBeenCalledTimes(1)
  })
  it('no insiste ante límites HTTP ni acepta descargas de tamaño desconocido',async()=>{
    const rate=vi.fn().mockResolvedValue(new Response('limit',{status:429}))
    await expect(peticionExtracto(source,'HEAD',{fetch:rate})).rejects.toThrow('429')
    expect(rate).toHaveBeenCalledTimes(1)
    const oversized=vi.fn().mockResolvedValue(new Response(null,{headers:{'content-length':'9999999999'}}))
    await expect(peticionExtracto(source,'HEAD',{fetch:oversized})).rejects.toThrow('Tamaño')
    await expect(peticionExtracto(source,'HEAD',{fetch:vi.fn().mockResolvedValue(new Response(null))})).rejects.toThrow('Tamaño')
  })
  it('permite más tiempo para el cuerpo peninsular, sin alargar HEAD ni Canarias',async()=>{
    const plazo=vi.spyOn(AbortSignal,'timeout')
    const get=vi.fn().mockImplementation(async()=>new Response(null,{headers:{'content-length':'1500'}}))
    try {
      await peticionExtracto(source,'HEAD',{fetch:get})
      await peticionExtracto(source,'GET',{fetch:get})
      const canarias=SERVICIOS_FUENTES.find(s=>s.id==='canarias')!
      await peticionExtracto(canarias,'GET',{fetch:get})
      expect(plazo.mock.calls).toEqual([[30000],[30*60000],[12*60000]])
    } finally { plazo.mockRestore() }
  })
  it('detecta una descarga cortada aunque devuelva HTTP200',async()=>{
    const path=join(await temporary(),'extract.osm.pbf')
    const get=vi.fn().mockResolvedValue(new Response(new Uint8Array(1000),{headers:{'content-length':'1500'}}))
    await expect(descargaExtracto(source,path,{fetch:get})).rejects.toThrow('incompleta')
  })
  it('descarga el contorno IGN con límite de bytes, hash y origen fijo',async()=>{
    const path=join(await temporary(),'boundary.json'),body=' '.repeat(1100)
    const get=vi.fn().mockResolvedValue(new Response(body,{headers:{'content-type':'application/geo+json'}}))
    const result=await descargaLimiteTerritorial(path,ts,{fetch:get})
    expect(result).toMatchObject({fuenteUrl:SERVICIOS_LIMITE_URL,bytes:1100,administraciones:19,consultado:ts,licencia:'CC-BY-4.0'})
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(get.mock.calls[0][1].redirect).toBe('error')
    const bad=vi.fn().mockResolvedValue(new Response('<html>error</html>',{headers:{'content-type':'text/html'}}))
    await expect(descargaLimiteTerritorial(path+'.bad',ts,{fetch:bad})).rejects.toThrow('IGN')
  })
})
