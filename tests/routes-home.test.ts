import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Hono } from 'hono'
import type { Localidad } from '../src/lib/localidades'

// Portada y panel personal conservan accesos útiles aunque falle una fuente.
// Las búsquedas y la selección municipal funcionan también sin JavaScript.
type AnyApp = Hono<{ Bindings: Record<string, unknown> }>
function assets404() {
  return { fetch: async () => new Response(null, { status: 404 }) }
}

let app: AnyApp
beforeEach(async () => {
  vi.resetModules()
  app = (await import('../src/index')).default as unknown as AnyApp
})

describe('portada, Mi día y observatorio de precios', () => {
  it.each(['validas', 'ausentes', 'nulas', 'fuera', 'malformadas'])('la API de localidad conserva accesos y sólo añade coordenadas municipales %s', async mode => {
    const localidad: Localidad = { ine: '28079', nombre: 'Madrid', provinciaNombre: 'Madrid', gas: { url: '/gasolineras/madrid/madrid', count: 0 }, tiempo: { url: '/tiempo/madrid/madrid' }, farmacias: { url: '/farmacias/madrid/madrid', count: 0, zona: 'Europe/Madrid' }, itv: { url: '/itv/madrid/madrid', count: 0 } }
    const puntos = mode === 'malformadas' ? {} : mode === 'ausentes' ? [] : [{ ine: '28079', lat: mode === 'nulas' ? null : mode === 'fuera' ? 90 : 40.4168, lng: -3.7038 }]
    const assets = { fetch: async (req: Request) => Response.json(new URL(req.url).pathname === '/data/localidades/28.json' ? [localidad] : { municipios: puntos }) }
    const res = await app.request('/api/localidad/28079', {}, { ASSETS: assets })
    expect(res.status).toBe(200)
    const body = await res.json() as any
    expect(body.servicios).toHaveLength(4)
    if (mode === 'validas') expect(body).toMatchObject({ lat: 40.4168, lng: -3.7038 })
    else { expect(body).not.toHaveProperty('lat'); expect(body).not.toHaveProperty('lng') }
  })
  it('/ responde 200 HTML (degradada sin datos)', async () => {
    const res = await app.request('/', {}, { ASSETS: assets404() })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type') || '').toContain('text/html')
  })

  it('/?action=cheapest redirige 301 al mapa (compat PWA vieja)', async () => {
    const res = await app.request('/?action=cheapest', {}, { ASSETS: assets404() })
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/gasolineras/mapa?action=cheapest')
  })

  it('/mi-dia conserva los seis accesos aunque no haya datos', async () => {
    const res = await app.request('/mi-dia', {}, { ASSETS: assets404() })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    const html = await res.text()
    expect(html).toContain('Tu día.')
    expect(html).toContain('A tu manera.')
    expect(html).toContain('data-mi-dia')
    for (const id of ['tiempo', 'gasolineras', 'deportes', 'farmacias', 'itv', 'politica']) {
      expect(html).toContain('data-dia-module="' + id + '"')
      expect(html).toContain('href="/' + id + '/"')
    }
    expect(html).not.toMatch(/\sstyle=/)
    expect(res.headers.get('content-security-policy')).not.toContain('unsafe-inline')
  })

  it.each(['/', '/mi-dia'])('%s no inventa un municipio que no existe', async ruta => {
    const res = await app.request(ruta + '?municipio=99999', {}, { ASSETS: assets404() })
    expect(res.status).toBe(404)
  })

  it.each(['/', '/mi-dia'])('%s conserva los servicios del municipio aunque falten las demás fuentes', async ruta => {
    const localidad: Localidad = {
      ine: '28079', nombre: 'Madrid', provinciaNombre: 'Madrid',
      gas: { url: '/gasolineras/madrid/madrid', count: 0 },
      tiempo: { url: '/tiempo/madrid/madrid' },
      farmacias: { url: '/farmacias/madrid/madrid', count: 0, zona: 'Europe/Madrid' },
      itv: { url: '/itv/madrid/madrid', count: 0 },
    }
    const assets = { fetch: async (request: Request) => new URL(request.url).pathname === '/data/localidades/28.json'
      ? Response.json([localidad]) : new Response(null, { status: 503 }) }
    const res = await app.request(ruta + '?municipio=28079', {}, { ASSETS: assets })
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('Tu municipio: Madrid')
    for (const servicio of ['gasolineras', 'tiempo', 'farmacias', 'itv']) expect(html).toContain('href="/' + servicio + '/madrid/madrid"')
    expect(html).not.toContain('undefined')
  })

  it('elige el municipio dentro de la sección y no acepta un destino externo', async () => {
    const localidad: Localidad = {
      ine: '28079', nombre: 'Madrid', provinciaNombre: 'Madrid',
      gas: { url: '/gasolineras/madrid/madrid', count: 0 },
      tiempo: { url: '/tiempo/madrid/madrid' },
      farmacias: { url: '/farmacias/madrid/madrid', count: 0, zona: 'Europe/Madrid' },
      itv: { url: '/itv/madrid/madrid', count: 0 },
    }
    const indice = [
      { ine: '28079', nombre: 'Madrid', provinciaNombre: 'Madrid' },
      { ine: '05019', nombre: 'Ávila', provinciaNombre: 'Ávila' },
    ]
    const assets = { fetch: async (request: Request) => {
      const path = new URL(request.url).pathname
      if (path === '/data/localidades/28.json') return Response.json([localidad])
      if (path === '/data/localidades-index.json') return Response.json(indice)
      return new Response(null, { status: 404 })
    } }
    const ir = async (ruta: string) => app.request(ruta, {}, { ASSETS: assets })
    const destino = async (ruta: string) => new URL((await ir(ruta)).headers.get('location') || 'https://example.test/no', 'https://example.test')
    expect((await destino('/municipio?ine=28079&en=gasolineras&desde=/gasolineras/mapa')).pathname).toBe('/gasolineras/madrid/madrid')
    expect((await destino('/municipio?ine=28079&en=farmacias')).pathname).toBe('/farmacias/madrid/madrid')
    expect((await destino('/municipio?ine=28079&en=tiempo')).pathname).toBe('/tiempo/madrid/madrid')
    expect((await destino('/municipio?ine=28079&en=itv')).pathname).toBe('/itv/madrid/madrid')
    const cerca = await destino('/municipio?ine=28079&en=cerca&desde=' + encodeURIComponent('/cerca?categorias=metro-bilbao'))
    expect(cerca.pathname).toBe('/cerca')
    expect(cerca.searchParams.get('municipio')).toBe('28079')
    expect(cerca.searchParams.get('categorias')).toBe('metro-bilbao')
    expect((await destino('/municipio?ine=28079&en=deportes&desde=' + encodeURIComponent('/deportes/futbol'))).pathname).toBe('/deportes/futbol')
    expect((await destino('/municipio?ine=28079&en=deportes&desde=https://evil.test')).pathname).toBe('/deportes/')
    expect((await ir('/municipio?ine=28079&en=pagina&desde=//evil.test')).status).toBe(404)
    expect((await destino('/municipio?ine=28079&en=pagina&desde=/acerca')).pathname).toBe('/acerca')
    const lista = await ir('/municipio?q=Madrid&en=gasolineras&desde=/gasolineras/')
    expect(lista.status).toBe(200)
    const html = await lista.text()
    expect(html).toContain('data-municipio="28079"')
    expect(html).toContain('href="/gasolineras/madrid/madrid"')
    expect(html).not.toContain('href="/?municipio=28079"')
    const peligro = await ir('/municipio?q=' + encodeURIComponent('<script>') + '&en=deportes&desde=/deportes/')
    const peligroHtml = await peligro.text()
    expect(peligroHtml).toContain('&lt;script&gt;')
    expect(peligroHtml).not.toContain('<script>alert')
    expect(peligro.headers.get('content-security-policy')).toContain("script-src 'self'")
    expect(peligro.headers.get('content-security-policy')).not.toContain('unsafe-inline')
  })

  it('/precios-carburantes está registrada (no cae al notFound genérico con 500)', async () => {
    const res = await app.request('/precios-carburantes', {}, { ASSETS: assets404() })
    expect(res.status).toBeLessThan(500)
  })
})
