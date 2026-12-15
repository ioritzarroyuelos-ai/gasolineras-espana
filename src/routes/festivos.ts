// Festivos y calendario laboral (BOE): /festivos/ con buscador de municipio
// sin JavaScript, calendario por comunidad y API JSON del mismo dato.
import type { Hono } from 'hono'
import type { Env } from '../index'
import { canonicalBase, genNonce, loadSnapshot } from '../lib/runtime'
import { landingHeaders } from '../html/landing'
import { buildFestivosPage } from '../html/festivos'
import { buscaLocalidades, type LocalidadIndex } from '../lib/localidades'
import {
  FESTIVOS_ANIOS, FESTIVOS_FUENTES, NOTAS_TERRITORIO, TERRITORIOS,
  festivosTerritorio, hoyLocal, proximoFestivo, territorioDeMunicipio,
} from '../lib/festivos'

export function registerFestivosRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/festivos', c => c.redirect('/festivos/' + new URL(c.req.url).search, 301))
  app.get('/festivos/', async c => {
    const url = new URL(c.req.url)
    const ine = url.searchParams.get('municipio') || undefined
    const territorioParam = url.searchParams.get('territorio') || undefined
    const query = (url.searchParams.get('q') || '').slice(0, 70) || undefined
    let municipio: LocalidadIndex | undefined
    let encontrados: LocalidadIndex[] | undefined
    if (ine || query) {
      const all = await loadSnapshot<LocalidadIndex[]>(c.req.url, 'localidades-index.json', c.env.ASSETS) || []
      if (ine) {
        municipio = all.find(m => m.ine === ine)
        if (!municipio) return c.notFound()
      }
      if (query) encontrados = buscaLocalidades(all, query)
    }
    const territorio = municipio
      ? territorioDeMunicipio(municipio.ine)
      : TERRITORIOS.find(t => t.id === territorioParam)
    if (territorioParam && !municipio && !territorio) return c.notFound()
    const nonce = genNonce()
    const canonical = canonicalBase(c) + '/festivos/' + (territorio && !municipio ? '?territorio=' + territorio.id : '')
    return new Response(buildFestivosPage({
      nonce, canonical, hoy: hoyLocal(municipio?.ine), municipio, territorio, query, encontrados,
    }), { headers: landingHeaders(nonce) })
  })
  app.get('/api/festivos', async c => {
    c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff')
    const url = new URL(c.req.url)
    const ine = url.searchParams.get('municipio') || undefined
    const territorioParam = url.searchParams.get('territorio') || undefined
    if ([...url.searchParams.keys()].some(k => k !== 'municipio' && k !== 'territorio')) {
      return c.json({ error: 'Usa ?municipio=CODIGO_INE o ?territorio=ID.' }, 400)
    }
    const territorio = ine ? territorioDeMunicipio(ine) : TERRITORIOS.find(t => t.id === territorioParam)
    if ((ine || territorioParam) && !territorio) return c.json({ error: 'Municipio o territorio no encontrado.' }, 404)
    const hoy = hoyLocal(ine)
    return c.json({
      schema: 1,
      hoy,
      territorio: territorio || null,
      proximo: proximoFestivo(ine, hoy) || null,
      anios: FESTIVOS_ANIOS.map(anio => ({
        anio,
        fuente: FESTIVOS_FUENTES.find(f => f.anio === anio),
        festivos: territorio ? festivosTerritorio(territorio.id, anio) : [],
        nota: territorio ? NOTAS_TERRITORIO[territorio.id]?.[anio] || null : null,
      })),
      warnings: [
        'Fiestas nacionales y autonómicas según la relación anual del BOE. No incluye las dos fiestas locales de cada municipio: se publican en el boletín oficial de cada comunidad autónoma o provincia y no hay una fuente oficial única que las reúna.',
        ...(territorio ? [] : ['Sin municipio ni territorio solo se da el próximo festivo común a toda España; en tu comunidad puede haber otro antes.']),
      ],
    })
  })
}
