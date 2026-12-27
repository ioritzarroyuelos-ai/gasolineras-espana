import type { Hono } from 'hono'
import type { Env } from '../index'
import { cargaEffis, cargaImagenPeligro, EFFIS_FUENTE, type EffisIO } from '../lib/effis'
import { canonicalBase, genNonce } from '../lib/runtime'
import { landingHeaders } from '../html/landing'
import { buildIncendiosPage } from '../html/incendios'

async function sourceCache(): Promise<EffisIO['cache']> {
  try { if (typeof caches !== 'undefined') return await caches.open('effis-v1') } catch {}
}

export function registerIncendiosRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/incendios/', c => c.redirect('/incendios', 301))
  app.get('/incendios', async c => {
    const nonce = genNonce(), data = await cargaEffis({ cache: await sourceCache() }).catch(() => null)
    return new Response(buildIncendiosPage({ nonce, canonical: canonicalBase(c) + '/incendios', data }), { status: data ? 200 : 503, headers: landingHeaders(nonce) })
  })
  // Parte nacional de EFFIS: no necesita la ubicación de nadie.
  app.get('/api/incendios', async c => {
    c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff')
    if (new URL(c.req.url).search) return c.json({ error: 'Este parte cubre toda España y no necesita tu ubicación.' }, 400)
    try {
      const data = await cargaEffis({ cache: await sourceCache() })
      return c.json({ ...data, evaluadoEn: new Date().toISOString() })
    } catch {
      return c.json({ error: 'No se puede comprobar el parte de EFFIS ahora. Consulta el visor oficial o inténtalo más tarde. Si ves humo o fuego, llama al 112.', fuenteUrl: EFFIS_FUENTE }, 503)
    }
  })
  for (const [ruta, tipo] of [['/api/incendios/mapa-peligro.png', 'mapa'], ['/api/incendios/leyenda-peligro.png', 'leyenda']] as const) {
    app.get(ruta, async () => {
      try {
        const bytes = await cargaImagenPeligro({}, tipo)
        return new Response(bytes, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=1800', 'X-Content-Type-Options': 'nosniff' } })
      } catch {
        return new Response('No se puede comprobar el mapa de peligro de EFFIS ahora.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
      }
    })
  }
}
