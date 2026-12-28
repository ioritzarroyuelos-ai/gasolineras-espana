import { afterEach, describe, expect, it, vi } from 'vitest'
import { evaluateServices, type ServiceManifest } from '../src/lib/service-status'

const archivos = vi.hoisted(() => new Map<string, string>())
vi.mock('node:fs', () => ({
  readFileSync: (path: string) => {
    const key = path.replaceAll('\\', '/').split('/public/data/')[1]
    if (!archivos.has(key)) throw Error('No existe la muestra')
    return archivos.get(key)
  },
  writeFileSync: (path: string, contenido: string) => archivos.set(path.replaceAll('\\', '/').split('/public/data/')[1], contenido),
}))

afterEach(() => { archivos.clear(); vi.unstubAllEnvs(); vi.useRealTimers() })

async function generaServicio(id: string) {
  vi.resetModules()
  vi.stubEnv('GITHUB_SHA', 'a'.repeat(40))
  // @ts-expect-error Generador Node, sin API TypeScript pública.
  await import('../scripts/gen-service-manifest.mjs')
  const manifest = JSON.parse(archivos.get('service-manifest.json')!) as ServiceManifest
  return manifest.services.find(s => s.id === id)!.items
}

async function genera(estado: string, avisos?: unknown[]) {
  archivos.set('politica/index.json', JSON.stringify({ generado: '2026-11-10T17:00:00Z', elecciones: [{ id: 'generales', estado, ultimaComprobacionOk: '2026-11-10T16:00:00Z' }] }))
  archivos.set('politica/generales.json', JSON.stringify({ avisosFuentes: avisos }))
  return (await generaServicio('politica')).find(i => i.name === 'Elecciones generales de España')
}

describe('estado publicado de los precios', () => {
  it('mantiene los huecos nacionales y provinciales del último mes hasta recuperar ambas capturas', async () => {
    const puntos = Array.from({ length: 28 }, (_, n) => ['2026-12-' + String(n + 1).padStart(2, '0'), 150])
    const nacional = (dia: string) => archivos.set('history/national.json', JSON.stringify({
      from: '2026-12-01', to: '2026-12-28', days: 28, generated_at: '2026-12-28T13:34:58Z',
      series: { '95': puntos.filter(([d]) => d !== dia), diesel: puntos },
    }))
    const provincia = (dia: string) => archivos.set('history/median/52.json', JSON.stringify({
      median: { diesel: puntos.filter(([d]) => d !== dia) },
    }))
    const aviso = async () => (await generaServicio('gasolineras')).find(i => i.name === 'Histórico de precios')?.issue
    nacional('2026-12-10')
    provincia('2026-12-11')
    expect(await aviso()).toBe('Sin captura comprobada: 2026-12-10, 2026-12-11')
    nacional('')
    expect(await aviso()).toBe('Sin captura comprobada: 2026-12-11')
    provincia('2026-12-28')
    expect(await aviso()).toBe('Sin captura comprobada: 2026-12-28')
    provincia('')
    expect(await aviso()).toBeUndefined()
  })
  it('la descarga de hoy no rejuvenece los precios de ayer', async () => {
    archivos.set('snapshot-meta.json', JSON.stringify({ ministryDate: '27/12/2026 9:34:38', fetchedAt: '2026-12-28T10:14:00Z', stationCount: 11520 }))
    expect((await generaServicio('gasolineras'))[0].updatedAt).toBe('2026-12-27T08:34:38.000Z')
  })
})

describe('estado publicado de Deportes', () => {
  it('distingue las tres categorías de Alicante y mantiene los fallos sin fecha de verificación', async () => {
    const consultado = '2026-12-28T08:00:00Z', verificadoEn = '2026-12-27T07:00:00Z'
    const categorias = ['LLVAL Alevín Masculino Primera', 'LLVAL Junior Masculino Primera', 'LLVAL Senior Masculino Segunda']
    const avisos = ['No se ha podido volver a comprobar esta competición.', 'Clasificación de Álava incoherente', 'El servicio de clasificación de RFEF no ha entregado una tabla verificable.']
    const competiciones = categorias.map((categoria, i) => ({
      nombre: 'Alicante Conf Este', grupo: 'Gr U', categoria, zona: 'Comunitat Valenciana',
      agenda: { estado: 'conservado', consultado, verificadoEn, total: 4 },
      clasificacion: { estado: 'no_disponible', consultado, aviso: avisos[i], total: 0 },
    }))
    archivos.set('deportes/index.json', JSON.stringify({ competiciones }))
    const items = await generaServicio('deportes')
    expect(new Set(items.map(i => i.name)).size).toBe(6)
    categorias.forEach((categoria, n) => {
      const grupo = items.filter(i => i.name.includes(categoria) && i.name.includes('Gr U'))
      expect(grupo[0]).toMatchObject({ updatedAt: verificadoEn, count: 4 })
      expect(grupo[1]).toMatchObject({ updatedAt: null, count: 0, issue: avisos[n] })
    })
  })
  it('una eliminatoria sin tabla no oculta un fallo de calendario ni cuenta como fallo de clasificación', async () => {
    const fallo = 'No hemos podido comprobar el calendario.'
    const competiciones = ['La fuente muestra un cuadro de eliminatorias.', 'La federación no publica una clasificación para este grupo.', undefined].map((aviso, n) => ({
      nombre: 'Copa ' + n, agenda: { estado: 'no_disponible', aviso: fallo, total: 0 },
      clasificacion: { estado: 'no_disponible', aviso, total: 0 },
    }))
    archivos.set('deportes/index.json', JSON.stringify({ competiciones }))
    const items = await generaServicio('deportes')
    expect(items).toHaveLength(3)
    expect(items.every(i => i.name.includes('calendario') && i.issue === fallo && i.count === 0)).toBe(true)
  })
})

describe('estado publicado de las fuentes de política', () => {
  it('una fuente adicional pendiente se ve aunque la principal esté comprobada hoy', async () => {
    const item = await genera('ok', ['El seguimiento de SW no se ha podido verificar.', null, ''])
    expect(item).toEqual({ name: 'Elecciones generales de España', updatedAt: '2026-11-10T16:00:00Z', count: 1, issue: 'El seguimiento de SW no se ha podido verificar.' })
  })
  it('no inventa incidencias cuando todas las fuentes funcionan', async () => {
    expect(await genera('ok')).not.toHaveProperty('issue')
  })
  it('mantiene visible un fallo completo de la fuente aunque su última copia aún sea reciente', async () => {
    expect(await genera('desactualizado')).toMatchObject({ updatedAt: '2026-11-10T16:00:00Z', issue: 'Fuente pendiente de actualizar' })
  })
})

async function generaItv(operadores?: unknown) {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-21T09:00:00Z'))
  vi.resetModules(); vi.stubEnv('GITHUB_SHA', 'a'.repeat(40))
  archivos.set('itv.json', JSON.stringify({ generatedAt: '2026-11-21T08:30:00Z', total: 571,
    fuentesEstado: [{ nombre: 'DGT', ultimoExito: '2026-11-21T08:30:00Z', total: 518, estado: 'actualizada' }] }))
  archivos.set('itv-tarifas-estado.json', JSON.stringify({ fuentes: [{ id: 'asturias', checkedAt: '2026-11-21T08:30:00Z', estado: 'verificada' }] }))
  if (operadores !== undefined) archivos.set('itv-fuentes/operadores.json', JSON.stringify(operadores))
  // @ts-expect-error Generador Node, sin API TypeScript pública.
  await import('../scripts/gen-service-manifest.mjs')
  const manifest = JSON.parse(archivos.get('service-manifest.json')!) as ServiceManifest
  return { items: manifest.services.find(s => s.id === 'itv')!.items,
    estado: evaluateServices(manifest).services.find(s => s.id === 'itv')! }
}

describe('estado independiente de los canales de cita ITV', () => {
  const anterior = '2026-11-20T21:11:16.955Z', consulta = '2026-11-21T08:34:00Z'
  it('señala la cita conservada aunque directorio y tarifas estén correctos hoy', async () => {
    const { items, estado } = await generaItv({ itvasa: { nombre: 'ITVASA', estado: 'conservada',
      ultimoExito: anterior, consultado: consulta, error: 'UND_ERR_CONNECT_TIMEOUT' } })
    expect(items.find(i => i.name === 'Citas · ITVASA')).toMatchObject({ updatedAt: anterior, count: 1,
      issue: 'No se ha podido comprobar el canal oficial de citas. Se conserva su última comprobación válida.' })
    expect(estado.ok).toBe(false)
    expect(estado.issues.map(i => i.name)).toEqual(['Citas · ITVASA'])
    expect(JSON.stringify(items)).not.toContain('UND_ERR_CONNECT_TIMEOUT')
  })
  it.each(['conservada', 'error'])('un canal %s sin éxito anterior no toma la fecha de su intento', async estadoOperador => {
    const { items, estado } = await generaItv({ itvasa: { nombre: 'ITVASA', estado: estadoOperador, consultado: consulta } })
    expect(items.find(i => i.name === 'Citas · ITVASA')).toMatchObject({ updatedAt: null, count: 0 })
    expect(estado.ok).toBe(false)
  })
  it('admite una comprobación exitosa independiente del día del directorio', async () => {
    const { items, estado } = await generaItv({ itvasa: { nombre: 'ITVASA', estado: 'actualizada', ultimoExito: anterior, consultado: anterior } })
    expect(items.find(i => i.name === 'Citas · ITVASA')).toEqual({ name: 'Citas · ITVASA', updatedAt: anterior, count: 1 })
    expect(estado.ok).toBe(true)
  })
  it.each([undefined, {}, []])('la ausencia de comprobaciones no deja el servicio en verde', async operadores => {
    const { estado } = await generaItv(operadores)
    expect(estado.ok).toBe(false)
    expect(estado.issues.map(i => i.name)).toContain('Comprobación de los canales de citas')
  })
  it('rechaza una fecha de éxito posterior al intento sin rejuvenecerla', async () => {
    const { estado } = await generaItv({ itvasa: { nombre: 'ITVASA', estado: 'actualizada', ultimoExito: consulta, consultado: anterior } })
    expect(estado.ok).toBe(false)
    expect(estado.issues[0]).toMatchObject({ name: 'Citas · ITVASA', updatedAt: consulta,
      problem: 'No se ha podido confirmar una comprobación de citas con fechas válidas.' })
  })
})
