import { afterEach, describe, expect, it, vi } from 'vitest'
import { paginaSinTurno } from '../src/html/guardia-consulta'
import { avisosVigentes, type GuardiasFile } from '../src/lib/guardias'
import { provinciaBySlug } from '../src/lib/provincias'

const fecha = '2026-12-29', ts = fecha + 'T09:25:49Z'
const copia = (extra: Partial<GuardiasFile>): GuardiasFile => ({ ts, fecha, guardiasVerificadas: true, guardias: [], ...extra })
afterEach(() => { vi.useRealTimers() })

describe('avisos de que la guardia se atiende en otro pueblo', () => {
  const texto = 'La guardia de Ermua se atiende en Eibar. Del 29/12 a las 22:00 al 30/12 a las 09:00. Teléfono 943 206 100.'
  const conHoras = copia({ territorio: 'bizkaia', avisosMunicipales: { ermua: [texto] }, horariosAvisos: { ermua: [{ inicio: fecha + ' 22:00', fin: '2026-12-30 09:00' }] } })
  const antigua = copia({ territorio: 'bizkaia', avisosMunicipales: { ermua: [texto] } })

  it.each([['con horas', conHoras], ['copia anterior', antigua]])('se ven antes de empezar y durante la noche, y se retiran al terminar (%s)', (_, datos) => {
    const ver = (hora: string) => avisosVigentes('bizkaia', 'ermua', datos, new Date(hora))
    expect(ver('2026-12-29T20:59Z')).toEqual([texto])
    expect(ver('2026-12-29T21:00Z')).toEqual([texto])
    expect(ver('2026-12-30T07:59Z')).toEqual([texto])
    expect(ver('2026-12-30T08:00Z')).toEqual([])
  })

  it('al día siguiente no muestra un aviso de la víspera que ya terminó', () => {
    const datos = copia({ territorio: 'tenerife', avisosMunicipales: { fasnia: ['Turno de día'] }, horariosAvisos: { fasnia: [{ inicio: fecha + ' 09:00', fin: fecha + ' 22:00' }] } })
    expect(avisosVigentes('santa-cruz-de-tenerife', 'fasnia', datos, new Date('2026-12-29T10:00Z'))).toHaveLength(1)
    expect(avisosVigentes('santa-cruz-de-tenerife', 'fasnia', datos, new Date('2026-12-29T22:00Z'))).toEqual([])
  })
})

describe('motivo cuando un municipio no tiene turno', () => {
  const pagina = (provincia: string, municipio: string | undefined, datos: GuardiasFile) => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(fecha + 'T12:00Z'))
    return paginaSinTurno('n', 'https://x.test/', provinciaBySlug(provincia)!, municipio, datos)
  }
  const bizkaia = copia({ territorio: 'bizkaia', incidencias: ['OROZKO', 'URDUÑA/ORDUÑA'].map(m => 'El colegio no devuelve resultados para ' + m + ' el 2026-12-29. Consulta la fuente oficial antes de desplazarte.') })
  const caceres = copia({ territorio: 'caceres', incidencias: ['El colegio indica que todavía no dispone de calendario para: BEJAR, HERRERUELA, SANTA CRUZ DE PANIAGUA'] })

  it('no atribuye a un municipio lo que les pasa a otros', () => {
    expect(pagina('bizkaia', 'Derio', bizkaia)).toContain('Hoy no tenemos un turno confirmado en Derio.')
    expect(pagina('caceres', 'Santa Cruz de la Sierra', caceres)).toContain('Hoy no tenemos un turno confirmado en Santa Cruz de la Sierra.')
  })

  it('explica el motivo del municipio afectado', () => {
    expect(pagina('bizkaia', 'Orozko', bizkaia)).toContain('El colegio no devuelve resultados para Orozko.')
    expect(pagina('bizkaia', 'Urduña/Orduña', bizkaia)).toContain('El colegio no devuelve resultados para Urduña/Orduña.')
    expect(pagina('caceres', 'Herreruela', caceres)).toContain('todavía no dispone de calendario para Herreruela.')
    expect(pagina('caceres', undefined, caceres)).toContain('No se han podido comprobar todos los turnos de la provincia de Cáceres.')
  })

  it.each([
    ['santa-cruz-de-tenerife', 'Adeje', 'Consulta el calendario original para los turnos sin verificar en ADEJE Y ARONA, SANTA CRUZ DE TENERIFE.', 'no permite verificar el turno de Adeje.'],
    ['cordoba', 'Victoria, La', 'LA VICTORIA: hay turnos cuya localidad física no se especifica', 'sin decir en qué localidad se atienden.'],
    ['sevilla', 'Brenes', 'El calendario de brenes no ha permitido identificar los turnos de hoy.', 'no permite identificar los turnos de hoy en Brenes.'],
  ])('reconoce los avisos de %s para %s', (provincia, municipio, incidencia, esperado) => {
    expect(pagina(provincia, municipio, copia({ incidencias: [incidencia] }))).toContain(esperado)
  })
})
