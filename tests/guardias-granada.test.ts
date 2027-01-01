import { describe, expect, it } from 'vitest'
import { parseTurnosGranada } from '../scripts/lib/guardias-granada.mjs'

// Filas del COF Granada: hoja del 7–8 de noviembre de 2026. En el PDF,
// el segundo domicilio del domingo aparece a continuación del primer teléfono.
const diurna = 'SERVICIO DE URGENCIA DIURNO: DE 9,30 H. A 22,00 H.'
const nocturna = 'SERVICIO DE URGENCIA NOCTURNO: DE 22,00 H. A 9,30 H. DEL DÍA SIGUIENTE'
const finSemana = 'SÁBADO 7 Y DOMINGO 8 DE NOVIEMBRE 2026'
const reyes = 'REYES CATÓLICOS, 5\n(Frente Ayuntamiento) TLF.: 958 262664'
const finde = [diurna, finSemana, reyes, 'SOLO SÁBADO 7 DE NOVIEMBRE 2026', 'GRAN VIA DE COLÓN, 22. TLF 958 222772',
  'SOLO DOMINGO 8 DE MES 2026', 'RIBERA DEL BEIRO, S/N.', '(Frente Mercadona) TLF.: 958 800242 AVDA. AMÉRICA 6 (Rotonda Helicóptero)',
  'TLF.: 958 133313', nocturna, finSemana, reyes].join('\n')
describe('PDF oficial de Granada capital', () => {
  it('aplica el día de cada bloque, conserva números de la misma fila y agrega ambos turnos', () => {
    const sabado = parseTurnosGranada(finde, '2026-11-07')
    const domingo = parseTurnosGranada(finde, '2026-11-08')
    expect(sabado.map(f => f.telefono)).toEqual(['958262664','958222772'])
    expect(domingo).toEqual([
      { direccion: 'REYES CATÓLICOS, 5', telefono: '958262664', horario: '09:30-22:00, 22:00-09:30' },
      { direccion: 'RIBERA DEL BEIRO, S/N', telefono: '958800242', horario: '09:30-22:00' },
      { direccion: 'AVDA. AMÉRICA 6', telefono: '958133313', horario: '09:30-22:00' },
    ])
    expect(parseTurnosGranada(finde, '2026-12-08')).toEqual([])
    expect(parseTurnosGranada(finde, '2025-11-08')).toEqual([])
  })
  it('descarta la hoja mensual para el festivo y conserva la ambigüedad si falta una fecha', () => {
    const semanal = [diurna, 'DE LUNES A VIERNES MES DE NOVIEMBRE 2026', '(LUNES 2 DE NOVIEMBRE EN HOJA APARTE)', reyes, nocturna, reyes].join('\n')
    expect(parseTurnosGranada(semanal, '2026-11-02')).toEqual([])
    expect(parseTurnosGranada(semanal, '2026-11-07')).toEqual([])
    expect(parseTurnosGranada(semanal, '2026-11-06').map(f => f.horario)).toEqual(['09:30-22:00, 22:00-09:30'])
    const festivo = [diurna, 'LUNES 2 NOVIEMBRE 2026', reyes].join('\n')
    expect(parseTurnosGranada(festivo, '2026-11-02')).toHaveLength(1)
    expect(parseTurnosGranada(festivo, '2026-11-06')).toEqual([])
    expect(parseTurnosGranada([diurna, reyes].join('\n'), '2026-11-06')).toEqual([])
    expect(parseTurnosGranada([diurna, 'SOLO DOMINGO 8 DE MES 2026', reyes].join('\n'), '2026-11-08')).toEqual([])
  })
  it('omite una pareja ambigua y un teléfono incompleto sin prestarle el número de la siguiente farmacia', () => {
    const texto = [diurna, finSemana, 'CALLE A, 1', 'CALLE B, 2', 'TLF.: 958 123456', 'CALLE C, 3 TLF.: 958 123', reyes].join('\n')
    expect(parseTurnosGranada(texto, '2026-11-07').map(f => f.telefono)).toEqual(['958262664'])
  })
})

describe('hoja de festivos de Granada', () => {
  // Hoja «MODIFICACIÓN 1/27» del 1 de enero de 2027: el año va tras «DE».
  const hoja = ['MODIFICACIÓN 1/27', diurna, 'VIERNES 1 ENERO DE 2027', reyes, 'RECOGIDAS, 48. TLF.: 958251290',
    '---------------------------------', nocturna, 'OVIDIO, 3 - LOCAL 5.', '(Detrás de Estación de Autobuses) TLF.: 958 887548'].join('\n')

  it('reconoce la fecha escrita como «1 ENERO DE 2027»', () => {
    expect(parseTurnosGranada(hoja, '2027-01-01')).toEqual([
      { direccion: 'REYES CATÓLICOS, 5', telefono: '958262664', horario: '09:30-22:00' },
      { direccion: 'RECOGIDAS, 48', telefono: '958251290', horario: '09:30-22:00' },
      { direccion: 'OVIDIO, 3 - LOCAL 5', telefono: '958887548', horario: '22:00-09:30' }])
  })

  it('no la aplica a otro día, a otro año ni si el día de la semana no cuadra', () => {
    expect(parseTurnosGranada(hoja, '2027-01-02')).toEqual([])
    expect(parseTurnosGranada(hoja, '2026-01-01')).toEqual([])
    expect(parseTurnosGranada(hoja.replace('VIERNES', 'JUEVES'), '2027-01-01')).toEqual([])
  })
})

describe('excepciones de la hoja mensual de Granada', () => {
  const semanal = [
    diurna,
    'DE LUNES A VIERNES MES DE DICIEMBRE 2026',
    '(LUNES 7, MARTES 8 Y VIERNES 25 DE DICIEMBRE EN HOJA APARTE)',
    'CALLE UNO, 1 (EXCEPTO 24 DE DICIEMBRE)',
    '(Junto a la plaza) TLF.: 958 100001',
    'CALLE DOS, 2 TLF.: 958 100002',
    '(EXCEPTO 24 Y 31 DE DICIEMBRE)',
    'CALLE TRES, 3 TLF.: 958 100003',
    nocturna,
    'CALLE TRES, 3 TLF.: 958 100003',
  ].join('\n')

  it('conserva los turnos ordinarios y no publica los festivos de la hoja separada', () => {
    expect(parseTurnosGranada(semanal, '2026-12-03').map(f => f.telefono)).toEqual(['958100001', '958100002', '958100003'])
    for (const dia of ['07', '08', '25']) expect(parseTurnosGranada(semanal, '2026-12-' + dia)).toEqual([])
    expect(parseTurnosGranada(semanal, '2026-12-05')).toEqual([])
    expect(parseTurnosGranada(semanal, '2025-12-03')).toEqual([])
  })

  it('aplica las excepciones sólo a su fila, antes o después del teléfono', () => {
    expect(parseTurnosGranada(semanal, '2026-12-24')).toEqual([
      { direccion: 'CALLE TRES, 3', telefono: '958100003', horario: '09:30-22:00, 22:00-09:30' },
    ])
    expect(parseTurnosGranada(semanal, '2026-12-31').map(f => f.telefono)).toEqual(['958100001', '958100003'])
    const avisoEnLinea = semanal.replace('958 100002\n(EXCEPTO 24 Y 31 DE DICIEMBRE)', '958 100002 (EXCEPTO 24 Y 31 DE DICIEMBRE)')
    expect(parseTurnosGranada(avisoEnLinea, '2026-12-31').map(f => f.telefono)).toEqual(['958100001', '958100003'])
  })

  it('no publica una fila o una hoja con excepciones que no puede interpretar', () => {
    expect(parseTurnosGranada(semanal.replace('EXCEPTO 24 DE DICIEMBRE', 'EXCEPTO ALGUNOS DIAS'), '2026-12-03').map(f => f.telefono)).toEqual(['958100002', '958100003'])
    expect(parseTurnosGranada(semanal.replace('LUNES 7, MARTES 8 Y VIERNES 25', 'VARIOS FESTIVOS'), '2026-12-03')).toEqual([])
  })
})
