import { describe, expect, it } from 'vitest'
import { patronTurnoZamora } from '../scripts/lib/guardias-zamora.mjs'

describe('Zamora: identificador de cada turno del calendario', () => {
  it('encuentra el turno de enero, que el colegio escribe con cero delante', () => {
    // Identificadores reales del 1 de enero de 2027.
    expect(patronTurnoZamora('01', '01', 'fardiurna').exec('edit-01-1-5-1-fardiurna-detallesnombre')?.[1]).toBe('nombre')
    expect(patronTurnoZamora('01', '01', 'farnoc').exec('edit-01-1-5-1-farnoc-detallestelefono')?.[1]).toBe('telefono')
  })

  it('sigue encontrando los meses sin cero y no confunde meses ni días', () => {
    expect(patronTurnoZamora('12', '31', 'fardiurna').test('edit-12-5-4-31-fardiurna-detallesdireccion')).toBe(true)
    expect(patronTurnoZamora('01', '01', 'fardiurna').test('edit-1-1-5-1-fardiurna-detallesnombre')).toBe(true)
    expect(patronTurnoZamora('01', '01', 'fardiurna').test('edit-11-1-5-1-fardiurna-detallesnombre')).toBe(false)
    expect(patronTurnoZamora('01', '01', 'fardiurna').test('edit-010-1-5-1-fardiurna-detallesnombre')).toBe(false)
    expect(patronTurnoZamora('01', '01', 'fardiurna').test('edit-01-1-5-11-fardiurna-detallesnombre')).toBe(false)
    expect(patronTurnoZamora('12', '31', 'fardiurna').test('edit-012-5-4-31-fardiurna-detallesdireccion')).toBe(false)
    expect(patronTurnoZamora('09', '05', 'farnoc').test('edit-09-1-6-5-farnoc-detallesnombre')).toBe(true)
    expect(patronTurnoZamora('01', '01', 'fardiurna').test('edit-01-1-5-1-farnoc-detallesnombre')).toBe(false)
  })
})
