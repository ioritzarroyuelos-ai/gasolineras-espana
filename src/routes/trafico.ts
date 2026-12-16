import type { Context, Hono } from 'hono'
import type { Env } from '../index'
import { cargaTraficoSct, SCT_FUENTE, type SctIO } from '../lib/trafico-sct'
import { cargaTraficoDatex, DGT_FUENTE, DTGV_FUENTE, type TraficoIO } from '../lib/trafico-datex'
import type { FuenteTrafico } from '../../scripts/lib/trafico-datex.mjs'
import { canonicalBase, genNonce } from '../lib/runtime'
import { landingHeaders } from '../html/landing'
import { buildTraficoIndexPage, buildTraficoPage } from '../html/trafico'

async function sourceCache(): Promise<SctIO['cache']> {
  try { if (typeof caches !== 'undefined') return await caches.open('trafico-sct-v1') } catch {}
}

async function datexCache(): Promise<TraficoIO['cache']> {
  try { if (typeof caches !== 'undefined') return await caches.open('trafico-datex-v1') } catch {}
}

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function registerTraficoRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/trafico', c => c.redirect('/trafico/' + new URL(c.req.url).search, 301))
  // Sección general: cada administración con su cobertura y su hora (DGT red
  // estatal, Dirección de Tráfico del Gobierno Vasco y SCT en Cataluña).
  // El buscador filtra los partes DGT/DT-GV por carretera, municipio o
  // provincia en el servidor; Cataluña conserva su página completa.
  app.get('/trafico/', async c => {
    const nonce = genNonce()
    const query = (c.req.query('q') || '').slice(0, 70).trim()
    const cache = await datexCache()
    const [dgt, dtgv, sct] = await Promise.all([
      cargaTraficoDatex('dgt', { cache }).catch(() => null),
      cargaTraficoDatex('dt-gv', { cache }).catch(() => null),
      cargaTraficoSct({ cache: await sourceCache() }).catch(() => null),
    ])
    const needle = fold(query)
    const todos = query.length >= 2 ? [
      ...(dgt?.items || []).map(item => ({ item, fuente: 'Red estatal · DGT' })),
      ...(dtgv?.items || []).map(item => ({ item, fuente: 'País Vasco · Dirección de Tráfico del Gobierno Vasco' })),
    ].filter(({ item }) => fold([item.carretera, item.municipio, item.provincia, item.tipo].filter(Boolean).join(' ')).includes(needle)) : []
    return new Response(buildTraficoIndexPage({
      nonce, canonical: canonicalBase(c) + '/trafico/', dgt, dtgv, sct, query,
      resultados: todos.slice(0, 100), totalResultados: todos.length,
    }), { headers: { ...landingHeaders(nonce), 'Cache-Control': 'no-store' } })
  })
  app.get('/trafico/cataluna', async c => {
    const nonce = genNonce(), data = await cargaTraficoSct({ cache: await sourceCache() }).catch(() => null)
    return new Response(buildTraficoPage({ nonce, canonical: canonicalBase(c) + '/trafico/cataluna', data }), {
      status: data ? 200 : 503, headers: { ...landingHeaders(nonce), 'Cache-Control': 'no-store' },
    })
  })
  app.get('/trafico/cataluna/', c => c.redirect('/trafico/cataluna', 301))
  app.get('/api/trafico/cataluna', async c => {
    c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff')
    if (new URL(c.req.url).search) return c.json({ error: 'Esta consulta cubre Cataluña y no necesita tu ubicación.' }, 400)
    try {
      const data = await cargaTraficoSct({ cache: await sourceCache() })
      return c.json({ ...data, evaluadoEn: new Date().toISOString() })
    } catch {
      return c.json({ error: 'No se puede comprobar el tráfico de Cataluña ahora. Consulta el estado publicado por el SCT.', fuenteUrl: SCT_FUENTE }, 503)
    }
  })
  // Partes DATEX II normalizados en el servidor (caché de 3 minutos): el
  // navegador nunca descarga el XML completo de la fuente.
  const datexApi = (fuente: FuenteTrafico, cobertura: string, fuenteUrl: string) =>
    async (c: Context<{ Bindings: Env }>) => {
      c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff')
      if (new URL(c.req.url).search) return c.json({ error: 'Esta consulta cubre ' + cobertura + ' y no necesita tu ubicación.' }, 400)
      try {
        const data = await cargaTraficoDatex(fuente, { cache: await datexCache() })
        return c.json({ ...data, evaluadoEn: new Date().toISOString() })
      } catch {
        return c.json({ error: 'No se puede comprobar el tráfico de ' + cobertura + ' ahora. Consulta el parte publicado por la fuente oficial.', fuenteUrl }, 503)
      }
    }
  app.get('/api/trafico/dgt', datexApi('dgt', 'la red estatal', DGT_FUENTE))
  app.get('/api/trafico/pais-vasco', datexApi('dt-gv', 'el País Vasco', DTGV_FUENTE))
}
