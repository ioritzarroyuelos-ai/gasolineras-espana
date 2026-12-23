import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Amanecer y atardecer en la ficha de Tiempo: cálculo local desde las
// coordenadas del municipio, con la precisión aproximada etiquetada.
test.beforeEach(async ({ page }, info) => {
  test.skip(info.config.metadata.live === true, 'Se verifica en producción aparte; no es evidencia en vivo.')
  await page.setViewportSize({ width: 390, height: 900 })
})

test('la ficha de Tiempo muestra el sol de hoy con sus límites', async ({ page }) => {
  await page.goto('/tiempo/madrid/madrid')
  const sol = page.locator('section[aria-labelledby="sol"]')
  await expect(sol).toContainText('Sol hoy en Madrid')
  await expect(sol).toContainText(/Amanece\s*\d{2}:\d{2}/)
  await expect(sol).toContainText(/Atardece\s*\d{2}:\d{2}/)
  await expect(sol).toContainText(/Horas de luz\s*\d+ h \d{2} min/)
  await expect(sol).toContainText('aproximada al minuto')
  await expect(sol).toContainText('sin relieve ni edificios')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect((await new AxeBuilder({ page }).include('section[aria-labelledby="sol"]').analyze()).violations).toEqual([])
})
