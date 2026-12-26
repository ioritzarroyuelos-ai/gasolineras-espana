import type { Hono } from 'hono'
import type { Env } from '../index'
import { cargaRenfe, RENFE_FUENTE, type RenfeIO } from '../lib/renfe'
import { canonicalBase, genNonce } from '../lib/runtime'
import { landingHeaders } from '../html/landing'
import { buildRenfePage } from '../html/renfe'

async function sourceCache(): Promise<RenfeIO['cache']> {
  try { if (typeof caches !== 'undefined') return await caches.open('renfe-v1') } catch {}
}

export function registerRenfeRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/transporte/renfe/', c => c.redirect('/transporte/renfe', 301))
  app.get('/transporte/renfe', async c => {
    const nonce = genNonce(), data = await cargaRenfe({ cache: await sourceCache() }).catch(() => null)
    return new Response(buildRenfePage({ nonce, canonical: canonicalBase(c) + '/transporte/renfe', data }), { status: data ? 200 : 503, headers: landingHeaders(nonce) })
  })
  // Parte nacional de Renfe: no necesita la ubicación de nadie.
  app.get('/api/renfe', async c => {
    c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff')
    if (new URL(c.req.url).search) return c.json({ error: 'Este parte cubre toda la red de Renfe y no necesita tu ubicación.' }, 400)
    try {
      const data = await cargaRenfe({ cache: await sourceCache() })
      return c.json({ ...data, evaluadoEn: new Date().toISOString() })
    } catch {
      return c.json({ error: 'No se puede comprobar el parte de Renfe ahora. Consulta Renfe o inténtalo más tarde.', fuenteUrl: RENFE_FUENTE }, 503)
    }
  })
}
