import type { Hono } from 'hono'
import type { Env } from '../index'
import { cargaZbe, ZBE_FUENTE, type ZbeIO } from '../lib/zbe'

async function sourceCache(): Promise<ZbeIO['cache']> {
  try { if (typeof caches !== 'undefined') return await caches.open('zbe-v1') } catch {}
}

export function registerZbeRoutes(app: Hono<{ Bindings: Env }>): void {
  // Zonas publicadas por la DGT en el NAP: no necesita la ubicación de nadie.
  // Lo consume el mapa único (/cerca, categoría «Zonas de bajas emisiones»).
  app.get('/api/zbe', async c => {
    c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff')
    if (new URL(c.req.url).search) return c.json({ error: 'Esta consulta cubre las zonas publicadas por la DGT y no necesita tu ubicación.' }, 400)
    try {
      const data = await cargaZbe({ cache: await sourceCache() })
      return c.json({ ...data, evaluadoEn: new Date().toISOString() })
    } catch {
      return c.json({ error: 'No se pueden comprobar las zonas de bajas emisiones ahora. Esto no significa que no haya zonas restringidas: consulta el conjunto publicado por la DGT y la ordenanza de tu municipio.', fuenteUrl: ZBE_FUENTE }, 503)
    }
  })
}
