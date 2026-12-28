import { test, expect, type Page, type Route } from '@playwright/test'

// Respuestas retenidas deliberadamente: comprueban que una decisión posterior
// sigue mandando aunque llegue tarde una petición anterior. No son datos reales.
const meta = { consultado: new Date().toISOString(), fechaDatos: new Date().toISOString(), desactualizado: false, atribucion: '© OpenStreetMap', licencia: 'ODbL-1.0' }
const townA = { ine: '48027', nombre: 'Durango', provinciaNombre: 'Bizkaia', lat: 43.169, lng: -2.632, servicios: [] }
const townB = { ine: '48020', nombre: 'Bilbao', provinciaNombre: 'Bizkaia', lat: 43.263, lng: -2.935, servicios: [] }
const base = { lat: townA.lat, lon: townA.lng, gratis: true, accesible: 'si', acceso: 'publico', ubicacion: 'punto', fechaEdicion: meta.fechaDatos }
const bathroom = { ...base, id: 'osm-node-1', categorias: ['banos'], nombre: 'Baño retenido', fuenteUrl: 'https://www.openstreetmap.org/node/1' }
const fountain = { ...base, id: 'osm-node-2', categorias: ['agua-potable'], nombre: 'Fuente vigente', fuenteUrl: 'https://www.openstreetmap.org/node/2' }

async function fixture(page: Page) {
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: null } }))
  await page.route('**/api/servicios/categorias', route => route.fulfill({ json: { ...meta, total: 2, categorias: [
    { id: 'banos', nombre: 'Baños', grupo: 'cotidiano', grupoNombre: 'Día a día', total: 1 },
    { id: 'agua-potable', nombre: 'Agua potable', grupo: 'cotidiano', grupoNombre: 'Día a día', total: 1 },
  ] } }))
  await page.route('**/api/servicios?*', route => {
    const categories = new URL(route.request().url()).searchParams.get('categorias')?.split(',') || []
    const items = [bathroom, fountain].filter(p => categories.includes(p.categorias[0]))
    return route.fulfill({ json: { ...meta, items, total: items.length, siguientePagina: null } })
  })
  await page.route('**/api/localidades?*', route => route.fulfill({ json: [townA, townB] }))
  await page.route('**/api/localidad/48027', route => route.fulfill({ json: townA }))
  await page.route('**/api/localidad/48020', route => route.fulfill({ json: townB }))
}
function heldReply() {
  let announce!: (route: Route) => void
  const received = new Promise<Route>(resolve => { announce = resolve })
  return { received, handler: (route: Route) => { announce(route) } }
}
async function settleResponse(page: Page, route: Route, value: unknown) {
  const response = page.waitForResponse(r => r.url() === route.request().url())
  await route.fulfill({ json: value })
  await (await response).finished()
  // Deja terminar fetch/json y el siguiente repintado, sin un retardo arbitrario.
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
}
async function selectService(page: Page, name: string) {
  await page.locator('#sv-query').fill(name)
  await page.locator('#sv-search').evaluate(form => (form as HTMLFormElement).requestSubmit())
  await page.locator('#sv-suggestions').getByRole('button', { name: 'Servicio: ' + name, exact: true }).click()
}
test.beforeEach(async ({ page }, info) => {
  test.skip(info.config.metadata.live === true, 'Regresión de concurrencia con respuestas artificiales.')
  await page.setViewportSize({ width: 1280, height: 900 })
  await fixture(page)
})

test('el municipio más reciente prevalece cuando el anterior responde tarde', async ({ page }) => {
  const pending = heldReply()
  await page.route('**/api/localidad/48027', pending.handler)
  await page.goto('/cerca?categorias=banos')
  await page.locator('#sv-query').fill('Durango')
  await page.locator('#sv-search').evaluate(form => (form as HTMLFormElement).requestSubmit())
  await page.locator('#sv-suggestions').getByRole('button', { name: 'Durango · Bizkaia', exact: true }).click()
  const oldRequest = await pending.received
  await page.locator('#sv-suggestions').getByRole('button', { name: 'Bilbao · Bizkaia', exact: true }).click()
  await expect(page.locator('#sv-query')).toHaveValue('Bilbao')
  await settleResponse(page, oldRequest, townA)
  await expect(page.locator('#sv-query')).toHaveValue('Bilbao')
  await expect(page.locator('#sv-local-official')).toContainText('También en Bilbao')
  expect(new URL(page.url()).searchParams.get('municipio')).toBe('48020')
  const center = await page.evaluate(() => (window as any).map.getCenter())
  expect(center.lat).toBeCloseTo(townB.lat, 3)
  expect(center.lng).toBeCloseTo(townB.lng, 3)
})

test('una ficha de favorito tardía no repone la categoría descartada', async ({ page }) => {
  const pending = heldReply()
  await page.route('**/api/servicios/lugar/osm-node-1?*', pending.handler)
  await page.goto('/cerca?lat=43.169&lon=-2.632&servicio=osm-node-1&categorias=banos')
  const oldRequest = await pending.received
  await selectService(page, 'Agua potable')
  await expect(page.locator('.sv-card')).toContainText('Fuente vigente')
  await settleResponse(page, oldRequest, { ...meta, item: bathroom })
  await expect(page.locator('.sv-card')).toHaveCount(1)
  await expect(page.locator('.sv-card')).toContainText('Fuente vigente')
  await expect(page.locator('.sv-card[data-servicio="osm-node-1"]')).toHaveCount(0)
  await expect(page.locator('.leaflet-popup')).toHaveCount(0)
  expect(new URL(page.url()).searchParams.get('categorias')).toBe('agua-potable')
})

test('recargas conserva la elección y no se enciende por una respuesta antigua', async ({ page }) => {
  const pending = heldReply()
  await page.route('**/data/chargers.json', pending.handler)
  await page.goto('/cerca?municipio=48027&categorias=banos')
  await expect(page.locator('.sv-card')).toHaveCount(1)
  await page.locator('#sv-category-box').evaluate((node: HTMLDetailsElement) => { node.open = true }) // los checks ya vienen abiertos
  const charging = page.locator('input[value="cargadores-electricos"]')
  await charging.check()
  const oldRequest = await pending.received
  await selectService(page, 'Agua potable')
  await expect(charging).not.toBeChecked()
  await settleResponse(page, oldRequest, { ts: meta.consultado, chargers: [[43.169, -2.632, 'Recarga de prueba', 'Prueba', 50, 'CCS', 2, 'dgt']] })
  await expect(charging).not.toBeChecked()
  await expect(page.locator('.sv-card')).toContainText('Fuente vigente')
  await expect(page.locator('.sv-card')).not.toContainText('Recarga de prueba')
  expect(await page.evaluate(() => {
    const w = window as any
    return !!w.chargersMain && w.map.hasLayer(w.chargersMain)
  })).toBe(false)
})

test('cargadores eléctricos: tarjeta en la lista con operador, potencia, conector y cómo llegar', async ({ page }) => {
  await page.route('**/data/chargers.json', route => route.fulfill({ json: {
    ts: meta.consultado,
    chargers: [[43.169, -2.632, 'Recarga de prueba', 'Operador Prueba', 150, 'CCS,T2', 4, 'dgt']],
  } }))
  await page.goto('/cerca?municipio=48027&categorias=cargadores-electricos')
  const card = page.locator('.sv-card')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Recarga de prueba')
  await expect(card).toContainText('Operador: Operador Prueba')
  await expect(card).toContainText('Hasta 150 kW')
  await expect(card).toContainText('Conector: CCS, T2')
  await expect(card).toContainText('en línea recta')
  await expect(card).toContainText('No indica si está libre o funcionando, ni su precio')
  await expect(card).toContainText('Fuente: MITERD · DGT (datos oficiales)')
  await expect(card.getByRole('link', { name: /Cómo llegar/ })).toBeVisible()
  await expect(page.locator('#sv-source')).toContainText('registro oficial del MITERD')
  await expect(page.locator('#sv-source').getByRole('link', { name: /REVE/ })).toBeVisible()
})

for (const width of [390, 1280]) test('teléfonos, código postal y web de vehículos a ' + width + ' px', async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  const items = [
    { ...base, id: 'osm-node-13420592420', categorias: ['talleres'], nombre: 'ARF Thomas Tuning', telefono: '+34 922 55 52 22;+34 674 04 71 38' },
    { ...base, id: 'osm-node-12535687801', categorias: ['talleres'], nombre: 'Talleres Daniel Parente', cp: '11140', telefono: '+34 659 53 00 57' },
    { ...base, id: 'osm-way-1434700457', categorias: ['autocaravanas'], nombre: 'Atalaia Camper Park', web: 'https://atalaiacamperpark.com/;http://www.atalaiacamperpark.com' },
    { ...base, id: 'osm-node-4', categorias: ['talleres'], nombre: 'Otros contactos', telefono: '0034 922555222 / 922.555.222, 674-04-71-38; 912;345678; +33 622222222', web: 'https://ejemplo.es/?token=privado' },
  ]
  await page.route('**/api/servicios/categorias', route => route.fulfill({ json: { ...meta, total: items.length, categorias: [
    { id: 'talleres', nombre: 'Talleres mecánicos', grupo: 'movilidad', grupoNombre: 'Tu vehículo', total: 3 },
    { id: 'autocaravanas', nombre: 'Áreas de autocaravanas', grupo: 'movilidad', grupoNombre: 'Tu vehículo', total: 1 },
  ] } }))
  await page.route('**/api/servicios?*', route => route.fulfill({ json: { ...meta, items, total: items.length, siguientePagina: null } }))
  await page.goto('/cerca?municipio=48027&categorias=talleres,autocaravanas')
  if (width < 1024) await page.locator('#btn-sheet-toggle').click()
  const tarjeta = (nombre: string) => page.locator('.sv-card').filter({ hasText: nombre })
  const llamadas = tarjeta('ARF Thomas Tuning').getByRole('link', { name: /Llamar/ })
  await expect(llamadas).toHaveCount(2)
  await expect(llamadas.nth(0)).toHaveAttribute('href', 'tel:+34922555222')
  await expect(llamadas.nth(1)).toHaveAttribute('href', 'tel:+34674047138')
  await expect(tarjeta('Talleres Daniel Parente')).toContainText('11140')
  await expect(tarjeta('Talleres Daniel Parente').getByRole('link', { name: 'Llamar', exact: true })).toHaveAttribute('href', 'tel:+34659530057')
  await expect(tarjeta('Atalaia Camper Park').getByRole('link', { name: 'Web del servicio' })).toHaveAttribute('href', 'https://atalaiacamperpark.com/')
  const otros = tarjeta('Otros contactos')
  await expect(otros.getByRole('link', { name: 'Web del servicio' })).toHaveCount(0)
  expect(await otros.locator('a[href^="tel:"]').evaluateAll(links => links.map(a => a.getAttribute('href')))).toEqual(['tel:+34922555222', 'tel:674047138'])
})

for (const width of [390, 1280]) test('cada ficha de VINATEA abre su propia marca a ' + width + ' px', async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  const sitio = [39.47123, -0.37985, 'VINATEA', 'PAVAPARK MOVILIDAD SL']
  const lenta = [...sitio, 22, 'T2', 1, 'dgt']
  await page.route('**/api/localidad/46250', route => route.fulfill({ json: { ine: '46250', nombre: 'Valencia', lat: sitio[0], lng: sitio[1], servicios: [] } }))
  await page.route('**/data/chargers.json', route => route.fulfill({ json: {
    ts: meta.consultado, chargers: [lenta, [...sitio, 50, 'T2,CHAdeMO,CCS', 2, 'dgt'], lenta],
  } }))
  await page.goto('/cerca?municipio=46250&categorias=cargadores-electricos')
  const globos = page.locator('#map .ev-pop')
  for (const kw of [22, 50]) {
    // El globo anterior se desvanece mientras se abre el nuevo: se busca el suyo.
    const popup = globos.filter({ hasText: kw + ' kW' })
    if (width < 1024) await page.locator('#btn-sheet-toggle').click()
    await expect(page.locator('.sv-card')).toHaveCount(2)
    await expect(page.locator('#sv-source')).toContainText('2 fichas en el directorio de recarga')
    const tarjeta = page.locator('.sv-card').filter({ hasText: 'Hasta ' + kw + ' kW' })
    await expect(tarjeta).toContainText(kw === 22 ? 'Conector: T2 · 1 punto' : 'Conector: T2, CHAdeMO, CCS · 2 puntos')
    await tarjeta.getByRole('button', { name: 'Ver en el mapa' }).click()
    await expect(popup).toBeVisible()
    await expect(popup).toContainText('VINATEA')
    await expect(popup.locator('.ev-chip--kw')).toHaveText(kw + ' kW')
    await expect(popup.locator('.ev-chip')).toHaveText(kw === 22 ? ['22 kW', '1 punto', 'T2'] : ['50 kW', '2 puntos', 'T2', 'CHAdeMO', 'CCS'])
    await expect(globos).toHaveCount(1)
    await expect(globos.locator('.ev-chip--kw')).toHaveText(kw + ' kW')
  }
})

test('una ficha de Open Charge Map en Canarias se abre en el mapa ampliado', async ({ page }) => {
  const lat = 28.1248, lng = -15.43
  await page.route('**/api/localidad/35016', route => route.fulfill({ json: { ine: '35016', nombre: 'Las Palmas de Gran Canaria', lat, lng, servicios: [] } }))
  await page.route('**/data/chargers.json', route => route.fulfill({ json: {
    ts: meta.consultado, chargers: [[lat, lng, 'Recarga insular', 'Prueba', 22, 'T2', 3, 'ocm']],
  } }))
  await page.goto('/cerca?municipio=35016&categorias=cargadores-electricos')
  await expect(page.locator('.sv-card .sv-kind')).toContainText('Open Charge Map')
  await expect(page.locator('#sv-source')).not.toContainText('registro oficial del MITERD')
  await page.locator('.sv-card').getByRole('button', { name: 'Ver en el mapa' }).click()
  await expect(page.locator('#map .ev-pop')).toContainText('Recarga insular')
  await expect(page.locator('#map .ev-pop')).toContainText('Open Charge Map')
})

test('calidad del aire: tarjeta en la lista con índice, hora, provisional y fuente', async ({ page }) => {
  const ahora = new Date()
  const fechaDatos = new Date(ahora.getTime() - 3600000).toISOString()
  await page.route('**/api/calidad-aire', route => route.fulfill({ json: {
    schema: 1, estado: 'actual', fechaDatos, caduca: new Date(ahora.getTime() + 7200000).toISOString(),
    consultado: ahora.toISOString(), evaluadoEn: ahora.toISOString(), total: 1, sinDatos: 3, parciales: 1,
    items: [{ id: 'aire-4802001', codigo: '4802001', nombre: 'BILBAO PRUEBA', tipo: 'tráfico', lat: 43.169, lon: -2.632,
      indice: 2, etiqueta: 'Razonablemente buena', parcial: true, debidoA: ['NO2'], fecha: fechaDatos }],
  } }))
  await page.goto('/cerca?municipio=48027&categorias=calidad-aire')
  const card = page.locator('.sv-card')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('BILBAO PRUEBA')
  await expect(card).toContainText('Índice: Razonablemente buena · parcial')
  await expect(card).toContainText('Debido a: dióxido de nitrógeno (NO2)')
  await expect(card).toContainText('Dato provisional, sin validar')
  await expect(card).toContainText('no incluye polen')
  await expect(page.locator('#sv-source')).toContainText('Índice Nacional de Calidad del Aire de MITECO')
  await expect(page.locator('#sv-source')).toContainText('No incluye polen')
  await expect(page.locator('input[value="calidad-aire"]')).toBeChecked()
})

test('una descarga de gasolina tardía no mueve el mapa después de volver a servicios', async ({ page }) => {
  const pending = heldReply()
  await page.route('**/data/stations.json', pending.handler)
  await page.goto('/cerca?municipio=48027&categorias=banos')
  await expect(page.locator('.sv-card')).toHaveCount(1)
  await page.locator('#sv-view-fuel').click()
  const oldRequest = await pending.received
  await page.locator('#sv-view-services').click()
  await page.evaluate(() => (window as any).map.setView([43.168, -2.631], 16, { animate: false }))
  const before = await page.evaluate(() => ({ ...((window as any).map.getCenter()), zoom: (window as any).map.getZoom() }))
  await settleResponse(page, oldRequest, {
    Fecha: '21/11/2026 08:00:00', ListaEESSPrecio: [{
      IDEESS: '900001', 'Rótulo': 'Estación tardía', 'Precio Gasolina 95 E5': '1,432', 'Precio Gasoleo A': '1,651',
      IDProvincia: '48', IDMunicipio: '48027', Municipio: 'Durango', Provincia: 'BIZKAIA',
      'Dirección': 'Calle de prueba', Horario: 'L-D: 24H', Latitud: '43,180000', 'Longitud (WGS84)': '-2,640000',
    }],
  })
  await expect(page.locator('#fuel-content')).toBeHidden()
  const after = await page.evaluate(() => ({ ...((window as any).map.getCenter()), zoom: (window as any).map.getZoom() }))
  expect(after).toEqual(before)
  expect(await page.evaluate(() => {
    const w = window as any
    return !!w.clusterGroup && w.map.hasLayer(w.clusterGroup)
  })).toBe(false)
})
