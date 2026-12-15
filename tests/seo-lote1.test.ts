import { describe, it, expect } from 'vitest'
import { buildPage } from '../src/html/shell'
import { buildLandingPage } from '../src/html/landing'

describe('SEO Lote 1 — builders', () => {
  it('gasolineras: el title de provincia lleva la marca al final', () => {
    const html = buildPage('n1', 'https://webapp-3ft.pages.dev/gasolineras/madrid', {
      seo: { provinciaId: '13', provinciaSlug: 'madrid', provinciaName: 'Madrid' },
    })
    expect(html).toMatch(/<title>Gasolineras en Madrid: precios \| España Útil<\/title>/)
  })

  it('gasolineras: municipio con una sola estación trae lista y selectores de su ruta', () => {
    const html = buildPage('n1', 'https://webapp-3ft.pages.dev/gasolineras/bizkaia/durango', {
      seo: {
        provinciaId: '48', provinciaSlug: 'bizkaia', provinciaName: 'Bizkaia',
        municipioId: '7488', municipioSlug: 'durango', municipioName: 'Durango',
        stationCount: 1,
        stats: { '95': { min: 1.219, avg: 1.219, max: 1.219, count: 1 } },
        topStations: [{
          id: '1', name: 'ALCAMPO', address: 'CARRETERA ELORRIO KM. S/N',
          municipio: 'Durango', provincia: 'BIZKAIA', lat: 43.17, lon: -2.63,
          price: 1.219, fuelCode: '95',
        }],
      },
    })
    // Sin depender del JS: resumen, precio y estación en el HTML.
    expect(html).toContain('Precios de combustible en Durango, Bizkaia')
    expect(html).toContain('ALCAMPO')
    expect(html).toContain('1 estación activa en Durango, Bizkaia')
    // Meta descripción y barra de estadísticas en singular con una sola estación.
    expect(html).toContain('· 1 estación. Datos oficiales del Ministerio.')
    expect(html).not.toContain('1 estaciones')
    expect(html).toContain('<span id="stat-n-label">gasolinera</span>')
    // Panel inicial acorde con la ruta, no vacío ni deshabilitado en --Todos--.
    expect(html).toContain('<option value="48" selected>Bizkaia</option>')
    expect(html).toContain('<option value="7488" selected>Durango</option>')
    expect(html).not.toContain('id="sel-municipio" class="form-select" disabled')
    expect(html).toContain('Cargando gasolineras de Durango, Bizkaia')
    expect(html).not.toContain('<p>Selecciona una provincia</p>')
  })

  it('gasolineras: el mapa (sin geo) mantiene la marca en el title', () => {
    const html = buildPage('n1', 'https://webapp-3ft.pages.dev/gasolineras/mapa', { mapTool: true })
    expect(html).toContain('España Útil')
    expect(html).toContain('<title>')
  })

  it('portada: un H1 visible de Cerca de ti y la marca fuera del H1', () => {
    const html = buildLandingPage('n1', 'https://webapp-3ft.pages.dev/')
    expect(html.match(/<h1\b/g)).toHaveLength(1)
    expect(html).toMatch(/<h1[^>]*>[^]*?Hoy lo tienes[^]*?más cerca\.[^]*?<\/h1>/)
    expect(html).not.toMatch(/<h1[^>]*class="[^"]*sr-only/)
    expect(html).not.toContain('<h1 class="mh-title">')
  })

  it('portada: JSON-LD con @id estables de WebSite y Organization', () => {
    const html = buildLandingPage('n1', 'https://webapp-3ft.pages.dev/')
    expect(html).toContain('/#website')
    expect(html).toContain('/#organization')
  })

  it('portada: og:image completo (width/height/alt) y twitter:image', () => {
    const html = buildLandingPage('n1', 'https://webapp-3ft.pages.dev/')
    expect(html).toContain('og:image:width')
    expect(html).toContain('og:image:height')
    expect(html).toContain('twitter:image')
    expect(html).toContain('content="#0b5563"') // color del diseño compartido
  })
})
