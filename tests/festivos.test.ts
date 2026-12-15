import { describe, expect, it } from 'vitest'
import {
  FESTIVOS_ANIOS, TERRITORIOS, festivosTerritorio, proximoFestivo,
  territorioDeMunicipio,
} from '../src/lib/festivos'
import { buildFestivosPage } from '../src/html/festivos'

// Datos transcritos del anexo del BOE: 2026 (BOE-A-2025-21667) y 2027
// (BOE-A-2026-21254), reverificados el 2026-12-15.
describe('festivos y calendario laboral (BOE)', () => {
  it('cada territorio tiene 12 fiestas por año (Canarias 11 + insular)', () => {
    for (const anio of FESTIVOS_ANIOS) {
      for (const t of TERRITORIOS) {
        const lista = festivosTerritorio(t.id, anio)
        expect(lista.length, `${t.id} ${anio}`).toBe(t.id === 'canarias' ? 11 : 12)
        expect(new Set(lista.map(f => f.fecha)).size).toBe(lista.length)
        for (const f of lista) expect(f.fecha.startsWith(String(anio))).toBe(true)
      }
    }
  })

  it('resuelve el territorio desde el código INE del municipio', () => {
    expect(territorioDeMunicipio('28079')?.id).toBe('madrid')
    expect(territorioDeMunicipio('48020')?.id).toBe('pais-vasco')
    expect(territorioDeMunicipio('35016')?.id).toBe('canarias')
    expect(territorioDeMunicipio('51001')?.id).toBe('ceuta')
    expect(territorioDeMunicipio('99999')).toBeUndefined()
    expect(territorioDeMunicipio('abc')).toBeUndefined()
  })

  it('próximo festivo a 15 de diciembre de 2026 según la comunidad', () => {
    // En Madrid y en toda España queda Navidad; en Cataluña, San Esteban.
    expect(proximoFestivo('28079', '2026-12-15')).toMatchObject({
      fecha: '2026-12-25', nombre: 'Natividad del Señor', dias: 10,
    })
    expect(proximoFestivo(undefined, '2026-12-15')).toMatchObject({
      fecha: '2026-12-25', dias: 10,
    })
    expect(proximoFestivo('08019', '2026-12-26')).toMatchObject({
      fecha: '2026-12-26', nombre: 'San Esteban', dias: 0,
    })
    // Cambio de año: tras Navidad manda el calendario de 2027 ya publicado.
    expect(proximoFestivo('28079', '2026-12-26')).toMatchObject({
      fecha: '2027-01-01', nombre: 'Año Nuevo', dias: 6,
    })
  })

  it('no extrapola años sin publicar en el BOE', () => {
    expect(proximoFestivo('28079', '2027-12-26')).toBeUndefined()
    expect(festivosTerritorio('madrid', 2028)).toEqual([])
  })

  it('la ficha muestra fuente, años y el hueco de las fiestas locales', () => {
    const html = buildFestivosPage({
      nonce: 'n', canonical: 'https://webapp-3ft.pages.dev/festivos/?municipio=28079',
      hoy: '2026-12-15',
      municipio: { ine: '28079', nombre: 'Madrid', provinciaNombre: 'Madrid' },
      territorio: territorioDeMunicipio('28079'),
    })
    expect(html).toContain('Próximo festivo en Madrid')
    expect(html).toContain('Natividad del Señor')
    expect(html).toContain('BOE-A-2025-21667')
    expect(html).toContain('BOE-A-2026-21254')
    expect(html).toContain('dos fiestas locales')
    expect(html).toContain('Todavía no están aquí')
    // Sin municipio no se promete el calendario de ninguna comunidad.
    const generica = buildFestivosPage({
      nonce: 'n', canonical: 'https://webapp-3ft.pages.dev/festivos/', hoy: '2026-12-15',
    })
    expect(generica).toContain('en toda España')
    expect(generica).toContain('puede haber otro antes')
  })
})
