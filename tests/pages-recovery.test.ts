import { describe, expect, it } from 'vitest'
import app from '../src/index'
import { pagesWorkerIncludes } from '../scripts/lib/pages-includes.mjs'
import { isPagesFallback, pagesFallbackFiles } from '../scripts/lib/pages-fallback.mjs'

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
    expect(included('/farmacias')).toBe(true)
    expect(included('/farmacias/')).toBe(true)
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
    expect(files.map(f => f.file)).toEqual(['index.html', 'gasolineras/index.html', 'status.html', 'farmacias/index.html', '404.html'])
    for (const { content } of files.slice(0, 3)) {
      expect(content).toContain('9 de diciembre de 2026')
      expect(content).toContain('8:03')
      expect(content).toContain('Puede estar desactualizada')
      expect(content).toContain('https://geoportalgasolineras.es/')
      expect(content).not.toContain('<script')
    }
  })

  it('ofrece las fuentes de guardia sin reproducir horarios ni pedir ubicación', () => {
    const files = pagesFallbackFiles({ ministryDate: '09/12/2026 8:03:58' })
    const pharmacy = files.find(f => f.file === 'farmacias/index.html')!.content
    for (const file of ['index.html', 'status.html']) {
      expect(files.find(f => f.file === file)?.content).toContain('href="/farmacias/"')
    }
    expect(pharmacy).toContain('no puede confirmar qué farmacias están de guardia')
    expect(pharmacy).toContain('href="https://www.farmaceuticos.com/farmacias-de-guardia/"')
    expect(pharmacy).toContain('href="https://www.cofbizkaia.eus/farmacia_de_guardia/"')
    expect(pharmacy).not.toMatch(/<script|<iframe|<form|\/api\/|Abierta ahora|Última captura publicada|geoportalgasolineras/i)
  })

  it('distingue el HTML estático de las páginas normales y los errores 404', () => {
    for (const { file, content } of pagesFallbackFiles(null)) {
      expect(isPagesFallback(content)).toBe(file !== '404.html')
    }
    expect(isPagesFallback('<main><h1>Farmacias de guardia</h1></main>')).toBe(false)
  })

  it('entrega un 404 propio para que una API ausente no reciba la portada con 200', () => {
    const page = pagesFallbackFiles(null).find(f => f.file === '404.html')
    expect(page?.content).toContain('Esta página no existe')
    expect(page?.content).toContain('content="noindex"')
    expect(page?.content).not.toContain('Estás viendo la versión básica')
  })

  it('no inventa una fecha si falta o no es válida', () => {
    const bad = pagesFallbackFiles({ ministryDate: '<script>no</script>' })
    expect(bad[0].content).toContain('No se puede confirmar la fecha')
    expect(bad[0].content).not.toContain('<script')
  })
})
