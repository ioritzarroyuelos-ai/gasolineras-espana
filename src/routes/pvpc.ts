import type { Hono } from 'hono'
import type { Env } from '../index'
import { cargaPvpc, PVPC_FUENTE, type PvpcIO } from '../lib/pvpc'

async function sourceCache(): Promise<PvpcIO['cache']> {
  try { if (typeof caches !== 'undefined') return await caches.open('pvpc-v1') } catch {}
}

export function registerPvpcRoutes(app: Hono<{ Bindings: Env }>): void {
  // Precios PVPC de hoy y, cuando Red Eléctrica los publica (~20:15), de
  // mañana. No necesita la ubicación de nadie: el precio es nacional.
  // Lo consume la tarjeta «Precio de la luz» de Mi día y la portada.
  app.get('/api/pvpc', async c => {
    // Respuesta idéntica para todo el mundo y con caché interna de 15 min:
    // se puede cachear en navegador/CDN y no presiona el límite de la API.
    c.header('Cache-Control', 'public, max-age=900, s-maxage=900'); c.header('X-Content-Type-Options', 'nosniff')
    if (new URL(c.req.url).search) return c.json({ error: 'El precio PVPC es nacional y no necesita tu ubicación.' }, 400)
    try {
      const data = await cargaPvpc({ cache: await sourceCache() })
      return c.json({ ...data, evaluadoEn: new Date().toISOString() })
    } catch {
      return c.json({ error: 'No se puede comprobar el precio de la luz ahora. Consulta los precios publicados por Red Eléctrica.', fuenteUrl: PVPC_FUENTE }, 503)
    }
  })
}
