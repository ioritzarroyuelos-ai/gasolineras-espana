import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Hono } from 'hono'
import type { Env } from '../src/index'
import type { EstacionITV } from '../src/lib/itv'
import type { MunicipioLista } from '../scripts/lib/tiempo.mjs'
import baseMunicipios from '../public/data/tiempo/municipios.json?raw'
import directorio from '../public/data/itv.json?raw'
import { parse } from 'node-html-parser'
import { agrupaItv, estacionesDeProvincia, parseItv, provinciasConItv } from '../src/lib/itv'
import { catalogoTiempo } from '../src/lib/tiempo-municipios'

let app: Hono<{ Bindings: Env }>
beforeEach(async () => {
  vi.resetModules()
  const { Hono } = await import('hono')
  app = new Hono<{ Bindings: Env }>()
  const { registerItvRoutes } = await import('../src/routes/itv')
  registerItvRoutes(app)
})
const madrid: MunicipioLista = { ine: '28079', nombre:'Madrid', provinciaId:'28', provinciaSlug:'madrid', provinciaNombre:'Madrid', slug:'madrid', lat:40.4, lng:-3.7, pob:3000000, imp:true }
const lugar = {n:'Madrid',p:'Madrid',u:'/tiempo/madrid/madrid',tipo:'municipio'}
function assets(datos: () => Record<string, unknown>) {
  return { fetch: vi.fn(async (request: Request) => {
    const file = new URL(request.url).pathname.replace('/data/', '')
    const dato = datos()[file]
    return dato === undefined ? new Response(null, {status:404}) : Response.json(dato)
  }) }
}

describe('rutas de búsqueda ITV', () => {
  const copia = JSON.parse(directorio)
  const datos = { 'itv.json': copia, 'tiempo/municipios.json': JSON.parse(baseMunicipios) }

  it('asigna cada núcleo y abreviatura contrastados al municipio correcto una sola vez', () => {
    const esperados: Record<string,string> = {
      '0101':'01059', '3710':'03047', '0503':'05014', '0707':'07015', '0703':'07054', '0825':'08213',
      '0820':'08260', '0907':'09330', '0905':'09214', '2141':'21006', '2209':'22907', '2331':'23012',
      '2401':'24065', '2504':'25140', '2508':'25243', '2857':'28005', '2891':'28005', '2866':'28023',
      '2816':'28127', '2831':'28127', '2812':'28901', '2819':'28084', '2808':'28104', '3031':'30021',
      '3005':'30015', '3051':'30030', '3006':'30030', '3024':'30027', '3030':'30027', '3053':'30030',
      '3008':'30036', '3110':'31109', '3106':'31097', '3103':'31088', '3211':'32058', '3306':'33060',
      '3403':'34083', '3599':'35024', '3509':'35016', '3517':'35016', '3518':'35016', '3504':'35023',
      '3602':'36038', '3816':'38023', '3818':'38023', '3805':'38035', '3817':'38035', '3909':'39020',
      '3903':'39025', '3905':'39022', '4202':'42043', '4509':'45161', '4704':'47086',
    }
    const catalogo = catalogoTiempo(datos['tiempo/municipios.json'].municipios)
    const estaciones = parseItv(copia)
    const vistos = new Set<string>()
    for (const p of provinciasConItv(estaciones)) {
      const provincia = catalogo.filter(m => m.provinciaId === p.id)
      const grupos = agrupaItv(estacionesDeProvincia(estaciones,p.id),provincia)
      for (const [slug,centros] of grupos.porSlug) {
        const lugar = provincia.find(m => m.slug === slug)
        for (const e of centros) {
          expect(vistos.has(e.id),e.id).toBe(false)
          vistos.add(e.id)
          if (e.codigo && esperados[e.codigo]) {
            expect(lugar?.ine,e.id).toBe(esperados[e.codigo])
            delete esperados[e.codigo]
          }
        }
      }
    }
    expect(esperados).toEqual({})
    expect(vistos.size).toBe(estaciones.length)
  })

  it.each([
    ['Vitoria-Gasteiz','alava','vitoria-gasteiz','vitoria',['945292772']],
    ['Alcalá de Henares','madrid','alcala-de-henares','alcala-henares',['918898985','918838021','912189075']],
    ['Mejorada del Campo','madrid','mejorada-del-campo','mejorada-del-cambo',['917828168']],
    ['San Pedro del Pinatar','murcia','san-pedro-del-pinatar','s-pedro-p',['968188083','968320531','699477323']],
  ] as const)('buscador, provincia y enlace anterior llevan a las mismas fichas de %s', async (nombre,prov,slug,antiguo,telefonos) => {
    const ASSETS = assets(() => datos)
    const raiz = '/itv/' + prov
    const destino = raiz + '/' + slug
    const buscador = await app.request('/itv/buscar?q=' + encodeURIComponent(nombre), {}, {ASSETS})
    expect(buscador.headers.get('location')).toBe(destino)
    const anterior = await app.request(raiz + '/' + antiguo, {}, {ASSETS})
    expect(anterior.status).toBe(301)
    expect(anterior.headers.get('location')).toBe(destino)
    const provincia = parse(await (await app.request(raiz, {}, {ASSETS})).text())
    expect(provincia.querySelector('a[href="' + destino + '"] b')?.text).toBe(String(telefonos.length))
    expect(provincia.querySelector('a[href="' + raiz + '/' + antiguo + '"]')).toBeNull()
    const pagina = parse(await (await app.request(destino, {}, {ASSETS})).text())
    expect(pagina.querySelectorAll('article.card')).toHaveLength(telefonos.length)
    expect(pagina.querySelectorAll('article.card a[href^="tel:"]').map(a => a.getAttribute('href')).sort())
      .toEqual(telefonos.map(t => 'tel:' + t).sort())
  })

  it('cada enlace provincial abre el número anunciado de fichas sin duplicar municipios', async () => {
    const ASSETS = assets(() => datos)
    const enlaces = new Set<string>()
    const estaciones = parseItv(copia)
    for (const p of provinciasConItv(estaciones)) {
      const pagina = parse(await (await app.request('/itv/' + p.slug, {}, {ASSETS})).text())
      let total = 0
      for (const a of pagina.querySelectorAll('nav[aria-label="Municipios con ITV"] a')) {
        const url = a.getAttribute('href')!
        expect(enlaces.has(url),url).toBe(false)
        enlaces.add(url)
        const res = await app.request(url, {}, {ASSETS})
        expect(res.status,url).toBe(200)
        const html = await res.text()
        expect(html,url).not.toContain('No tenemos una estación registrada')
        const cantidad = Number(a.querySelector('b')!.text)
        expect(html.match(/<article class="card">/g),url).toHaveLength(cantidad)
        total += cantidad
      }
      expect(total,p.name).toBe(p.count)
    }
    const listado = await app.request('/api/itv/municipios', {}, {ASSETS})
    const rutas = await listado.json() as {u:string}[]
    expect(rutas.map(r => r.u).sort()).toEqual([...enlaces].sort())
  }, 30000)

  it('usa el índice compartido a demanda y conserva Madrid ciudad al enviar el formulario', async () => {
    const ASSETS = assets(() => ({'tiempo/buscador-v1.json': [{lugar,nombres:['madrid']}] }))
    const corta = await app.request('/api/itv/municipios?q=m', {}, {ASSETS})
    expect(await corta.json()).toEqual([])
    expect(ASSETS.fetch).not.toHaveBeenCalled()
    const res = await app.request('/api/itv/municipios?q=Madrid', {}, {ASSETS})
    expect(await res.json()).toEqual([{...lugar,u:'/itv/madrid/madrid'}])
    const formulario = await app.request('/itv/buscar?q=Madrid', {}, {ASSETS})
    expect(formulario.headers.get('location')).toBe('/itv/madrid/madrid')
    expect(ASSETS.fetch).toHaveBeenCalledTimes(1)
  })
  it('devuelve 503 sin caché ante un catálogo ausente y se recupera en el siguiente intento', async () => {
    let disponible = false
    const ASSETS = assets(() => disponible ? {'tiempo/municipios.json': {municipios:[madrid]}} : {})
    const fallo = await app.request('/api/itv/municipios?q=Madrid', {}, {ASSETS})
    expect(fallo.status).toBe(503)
    expect(fallo.headers.get('Cache-Control')).toBe('no-store')
    disponible = true
    const siguiente = await app.request('/api/itv/municipios?q=Madrid', {}, {ASSETS})
    expect(siguiente.status).toBe(200)
    expect(await siguiente.json()).toMatchObject([{u:'/itv/madrid/madrid'}, {u:'/itv/madrid'}])
  })
  it('el formulario sin JavaScript ofrece reintentar cuando el catálogo falla', async () => {
    const res = await app.request('/itv/buscar?q=Madrid', {}, {ASSETS:assets(() => ({}))})
    expect(res.status).toBe(503)
    const html = await res.text()
    expect(html).toContain('Ahora no se puede cargar')
    expect(html).not.toContain('No encontramos ese lugar')
  })
  it('conserva la API sin consulta y evita guardar en caché una descarga fallida', async () => {
    const estacion: EstacionITV = {id:'uno',mun:'MADRID',prov:'28',dir:'Dirección',cp:'',op:'',tel:'',lat:null,lng:null,lineas:null,horario:'',fuente:'dgt'}
    let disponible = false
    const ASSETS = assets(() => disponible ? {'itv.json': {estaciones:[estacion]}} : {})
    const fallo = await app.request('/api/itv/municipios', {}, {ASSETS})
    expect(await fallo.json()).toEqual([])
    expect(fallo.headers.get('Cache-Control')).toBe('no-store')
    disponible = true
    const siguiente = await app.request('/api/itv/municipios', {}, {ASSETS})
    expect(await siguiente.json()).toEqual([{n:'Madrid',p:'Madrid',u:'/itv/madrid/madrid'}])
  })
  it.each([
    ['0441', '04', 'Balanegra', 'Berja', 'almeria', 'balanegra', 'berja'],
    ['3703', '37', 'Castellanos de Moriscos', 'Salamanca', 'salamanca', 'castellanos-de-moriscos', 'salamanca'],
    ['3812', '38', 'Tacoronte', 'Santa Cruz de Tenerife', 'santa-cruz-de-tenerife', 'tacoronte', 'santa-cruz-de-tenerife'],
  ])('la estación %s aparece en su municipio principal y no se duplica por un alias de otra localidad', async (codigo, prov, mun, alias, provinciaSlug, slug, slugAnterior) => {
    const estacion: EstacionITV = {
      id: 'itv-' + prov + '-' + codigo, mun, prov, aliasMunicipios: [mun, alias],
      dir: 'Dirección del centro ' + codigo, cp: '', op: '', tel: '', lat: null, lng: null,
      lineas: null, horario: '', fuente: 'industria',
    }
    const ASSETS = assets(() => ({
      'itv.json': { estaciones: [estacion] },
      'tiempo/municipios.json': JSON.parse(baseMunicipios),
    }))
    const principal = await app.request('/itv/' + provinciaSlug + '/' + slug, {}, { ASSETS })
    expect(principal.status).toBe(200)
    expect(await principal.text()).toContain(estacion.dir)
    const otroMunicipio = await app.request('/itv/' + provinciaSlug + '/' + slugAnterior, {}, { ASSETS })
    expect(otroMunicipio.status).toBe(200)
    expect(await otroMunicipio.text()).not.toContain(estacion.dir)
  })
})
