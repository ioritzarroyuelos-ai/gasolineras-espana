import { describe, expect, it } from 'vitest'
import { conservaCompeticionDeportiva, validarCompeticionDeportiva, type CompeticionDeportiva } from '../scripts/lib/deportes.mjs'

// 1 de enero de 2027: el robot pide la temporada 2027 y la fuente todavía no la publica.
const antes = '2026-12-31T22:19:05.262Z', ahora = Date.parse('2027-01-01T00:24:00.000Z'), sello = new Date(ahora).toISOString()
const tabla = { id: 'pilotos', nombre: 'Pilotos', columnas: [{ clave: 'puntos', nombre: 'Puntos' }],
  filas: [{ posicion: 1, nombre: 'Piloto A', valores: { puntos: 400 } }, { posicion: 2, nombre: 'Piloto B', valores: { puntos: 390 } }] }
function publicada(): CompeticionDeportiva { return {
  id: 'formula-1', deporte: 'motor', nombre: 'Fórmula 1', temporada: '2026', categoria: 'Monoplazas', zona: 'Internacional', genero: 'mixto',
  fuente: { nombre: 'Fórmula 1', url: 'https://www.formula1.com/en/racing/2026' }, comprobadoEn: antes,
  agenda: { estado: 'actualizado', consultado: antes, verificadoEn: antes, fuenteUrl: 'https://www.formula1.com/en/racing/2026', eventos: [{
    id: 'f1-2026-abu-dhabi', nombre: 'Gran Premio de Abu Dabi', fecha: '2026-12-06', inicio: null, estado: 'finalizado', lugar: 'Yas Marina', jornada: 'Ronda 24' }] },
  clasificacion: { estado: 'actualizado', consultado: antes, verificadoEn: antes, fuenteUrl: 'https://www.formula1.com/en/results/2026/drivers',
    tablas: [{ ...tabla, fuenteUrl: 'https://www.formula1.com/en/results/2026/drivers', verificadoEn: antes }] },
} as CompeticionDeportiva }
function sinTemporadaNueva(): CompeticionDeportiva { return {
  ...publicada(), temporada: '2027', comprobadoEn: sello, fuente: { nombre: 'Fórmula 1', url: 'https://www.formula1.com/en/racing/2027' },
  agenda: { estado: 'no_disponible', consultado: sello, fuenteUrl: 'https://www.formula1.com/en/racing/2027', aviso: 'No se ha podido comprobar este bloque en la fuente oficial.', eventos: [] },
  clasificacion: { estado: 'no_disponible', consultado: sello, fuenteUrl: 'https://www.formula1.com/en/results/2027/drivers', aviso: 'No se ha podido comprobar este bloque en la fuente oficial.', tablas: [] },
} as CompeticionDeportiva }

describe('deportes: cambio de temporada', () => {
  it('los ejemplos son competiciones válidas', () => {
    expect(() => validarCompeticionDeportiva(publicada(), ahora)).not.toThrow()
    expect(() => validarCompeticionDeportiva(sinTemporadaNueva(), ahora)).not.toThrow()
  })

  it('si la fuente aún no publica la temporada nueva, la competición no desaparece: se conserva la última comprobada', () => {
    const anterior = publicada(), guardada = conservaCompeticionDeportiva(sinTemporadaNueva(), anterior)
    expect(guardada.temporada).toBe('2026')
    expect(guardada.fuente).toEqual(anterior.fuente)
    expect(guardada.comprobadoEn).toBe(sello)
    for (const k of ['agenda', 'clasificacion'] as const) {
      expect(guardada[k]).toMatchObject({ estado: 'conservado', consultado: sello, verificadoEn: antes, fuenteUrl: anterior[k].fuenteUrl })
      expect(guardada[k].aviso).toBe('No hemos podido comprobar la temporada 2027. Mostramos la última copia comprobada de la temporada 2026, con su fecha original.')
    }
    expect(guardada.agenda.eventos).toEqual(anterior.agenda.eventos)
    expect(guardada.clasificacion.tablas).toEqual(anterior.clasificacion.tablas)
    // Sigue siendo publicable: conserva al menos un apartado con fecha real de comprobación.
    expect(() => validarCompeticionDeportiva(guardada, ahora)).not.toThrow()
  })

  it('mantiene el aviso propio de la copia y nunca supera el límite del aviso', () => {
    const anterior = publicada()
    anterior.clasificacion.aviso = 'Puntos del PDF oficial de cada carrera.'
    expect(conservaCompeticionDeportiva(sinTemporadaNueva(), anterior).clasificacion.aviso)
      .toBe('No hemos podido comprobar la temporada 2027. Mostramos la última copia comprobada de la temporada 2026, con su fecha original. Puntos del PDF oficial de cada carrera.')
    const larga = sinTemporadaNueva()
    larga.temporada = 'T'.repeat(405)
    const guardada = conservaCompeticionDeportiva(larga, anterior)
    expect(guardada.clasificacion.aviso).toBe('No hemos podido comprobar la temporada nueva. Mostramos la última copia comprobada, con su fecha original. Puntos del PDF oficial de cada carrera.')
    expect(() => validarCompeticionDeportiva(guardada, ahora)).not.toThrow()
  })

  it('pasada tras pasada conserva la fecha original y una sola clasificación nueva sustituye la temporada anterior', () => {
    const primera = conservaCompeticionDeportiva(sinTemporadaNueva(), publicada())
    const segunda = conservaCompeticionDeportiva(sinTemporadaNueva(), primera)
    expect(segunda.temporada).toBe('2026')
    expect(segunda.agenda.verificadoEn).toBe(antes)
    expect(segunda.clasificacion.verificadoEn).toBe(antes)
    expect(segunda.clasificacion.aviso).toBe(primera.clasificacion.aviso)
    const nueva = sinTemporadaNueva()
    nueva.clasificacion = { estado: 'actualizado', consultado: sello, verificadoEn: sello, fuenteUrl: 'https://www.formula1.com/en/results/2027/drivers', tablas: [] }
    expect(conservaCompeticionDeportiva(nueva, segunda)).toBe(nueva)
  })

  it('un apartado que nunca se comprobó sigue como no disponible, sin fecha inventada', () => {
    const anterior = publicada()
    anterior.clasificacion = { estado: 'no_disponible', consultado: antes, fuenteUrl: 'https://www.formula1.com/en/results/2026/drivers', aviso: 'Esta fuente publica el calendario, sin clasificación.', tablas: [] }
    const guardada = conservaCompeticionDeportiva(sinTemporadaNueva(), anterior)
    expect(guardada.agenda.estado).toBe('conservado')
    expect(guardada.clasificacion).toEqual({ ...anterior.clasificacion, consultado: sello })
    expect(() => validarCompeticionDeportiva(guardada, ahora)).not.toThrow()
  })

  it('en cuanto hay algo comprobado de la temporada nueva, no se mezcla con la anterior', () => {
    const nueva = sinTemporadaNueva()
    nueva.agenda = { estado: 'actualizado', consultado: sello, verificadoEn: sello, fuenteUrl: 'https://www.formula1.com/en/racing/2027', eventos: [] }
    const guardada = conservaCompeticionDeportiva(nueva, publicada())
    expect(guardada).toBe(nueva)
    expect(guardada.clasificacion.tablas).toEqual([])
  })

  it('sin copia anterior comprobada no hay nada que conservar', () => {
    const anterior = publicada(), nueva = sinTemporadaNueva()
    anterior.agenda = { estado: 'no_disponible', consultado: antes, fuenteUrl: anterior.agenda.fuenteUrl, eventos: [] }
    anterior.clasificacion = { estado: 'no_disponible', consultado: antes, fuenteUrl: anterior.clasificacion.fuenteUrl, tablas: [] }
    expect(conservaCompeticionDeportiva(nueva, anterior)).toBe(nueva)
  })
})
