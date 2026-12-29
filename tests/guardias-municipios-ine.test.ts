import catalogoMeteorologico from '../public/data/tiempo/municipios.json?raw'
import { describe, it, expect, vi } from 'vitest'
import app from '../src/index'
import { municipiosFarmacia, slugsFarmacia } from '../src/lib/guardias-municipios-ine'
import { PROVINCIAS } from '../src/lib/provincias'
import type { LocalidadIndex } from '../src/lib/localidades'

const base: LocalidadIndex[] = JSON.parse(catalogoMeteorologico).municipios
const catalogo = municipiosFarmacia(base)
const nuevas = catalogo.filter(m => !base.some(v => v.ine === m.ine))
const as = { fetch: async (req: Request) => {
  const ruta = new URL(req.url).pathname
  if (ruta === '/data/localidades-index.json') return Response.json(base)
  const provincia = ruta.match(/^\/data\/localidades\/(\d\d)\.json$/)?.[1]
  if (provincia) return Response.json(base.filter(m => m.ine.startsWith(provincia)))
  const territorio = ruta.match(/guardias-([a-z]+)\.json$/)?.[1]
  return territorio ? Response.json({ territorio, ts: new Date().toISOString(), guardias: [] }) : new Response(null, { status: 404 })
} }
const get = (ruta: string) => app.request(ruta, {}, { ASSETS: as } as never)

describe('catálogo INE de Farmacias', () => {
  it('reconoce solo las equivalencias comprobadas dentro de cada provincia', () => {
    const nombres = {
      '02029': 'chinchilla', '03081': 'jalon-xalo', '10051': 'casares-de-hurdes', '10082': 'garrovillas',
      '12128': 'villafames', '15070': 'as-pontes', '25243': 'vielha', '30021': 'fuente-alamo',
      '37256': 'povedas-de-las-cintas', '45040': 'casar-de-escalona', '48022': 'karrantza',
      '48080': 'trapagaran', '50219': 'puebla-de-afinden-la',
    }
    for (const [ine, nombre] of Object.entries(nombres)) {
      const mismos = catalogo.filter(m => m.ine.startsWith(ine.slice(0, 2)) && slugsFarmacia(m).includes(nombre))
      expect(mismos.map(m => m.ine)).toEqual([ine])
    }
    expect(slugsFarmacia(catalogo.find(m => m.ine === '45168')!)).toEqual(expect.arrayContaining([
      'toledo', 'toledo-casco-historico-y-sta-barbara', 'toledo-palomarejos', 'toledo-sta-m-benquerencia',
    ]))
  })

  it('contiene 8.132 municipios distintos, incorpora doce y respeta las dos bajas por fusión', () => {
    expect(catalogo).toHaveLength(8132)
    expect(new Set(catalogo.map(m => m.ine)).size).toBe(8132)
    expect(nuevas).toHaveLength(12)
    expect(catalogo.some(m => m.ine === '36011' || m.ine === '36012')).toBe(false)
    expect(municipiosFarmacia(catalogo)).toEqual(catalogo)
  })

  it('encuentra las doce altas y muestra su ficha con el aviso de turno pendiente', async () => {
    for (const m of nuevas) {
      const prov = PROVINCIAS.find(p => p.id === m.ine.slice(0, 2))!
      const ruta = '/farmacias/' + prov.slug + '/' + slugsFarmacia(m)[0]
      expect((await get('/farmacias/buscar?q=' + encodeURIComponent(m.nombre))).headers.get('location')).toBe(ruta)
      const ficha = await get(ruta)
      expect(ficha.status).toBe(200)
      expect(await ficha.text()).toContain('Hoy no tenemos un turno confirmado en ' + m.nombre)
    }
  })

  it('remite a la zona de Álava Norte en Otxandio sin inventar turnos locales', async () => {
    const ficha = await get('/farmacias/bizkaia/otxandio')
    expect(ficha.status).toBe(200)
    const html = await ficha.text()
    expect(html).toContain('Hoy no tenemos un turno confirmado en Otxandio')
    expect(html).toContain('Otxandio comparte turnos con la zona de Álava Norte')
    expect(html).toContain('href="https://cofalava.org/farmacias-de-guardia/"')
    expect(await (await get('/farmacias/bizkaia/ubide')).text()).not.toContain('comparte turnos con la zona de Álava Norte')
  })

  it('conserva nombres anteriores y remite los municipios fusionados cuando faltan datos propios', async () => {
    expect((await get('/farmacias/buscar?q=Palamós')).headers.get('location')).toBe('/farmacias/girona/palamos-i-sant-joan')
    expect((await get('/farmacias/girona/palamos')).status).toBe(200)
    expect((await get('/farmacias/pontevedra/cerdedo?turno=ahora')).headers.get('location')).toBe('/farmacias/pontevedra/cerdedo-cotobade?turno=ahora')
    expect((await get('/farmacias/buscar?q=Cotobade')).headers.get('location')).toBe('/farmacias/pontevedra/cerdedo-cotobade')
  })

  it('remite del nombre INE al turno que el colegio publica con una abreviatura de ese municipio', async () => {
    vi.resetModules()
    const aplicacion = (await import('../src/index')).default
    const ASSETS = { fetch: async (req: Request) => {
      if (!req.url.endsWith('guardias-sevilla.json')) return as.fetch(req)
      return Response.json({ territorio: 'sevilla', ts: new Date().toISOString(), fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()),
        guardiasVerificadas: true, guardias: [[0,0,'28 de Febrero','San Juan Aznalfarache','954761233','','Día (de 9:30 a 22:00)','']] })
    } }
    const req = (ruta: string) => aplicacion.request(ruta, {}, { ASSETS } as never)
    const respuesta = await req('/farmacias/sevilla/san-juan-de-aznalfarache?turno=ahora')
    expect(respuesta.headers.get('location')).toBe('/farmacias/sevilla/san-juan-aznalfarache?turno=ahora')
    expect(await (await req('/farmacias/sevilla/san-juan-aznalfarache')).text()).toContain('28 de Febrero')
    expect((await req('/farmacias/huelva/san-juan-aznalfarache')).status).toBe(404)
  })
})
