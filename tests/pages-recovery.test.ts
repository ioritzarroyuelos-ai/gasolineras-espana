import { describe, expect, it } from 'vitest'
import app from '../src/index'
import { pagesWorkerIncludes } from '../scripts/lib/pages-includes.mjs'
import { pagesFallbackFiles } from '../scripts/lib/pages-fallback.mjs'

const included = (path: string) => pagesWorkerIncludes.some(rule =>
  rule.endsWith('*') ? path.startsWith(rule.slice(0, -1)) : path === rule
)

describe('rutas dinámicas de Pages', () => {
  it('conserva todos los handlers Hono, también los JSON sometidos a veda', () => {
    const missing = app.routes
      .filter(route => route.method !== 'ALL')
      .map(route => route.path.replace(/:[^/]+/g, 'ejemplo'))
      .filter(path => !included(path))
    expect(missing).toEqual([])
    expect(included('/data/politica/generales.json')).toBe(true)
  })

  it('no usa funciones para assets estáticos ni rutas no registradas fuera de los grupos', () => {
    for (const path of ['/data/snapshot-meta.json', '/data/history/index.json', '/static/app.js', '/favicon.ico', '/ruta-inexistente']) {
      expect(included(path), path).toBe(false)
    }
  })
})

describe('respaldo al agotar funciones de Pages', () => {
  it('genera portada, Gasolineras y Estado con fecha real y el enlace oficial', () => {
    const files = pagesFallbackFiles({ ministryDate: '09/12/2026 8:03:58' })
    expect(files.map(f => f.file)).toEqual(['index.html', 'gasolineras/index.html', 'status.html', '404.html'])
    for (const { content } of files.slice(0, 3)) {
      expect(content).toContain('9 de diciembre de 2026')
      expect(content).toContain('8:03')
      expect(content).toContain('Puede estar desactualizada')
      expect(content).toContain('https://geoportalgasolineras.es/')
      expect(content).not.toContain('<script')
    }
  })

  it('entrega un 404 propio para que una API ausente no reciba la portada con 200', () => {
    const page = pagesFallbackFiles(null).find(f => f.file === '404.html')
    expect(page?.content).toContain('Página no disponible')
    expect(page?.content).toContain('content="noindex"')
    expect(page?.content).not.toContain('Estás viendo la versión básica')
  })

  it('no inventa una fecha si falta o no es válida', () => {
    const bad = pagesFallbackFiles({ ministryDate: '<script>no</script>' })
    expect(bad[0].content).toContain('No se puede confirmar la fecha')
    expect(bad[0].content).not.toContain('<script')
  })
})
