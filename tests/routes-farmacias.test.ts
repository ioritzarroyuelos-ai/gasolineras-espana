// @ts-expect-error El proyecto no declara los tipos de Node; la prueba lee el catálogo real.
import { readFileSync } from 'node:fs'
// @ts-expect-error Igual que la línea anterior.
import { resolve } from 'node:path'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { Hono } from 'hono'
import servidor from '../src/index'
import { snapshotCache } from '../src/lib/runtime'

// Las rutas distinguen un municipio real sin turno de un nombre inexistente
// y de una caída temporal de los datos.

type AnyApp = Hono<{ Bindings: Record<string, unknown> }>
function assets404() {
  return { fetch: async () => new Response(null, { status: 404 }) }
}

const app = servidor as unknown as AnyApp
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })
beforeEach(() => {
  // Cada caso lee sus propios ficheros sin volver a cargar todo el servidor.
  vi.spyOn(snapshotCache, 'get').mockReturnValue(undefined)
})

describe('rutas /farmacias/* tras extraer a src/routes/farmacias.ts (B1)', () => {
  it('/farmacias (sin barra) redirige 301 a /farmacias/', async () => {
    const res = await app.request('/farmacias', {}, { ASSETS: assets404() })
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/farmacias/')
  })

  it('/farmacias/ responde 200 HTML (buscador)', async () => {
    const res = await app.request('/farmacias/', {}, { ASSETS: assets404() })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type') || '').toContain('text/html')
  })

  it('/farmacias/guardia responde 200 HTML (indice de provincias, sin snapshot)', async () => {
    const res = await app.request('/farmacias/guardia', {}, { ASSETS: assets404() })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type') || '').toContain('text/html')
  })

  it('el buscador puede reintentar si no estuvo disponible ninguna fuente', async () => {
    const res = await app.request('/api/guardias/municipios', {}, { ASSETS: assets404() })
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual([])
  })

  it('el índice carga en paralelo con límite, comparte CLM y tolera una fuente caída', async () => {
    let activas = 0, maximas = 0
    const llamadas: string[] = []
    const ASSETS = { fetch: async (req: Request) => {
      const file = new URL(req.url).pathname.split('/').pop()!
      llamadas.push(file)
      maximas = Math.max(maximas, ++activas)
      try {
        await new Promise(resolve => setTimeout(resolve, 5))
        if (file === 'guardias-asturias.json') throw new Error('fuente no disponible')
        const territorio = file === 'guardias-clm.json' ? 'clm' : 'madrid'
        const guardias = file === 'guardias-clm.json'
          ? [[0, 0, 'Calle 1', 'Toledo', '', '', '', '', '45'], [0, 0, 'Calle 2', 'Cuenca', '', '', '', '', '16']]
          : file === 'guardias-madrid.json' ? [[0, 0, 'Calle 3', 'Madrid', '', '', '', '']] : null
        return guardias ? Response.json({ territorio, fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()), guardiasVerificadas: true, guardias, count: guardias.length }) : new Response(null, { status: 404 })
      } finally { activas-- }
    } }
    const res = await app.request('/api/guardias/municipios', {}, { ASSETS })
    const data = await res.json() as Array<{ n: string; p: string; u: string }>
    expect(res.status).toBe(200)
    expect(maximas).toBeGreaterThan(1)
    expect(maximas).toBeLessThanOrEqual(6)
    expect(llamadas).toHaveLength(48) // 47 listados colegiales y el catálogo nacional
    expect(new Set(llamadas).size).toBe(48)
    expect(data.map(m => m.u)).toEqual(['/farmacias/cuenca/cuenca', '/farmacias/lugo', '/farmacias/madrid/madrid', '/farmacias/toledo/toledo'])
  })

  it('/farmacias/:prov -> 404 si la provincia no existe', async () => {
    const res = await app.request('/farmacias/provincia-que-no-existe', {}, { ASSETS: assets404() })
    expect(res.status).toBe(404)
  })

  it('una caída del directorio tiene salida oficial y se puede reintentar', async () => {
    const res = await app.request('/farmacias/madrid/getafe', {}, { ASSETS: assets404() })
    expect(res.status).toBe(503)
    const html = await res.text()
    expect(html).toContain('Ahora no podemos comprobar los turnos')
    expect(html).toContain('https://www.cofm.es/es/buscador-de-farmacias/')
  })

  const catalogo = [
    { ine: '28026', nombre: 'Brunete', provinciaNombre: 'Madrid' },
    { ine: '28127', nombre: 'Rozas de Madrid, Las', provinciaNombre: 'Madrid' },
    { ine: '27028', nombre: 'Lugo', provinciaNombre: 'Lugo' },
  ]
  function sitio() {
    return { ASSETS: { fetch: async (req: Request) => {
      const ruta = new URL(req.url).pathname
      if (ruta === '/data/localidades-index.json') return Response.json(catalogo)
      if (ruta === '/data/localidades/28.json') return Response.json(catalogo.slice(0, 2))
      if (ruta === '/data/guardias-madrid.json') return Response.json({ territorio: 'madrid', source: 'cofm.es',
        ts: new Date().toISOString(), guardias: [[0, 0, 'Calle de prueba', 'Las Rozas', '', '', '', ''],
          [0, 0, 'Calle de ejemplo', 'Barrio del Colegio', '', '', '', '']] })
      return new Response(null, { status: 404 })
    } } }
  }

  it('un municipio real sin turno mantiene la página con colegio y provincia; un nombre inventado sigue dando 404', async () => {
    const resp = await app.request('/farmacias/madrid/brunete', {}, sitio())
    expect(resp.status).toBe(200)
    expect(resp.headers.get('X-Robots-Tag')).toContain('noindex')
    const html = await resp.text()
    expect(html).toContain('Hoy no tenemos un turno confirmado en Brunete')
    expect(html).toContain('href="/farmacias/madrid"')
    expect(html).toContain('https://www.cofm.es/es/buscador-de-farmacias/')
    expect(html).not.toContain('class="g-card"')
    expect((await app.request('/farmacias/madrid/no-existe', {}, sitio())).status).toBe(404)
    const siguiente = await app.request('/farmacias/madrid/rozas-de-madrid-las?turno=ahora', {}, sitio())
    expect(siguiente.headers.get('location')).toBe('/farmacias/madrid/las-rozas?turno=ahora')
  })

  it('ofrece las agendas municipales de Sabadell solo cuando están vigentes y falta el turno', async () => {
    const ASSETS = { fetch: async (req: Request) => {
      const ruta = new URL(req.url).pathname
      if (ruta === '/data/localidades/08.json') return Response.json([
        { ine: '08187', nombre: 'Sabadell' }, { ine: '08019', nombre: 'Barcelona' },
      ])
      if (ruta === '/data/guardias-barcelona.json') return Response.json({
        territorio: 'barcelona', ts: '2026-12-03T09:00:00.000Z', fecha: '2026-12-03',
        guardiasVerificadas: true, guardias: [[0, 0, 'Turno antiguo', 'Sabadell', '', '', '', '']],
      })
      return new Response(null, { status: 404 })
    } }
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-04T13:00:00Z'))
      const res = await app.request('/farmacias/barcelona/sabadell', {}, { ASSETS })
      expect(res.status).toBe(200)
      const html = await res.text()
      expect(html).toContain('247867-agenda-1173435')
      expect(html).toContain('247866-agenda-1173434')
      expect(html).toContain('https://www.farmaguia.net/')
      expect(html).not.toContain('Turno antiguo')
      const otro = await app.request('/farmacias/barcelona/barcelona', {}, { ASSETS })
      expect(await otro.text()).not.toContain('247867-agenda-1173435')
      vi.setSystemTime(new Date('2026-12-31T23:00:00Z'))
      const caducado = await app.request('/farmacias/barcelona/sabadell', {}, { ASSETS })
      expect(await caducado.text()).not.toContain('247867-agenda-1173435')
    } finally { vi.useRealTimers() }
  })

  it('la búsqueda sin JavaScript encuentra municipios y ofrece una salida si el nombre no existe', async () => {
    const lugar = await app.request('/farmacias/buscar?q=Brunete', {}, sitio())
    expect(lugar.headers.get('location')).toBe('/farmacias/madrid/brunete')
    const barrio = await app.request('/farmacias/buscar?q=Barrio+del+Colegio', {}, sitio())
    expect(barrio.headers.get('location')).toBe('/farmacias/madrid/barrio-del-colegio')
    const vacia = await app.request('/farmacias/buscar?q=pueblo-inventado', {}, sitio())
    expect(vacia.status).toBe(200)
    expect(await vacia.text()).toContain('Consultar por provincia')
    expect(vacia.headers.get('X-Robots-Tag')).toContain('noindex')
  })

  it('muestra la guardia localizada de Checa y conserva el calendario de zona', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T11:00Z'))
    const enlace = 'IdRepositorioDocumento=2'
    const ASSETS = { fetch: async (req: Request) => {
      const ruta = new URL(req.url).pathname
      const ts = new Date().toISOString()
      const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
      if (ruta === '/data/localidades/19.json') return Response.json([
        { ine: '19027', nombre: 'Alustante' }, { ine: '19103', nombre: 'Checa' },
      ])
      if (ruta === '/data/guardias-clm.json') return Response.json({ territorio: 'clm', guardiasVerificadas: true, ts, fecha,
        guardias: [[40.5857748,-1.789696,"NOELIA LLUCH MARCO · CALLE LARGA, 1","CHECA","949836107/660616175","","2026-12-28 10:00-2026-12-29 10:00","","19"]] })
      if (ruta === '/data/guardias-teruel.json') return Response.json({ territorio: 'teruel', ts, fecha, guardias: [
        [0, 0, 'Calle Larga, 1', 'Checa', '949836107', '', 'De guardia 24 horas', ''],
        [0, 0, 'Calle Mayor', 'Bronchales', '978701123', '', 'De guardia 24 horas', ''],
        [0, 0, 'Calle San Roque', 'Calamocha', '', '', 'De guardia 24 horas', ''],
      ] })
      return new Response(null, { status: 404 })
    } }
    const pagina = async (ruta: string) => (await app.request('/farmacias/' + ruta, {}, { ASSETS })).text()
    const origen = await pagina('guadalajara/alustante')
    expect(origen).toContain(enlace)
    expect(origen).not.toMatch(/Bronchales|class="g-card"/)
    const checa = await pagina('guadalajara/checa')
    expect(checa).toContain(enlace)
    expect(checa).toContain('Guardia localizada. Llama antes de acudir')
    expect(checa).not.toContain('De guardia ahora')
    expect(checa.match(/href="tel:\+34949836107"/g)).toHaveLength(1)
    expect(checa).toContain('tel:+34660616175')
    for (const filtro of ['ahora', '24h']) expect(await pagina('guadalajara/checa?turno=' + filtro)).not.toContain('class="g-card"')
    expect(await pagina('teruel')).not.toContain('/farmacias/teruel/checa')
    const destino = await pagina('teruel/bronchales')
    expect(destino).toContain(enlace)
    expect(destino).toContain('confirma por teléfono el número del portal')
    expect(destino).toContain('href="tel:+34978701123"')
    expect(destino).not.toContain('<strong>De guardia ahora</strong>')
    expect(await pagina('teruel/calamocha')).not.toContain(enlace)
  })

  it('limita las condiciones de atención a los meses que cubre el calendario del colegio', async () => {
    const { avisoZonaAlustanteCheca } = await import('../src/html/guardia-municipio')
    const aviso = (dia: string) => avisoZonaAlustanteCheca('guadalajara', 'checa', false, new Date(dia))
    expect(aviso('2026-11-06T18:00:00Z')).toContain('20 minutos')
    const enero = aviso('2026-12-31T23:01:00Z')
    expect(enero).not.toContain('20 minutos')
    expect(enero).toContain('Si indica «guardia localizada»')
  })

  it('deduplica Las Rozas y permite buscar por las dos denominaciones', async () => {
    const indice = await app.request('/api/guardias/municipios', {}, sitio())
    const lugares = await indice.json() as { u: string; alias?: string[] }[]
    const rozas = lugares.filter(m => m.u.includes('rozas'))
    expect(rozas).toHaveLength(1)
    expect(rozas[0].u).toBe('/farmacias/madrid/las-rozas')
    expect(rozas[0].alias).toContain('las-rozas-de-madrid')
    for (const q of ['Las Rozas', 'Las Rozas de Madrid']) {
      const r = await app.request('/farmacias/buscar?q=' + encodeURIComponent(q), {}, sitio())
      expect(r.headers.get('location')).toBe('/farmacias/madrid/rozas-de-madrid-las')
    }
  })

  it('al buscar parte del nombre conserva una ficha por municipio, también en otras provincias', async () => {
    const { ASSETS } = sitio()
    const datos = { fetch: async (req: Request) => req.url.endsWith('/localidades-index.json')
      ? Response.json([...catalogo, { ine: '39065', nombre: 'Rozas de Valdearroyo, Las', provinciaNombre: 'Cantabria' }])
      : ASSETS.fetch(req) }
    const res = await app.request('/farmacias/buscar?q=Rozas', {}, { ASSETS: datos })
    const html = await res.text()
    expect(html.match(/href="\/farmacias\/madrid\/[a-z-]*rozas[a-z-]*"/g)).toHaveLength(1)
    expect(html).toContain('href="/farmacias/cantabria/rozas-de-valdearroyo-las"')
  })

  it('Buscar reconoce nombres provinciales aunque no carguen las sugerencias', async () => {
    for (const [q, ruta] of Object.entries({ Vizcaya: 'bizkaia', Araba: 'alava', Gipuzkoa: 'guipuzcoa', Gerona: 'girona',
      Lérida: 'lleida', Orense: 'ourense', 'La Coruña': 'a-coruna', Baleares: 'islas-baleares', Nafarroa: 'navarra', Tenerife: 'santa-cruz-de-tenerife' })) {
      const res = await app.request('/farmacias/buscar?q=' + encodeURIComponent(q), {}, { ASSETS: assets404() })
      expect(res.headers.get('location')).toBe('/farmacias/' + ruta)
    }
  })

  it('Buscar lleva a la ciudad cuando su nombre también es el de la provincia', async () => {
    const { ASSETS } = sitio()
    const datos = { fetch: async (req: Request) => req.url.endsWith('/localidades-index.json')
      ? Response.json([{ ine: '03014', nombre: 'Alacant/Alicante', provinciaNombre: 'Alicante' }, { ine: '46257', nombre: 'Castelló', provinciaNombre: 'Valencia' }])
      : ASSETS.fetch(req) }
    const res = await app.request('/farmacias/buscar?q=Alacant', {}, { ASSETS: datos })
    expect(res.headers.get('location')).toBe('/farmacias/alicante/alacant-alicante')
  })

  it('Buscar ofrece el municipio y la provincia cuando el nombre vale para los dos', async () => {
    // Con el catálogo real: Castelló es un municipio de Valencia y el nombre cooficial de Castellón.
    const real = JSON.parse(readFileSync(resolve('public/data/localidades-index.json'), 'utf8'))
    const datos = { ASSETS: { fetch: async (req: Request) => req.url.endsWith('/localidades-index.json') ? Response.json(real) : new Response(null, { status: 404 }) } }
    const res = await app.request('/farmacias/buscar?q=' + encodeURIComponent('Castelló'), {}, datos)
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('href="/farmacias/valencia/castello"')
    expect(html).toContain('href="/farmacias/castellon"')
    // Sin municipio con ese nombre, el nombre cooficial lleva a la provincia.
    const provincia = await app.request('/farmacias/buscar?q=Araba', {}, datos)
    expect(provincia.headers.get('location')).toBe('/farmacias/alava')
  })

  it('las fichas que cambian de provincia conservan su dirección antigua', async () => {
    for (const [antes, ahora] of [['teruel/checa', 'guadalajara/checa'], ['teruel/checa?turno=ahora', 'guadalajara/checa?turno=ahora'], ['alava/otxandio', 'bizkaia/otxandio']]) {
      const res = await app.request('/farmacias/' + antes, {}, sitio())
      expect(res.status).toBe(301)
      expect(res.headers.get('location')).toBe('/farmacias/' + ahora)
    }
  })

  it('incluye Lugo en el directorio y enlaza al buscador de su colegio', async () => {
    const dir = await app.request('/farmacias/guardia', {}, sitio())
    expect(await dir.text()).toContain('href="/farmacias/lugo"')
    const lugo = await app.request('/farmacias/lugo', {}, sitio())
    expect(lugo.status).toBe(200)
    expect(await lugo.text()).toContain('https://www.coflugo.org/farmacia-guardia')
  })
})

describe('guardias del 28 de diciembre', () => {
  const fecha = '2026-12-28', ts = fecha + 'T09:00:00Z'
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(fecha + 'T11:00:00Z'))
  })
  function paginas(datos: Record<string, unknown>) {
    const ASSETS = { fetch: async (req: Request) => {
      const archivo = new URL(req.url).pathname.slice('/data/'.length)
      return archivo in datos ? Response.json(datos[archivo]) : new Response(null, { status: 404 })
    } }
    return async (ruta: string) => (await app.request('/farmacias/' + ruta, {}, { ASSETS })).text()
  }

  it.each([
    ['barcelona', '08', 'Barcelona', '03', '500 farmacias', 'www.farmaguia.net'],
    ['valencia', '46', 'Valencia', '05', 'completar la consulta', 'www.micof.es'],
    ['navarra', '31', 'Pamplona', '23', 'no respondió', 'administracionelectronica.navarra.es/FarmaciasGuardia/'],
  ])('explica el atraso de %s en la provincia y el municipio', async (provincia, id, nombre, dia, motivo, enlace) => {
    const fecha = '2026-12-' + dia
    const pagina = paginas({
      ['guardias-' + provincia + '.json']: { fecha, ts: fecha + 'T09:00Z', territorio: provincia,
        guardiasVerificadas: true, guardias: [], incidencias: ['GET /api 422. Error de descarga'] },
      ['localidades/' + id + '.json']: [{ ine: id + '001', nombre }],
    })
    for (const ruta of [provincia, provincia + '/' + nombre.toLowerCase()]) {
      const html = await pagina(ruta)
      expect(html).toContain(Number(dia) + ' de diciembre de 2026')
      expect(html).toContain(motivo)
      expect(html).toContain(enlace)
      expect(html).not.toMatch(/GET \/api|Error de descarga|Hoy no tenemos/)
    }
  })

  it('advierte del relevo de Las Palmas si la consulta reciente solo trajo la víspera', async () => {
    const guardias = [[28, -15, 'Farmacia saliente', 'Agaete', '', '', '2026-12-27 09:00-2026-12-28 09:00', 'Guardia presencial']]
    const pagina = paginas({ 'guardias-laspalmas.json': { ts: fecha + 'T08:57Z', territorio: 'laspalmas', guardias },
      'localidades/35.json': [{ ine: '35001', nombre: 'Agaete' }] })
    for (const ruta of ['las-palmas', 'las-palmas/agaete']) {
      const html = await pagina(ruta)
      expect(html).toContain('Falta comprobar el relevo de las 09:00')
      expect(html).toContain('27 de diciembre de 2026')
      expect(html).not.toContain('Farmacia saliente')
    }
  })

  it('Toledo reúne los cinco turnos en cuatro fichas y mantiene la consulta del barrio', async () => {
    const guardias = [
      [39.861412,-4.01024,"MARGARITA GREGORIO CARCHENILLA · PASEO DE LA ROSA, 82","TOLEDO (CASCO HISTÓRICO Y STA. BARBARA)","925221059","","2026-12-28 09:30-2026-12-28 21:30","","45"],
      [39.8701313,-4.0253564,"IGNACIO RODRÍGUEZ GARCÍA-ROJAS · AVDA. EUROPA, 12 (ESQ. C/ LUXEMBURGO)","TOLEDO (PALOMAREJOS)","925229031","","2026-12-28 09:30-2026-12-28 21:30","","45"],
      [39.8701313,-4.0253564,"IGNACIO RODRÍGUEZ GARCÍA-ROJAS · AVDA. EUROPA, 12 (ESQ. C/ LUXEMBURGO)","TOLEDO (PALOMAREJOS)","925229031","","2026-12-28 21:30-2026-12-29 09:30","","45"],
      [39.8668053,-3.934769,"JORGE CAPITÁN SÁNCHEZ · C/ RIO VALDEMARIAS, 1 ESQUINA C/ RIO ESTENILLA","TOLEDO-STA Mª BENQUERENCIA","925245887","","2026-12-28 21:30-2026-12-29 09:30","","45"],
      [39.8668053,-3.934769,"RODRÍGUEZ PLATA C.B. · C/ RIO ALBERCHE,1","TOLEDO-STA Mª BENQUERENCIA","925233494","","2026-12-28 09:30-2026-12-28 21:30","","45"]
    ]
    const pagina = paginas({ 'guardias-clm.json': { fecha, ts, territorio: 'clm', guardiasVerificadas: true, coordenadasOficiales: true, guardias } })
    const capital = await pagina('toledo/toledo')
    expect(capital).toContain('4 resultados')
    for (const barrio of ['CASCO HISTÓRICO', 'PALOMAREJOS', 'BENQUERENCIA']) expect(capital).toContain(barrio)
    expect(capital).not.toMatch(/39\.8668053|-3\.934769/)
    expect(capital.match(/maps\/search\//g)).toHaveLength(2)
    for (const ruta of ['toledo/toledo', 'toledo/toledo-palomarejos']) {
      const html = await pagina(ruta + '?turno=24h')
      expect(html).toContain('1 resultado')
      expect(html).toContain('28/12/2026 de 09:30 a 09:30 del 29/12/2026')
      expect(html).toContain('tel:+34925229031')
    }
  })

  it('ubica la guardia de Álava Norte en Otxandio, con ambos teléfonos y su fuente', async () => {
    const guardias = [
      [43.0410155,-2.6554378,"URBIETA LAVIADA, ANA MARIA · PLAZA MAINERROTA, 5","Otxandio","945450027 - 606610057","","2026-12-28 09:00-2026-12-28 13:00","Araba Iparra / Álava Norte"],
      [43.0410155,-2.6554378,"URBIETA LAVIADA, ANA MARIA · PLAZA MAINERROTA, 5","Otxandio","945450027 - 606610057","","2026-12-28 13:00-2026-12-28 22:00","Araba Iparra / Álava Norte"],
      [43.0410155,-2.6554378,"URBIETA LAVIADA, ANA MARIA · PLAZA MAINERROTA, 5","Otxandio","945450027 - 606610057","","2026-12-28 22:00-2026-12-29 09:00","Araba Iparra / Álava Norte"]
    ]
    const pagina = paginas({
      'guardias-alava.json': { fecha, ts, territorio: 'alava', guardiasVerificadas: true, guardias },
      'guardias-bizkaia.json': { fecha, ts, territorio: 'bizkaia', source: 'cofbizkaia.eus', guardiasVerificadas: true, guardias: [] },
    })
    expect(await pagina('alava')).not.toContain('/farmacias/alava/otxandio')
    expect(await pagina('bizkaia')).toContain('/farmacias/bizkaia/otxandio')
    const html = await pagina('bizkaia/otxandio?turno=24h')
    expect(html).toContain('1 resultado')
    for (const dato of ['Álava Norte', 'cofalava.org/farmacias-de-guardia/', 'tel:+34945450027', 'tel:+34606610057']) expect(html).toContain(dato)
  })

  it('Atzeneta conserva el aviso de la copia antigua sin anunciar una guardia', async () => {
    const guardias = [[0, 0, 'Oficina exenta', 'Atzeneta del Maestrat', '964370054', '12132', '28/12/2026 Exenta Guardia, Acuda a PAC', '']]
    const pagina = paginas({ 'guardias-castellon.json': { fecha, ts, territorio: 'castellon', guardias },
      'localidades/12.json': [{ ine: '12001', nombre: 'Atzeneta del Maestrat' }] })
    const html = await pagina('castellon/atzeneta-del-maestrat')
    expect(html).toContain('exenta de guardia')
    expect(html).toContain('punto de atención continuada')
    expect(html).not.toMatch(/Oficina exenta|964370054|Guardia publicada|"Pharmacy"/)
    expect(await pagina('castellon')).not.toContain('/farmacias/castellon/atzeneta-del-maestrat')
  })

  it('Atzeneta conserva las dos alternativas que indica hoy el colegio', async () => {
    // Redacción real de la copia del 31 de diciembre de 2026, con la fecha de esta prueba.
    const guardias = [[0, 0, 'Oficina exenta', 'Atzeneta del Maestrat', '964370054', '12132', '28/12/2026 Exenta Guardia. Acuda a la Farmacia o PAC más cercano', '']]
    const pagina = paginas({ 'guardias-castellon.json': { fecha, ts, territorio: 'castellon', guardias },
      'localidades/12.json': [{ ine: '12001', nombre: 'Atzeneta del Maestrat' }] })
    const html = await pagina('castellon/atzeneta-del-maestrat')
    expect(html).toContain('exenta de guardia. El colegio indica que acudas a la farmacia o al punto de atención continuada (PAC) más cercano.')
    expect(html).not.toMatch(/Oficina exenta|964370054|Guardia publicada|"Pharmacy"/)
  })
})
