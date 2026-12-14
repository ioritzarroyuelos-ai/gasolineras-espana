import type { Hono } from 'hono'
import type { Env } from '../index'
import { cargaCalidadAire, AIRE_FUENTE, type AireIO } from '../lib/calidad-aire'

async function sourceCache(): Promise<AireIO['cache']> {
  try { if (typeof caches !== 'undefined') return await caches.open('calidad-aire-v1') } catch {}
}

export function registerCalidadAireRoutes(app: Hono<{ Bindings: Env }>): void {
  // Parte nacional de la última hora: no necesita la ubicación de nadie.
  // Lo consumen el mapa único (/cerca, categoría «Calidad del aire») y la
  // ficha de Tiempo, que elige la estación más cercana en el servidor.
  app.get('/api/calidad-aire', async c => {
    c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff')
    if (new URL(c.req.url).search) return c.json({ error: 'Esta consulta cubre toda España y no necesita tu ubicación.' }, 400)
    try {
      const data = await cargaCalidadAire({ cache: await sourceCache() })
      return c.json({ ...data, evaluadoEn: new Date().toISOString() })
    } catch {
      return c.json({ error: 'No se puede comprobar la calidad del aire ahora. Consulta el índice publicado por MITECO.', fuenteUrl: AIRE_FUENTE }, 503)
    }
  })
}
