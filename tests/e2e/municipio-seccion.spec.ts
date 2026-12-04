// El buscador de la cabecera existe en todas las secciones y, al elegir un
// municipio, deja al visitante en esa sección (la ficha municipal si existe).
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function abrirBuscador(page: Page) {
  const summary = page.locator('details.mh-local summary')
  if (await summary.count()) await summary.click()
  await expect(page.locator('#municipio-busqueda')).toBeVisible()
}

async function elegir(page: Page, consulta: string, nombre: string) {
  await abrirBuscador(page)
  const espera = page.waitForResponse(response => response.url().includes('/api/localidades?q='), { timeout: 20_000 })
  await page.locator('#municipio-busqueda').fill(consulta)
  const respuesta = await espera
  expect(respuesta.ok(), await respuesta.text()).toBeTruthy()
  const link = page.locator('#municipio-resultados').getByRole('link', { name: nombre, exact: true })
  await expect(link).toBeVisible({ timeout: 15_000 })
  const ine = await link.getAttribute('data-municipio')
  await link.scrollIntoViewIfNeeded()
  await link.click()
  return ine!
}

test('elegir municipio mantiene la sección y la navegación móvil muestra la sección activa', async ({ page }) => {
  test.setTimeout(120_000)
  const madrid = await (await page.request.get('/api/localidad/28079')).json()
  const ficha = (titulo: string) => madrid.servicios.find((s: { titulo: string; url: string }) => s.titulo === titulo).url as string
  const casos = [
    { ruta: '/gasolineras/', titulo: 'Gasolineras' },
    { ruta: '/farmacias/', titulo: 'Farmacias de guardia' },
    { ruta: '/farmacias/guardia', titulo: 'Farmacias de guardia' },
    { ruta: '/tiempo/', titulo: 'El tiempo' },
    { ruta: '/itv/', titulo: 'ITV' },
    { ruta: '/cerca', titulo: '' },
    { ruta: '/deportes/', titulo: '' },
  ]

  for (const caso of casos) {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(caso.ruta)
    await page.evaluate(() => document.fonts.ready)
    const encaja = await page.evaluate(() => {
      const scroller = document.querySelector('.mh-nav')
      const link = scroller?.querySelector('[aria-current="page"]') as HTMLElement | null
      if (!scroller || !link) return { ok: false, texto: '' }
      const nav = scroller.getBoundingClientRect()
      const box = link.getBoundingClientRect()
      const izquierda = Math.max(nav.left, 0)
      const derecha = Math.min(nav.right, document.documentElement.clientWidth)
      return {
        ok: box.width > 0 && box.left >= izquierda - 1 && box.right <= derecha + 1
          && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
        texto: link.textContent || '',
      }
    })
    expect(encaja.ok, caso.ruta + ' · «' + encaja.texto + '»').toBe(true)
    expect(encaja.texto.length).toBeGreaterThan(2)

    const ine = await elegir(page, 'Madrid', 'Madrid · Madrid')
    expect(ine).toBe('28079')
    if (caso.titulo) {
      const destino = new URL(ficha(caso.titulo), page.url())
      await expect(page).toHaveURL(url => url.pathname === destino.pathname)
    } else if (caso.ruta.startsWith('/cerca')) {
      await expect(page).toHaveURL(url => url.pathname === '/cerca' && url.searchParams.get('municipio') === '28079')
    } else {
      await expect(page).toHaveURL(url => url.pathname === '/deportes/' && !url.searchParams.has('municipio'))
      await expect(page.locator('#municipio-elegido')).toHaveText('Tu municipio: Madrid')
    }
    expect(page.url()).not.toMatch(/\/\?municipio=/)

    await abrirBuscador(page)
    const axe = await new AxeBuilder({ page }).include('.masthead').withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(axe.violations.filter(v => v.impact === 'serious' || v.impact === 'critical'), caso.ruta).toEqual([])
  }

  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto(ficha('Gasolineras'))
  const ine = await elegir(page, 'Ávila', 'Ávila · Ávila')
  const avila = await (await page.request.get('/api/localidad/' + ine)).json()
  const gas = avila.servicios.find((s: { titulo: string; url: string }) => s.titulo === 'Gasolineras').url as string
  await expect(page).toHaveURL(url => url.pathname === new URL(gas, url).pathname && url.pathname.startsWith('/gasolineras/'))
  expect(page.url()).not.toContain('/?municipio=')
})

test('la portada y Mi día siguen eligiendo el municipio en su propia página', async ({ page }) => {
  await page.goto('/')
  await elegir(page, 'Madrid', 'Madrid · Madrid')
  await expect(page).toHaveURL(/\/\?municipio=28079$/)
  await expect(page.locator('#localidad-titulo')).toHaveText('Tu municipio: Madrid')
  await page.goto('/mi-dia')
  await elegir(page, 'Madrid', 'Madrid · Madrid')
  await expect(page).toHaveURL(/\/mi-dia\?municipio=28079$/)
})
