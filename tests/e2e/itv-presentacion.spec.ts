import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('el buscador y los enlaces provinciales de ITV llevan a los mismos centros', async ({ page }) => {
  for (const [municipio,provincia,cantidad] of [
    ['Vitoria-Gasteiz','alava',1], ['Alcalá de Henares','madrid',3],
    ['Mejorada del Campo','madrid',1], ['San Pedro del Pinatar','murcia',3],
  ] as const) {
    await page.goto('/itv/' + provincia)
    const enlace = page.getByRole('navigation', { name:'Municipios con ITV' }).getByRole('link', {name:municipio+' '+cantidad, exact:true})
    const ruta = await enlace.getAttribute('href')
    await enlace.click()
    const centros = page.locator('article.card')
    await expect(centros).toHaveCount(cantidad)
    const direcciones = await centros.locator(':scope > p:first-of-type').allTextContents()
    expect(new Set(direcciones).size).toBe(cantidad)
    await page.goto('/itv/')
    const campo = page.getByRole('combobox', { name:'Buscar municipio o provincia' })
    await campo.fill(municipio)
    await campo.press('Enter')
    await expect(page).toHaveURL(new URL(ruta!,page.url()).href)
    await expect(centros.locator(':scope > p:first-of-type')).toHaveText(direcciones)
  }
})

test('los botones de llamada y mapa distinguen Dos Mares, Caravaca e Islazul', async ({ page }) => {
  await page.goto('/itv/murcia/san-pedro-del-pinatar')
  const dosMares = page.locator('article.card').filter({hasText:'Artero Guirao'})
  await expect(dosMares.locator('[href="tel:699477323"]')).toBeVisible()
  await expect(dosMares.getByRole('link',{name:'Buscar dirección en el mapa'})).toHaveAttribute('href',/Artero%20Guirao/)
  await expect(dosMares).not.toContainText('Teléfono y ubicación')
  await expect(page.locator('.cards')).not.toContainText(/Calasparra/i)
  await page.goto('/itv/murcia/caravaca-de-la-cruz')
  await expect(page.locator('article.card').filter({hasText:/Calasparra/i}).locator('[href="tel:868784646"]')).toBeVisible()
  await page.goto('/itv/madrid/madrid')
  const islazul = page.locator('article.card').filter({hasText:/Treseta, 23/i})
  await expect(islazul.locator('a[href^="tel:"]')).toHaveAttribute('href','tel:915083361')
})

test('las fichas de ITV tienen teléfonos separados, nombre y destino', async ({ page }) => {
  await page.goto('/itv/zaragoza/utebo')
  const card = page.locator('article.card').first()
  await expect(card.getByRole('heading', { level: 3 })).toBeVisible()
  const telefonos = card.locator('a[href^="tel:"]')
  expect(await telefonos.count()).toBeGreaterThan(0)
  for (const link of await telefonos.all()) expect(await link.getAttribute('href')).toMatch(/^tel:[6789]\d{8}$/)
  const destino = card.getByRole('link', { name: /Cómo llegar|Buscar dirección en el mapa/ })
  await expect(destino).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\//)
  if ((await destino.getAttribute('href'))?.includes('/search/')) {
    await expect(destino).toHaveText('Buscar dirección en el mapa')
    await expect(card).toContainText('Ubicación exacta pendiente de confirmar')
  }
})

test('precios: elegir diésel funciona sin JavaScript y ordena los importes', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  await page.goto((test.info().project.use.baseURL || 'http://127.0.0.1:8788') + '/itv/precios')
  await page.getByLabel('Combustible del coche').selectOption('diesel')
  await page.getByRole('button', { name: 'Comparar', exact: true }).click()
  await expect(page).toHaveURL(/combustible=diesel/)
  await expect(page.getByRole('heading', { name: 'Precios para diésel' })).toBeVisible()
  const importes = (await page.locator('.precios .precio-linea b').allTextContents()).map(x => Number(x.replace(' €', '').replace(',', '.')))
  const pendientes = await page.locator('.precios .pendiente').count()
  await expect(page.locator('.precio-box').filter({has:page.locator('.pendiente')}).locator('.precio-linea b, .precio-desg')).toHaveCount(0)
  expect(importes.length + pendientes).toBe(await page.locator('.precios .precio-box').count())
  expect(importes.length + pendientes).toBeGreaterThan(0)
  expect(importes).toEqual([...importes].sort((a, b) => a - b))
  await context.close()
})

test('ITV móvil: cabecera compacta, precios legibles y sin desbordar', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    for (const route of ['/itv/', '/itv/zaragoza/utebo', '/itv/precios']) {
      await page.goto(route)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      const header = await page.locator('.masthead').boundingBox()
      // Google conserva su nombre completo; el municipio ocupa su propia fila.
      await expect(page.locator('#btn-login')).toBeVisible()
      expect(header!.height).toBeLessThan(200)
      if (route === '/itv/') {
        // Calendario y borrado sólo existen visualmente después de guardar:
        // abrimos ese estado real antes de medir también sus áreas táctiles.
        await expect(page.locator('#itv-recordatorio-controles')).toBeVisible()
        await page.locator('#itv-recordatorio-fecha').fill((new Date().getUTCFullYear() + 1) + '-06-15')
        await page.getByRole('button', { name: 'Guardar fecha', exact: true }).click()
        await expect(page.locator('#itv-recordatorio-calendario')).toBeVisible()
        await expect(page.locator('#itv-recordatorio-borrar')).toBeVisible()
      }
      // Sólo tienen superficie táctil los controles del estado visible. El
      // recorrido de vincular/activar/cancelar Telegram se mide en su prueba.
      for (const boton of await page.locator('main .btn:visible').all()) expect((await boton.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (width === 390 && route === '/itv/precios') await page.screenshot({ path: test.info().outputPath('itv-precios-movil.png') })
    }
  }
})

test('ITV: accesibilidad y ausencia de errores de navegador', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  for (const route of ['/itv/', '/itv/zaragoza/utebo', '/itv/precios']) {
    await page.goto(route)
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    expect(results.violations).toEqual([])
    expect(await page.locator('[style]').count()).toBe(0)
  }
  expect(errors).toEqual([])
})

test('la navegación móvil es la barra inferior en todas las secciones', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/itv/')
    // La navegación superior antigua no reaparece en secciones compactas.
    await expect(page.getByRole('navigation', { name: 'Secciones' })).toBeHidden()
    const barra = page.getByRole('navigation', { name: 'Acceso rápido' })
    const links = barra.getByRole('link')
    await expect(barra).toBeVisible()
    await expect(links).toHaveCount(5)
    // ITV vive bajo «Todas» en la barra inferior.
    await expect(barra.locator('a.mh-on')).toHaveText('Todas')
    await expect(barra.locator('a.mh-on')).toHaveAttribute('aria-current', 'true')
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await links.first().focus()
    for (let i = 0; i < await links.count(); i++) {
      if (i) await page.keyboard.press('Tab')
      await expect(links.nth(i)).toBeFocused()
      await expect(links.nth(i)).toBeInViewport({ ratio: 1 })
      expect((await links.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect((await page.locator('.masthead').boundingBox())!.height).toBeLessThan(200)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  }
})


