import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Página real servida por la ruta; el parte lo trae EFFIS en vivo, así que
// se comprueban estructura y límites, no cifras concretas de un momento.
for (const width of [390, 1280]) test('Incendios EFFIS legible y accesible a ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  const response = await page.goto('/incendios')
  expect([200, 503]).toContain(response?.status())
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Incendios forestales')
  await expect(page.locator('.if-emergencia')).toContainText('112')
  await expect(page.locator('.if-status').last()).toContainText(/punto caliente|No se puede comprobar el parte de EFFIS/)
  await expect(page.getByRole('link', { name: 'Visor oficial EFFIS de situación actual' })).toHaveAttribute('href', /forest-fire\.emergency\.copernicus\.eu/)
  await expect(page.locator('.if-source')).toContainText('EFFIS')
  await expect(page.locator('.if-source')).toContainText('CC BY 4.0')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect((await new AxeBuilder({ page }).include('.if-main').analyze()).violations).toEqual([])
  expect(errors).toEqual([])
})
