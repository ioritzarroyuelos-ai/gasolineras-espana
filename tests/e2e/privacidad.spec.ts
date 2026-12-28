// /privacidad: pagina legal estatica. Tests mas simples que la home — solo
// validamos que renderiza, tiene enlace de vuelta y no viola reglas de axe
// (que deberian ser 0 porque son HTML semantico plano).

import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test.describe('Páginas legales', () => {
  test('/privacidad carga con titulo, contenido y enlace a inicio', async ({ page }) => {
    await page.goto('/privacidad')
    await expect(page).toHaveTitle(/Privacidad/i)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/privacidad/i)
    // Debe haber un enlace de regreso al inicio.
    const home = page.getByRole('link', { name: /inicio|volver|←|gasolineras/i }).first()
    await expect(home).toBeVisible()
  })

  test('/privacidad fuentes remite a /acerca en vez de listar fuentes', async ({ page }) => {
    await page.goto('/privacidad')
    const heading = page.getByRole('heading', { name: /de dónde salen los datos/i })
    await expect(heading).toBeVisible()
    // El párrafo que sigue al encabezado contiene el enlace a /acerca.
    // Buscamos dentro del <p> inmediatamente posterior para no confundirnos
    // con el enlace «Acerca y fuentes» que hay en el pie de página.
    const paragraph = heading.locator('xpath=following-sibling::p[1]')
    const link = paragraph.getByRole('link', { name: /acerca/i })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href', '/acerca')
    // Tras el párrafo viene otro <h2>, no una <ul> de fuentes como antes.
    const nextSibling = heading.locator('xpath=following-sibling::*[2]')
    await expect(nextSibling).toBeVisible()
    const tag = await nextSibling.evaluate(el => el.tagName.toLowerCase())
    expect(tag).not.toBe('ul')
  })

  test('/privacidad nombra servicios que pasan por el servidor', async ({ page }) => {
    await page.goto('/privacidad')
    const body = page.locator('body')
    // Servicios que se añadieron y deben aparecer
    await expect(body).toContainText('Red Eléctrica')
    await expect(body).toContainText('MITECO')
    await expect(body).toContainText('Renfe Data')
    await expect(body).toContainText('Moveuskadi')
    await expect(body).toContainText('Consorcio de Transportes de Bizkaia')
    await expect(body).toContainText('Punto de Acceso Nacional de la DGT')
    await expect(body).toContainText('Servei Català de Trànsit')
  })

  test('/privacidad sin violaciones de axe', async ({ page }) => {
    await page.goto('/privacidad')
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    const severe = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    if (severe.length) {
      // eslint-disable-next-line no-console
      console.log('axe violations /privacidad:', JSON.stringify(severe, null, 2))
    }
    expect(severe).toEqual([])
  })

  test('/cambios devuelve 404 (ruta eliminada)', async ({ page }) => {
    const res = await page.request.get('/cambios')
    expect(res.status()).toBe(404)
  })

  test('/api/health devuelve 200 o 503 con JSON valido', async ({ page }) => {
    const res = await page.request.get('/api/health')
    // 200 si el snapshot esta fresco, 503 si lleva >24h. Ambos son respuestas
    // legitimas — lo que NO debe pasar es un 500 o timeout.
    expect([200, 503]).toContain(res.status())
    const body = await res.json()
    expect(body).toHaveProperty('version')
    expect(body).toHaveProperty('ts')
    expect(body).toHaveProperty('stale')
  })
})
