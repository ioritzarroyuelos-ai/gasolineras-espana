import { expect, test } from 'vitest'
import { guardiasCapitalSevilla } from '../scripts/lib/guardias-sevilla.mjs'

const p = (x, y, texto) => ({ x, y, texto })
const row = (x, y, texto) => [p(x, y, '»'), p(x + .007, y, texto)]

test('mantiene los turnos separados aunque se desplacen las viñetas y se parta «Sólo»', () => {
  const page = [
    p(.03, .096, 'LUNES A SÁBADO - SEMANA DEL 30 DE NOVIEMBRE DE 2026 AL 6 DE DICIEMBRE DE 2026'),
    p(.51, .096, 'URGENCIA DE DÍA (de 9:30 a 22:00 h.)'),
    p(.82, .097, 'DOMINGO'),
    ...row(.024, .20, 'CALLE DÍA, 1 - T: 954 000 001'),
    ...row(.027, .25, 'CALLE DÍA, 2 - T: 954 000 002'),
    ...row(.263, .20, 'CALLE DÍA, 3 - T: 954 000 003'),
    ...row(.501, .20, 'CALLE DÍA, 4 - T: 954 000 004'),
    ...row(.738, .20, 'CALLE DOMINGO, 5 - T: 954 000 005'),
    p(.26, .819, 'URGENCIA DE NOCHE (de 22:00 a 9:30)'),
    ...row(.162, .86, 'S ólo Miércoles. CALLE NOCHE, 6 - T: 954 000 006'),
    ...row(.167, .88, 'Sólo Domingo. CALLE NOCHE, 7 - T: 954 000 007'),
    ...row(.444, .86, 'CALLE NOCHE, 8 - T: 954 000 008'),
  ]
  const phones = (date, horario) => guardiasCapitalSevilla([page], date)
    .filter(r => r[6] === horario).map(r => r[4])
  expect(phones('2026-12-03', '9:30–22:00')).toEqual(['954000001', '954000002', '954000003', '954000004'])
  expect(phones('2026-12-03', '22:00–9:30')).toEqual(['954000008'])
  expect(phones('2026-12-02', '22:00–9:30')).toEqual(['954000006', '954000008'])
  expect(phones('2026-12-06', '9:30–22:00')).toEqual(['954000005'])
  expect(phones('2026-12-06', '22:00–9:30')).toEqual(['954000007', '954000008'])
  expect(guardiasCapitalSevilla([page], '2026-12-07')).toEqual([])
})
