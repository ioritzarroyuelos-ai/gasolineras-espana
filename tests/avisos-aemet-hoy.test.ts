import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parse } from 'node-html-parser'
import { buildLandingPage } from '../src/html/landing'
import type { Localidad } from '../src/lib/localidades'
import clienteMiDia from '../src/client/mi-dia.js?raw'

// Extra 2: banner de avisos AEMET en Hoy/Mi día reutilizando la consulta
// oficial por zona de la ficha de Tiempo. Solo aviso en vigor; nunca
// «sin avisos» en Hoy si AEMET no responde o no hay aviso activo.
const BILBAO = {
  ine: '48020', nombre: 'Bilbao', provinciaId: '48', provinciaSlug: 'bizkaia',
  provinciaNombre: 'Bizkaia', slug: 'bilbao', lat: 43.26, lng: -2.93, pob: 340000, imp: true,
}

function assets() {
  return { fetch: async (req: Request) => {
    const path = new URL(req.url).pathname
    if (path === '/data/tiempo/municipios.json') return Response.json({ municipios: [BILBAO] })
    return new Response(null, { status: 404 })
  } }
}

beforeEach(() => { vi.resetModules() })
afterEach(() => { vi.unstubAllGlobals() })

describe('avisos AEMET en Hoy y Mi día', () => {
  it('el endpoint valida INE, parámetros y municipio, sin caché', async () => {
    const app = (await import('../src/index')).default
    const malIne = await app.request('/api/tiempo/avisos/abc', {}, { ASSETS: assets() })
    expect(malIne.status).toBe(400)
    expect(malIne.headers.get('cache-control')).toBe('no-store')

    const conParametros = await app.request('/api/tiempo/avisos/48020?lat=43.26', {}, { ASSETS: assets() })
    expect(conParametros.status).toBe(400)

    const desconocido = await app.request('/api/tiempo/avisos/99999', {}, { ASSETS: assets() })
    expect(desconocido.status).toBe(404)
    expect(desconocido.headers.get('cache-control')).toBe('no-store')
  })

  it('un municipio del catálogo devuelve el estado de consultaAvisos, sin inventar avisos si AEMET falla', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }))
    const app = (await import('../src/index')).default
    const res = await app.request('/api/tiempo/avisos/48020', {}, { ASSETS: assets() })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.json() as { estado: string; avisos: unknown[]; url: string }
    expect(body.estado).toBe('no_disponible')
    expect(body.avisos).toEqual([])
    expect(body.url).toContain('aemet.es')
  })

  it('la tarjeta de Tiempo lleva el placeholder vacío con el INE, en portada y Mi día', () => {
    const localidad: Localidad = {
      ine: '48020', nombre: 'Bilbao', provinciaNombre: 'Bizkaia',
      gas: { url: '/gasolineras/bizkaia/bilbao', count: 0 },
      tiempo: { url: '/tiempo/bizkaia/bilbao' },
      farmacias: { url: '/farmacias/bizkaia/bilbao', count: 0, zona: 'Europe/Madrid' },
      itv: { url: '/itv/bizkaia/bilbao', count: 0 },
    }
    for (const vista of ['inicio', 'mi-dia'] as const) {
      const doc = parse(buildLandingPage('prueba-nonce', 'https://prueba.example/', { vista, localidad }))
      const cajas = doc.querySelectorAll('[data-dia-module="tiempo"] [data-avisos-aemet]')
      expect(cajas.length).toBeGreaterThan(0)
      for (const caja of cajas) {
        expect(caja.getAttribute('data-ine')).toBe('48020')
        expect(caja.text.trim()).toBe('')
      }
      // Sin JavaScript ni respuesta de AEMET no se afirma nada sobre avisos.
      expect(doc.text).not.toContain('Sin avisos')
    }
  })

  it('el cliente solo pinta avisos en vigor y nunca «sin avisos»', () => {
    expect(clienteMiDia).toContain("'/api/tiempo/avisos/' + ine")
    expect(clienteMiDia).toContain("d.estado !== 'verificado'")
    expect(clienteMiDia).toContain('Date.parse(a.inicio) <= ahora && ahora <= Date.parse(a.fin)')
    expect(clienteMiDia).toContain('en vigor · ')
    expect(clienteMiDia).toContain('Zona de avisos AEMET: ')
    expect(clienteMiDia).toContain('Ver avisos oficiales de AEMET')
    expect(clienteMiDia).toContain('En emergencia, llama al 112.')
    expect(clienteMiDia).toContain("localStorage.getItem('espana-util-municipio')")
    // El banner se construye como texto, sin innerHTML con datos de AEMET.
    expect(clienteMiDia).not.toContain('innerHTML')
    expect(clienteMiDia).not.toContain('Sin avisos')
  })
})
