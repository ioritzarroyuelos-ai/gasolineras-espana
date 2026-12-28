import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Inventario artificial para comprobar la capa de zonas de bajas emisiones
// del mapa único. No acredita ninguna zona real ni envía datos a producción.
const NOW = Date.parse('2026-12-22T10:00:00Z')
const iso = (n = NOW) => new Date(n).toISOString()
const town = { ine: '48020', nombre: 'Bilbao', provinciaNombre: 'Bizkaia', lat: 43.263, lng: -2.935, servicios: [] }
const bilbao = { id: 'zbe-bilbao-1', nombre: 'ZBE Bilbao', estado: 'activa', urlInfo: 'https://www.bilbao.eus/zbe', distintivosCitados: ['0', 'ECO', 'C', 'B', 'Sin distintivo'], fechaPublicacion: '2025-09-30T11:19:48.079Z', puntosPerimetro: 133, lat: town.lat + .001, lon: town.lng }
const otra = { id: 'zbe-otra-1', nombre: 'ZBE Otra', estado: 'inactiva', fechaPublicacion: '2025-09-30T11:19:48.079Z', puntosPerimetro: 20, lat: town.lat - .001, lon: town.lng }
type State = { zbeFail: boolean; mutations: string[]; errors: string[] }
function zbeData() {
  return {
    schema: 1, cobertura: 'Municipios que han publicado su ZBE en el Punto de Acceso Nacional de la DGT (cobertura parcial)',
    consultado: iso(), evaluadoEn: iso(), fechaDatos: '2026-07-30T12:31:27.996Z', estado: 'actual',
    total: 2, activas: 1, inactivas: 1, municipiosComprobados: 46, municipiosPublicados: 46,
    faltantes: [], sinCoordenadas: 1, duplicadasOmitidas: 1, items: [bilbao, otra],
    fuenteUrl: 'https://nap.dgt.es/dataset/zonas-de-bajas-emisiones', warnings: [],
  }
}
async function fixture(page: Page, context: BrowserContext): Promise<State> {
  const state: State = { zbeFail: false, mutations: [], errors: [] }
  await page.clock.install({ time: NOW })
  page.on('pageerror', error => state.errors.push(error.message))
  await context.route('**/api/**', async route => {
    const request = route.request(), u = new URL(request.url()), path = u.pathname
    if (request.method() !== 'GET') { state.mutations.push(request.method() + ' ' + path); return route.fulfill({ status: 405, json: { error: 'No se permiten mutaciones en esta prueba' } }) }
    if (['/api/me', '/api/auth/me'].includes(path)) return route.fulfill({ json: { user: null } })
    if (path === '/api/auth/config') return route.fulfill({ json: { available: false, syncAvailable: false } })
    if (path === '/api/servicios/categorias') return route.fulfill({ json: { consultado: iso(), fechaDatos: iso(), desactualizado: false, total: 0, categorias: [] } })
    if (path === '/api/servicios/itv') return route.fulfill({ json: { schema: 1, proveedor: 'itv-oficial', generadoEn: iso(), totalDirectorio: 0, totalConCoordenadas: 0, total: 0, items: [], warnings: [] } })
    if (path === '/api/zbe') {
      return state.zbeFail ? route.fulfill({ status: 503, json: { error: 'Caída NAP simulada' } }) : route.fulfill({ json: zbeData() })
    }
    if (path === '/api/localidad/' + town.ine) return route.fulfill({ json: town })
    if (path === '/api/localidades') return route.fulfill({ json: [] })
    return route.fulfill({ status: 503, json: { error: 'API fuera del escenario aislado' } })
  })
  return state
}
const item = (page: Page, id: string) => page.locator('.sv-card[data-servicio="' + id + '"]')
async function open(page: Page) {
  await page.goto('/cerca?municipio=' + town.ine + '&categorias=zonas-bajas-emisiones')
  if (page.viewportSize()!.width < 1024) await page.locator('#btn-sheet-toggle').click()
  await expect(page.locator('#map .leaflet-map-pane')).toBeAttached()
}
function clean(state: State) { expect(state.mutations).toEqual([]); expect(state.errors).toEqual([]) }

test.beforeEach(async ({ page }, info) => {
  test.skip(info.config.metadata.live === true, 'Inventario simulado; no usar como evidencia de zonas reales.')
  await page.setViewportSize({ width: 1280, height: 900 })
})

for (const width of [1280, 390]) test('zonas de bajas emisiones legibles y accesibles a ' + width + ', con cobertura parcial y límites etiquetados', async ({ page, context }, info) => {
  await page.setViewportSize({ width, height: 900 })
  const state = await fixture(page, context)
  await open(page)
  const card = item(page, bilbao.id), cardOtra = item(page, otra.id)
  await expect(card).toContainText('Zona de bajas emisiones · DGT')
  await expect(card).toContainText('Marcada como activa en la fuente publicada')
  await expect(card).toContainText('Quién puede entrar lo fija la ordenanza municipal, no este mapa')
  await expect(card).toContainText('El pin marca el centro aproximado del perímetro publicado; no delimita la zona')
  await expect(card.getByRole('link', { name: 'Información municipal' })).toHaveAttribute('href', 'https://www.bilbao.eus/zbe')
  await expect(card).not.toContainText('y horario')
  await expect(cardOtra).toContainText('Marcada como inactiva en la fuente publicada')
  await expect(card.getByRole('button', { name: /favorito|guardar/i })).toHaveCount(0)
  const fuente = page.locator('#sv-source')
  await expect(fuente).toContainText('2 zonas de bajas emisiones situadas de los 46 municipios comprobados')
  await expect(fuente).toContainText('1 zona publicada sin coordenadas')
  await expect(fuente).toContainText('Cobertura parcial')
  await expect(fuente).toContainText('no significa que no tenga zona de bajas emisiones ni que puedas entrar sin restricción')
  await expect(fuente).toContainText('este mapa no decide si tu vehículo puede entrar')
  await expect(fuente).toContainText('Los filtros de horario, gratuidad y accesibilidad no se aplican a las zonas de bajas emisiones')
  await expect(page.locator('#sv-open')).toBeDisabled()
  await expect(page.locator('#sv-free')).toBeDisabled()
  await page.locator('#sv-accessible').check()
  await expect(card).toHaveCount(1); await expect(cardOtra).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  expect((await new AxeBuilder({ page }).include('.sv-panel').analyze()).violations).toEqual([])
  await card.scrollIntoViewIfNeeded(); await expect(card).toBeInViewport()
  await page.screenshot({ path: info.outputPath('zbe-mapa-' + width + '.png') })
  clean(state)
})

test('distingue la actividad desconocida, las zonas sin situar y los municipios sin comprobar', async ({ page, context }) => {
  const state = await fixture(page, context)
  const descripcion = 'Condiciones de acceso. '.repeat(25) + 'Excepción para residentes.'
  await page.route('**/api/zbe', route => route.fulfill({ json: {
    ...zbeData(), estado: 'parcial', inactivas: 0, municipiosComprobados: 45, faltantes: ['Madrid'], sinCoordenadas: 2,
    items: [bilbao, { ...otra, nombre: bilbao.nombre, estado: 'desconocida', descripcion }],
  } }))
  await open(page)
  const card = item(page, otra.id)
  await expect(card).toContainText('Actividad sin confirmar')
  await expect(card).not.toContainText('Marcada como activa')
  await expect(card).toContainText('Excepción para residentes.')
  await expect(card.getByRole('link', { name: /municipal/ })).toHaveCount(0)
  await expect(page.locator('.sv-card h3')).toHaveCount(2)
  const avisos = page.locator('#sv-source .sv-warning')
  await expect(avisos.filter({ hasText: '2 zonas publicadas sin coordenadas' })).toHaveCount(1)
  await expect(avisos.filter({ hasText: 'No se pudieron comprobar en esta consulta: Madrid' })).toHaveCount(1)
  clean(state)
})

test('un fallo de la fuente avisa sin decir que no haya zonas restringidas', async ({ page, context }) => {
  const state = await fixture(page, context)
  state.zbeFail = true
  await open(page)
  await expect(page.locator('#sv-source')).toContainText('No se han podido comprobar las zonas de bajas emisiones')
  await expect(page.locator('#sv-source')).toContainText('Esto no significa que no haya zonas restringidas en esta zona')
  await expect(item(page, bilbao.id)).toHaveCount(0)
  clean(state)
})
