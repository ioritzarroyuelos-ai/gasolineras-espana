import {afterEach, describe, expect, it, vi} from 'vitest'
// @ts-expect-error El tsconfig de la aplicación define tipos del Worker.
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
// @ts-expect-error El tsconfig de la aplicación define tipos del Worker.
import {tmpdir} from 'node:os'
// @ts-expect-error El tsconfig de la aplicación define tipos del Worker.
import {join,resolve} from 'node:path'
// @ts-expect-error El tsconfig de la aplicación define tipos del Worker.
import {pathToFileURL} from 'node:url'
import {execFileSync,process} from './helpers/process.mjs'
import {descargaSnapshotHistorico,plazoHistorico,urlsHistorico,verificaArchivo} from '../scripts/lib/historico-descarga.mjs'

const captura = {Fecha:'19/11/2026 0:00:00',ListaEESSPrecio:[{IDEESS:'1'}]}
afterEach(()=>vi.useRealTimers())

function descargaLenta(ms: number) {
  return vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => new Response(new ReadableStream({
    start(stream) {
      const timer = setTimeout(()=>{stream.enqueue(new TextEncoder().encode(JSON.stringify(captura)));stream.close()},ms)
      init?.signal?.addEventListener('abort',()=>{clearTimeout(timer);stream.error(init.signal?.reason)},{once:true})
    },
  })))
}

describe('descarga completa del archivo oficial',()=>{
  it('acepta un cuerpo que termina después de los antiguos 25 segundos',async()=>{
    vi.useFakeTimers()
    const fetcher=descargaLenta(31000)
    const descarga=descargaSnapshotHistorico('2026-11-19',{intentos:2,fetcher})
    await vi.advanceTimersByTimeAsync(31000)
    expect(await descarga).toEqual(captura)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(new URL(String(fetcher.mock.calls[0][0])).hostname).toBe('energia.serviciosmin.gob.es')
    expect(String(fetcher.mock.calls[0][0])).toMatch(/\/EstacionesTerrestresHist\/19-11-2026$/)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('cancela un cuerpo bloqueado a los 45 segundos y acaba tras dos intentos',async()=>{
    vi.useFakeTimers()
    const fetcher=descargaLenta(100000), anotar=vi.fn()
    const resultado=descargaSnapshotHistorico('2026-11-19',{intentos:2,fetcher,anotar}).catch(e=>e)
    await vi.advanceTimersByTimeAsync(93000)
    expect((await resultado).name).toBe('TimeoutError')
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(anotar).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('si el Ministerio no contesta a GitHub, pide el mismo día al puente y lo valida igual',async()=>{
    vi.useFakeTimers({now:Date.parse('2026-12-28T17:00:00Z')})
    const esperar=vi.fn(async()=>{}), puente='https://espana-util-data-clock.ioritz-arroyuelos.workers.dev/fuel-history/2026-11-19'
    const responde=(cuerpo: unknown)=>vi.fn(async(url: RequestInfo | URL)=>{
      if (String(url)===puente) return Response.json(cuerpo)
      if (String(url).includes('minetur')) return new Response('',{status:503})
      throw Object.assign(new TypeError('fetch failed'),{cause:{code:'UND_ERR_CONNECT_TIMEOUT'}})
    })
    const fetcher=responde(captura)
    expect(await descargaSnapshotHistorico('2026-11-19',{intentos:3,fetcher,esperar})).toEqual(captura)
    expect(fetcher.mock.calls.map(([url])=>String(url))).toEqual(urlsHistorico('2026-11-19').map(String))
    await expect(descargaSnapshotHistorico('2026-11-19',{intentos:3,fetcher:responde({...captura,Fecha:'18/11/2026 0:00:00'}),esperar})).rejects.toThrow('Fecha oficial distinta')
  })
  it('al puente solo le pide días que atiende, y a los demás conserva los cuatro intentos oficiales',async()=>{
    const ahora=Date.parse('2026-12-28T17:00:00Z')
    expect(['2026-12-29','2026-12-28','2026-11-19','2026-11-18'].map(d=>urlsHistorico(d,ahora).length)).toEqual([2,3,3,2])
    vi.useFakeTimers({now:ahora})
    const fetcher=vi.fn(async()=>new Response('',{status:503}))
    await expect(descargaSnapshotHistorico('2026-11-18',{fetcher,esperar:async()=>{}})).rejects.toThrow('HTTP 503')
    expect(fetcher).toHaveBeenCalledTimes(4)
  })
  it('espera al puente lo que tarda en probar los dos orígenes, sin pasar de cinco minutos en total',()=>{
    const plazos=urlsHistorico('2026-12-10',Date.parse('2026-12-28T17:00:00Z')).map(plazoHistorico)
    expect(plazos).toEqual([45000,45000,100000])
    expect(plazos.reduce((a,b)=>a+b)).toBeLessThan(270000)
  })
  it('nunca acepta una captura de otro día ni un número ilimitado de intentos',async()=>{
    const fetcher=vi.fn(async()=>Response.json(captura)), esperar=vi.fn(async()=>{})
    await expect(descargaSnapshotHistorico('2026-11-18',{intentos:2,fetcher,esperar})).rejects.toThrow('Fecha oficial distinta')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(esperar).not.toHaveBeenCalled()
    await expect(descargaSnapshotHistorico('2026-11-19',{intentos:5,fetcher})).rejects.toThrow('intentos')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('un archivo vacío sigue siendo un día sin datos',async()=>{
    const fetcher=vi.fn(async()=>Response.json({...captura,ListaEESSPrecio:[]}))
    expect(await descargaSnapshotHistorico('2026-11-19',{fetcher})).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it.each([403,404,429])('no insiste ante HTTP%s, aunque ofrezca Retry-After',async(status)=>{
    const fetcher=vi.fn(async()=>new Response('',{status,headers:{'Retry-After':'60'}})), esperar=vi.fn(async()=>{})
    await expect(descargaSnapshotHistorico('2026-11-19',{intentos:2,fetcher,esperar})).rejects.toThrow('HTTP '+status)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(esperar).not.toHaveBeenCalled()
  })
  it.each(['CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE'])('no reintenta un fallo TLS %s',async(code)=>{
    const fetcher=vi.fn().mockRejectedValue(Object.assign(new TypeError('fetch failed'),{cause:{code}}))
    await expect(descargaSnapshotHistorico('2026-11-19',{intentos:2,fetcher})).rejects.toThrow('fetch failed')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('no reintenta un JSON corrupto',async()=>{
    const fetcher=vi.fn(async()=>new Response('{incompleto'))
    await expect(descargaSnapshotHistorico('2026-11-19',{intentos:2,fetcher})).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('recupera un fallo de conexión y un HTTP503 con intentos acotados',async()=>{
    const esperar=vi.fn(async()=>{})
    for (const primero of ['red','http']) {
      const fetcher=vi.fn()
      if (primero==='red') fetcher.mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'),{cause:{code:'ECONNRESET'}}))
      else fetcher.mockResolvedValueOnce(new Response('',{status:503}))
      fetcher.mockResolvedValueOnce(Response.json(captura))
      expect(await descargaSnapshotHistorico('2026-11-19',{intentos:2,fetcher,esperar})).toEqual(captura)
      expect(fetcher).toHaveBeenCalledTimes(2)
      expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual([
        'energia.serviciosmin.gob.es', 'sedeaplicaciones.minetur.gob.es',
      ])
    }
    expect(esperar.mock.calls).toEqual([[3000],[3000]])
  })
})

describe('comprobación del archivo oficial',()=>{
  const dia=(provincias: number,Fecha='10/12/2026 0:00:00')=>({Fecha,ListaEESSPrecio:Array.from({length:21000},(_,i)=>({IDEESS:String(i+1),IDProvincia:String(i%provincias+1).padStart(2,'0'),'Precio Gasoleo A':'1,459','Precio Gasolina 95 E5':'1,459','Precio Gasolina 98 E5':'1,459','Precio Gasoleo Premium':'1,459'}))})
  const origen=(url: RequestInfo | URL)=>new URL(String(url)).hostname.split('.')[0]
  it('vale el primer origen que da el día completo y no pregunta más',async()=>{
    vi.useFakeTimers({now:Date.parse('2026-12-28T17:00:00Z')})
    const fetcher=vi.fn(async(url: RequestInfo | URL)=>origen(url)==='espana-util-data-clock' ? Response.json(dia(52)) : new Response('',{status:503}))
    expect(await verificaArchivo('2026-12-10',{fetcher})).toMatchObject({estado:'verificada',origenes:[{code:'HTTP_503'},{code:'HTTP_503'},{estado:'verificada',provincias:52}]})
    const directo=vi.fn(async()=>Response.json(dia(52)))
    expect((await verificaArchivo('2026-12-10',{fetcher:directo})).estado).toBe('verificada')
    expect(directo).toHaveBeenCalledTimes(1)
  })
  it.each([
    ['falta una provincia',()=>Response.json(dia(51)),'CONTENIDO_INCOMPLETO'],
    ['es de otro día',()=>Response.json(dia(52,'09/12/2026 0:00:00')),'CONTENIDO_INCOMPLETO'],
    ['no responde',()=>{throw new TypeError('fetch failed')},'DESCARGA_NO_DISPONIBLE'],
    ['da error',()=>new Response('',{status:502}),'HTTP_502'],
  ])('falla si en todos los orígenes %s',async(_,responde,code)=>{
    vi.useFakeTimers({now:Date.parse('2026-12-28T17:00:00Z')})
    const informe=await verificaArchivo('2026-12-10',{fetcher:async()=>responde()})
    expect(informe.estado).toBe('fallida')
    expect(informe.origenes.map(o=>o.code)).toEqual([code,code,code])
  })
})

describe('robot y comprobación rechazan lo mismo, de principio a fin',()=>{
  const day=new Date(Date.now()-5*86400000).toISOString().slice(0,10)
  const lanza=(script: string,args: string[],env: Record<string,string>)=>{
    try {
      execFileSync((process as any).execPath,['--import',pathToFileURL(resolve('tests/fixtures/archivo-ministerio-simulado.mjs')).href,resolve('scripts/'+script),...args],{env:{...(process as any).env,...env},stdio:'pipe',cwd:env.HISTORY_DATA_DIR})
      return 0
    } catch (error) { return (error as {status:number}).status }
  }
  it.each([[52,4,'',0],[51,4,'',1],[52,3,'',1],[52,4,'99',1],[51,4,'99',1]])('con %i provincias, %i carburantes y el código raro «%s» sale con código %i y no toca el histórico si algo falla',(provincias,carburantes,raro,codigo)=>{
    const dir=mkdtempSync(join(tmpdir(),'historico-')), nacional=join(dir,'history','national.json')
    try {
      const env={HISTORY_DATA_DIR:dir,HISTORY_CHECK_DAY:day,SIMULA_PROVINCIAS:String(provincias),SIMULA_CARBURANTES:String(carburantes),SIMULA_CODIGO:raro}
      const antes=JSON.stringify({v:1,from:day,to:day,days:1,generated_at:'',series:{diesel:[[day,1606.895,11340]]}})
      mkdirSync(join(dir,'history'),{recursive:true}); writeFileSync(nacional,antes)
      expect(lanza('check-fuel-history.mjs',[],env)).toBe(codigo)
      expect(lanza('actualiza-historico-estatico.mjs',['--desde',day,'--hasta',day,'--delay','0'],env)).toBe(codigo)
      expect(readFileSync(nacional,'utf8')===antes).toBe(codigo===1)
    } finally { rmSync(dir,{recursive:true,force:true}) }
  },60000)
})
