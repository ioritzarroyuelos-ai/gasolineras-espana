import { describe, expect, it } from 'vitest'
import { destinoMunicipio, rutaInterna } from '../src/lib/localidades'
import { mastheadHtml } from '../src/html/masthead'

const madrid = {
  ine: '28079',
  gas: { url: '/gasolineras/madrid/madrid' },
  farmacias: { url: '/farmacias/madrid/madrid' },
  tiempo: { url: '/tiempo/madrid/madrid' },
  itv: { url: '/itv/madrid/madrid' },
}

describe('elegir municipio se queda en la sección', () => {
  it('abre la ficha del mismo servicio', () => {
    expect(destinoMunicipio('gasolineras', '/gasolineras/mapa', madrid)).toBe('/gasolineras/madrid/madrid')
    expect(destinoMunicipio('farmacias', '/farmacias/guardia', madrid)).toBe('/farmacias/madrid/madrid')
    expect(destinoMunicipio('tiempo', '/tiempo/madrid', madrid)).toBe('/tiempo/madrid/madrid')
    expect(destinoMunicipio('itv', '/itv/', madrid)).toBe('/itv/madrid/madrid')
  })

  it('conserva los filtros de Cerca de ti y no sale de Deportes ni de Política', () => {
    const cerca = new URL(destinoMunicipio('cerca', '/cerca?categorias=metro-bilbao', madrid), 'https://local.invalid')
    expect(cerca.pathname).toBe('/cerca')
    expect(cerca.searchParams.get('municipio')).toBe('28079')
    expect(cerca.searchParams.get('categorias')).toBe('metro-bilbao')
    expect(destinoMunicipio('deportes', '/deportes/futbol?q=Athletic', madrid)).toBe('/deportes/futbol?q=Athletic')
    expect(destinoMunicipio('politica', '/politica/generales', madrid)).toBe('/politica/generales')
    expect(destinoMunicipio('pagina', '/acerca', madrid)).toBe('/acerca')
  })

  it('rechaza un destino externo o una ficha que no es de la sección', () => {
    expect(rutaInterna('https://evil.test/gasolineras')).toBe('')
    expect(rutaInterna('//evil.test')).toBe('')
    expect(rutaInterna('/deportes/../\\evil')).toBe('')
    expect(destinoMunicipio('deportes', 'https://evil.test', madrid)).toBe('/deportes/')
    expect(destinoMunicipio('pagina', '//evil.test', madrid)).toBe('')
    expect(destinoMunicipio('gasolineras', '/gasolineras/', { ine: '28079', gas: { url: 'https://evil.test/gas' } })).toBe('/gasolineras/')
    expect(destinoMunicipio('itv', '/itv/', { ine: '28079', itv: { url: '/tiempo/madrid/madrid' } })).toBe('/itv/')
  })

  it('la portada y Mi día conservan su formulario y el resto no vuelve al inicio', () => {
    expect(mastheadHtml('inicio')).toContain('action="/"')
    expect(mastheadHtml('inicio')).not.toContain('name="en"')
    expect(mastheadHtml('mi-dia')).toContain('action="/mi-dia"')
    const gas = mastheadHtml('gasolineras', { compact: true })
    expect(gas).toContain('<details class="mh-local">')
    expect(gas).toContain('<summary>Cambiar municipio</summary>')
    expect(gas).toContain('action="/municipio"')
    expect(gas).toContain('name="en" value="gasolineras"')
    expect(gas).toContain('href="#municipio-form"')
    expect(gas).not.toContain('href="/#municipio-form"')
    expect(gas).toContain('class="mh-nav"')
    expect(mastheadHtml(null, { ruta: '/acerca' })).toContain('value="/acerca"')
    expect(mastheadHtml(null, { ruta: 'https://evil.test' })).toContain('value=""')
  })
})
