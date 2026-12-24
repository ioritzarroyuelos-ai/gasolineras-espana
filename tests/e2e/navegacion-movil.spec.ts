import { test, expect } from '@playwright/test'

// Matriz de navegación móvil: en TODAS las secciones manda la barra inferior
// (Hoy · Gasolina · Farmacia · Mapa · Todas), la navegación superior no
// reaparece en compacto y el activo es el destino que agrupa la sección.
const RUTAS: Array<[string, string | null]> = [
  ['/', 'Hoy'],
  ['/mi-dia', 'Hoy'],
  ['/gasolineras/', 'Gasolina'],
  ['/precios-carburantes', 'Gasolina'],
  ['/farmacias/', 'Farmacia'],
  ['/cerca', 'Mapa'],
  ['/tiempo/', 'Todas'],
  ['/itv/', 'Todas'],
  ['/politica/', 'Todas'],
  ['/deportes/', 'Todas'],
  ['/servicios/', 'Todas'],
  ['/servicios/municipios', 'Todas'],
  ['/trafico/', 'Todas'],
  ['/transporte/', 'Todas'],
  ['/acerca', null],
  ['/privacidad', null],
  ['/status', null],
]

for (const [ruta, activo] of RUTAS) {
  test('móvil ' + ruta + ': barra inferior visible, superior oculta, activo «' + (activo ?? 'ninguno') + '»', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(ruta)

    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/)

    const barra = page.locator('.mh-bottom')
    await expect(barra).toBeVisible()
    await expect(barra.locator('a')).toHaveCount(5)
    await expect(page.locator('.mh-nav')).toBeHidden()

    if (activo) {
      const on = barra.locator('a.mh-on')
      await expect(on).toHaveCount(1)
      await expect(on).toHaveText(activo)
      await expect(on).toHaveAttribute('aria-current', /^(page|true)$/)
    } else {
      await expect(barra.locator('a.mh-on')).toHaveCount(0)
    }

    // La barra queda pegada abajo y el contenido no queda tapado por ella:
    // en el mapa #app-body termina donde empieza la barra; en el resto el
    // body reserva hueco al final.
    const geometria = await page.evaluate(() => {
      const bar = document.querySelector('.mh-bottom')!.getBoundingClientRect()
      const appBody = document.querySelector('#app-body')?.getBoundingClientRect()
      const sidebar = document.querySelector('#sidebar')?.getBoundingClientRect()
      return {
        barTop: bar.top, barBottom: bar.bottom, barHeight: bar.height,
        innerHeight: window.innerHeight,
        appBottom: appBody?.bottom ?? null,
        sidebarBottom: sidebar?.bottom ?? null,
        paddingBottom: parseFloat(getComputedStyle(document.body).paddingBottom),
        esMapa: document.body.classList.contains('fuel-map-page'),
      }
    })
    expect(Math.abs(geometria.barBottom - geometria.innerHeight)).toBeLessThanOrEqual(1)
    expect(geometria.barHeight).toBeGreaterThanOrEqual(56)
    if (geometria.esMapa) {
      expect(geometria.appBottom!).toBeLessThanOrEqual(geometria.barTop + 1)
      if (geometria.sidebarBottom !== null) expect(geometria.sidebarBottom).toBeLessThanOrEqual(geometria.barTop + 1)
    } else {
      expect(geometria.paddingBottom).toBeGreaterThanOrEqual(56)
    }

    // Un solo acceso «Tu municipio» visible y táctiles de la cabecera ≥44px.
    const tactiles = await page.evaluate(() => {
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
      }
      const chips = [...document.querySelectorAll('.masthead .mh-location')].filter(visible)
      const controles = [...document.querySelectorAll('.masthead .mh-local summary, .masthead #municipio-busqueda, .masthead #municipio-form button')]
        .filter(visible).map(el => el.getBoundingClientRect().height)
      return { chips: chips.length, chipAlto: chips[0]?.getBoundingClientRect().height ?? null, controles }
    })
    expect(tactiles.chips).toBeLessThanOrEqual(1)
    if (tactiles.chipAlto !== null) expect(tactiles.chipAlto).toBeGreaterThanOrEqual(44)
    for (const alto of tactiles.controles) expect(alto).toBeGreaterThanOrEqual(44)
  })
}

test('alias /mapa y /todas redirigen a Mapa y Todas', async ({ page }) => {
  const mapa = await page.request.get('/mapa', { maxRedirects: 0 })
  expect(mapa.status()).toBe(301)
  expect(mapa.headers()['location']).toContain('/cerca')
  const todas = await page.request.get('/todas', { maxRedirects: 0 })
  expect(todas.status()).toBe(301)
  expect(todas.headers()['location']).toContain('/servicios/')
})

test('404 con cabecera para quien navega y JSON para la API', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const respuesta = await page.goto('/esta-ruta-no-existe')
  expect(respuesta?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Esta página no existe')
  await expect(page.locator('.mh-bottom')).toBeVisible()
  await expect(page.locator('.mh-nav')).toBeHidden()

  // El servidor local de CI limita peticiones (429) de forma intermitente al
  // final de la suite; se reintenta con espera, como en politica-lectura.
  let api = await page.request.get('/api/esta-ruta-no-existe')
  for (let intento = 0; api.status() === 429 && intento < 5; intento++) {
    await page.waitForTimeout(2000 * (intento + 1))
    api = await page.request.get('/api/esta-ruta-no-existe')
  }
  expect(api.status()).toBe(404)
  expect(api.headers()['content-type']).toContain('application/json')
  expect(await api.json()).toEqual({ error: 'not_found' })
})
