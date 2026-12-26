import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Página real servida por la ruta; el parte lo trae Renfe en vivo, así que
// se comprueban estructura y límites, no cifras concretas de un momento.
for (const width of [390, 1280]) test('Renfe y Cercanías legible y accesible a ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  const response = await page.goto('/transporte/renfe')
  expect([200, 503]).toContain(response?.status())
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Renfe y Cercanías')
  await expect(page.locator('.rn-status')).toContainText(/Parte de Renfe|No se puede comprobar el parte de Renfe/)
  await expect(page.getByRole('link', { name: 'Estaciones de tren en el mapa' })).toHaveAttribute('href', '/cerca?categorias=trenes')
  await expect(page.locator('.rn-source')).toContainText('Renfe Data')
  await expect(page.locator('.rn-source')).toContainText('CC BY 4.0')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect((await new AxeBuilder({ page }).include('.rn-main').analyze()).violations).toEqual([])
  expect(errors).toEqual([])
})
