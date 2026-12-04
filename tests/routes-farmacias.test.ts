import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Hono } from 'hono'

// Las rutas distinguen un municipio real sin turno de un nombre inexistente
// y de una caída temporal de los datos.

type AnyApp = Hono<{ Bindings: Record<string, unknown> }>
function assets404() {
  return { fetch: async () => new Response(null, { status: 404 }) }
}

let app: AnyApp
beforeEach(async () => {
  vi.resetModules()
  app = (await import('../src/index')).default as unknown as AnyApp
})

describe('rutas /farmacias/* tras extraer a src/routes/farmacias.ts (B1)', () => {
  it('/farmacias (sin barra) redirige 301 a /farmacias/', async () => {
    const res = await app.request('/farmacias', {}, { ASSETS: assets404() })
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/farmacias/')
  })

  it('/farmacias/ responde 200 HTML (buscador)', async () => {
    const res = await app.request('/farmacias/', {}, { ASSETS: assets404() })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type') || '').toContain('text/html')
  })

  it('/farmacias/guardia responde 200 HTML (indice de provincias, sin snapshot)', async () => {
    const res = await app.request('/farmacias/guardia', {}, { ASSETS: assets404() })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type') || '').toContain('text/html')
  })

  it('el buscador puede reintentar si no estuvo disponible ninguna fuente', async () => {
    const res = await app.request('/api/guardias/municipios', {}, { ASSETS: assets404() })
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual([])
  })

  it('el índice carga en paralelo con límite, comparte CLM y tolera una fuente caída', async () => {
    let activas = 0, maximas = 0
    const llamadas: string[] = []
    const ASSETS = { fetch: async (req: Request) => {
      const file = new URL(req.url).pathname.split('/').pop()!
      llamadas.push(file)
      maximas = Math.max(maximas, ++activas)
      try {
        await new Promise(resolve => setTimeout(resolve, 5))
        if (file === 'guardias-asturias.json') throw new Error('fuente no disponible')
        const territorio = file === 'guardias-clm.json' ? 'clm' : 'madrid'
        const guardias = file === 'guardias-clm.json'
          ? [[0, 0, 'Calle 1', 'Toledo', '', '', '', '', '45'], [0, 0, 'Calle 2', 'Cuenca', '', '', '', '', '16']]
          : file === 'guardias-madrid.json' ? [[0, 0, 'Calle 3', 'Madrid', '', '', '', '']] : null
        return guardias ? Response.json({ territorio, fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()), guardiasVerificadas: true, guardias, count: guardias.length }) : new Response(null, { status: 404 })
      } finally { activas-- }
    } }
    const res = await app.request('/api/guardias/municipios', {}, { ASSETS })
    const data = await res.json() as Array<{ n: string; p: string; u: string }>
    expect(res.status).toBe(200)
    expect(maximas).toBeGreaterThan(1)
    expect(maximas).toBeLessThanOrEqual(6)
    expect(llamadas).toHaveLength(48) // 47 listados colegiales y el catálogo nacional
    expect(new Set(llamadas).size).toBe(48)
    expect(data.map(m => m.u)).toEqual(['/farmacias/cuenca/cuenca', '/farmacias/lugo', '/farmacias/madrid/madrid', '/farmacias/toledo/toledo'])
  })

  it('/farmacias/:prov -> 404 si la provincia no existe', async () => {
    const res = await app.request('/farmacias/provincia-que-no-existe', {}, { ASSETS: assets404() })
    expect(res.status).toBe(404)
  })

  it('una caída del directorio tiene salida oficial y se puede reintentar', async () => {
    const res = await app.request('/farmacias/madrid/getafe', {}, { ASSETS: assets404() })
    expect(res.status).toBe(503)
    const html = await res.text()
    expect(html).toContain('Ahora no podemos comprobar los turnos')
    expect(html).toContain('https://www.cofm.es/es/buscador-de-farmacias/')
  })

  const catalogo = [
    { ine: '28026', nombre: 'Brunete', provinciaNombre: 'Madrid' },
    { ine: '28127', nombre: 'Rozas de Madrid, Las', provinciaNombre: 'Madrid' },
    { ine: '27028', nombre: 'Lugo', provinciaNombre: 'Lugo' },
  ]
  function sitio() {
    return { ASSETS: { fetch: async (req: Request) => {
      const ruta = new URL(req.url).pathname
      if (ruta === '/data/localidades-index.json') return Response.json(catalogo)
      if (ruta === '/data/localidades/28.json') return Response.json(catalogo.slice(0, 2))
      if (ruta === '/data/guardias-madrid.json') return Response.json({ territorio: 'madrid', source: 'cofm.es',
        ts: new Date().toISOString(), guardias: [[0, 0, 'Calle de prueba', 'Las Rozas', '', '', '', ''],
          [0, 0, 'Calle de ejemplo', 'Barrio del Colegio', '', '', '', '']] })
      return new Response(null, { status: 404 })
    } } }
  }

  it('un municipio real sin turno mantiene la página con colegio y provincia; un nombre inventado sigue dando 404', async () => {
    const resp = await app.request('/farmacias/madrid/brunete', {}, sitio())
    expect(resp.status).toBe(200)
    expect(resp.headers.get('X-Robots-Tag')).toContain('noindex')
    const html = await resp.text()
    expect(html).toContain('Hoy no tenemos un turno confirmado en Brunete')
    expect(html).toContain('href="/farmacias/madrid"')
    expect(html).toContain('https://www.cofm.es/es/buscador-de-farmacias/')
    expect(html).not.toContain('class="g-card"')
    expect((await app.request('/farmacias/madrid/no-existe', {}, sitio())).status).toBe(404)
    const siguiente = await app.request('/farmacias/madrid/rozas-de-madrid-las?turno=ahora', {}, sitio())
    expect(siguiente.headers.get('location')).toBe('/farmacias/madrid/las-rozas?turno=ahora')
  })

  it('ofrece las agendas municipales de Sabadell solo cuando están vigentes y falta el turno', async () => {
    const ASSETS = { fetch: async (req: Request) => {
      const ruta = new URL(req.url).pathname
      if (ruta === '/data/localidades/08.json') return Response.json([
        { ine: '08187', nombre: 'Sabadell' }, { ine: '08019', nombre: 'Barcelona' },
      ])
      if (ruta === '/data/guardias-barcelona.json') return Response.json({
        territorio: 'barcelona', ts: '2026-12-03T09:00:00.000Z', fecha: '2026-12-03',
        guardiasVerificadas: true, guardias: [[0, 0, 'Turno antiguo', 'Sabadell', '', '', '', '']],
      })
      return new Response(null, { status: 404 })
    } }
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-04T13:00:00Z'))
      const res = await app.request('/farmacias/barcelona/sabadell', {}, { ASSETS })
      expect(res.status).toBe(200)
      const html = await res.text()
      expect(html).toContain('247867-agenda-1173435')
      expect(html).toContain('247866-agenda-1173434')
      expect(html).toContain('https://www.farmaguia.net/')
      expect(html).not.toContain('Turno antiguo')
      const otro = await app.request('/farmacias/barcelona/barcelona', {}, { ASSETS })
      expect(await otro.text()).not.toContain('247867-agenda-1173435')
      vi.setSystemTime(new Date('2026-12-31T23:00:00Z'))
      const caducado = await app.request('/farmacias/barcelona/sabadell', {}, { ASSETS })
      expect(await caducado.text()).not.toContain('247867-agenda-1173435')
    } finally { vi.useRealTimers() }
  })

  it('la búsqueda sin JavaScript encuentra municipios y ofrece una salida si el nombre no existe', async () => {
    const lugar = await app.request('/farmacias/buscar?q=Brunete', {}, sitio())
    expect(lugar.headers.get('location')).toBe('/farmacias/madrid/brunete')
    const barrio = await app.request('/farmacias/buscar?q=Barrio+del+Colegio', {}, sitio())
    expect(barrio.headers.get('location')).toBe('/farmacias/madrid/barrio-del-colegio')
    const vacia = await app.request('/farmacias/buscar?q=pueblo-inventado', {}, sitio())
    expect(vacia.status).toBe(200)
    expect(await vacia.text()).toContain('Consultar por provincia')
    expect(vacia.headers.get('X-Robots-Tag')).toContain('noindex')
  })

  it('enlaza el calendario de Alustante-Checa sin adjudicar su guardia a una farmacia fija', async () => {
    const enlace = 'IdRepositorioDocumento=2'
    const ASSETS = { fetch: async (req: Request) => {
      const ruta = new URL(req.url).pathname
      const ts = new Date().toISOString()
      const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
      if (ruta === '/data/localidades/19.json') return Response.json([
        { ine: '19027', nombre: 'Alustante' }, { ine: '19103', nombre: 'Checa' },
      ])
      if (ruta === '/data/guardias-clm.json') return Response.json({ territorio: 'clm', guardiasVerificadas: true, ts, fecha,
        guardias: [[0, 0, 'Farmacia local', 'Checa', '', '', '', '', '19']] })
      if (ruta === '/data/guardias-teruel.json') return Response.json({ territorio: 'teruel', ts, fecha, guardias: [
        [0, 0, 'Calle Mayor', 'Bronchales', '978701123', '', 'De guardia 24 horas', ''],
        [0, 0, 'Calle San Roque', 'Calamocha', '', '', 'De guardia 24 horas', ''],
      ] })
      return new Response(null, { status: 404 })
    } }
    const pagina = async (ruta: string) => (await app.request('/farmacias/' + ruta, {}, { ASSETS })).text()
    const origen = await pagina('guadalajara/alustante')
    expect(origen).toContain(enlace)
    expect(origen).not.toMatch(/Bronchales|class="g-card"/)
    expect(await pagina('guadalajara/checa')).not.toContain(enlace) // El colegio sí da una farmacia local.
    const destino = await pagina('teruel/bronchales')
    expect(destino).toContain(enlace)
    expect(destino).toContain('confirma por teléfono el número del portal')
    expect(destino).toContain('href="tel:+34978701123"')
    expect(destino).not.toContain('<strong>De guardia ahora</strong>')
    expect(await pagina('teruel/calamocha')).not.toContain(enlace)
  })

  it('limita las condiciones de atención a los meses que cubre el calendario del colegio', async () => {
    const { avisoZonaAlustanteCheca } = await import('../src/html/guardia-municipio')
    const aviso = (dia: string) => avisoZonaAlustanteCheca('guadalajara', 'checa', false, new Date(dia))
    expect(aviso('2026-11-06T18:00:00Z')).toContain('20 minutos')
    const enero = aviso('2026-12-31T23:01:00Z')
    expect(enero).not.toContain('20 minutos')
    expect(enero).toContain('Si indica «guardia localizada»')
  })

  it('incluye Lugo en el directorio y enlaza al buscador de su colegio', async () => {
    const dir = await app.request('/farmacias/guardia', {}, sitio())
    expect(await dir.text()).toContain('href="/farmacias/lugo"')
    const lugo = await app.request('/farmacias/lugo', {}, sitio())
    expect(lugo.status).toBe(200)
    expect(await lugo.text()).toContain('https://www.coflugo.org/farmacia-guardia')
  })
})
