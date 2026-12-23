import { describe, expect, it } from 'vitest'
import { solDia, duracionLuz } from '../scripts/lib/sol.mjs'
import { buildTiempoMunicipioPage } from '../src/html/tiempo'
import { buildLandingPage } from '../src/html/landing'
import type { MunicipioLista } from '../scripts/lib/tiempo.mjs'
import type { Localidad } from '../src/lib/localidades'

// Amanecer/atardecer: cálculo local contrastado con las tablas oficiales del
// IGN del solsticio de invierno (21-12-2026). Tolerancia ±1 minuto: es la
// precisión que la interfaz etiqueta como aproximada.
function minutos(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
function cerca(actual: string, oficial: string) {
  expect(Math.abs(minutos(actual) - minutos(oficial))).toBeLessThanOrEqual(1)
}

describe('solDia contra las tablas del IGN (21-12-2026)', () => {
  it.each([
    ['Madrid', 40.4168, -3.7038, 'Europe/Madrid', '08:34', '17:51'],
    ['Barcelona', 41.3874, 2.1686, 'Europe/Madrid', '08:14', '17:25'],
    ['A Coruña', 43.3623, -8.396, 'Europe/Madrid', '09:03', '18:00'],
    ['Palma', 39.5696, 2.6502, 'Europe/Madrid', '08:06', '17:29'],
    ['Bilbao', 43.263, -2.935, 'Europe/Madrid', '08:41', '17:39'],
    ['Las Palmas de Gran Canaria', 28.1235, -15.4363, 'Atlantic/Canary', '07:49', '18:11'],
  ])('%s', (_nombre, lat, lng, zona, amanecer, atardecer) => {
    const sol = solDia('2026-12-21', lat as number, lng as number, zona as string)
    expect(sol).not.toBeNull()
    cerca(sol!.amanecer, amanecer as string)
    cerca(sol!.atardecer, atardecer as string)
    expect(sol!.duracionMin).toBe(minutos(sol!.atardecer) - minutos(sol!.amanecer))
  })

  it('en verano rige el horario de verano de cada zona', () => {
    // Madrid, solsticio de verano: sale hacia las 06:44 y se pone hacia las 21:48.
    const sol = solDia('2026-06-21', 40.4168, -3.7038, 'Europe/Madrid')!
    cerca(sol.amanecer, '06:44')
    cerca(sol.atardecer, '21:48')
    expect(sol.duracionMin).toBeGreaterThan(15 * 60)
  })

  it('rechaza fecha o coordenadas inválidas sin inventar horas', () => {
    expect(solDia('21-12-2026', 40.4, -3.7)).toBeNull()
    expect(solDia('2026-12-21', Number.NaN, -3.7)).toBeNull()
    expect(solDia('2026-12-21', 40.4, 999)).toBeNull()
  })

  it('formatea la duración de luz', () => {
    expect(duracionLuz(557)).toBe('9 h 17 min')
    expect(duracionLuz(0)).toBe('')
  })
})

const MADRID: MunicipioLista = {
  ine: '28079', nombre: 'Madrid', provinciaId: '28', provinciaSlug: 'madrid',
  provinciaNombre: 'Madrid', slug: 'madrid', lat: 40.4168, lng: -3.7038, pob: 3300000, imp: true,
}

describe('sol en la ficha de Tiempo y en la tarjeta de Hoy', () => {
  it('la ficha muestra amanecer, atardecer y horas de luz con sus límites', () => {
    const html = buildTiempoMunicipioPage('nonce', {
      municipio: MADRID, pred: null, horas: null,
      avisos: { estado: 'no_disponible', zona: null, consultado: '2026-12-21T11:00:00Z', hasta: null, url: 'https://www.aemet.es/es/eltiempo/prediccion/avisos', avisos: [] },
      canonical: 'https://webapp-3ft.pages.dev/tiempo/madrid/madrid',
      ahora: new Date('2026-12-21T11:00:00Z'),
    })
    expect(html).toContain('Sol hoy en Madrid')
    expect(html).toContain('Amanece')
    expect(html).toContain('08:34')
    expect(html).toContain('17:51')
    expect(html).toContain('9 h 17 min')
    expect(html).toContain('aproximada al minuto')
    expect(html).toContain('sin relieve ni edificios')
  })

  it('la tarjeta de Tiempo pinta el sol solo con coordenadas del municipio', () => {
    const base: Localidad = {
      ine: '28079', nombre: 'Madrid', provinciaNombre: 'Madrid',
      gas: { url: '/gasolineras/madrid/madrid', count: 0 },
      farmacias: { url: '/farmacias/madrid/madrid', count: 0, zona: 'Europe/Madrid' },
      itv: { url: '/itv/madrid/madrid', count: 0 },
      tiempo: { url: '/tiempo/madrid/madrid' },
    }
    const sin = buildLandingPage('n', 'https://webapp-3ft.pages.dev/?municipio=28079', { localidad: base })
    expect(sin).not.toContain('Sol hoy en Madrid')
    const con = buildLandingPage('n', 'https://webapp-3ft.pages.dev/?municipio=28079',
      { localidad: { ...base, lat: 40.4168, lng: -3.7038 } })
    expect(con).toMatch(/Sol hoy en Madrid: amanece a las \d{2}:\d{2} y atardece a las \d{2}:\d{2} \(hora local, aproximado\)/)
  })
})
