import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { normalizaRadares } from '../../scripts/lib/radares.mjs'

// Inventario artificial para comprobar la capa de radares del mapa único. No acredita ningún
// radar real ni envía datos a producción.
const NOW = Date.parse('2026-12-21T10:00:00Z')
const iso = (n = NOW) => new Date(n).toISOString()
const town = { ine: '50297', nombre: 'Zaragoza', provinciaNombre: 'Zaragoza', lat: 41.6488, lng: -0.8891, servicios: [] }
const fijo = { id: 'radar-cabinacinemometro_990001', nombre: 'Radar fijo en la A-2', tipo: 'fijo', carretera: 'A-2', kmInicio: 202.3, sentido: 'sentido Zaragoza', municipio: 'Zaragoza', provincia: 'Zaragoza', lat: town.lat + .001, lon: town.lng }
const tramo = { id: 'radar-cvm_990002', nombre: 'Radar de tramo en la Z-40', tipo: 'tramo', carretera: 'Z-40', kmInicio: 26.6, kmFin: 29.7, sentido: 'sentido Madrid', municipio: 'Zaragoza', provincia: 'Zaragoza', lat: town.lat - .001, lon: town.lng }
type State = { radarFail: boolean; radarRequests: number; mutations: string[]; errors: string[] }
function radarData() {
  return {
    schema: 1, cobertura: 'Red estatal de carreteras (excepto Cataluña y País Vasco)',
    consultado: iso(), evaluadoEn: iso(), fechaDatos: '2025-12-18T08:56:52.406Z', estado: 'actual',
    total: 2, fijos: 1, tramos: 1, conCoordenadas: 2, items: [fijo, tramo],
    fuenteUrl: 'https://nap.dgt.es/dataset/radares-fijos-dgt', warnings: [],
  }
}
async function fixture(page: Page, context: BrowserContext): Promise<State> {
  const state: State = { radarFail: false, radarRequests: 0, mutations: [], errors: [] }
  await page.clock.install({ time: NOW })
  page.on('pageerror', error => state.errors.push(error.message))
  await context.route('**/api/**', async route => {
    const request = route.request(), u = new URL(request.url()), path = u.pathname
    if (request.method() !== 'GET') { state.mutations.push(request.method() + ' ' + path); return route.fulfill({ status: 405, json: { error: 'No se permiten mutaciones en esta prueba' } }) }
    if (['/api/me', '/api/auth/me'].includes(path)) return route.fulfill({ json: { user: null } })
    if (path === '/api/auth/config') return route.fulfill({ json: { available: false, syncAvailable: false } })
    if (path === '/api/servicios/categorias') return route.fulfill({ json: { consultado: iso(), fechaDatos: iso(), desactualizado: false, total: 0, categorias: [] } })
    if (path === '/api/servicios/itv') return route.fulfill({ json: { schema: 1, proveedor: 'itv-oficial', generadoEn: iso(), totalDirectorio: 0, totalConCoordenadas: 0, total: 0, items: [], warnings: [] } })
    if (path === '/api/radares') {
      state.radarRequests++
      return state.radarFail ? route.fulfill({ status: 503, json: { error: 'Caída NAP simulada' } }) : route.fulfill({ json: radarData() })
    }
    if (path === '/api/localidad/' + town.ine) return route.fulfill({ json: town })
    if (path === '/api/localidades') return route.fulfill({ json: [] })
    return route.fulfill({ status: 503, json: { error: 'API fuera del escenario aislado' } })
  })
  return state
}
const item = (page: Page, id: string) => page.locator('.sv-card[data-servicio="' + id + '"]')
async function open(page: Page) {
  await page.goto('/cerca?municipio=' + town.ine + '&categorias=radares')
  if (page.viewportSize()!.width < 1024) await page.locator('#btn-sheet-toggle').click()
  await expect(page.locator('#map .leaflet-map-pane')).toBeAttached()
}
function clean(state: State) { expect(state.mutations).toEqual([]); expect(state.errors).toEqual([]) }

test.beforeEach(async ({ page }, info) => {
  test.skip(info.config.metadata.live === true, 'Inventario simulado; no usar como evidencia de radares reales.')
  await page.setViewportSize({ width: 1280, height: 900 })
})

for (const width of [1280, 390]) test('radares fijos y de tramo legibles y accesibles a ' + width + ', con cobertura y límites etiquetados', async ({ page, context }, info) => {
  await page.setViewportSize({ width, height: 900 })
  const state = await fixture(page, context)
  await open(page)
  const cardFijo = item(page, fijo.id), cardTramo = item(page, tramo.id)
  await expect(cardFijo).toContainText('Radar fijo · cabina inventariada · DGT')
  await expect(cardFijo).toContainText('A-2 · km 202,3 · sentido Zaragoza')
  await expect(cardFijo).toContainText('no confirma que esté activo ni publica el límite de velocidad')
  await expect(cardTramo).toContainText('Radar de tramo · velocidad media · DGT')
  await expect(cardTramo).toContainText('Z-40 · km 26,6 a 29,7 · sentido Madrid')
  await expect(cardTramo).toContainText('El pin marca el punto medio del tramo')
  await expect(cardFijo.getByRole('button', { name: /favorito|guardar/i })).toHaveCount(0)
  const fuente = page.locator('#sv-source')
  await expect(fuente).toContainText('1 cabinas fijas y 1 radares de tramo en el inventario publicado el 18 dic 2025')
  await expect(fuente).toContainText('excepto Cataluña y País Vasco')
  await expect(fuente).toContainText('Que no haya pines allí no significa que no haya radares')
  await expect(fuente).toContainText('no incluye radares móviles')
  await expect(fuente).toContainText('Los filtros de horario, gratuidad y accesibilidad no se aplican a los radares')
  // Solo radares: apertura y gratuidad no aplican y quedan desactivados;
  // accesible sí se puede marcar y no oculta las fichas.
  await expect(page.locator('#sv-open')).toBeDisabled()
  await expect(page.locator('#sv-free')).toBeDisabled()
  await page.locator('#sv-accessible').check()
  await expect(cardFijo).toHaveCount(1); await expect(cardTramo).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  expect((await new AxeBuilder({ page }).include('.sv-panel').analyze()).violations).toEqual([])
  await cardFijo.scrollIntoViewIfNeeded(); await expect(cardFijo).toBeInViewport()
  await page.screenshot({ path: info.outputPath('radares-mapa-' + width + '.png') })
  clean(state)
})

test('un tramo con un solo extremo no aparece como punto medio junto a las cabinas válidas', async ({ page, context }) => {
  const state = await fixture(page, context)
  const punto = (lat: number) => '<pointCoordinates><latitude>' + lat + '</latitude><longitude>' + town.lng + '</longitude></pointCoordinates>'
  const cabinas = Array.from({ length: 100 }, (_, i) =>
    '<predefinedLocation id="GUID_fijo_' + i + '">' + punto(i ? 40 : town.lat) + '</predefinedLocation>').join('')
  const datos = normalizaRadares('<publicationTime>' + iso() + '</publicationTime>' +
    '<predefinedLocationSet><predefinedLocationSetName><value>Cabinas</value></predefinedLocationSetName>' + cabinas + '</predefinedLocationSet>' +
    '<predefinedLocationSet><predefinedLocationSetName><value>VelocidadMedia</value></predefinedLocationSetName>' +
    '<predefinedLocation id="GUID_incompleto"><from>' + punto(town.lat) + '</from></predefinedLocation></predefinedLocationSet>', NOW)
  await page.route('**/api/radares', route => route.fulfill({ json: { schema: 1, ...datos } }))
  await open(page)
  await expect(item(page, 'radar-fijo_0')).toBeVisible()
  await expect(page.locator('#sv-results')).not.toContainText('punto medio')
  await expect(page.locator('#sv-source')).toContainText('100 cabinas fijas y 0 radares de tramo')
  clean(state)
})

test('un fallo de la fuente avisa sin decir que no haya radares', async ({ page, context }) => {
  const state = await fixture(page, context)
  state.radarFail = true
  await open(page)
  await expect(page.locator('#sv-source')).toContainText('No se ha podido comprobar el inventario de radares')
  await expect(page.locator('#sv-source')).toContainText('Esto no significa que no haya radares en esta zona')
  await expect(item(page, fijo.id)).toHaveCount(0)
  clean(state)
})
