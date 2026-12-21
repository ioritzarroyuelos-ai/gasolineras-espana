import type { Hono } from 'hono'
import type { Env } from '../index'
import { cargaRadares, RADARES_FUENTE, type RadaresIO } from '../lib/radares'

async function sourceCache(): Promise<RadaresIO['cache']> {
  try { if (typeof caches !== 'undefined') return await caches.open('radares-v1') } catch {}
}

export function registerRadaresRoutes(app: Hono<{ Bindings: Env }>): void {
  // Inventario nacional de la red estatal: no necesita la ubicación de nadie.
  // Lo consume el mapa único (/cerca, categoría «Radares fijos y de tramo»).
  app.get('/api/radares', async c => {
    c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff')
    if (new URL(c.req.url).search) return c.json({ error: 'Esta consulta cubre la red estatal y no necesita tu ubicación.' }, 400)
    try {
      const data = await cargaRadares({ cache: await sourceCache() })
      return c.json({ ...data, evaluadoEn: new Date().toISOString() })
    } catch {
      return c.json({ error: 'No se puede comprobar el inventario de radares ahora. Consulta el conjunto publicado por la DGT.', fuenteUrl: RADARES_FUENTE }, 503)
    }
  })
}
