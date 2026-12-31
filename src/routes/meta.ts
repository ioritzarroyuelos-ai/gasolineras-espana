// Rutas META/SEO: /robots.txt, /sitemap.xml, /sitemap-guardias.xml, /sitemap-tiempo.xml,
// /status y /privacidad. Extraido de index.tsx (B1). Importa infra de runtime. Los
// sitemaps agregan datos de TODOS los verticales (no es modulo hoja). legalPage vive
// anidado (solo lo usa /privacidad).
import type { Hono } from 'hono'
import type { Env, MinistryResponse } from '../index'
import { loadSnapshot, genNonce, resolveHost, resolveScheme, pageHeaders, slog } from '../lib/runtime'
import { APP_VERSION } from '../lib/version'
import { evaluateServices, type ServiceManifest } from '../lib/service-status'
import { serviceStatusHtml } from '../html/service-status'
import { BRAND } from '../lib/brand'
import { mastheadHtml, MASTHEAD_CSS } from '../html/masthead'
import { PORTAL_BASE_CSS } from '../html/ui-theme'
import { canonicalSite } from '../lib/pure'
import { PROVINCIAS, provinciaBySlug } from '../lib/provincias'
import { topMunicipiosInProvincia } from '../lib/municipios'
import { parseItv, provinciasConItv, municipiosConItv, estacionesDeProvincia, type ItvFile } from '../lib/itv'
import {
  guardiasFileForProvincia, parseGuardias, guardiasForProvincia,
  municipiosConGuardia, frescuraGuardia, GUARDIAS_TERRITORIO_BY_PROVINCIA,
  type GuardiasFile,
} from '../lib/guardias'
import type { MunicipioLista } from '../../scripts/lib/tiempo.mjs'
import { catalogoTiempo } from '../lib/tiempo-municipios'
import { ELECCIONES } from '../../scripts/lib/politica-catalogo.mjs'
import { idDeportivo, type IndiceDeportes } from '../lib/deportes'
import { validarIndiceDeportes } from '../../scripts/lib/deportes.mjs'

export function registerMetaRoutes(app: Hono<{ Bindings: Env }>): void {
app.get('/robots.txt', c => {
  const site = canonicalSite(c.env.PUBLIC_ORIGIN, resolveScheme(c), resolveHost(c))
  // Hosts NO canonicos (despliegues preview <hash>.pages.dev cuando hay
  // PUBLIC_ORIGIN): bloqueamos el rastreo entero para que Google no indexe
  // duplicados del sitio de produccion.
  if (!site.isCanonical) {
    return c.text('User-agent: *\nDisallow: /\n', 200, {
      'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600',
    })
  }
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    'Sitemap: ' + site.origin + '/sitemap.xml',
    'Sitemap: ' + site.origin + '/sitemap-guardias.xml',
    'Sitemap: ' + site.origin + '/sitemap-tiempo.xml',
    'Sitemap: ' + site.origin + '/sitemap-deportes.xml',
    '',
  ].join('\n')
  return c.text(body, 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' })
})

app.get('/sitemap-deportes.xml', async c => {
  const site = canonicalSite(c.env.PUBLIC_ORIGIN, resolveScheme(c), resolveHost(c))
  const copia = await loadSnapshot<IndiceDeportes>(c.req.url, 'deportes/index.json', c.env.ASSETS)
  let indice: IndiceDeportes | null = null
  try { indice = validarIndiceDeportes(copia) } catch { /* El mapa general sigue disponible sin inventar fichas. */ }
  const urls = ['deportes/', 'deportes/futbol', 'deportes/baloncesto', 'deportes/motor'].map(p => `<url><loc>${site.origin}/${p}</loc></url>`)
  if (indice?.version === 1 && Array.isArray(indice.competiciones)) for (const comp of indice.competiciones) {
    if (!idDeportivo(comp.id) || !comp.agenda.verificadoEn && !comp.clasificacion.verificadoEn) continue
    const fecha = [comp.agenda?.verificadoEn, comp.clasificacion?.verificadoEn].filter((d): d is string => !!d && Number.isFinite(Date.parse(d)) && Date.parse(d) <= Date.now()).sort().at(-1)
    urls.push(`<url><loc>${site.origin}/deportes/competicion/${comp.id}</loc>${fecha ? '<lastmod>' + new Date(fecha).toISOString() + '</lastmod>' : ''}</url>`)
  }
  return c.text('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls.join('') + '</urlset>', 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public,max-age=300' })
})

// ---- SEO: sitemap.xml (home + 52 provincias + TODOS los municipios con gasolinera + privacidad) ----
// Se incluyen TODOS los municipios con al menos una gasolinera (minStations:1,
// ~3.258 municipios) — decisión del usuario. Desde el Lote 2 cada ficha muestra
// precio/dirección reales, así que hasta un pueblo con 1 gasolinera es contenido
// útil. Sigue muy por debajo del límite de 50k URLs por sitemap. Es el long-tail
// ("gasolineras en [mi pueblo]") donde está el grueso del tráfico SEO potencial.
// Ship 18: `lastmod` usa la fecha real del snapshot (Ministerio) en vez de
// Ship 18: `lastmod` usa la fecha real del snapshot (Ministerio) en vez de
// `today`. Asi Googlebot solo re-crawlea cuando el contenido cambia
// efectivamente — mejor crawl budget.
app.get('/sitemap.xml', async c => {
  const host = resolveHost(c)
  const scheme = resolveScheme(c)
  const base = scheme + '://' + host
  const today = new Date().toISOString().slice(0, 10)
  const entries: string[] = []
  // Para agregar municipios al sitemap necesitamos el snapshot. Si falla,
  // seguimos emitiendo el sitemap basico — mejor parcialmente indexado que
  // vacio.
  let snap: MinistryResponse | null = null
  try {
    snap = await loadSnapshot<MinistryResponse>(c.req.url, 'stations.json', c.env.ASSETS)
  } catch (err) {
    slog('warn', 'sitemap.snapshot_failed', { err: String(err).slice(0, 200) })
  }
  // lastmod preferido: fecha del snapshot del Ministerio (formato
  // "DD/MM/YYYY HH:mm:SS"). Fallback: hoy. Parseo defensivo — si el formato
  // cambia, caemos a `today` sin romper el sitemap.
  let snapLastmod = today
  if (snap && typeof snap.Fecha === 'string') {
    const m = snap.Fecha.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
    if (m) snapLastmod = `${m[3]}-${m[2]}-${m[1]}`
  }
  // Home del portal España Útil. Hoy redirige 301 a /gasolineras/, pero la
  // dejamos en el sitemap para que Google entienda la jerarquía. Priority
  // 1.0 porque sigue siendo la puerta de entrada principal.
  entries.push(`  <url><loc>${base}/</loc><lastmod>${snapLastmod}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`)
  entries.push(`  <url><loc>${base}/gasolineras/</loc><lastmod>${snapLastmod}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`)
  for (const p of PROVINCIAS) {
    entries.push(`  <url><loc>${base}/gasolineras/${p.slug}</loc><lastmod>${snapLastmod}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>`)
    if (snap) {
      // Ship 18: todos los municipios con >=5 estaciones, no solo top-10.
      // Usamos el limit alto (10k) efectivamente para decir "sin limite por
      // provincia". Sigue aplicando minStations=5.
      // minStations:1 → TODOS los municipios con al menos una gasolinera (decisión
      // del usuario). Desde el Lote 2 cada ficha muestra precio/dirección reales,
      // así que hasta un pueblo con 1 gasolinera tiene contenido útil e indexable.
      const munis = topMunicipiosInProvincia(snap, p.id, { limit: 10000, minStations: 1 })
      for (const m of munis) {
        entries.push(`  <url><loc>${base}/gasolineras/${p.slug}/${m.slug}</loc><lastmod>${snapLastmod}</lastmod><changefreq>daily</changefreq><priority>0.6</priority></url>`)
      }
    }
  }
  // El portal de farmacias tampoco estaba declarado: sin esto, Google no tenia
  // ni una sola URL de farmacias por donde entrar.
  entries.push(`  <url><loc>${base}/precios-carburantes</loc><lastmod>${snapLastmod}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>`)
  // Hubs semi-estaticos (buscadores): SIN lastmod. Un lastmod='today' recalculado
  // en cada request es falso (el contenido no cambia a diario) y, segun Google,
  // un lastmod poco fiable hace que ignore el lastmod de TODO el dominio. Mejor
  // omitirlo aqui y dejarlo solo donde tenemos fecha real (gasolineras, ITV, guardias).
  entries.push(`  <url><loc>${base}/farmacias/</loc><changefreq>daily</changefreq><priority>0.9</priority></url>`)
  entries.push(`  <url><loc>${base}/servicios/</loc><changefreq>daily</changefreq><priority>0.8</priority></url>`)
  for (const id of ['refugios-cataluna', 'salas-estudio-madrid', 'salud-oficial', 'embalses', 'playas-oficial']) entries.push(`  <url><loc>${base}/servicios/${id}</loc><changefreq>daily</changefreq><priority>0.7</priority></url>`)
  entries.push(`  <url><loc>${base}/trafico/</loc><changefreq>hourly</changefreq><priority>0.8</priority></url>`)
  entries.push(`  <url><loc>${base}/trafico/cataluna</loc><changefreq>hourly</changefreq><priority>0.7</priority></url>`)
  entries.push(`  <url><loc>${base}/festivos/</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>`)

  // Indice y provincias de guardia: son el camino de enlaces hasta las 1.289
  // paginas de municipio, que hasta ahora eran huerfanas.
  entries.push(`  <url><loc>${base}/farmacias/guardia</loc><changefreq>daily</changefreq><priority>0.9</priority></url>`)
  for (const p of PROVINCIAS) {
    if (guardiasFileForProvincia(p.slug)) {
      entries.push(`  <url><loc>${base}/farmacias/${p.slug}</loc><changefreq>daily</changefreq><priority>0.7</priority></url>`)
    }
  }

  // ITV: indice + provincia + municipio. changefreq mensual porque, al reves
  // que las guardias o los precios, el dato es estatico — decir "daily" aqui
  // solo gastaria presupuesto de rastreo en paginas que no cambian.
  try {
    const itvRaw = await loadSnapshot<ItvFile>(c.req.url, 'itv.json', c.env.ASSETS)
    const todasItv = parseItv(itvRaw)
    // lastmod REAL del dato de ITV (generatedAt del fichero), no `today`. El dato
    // es estatico: emitir `today` recalculado en cada request contradecia el
    // changefreq=monthly y entrenaba a Google a ignorar el lastmod de todo el sitio.
    // Si no hay generatedAt fiable, OMITIMOS el lastmod (mejor que una fecha ajena
    // como la del snapshot de gasolineras, que no representa el cambio de esta pagina).
    const itvDate = itvRaw && typeof itvRaw.generatedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(itvRaw.generatedAt)
      ? itvRaw.generatedAt.slice(0, 10)
      : ''
    const itvLm = itvDate ? `<lastmod>${itvDate}</lastmod>` : ''
    if (todasItv.length) {
      const baseMunicipios = await loadSnapshot<{ municipios: MunicipioLista[] }>(c.req.url, 'tiempo/municipios.json', c.env.ASSETS)
      const catalogo = catalogoTiempo(baseMunicipios?.municipios || [])
      entries.push(`  <url><loc>${base}/itv/</loc>${itvLm}<changefreq>monthly</changefreq><priority>0.8</priority></url>`)
      // Prioridad alta: es la pagina del vertical con opcion real de posicionar.
      entries.push(`  <url><loc>${base}/itv/precios</loc>${itvLm}<changefreq>monthly</changefreq><priority>0.9</priority></url>`)
      for (const p of provinciasConItv(todasItv)) {
        entries.push(`  <url><loc>${base}/itv/${p.slug}</loc>${itvLm}<changefreq>monthly</changefreq><priority>0.7</priority></url>`)
        const provincia = catalogo.filter(m => m.provinciaId === p.id)
        for (const m of municipiosConItv(estacionesDeProvincia(todasItv, p.id), provincia)) {
          entries.push(`  <url><loc>${base}/itv/${p.slug}/${m.slug}</loc>${itvLm}<changefreq>monthly</changefreq><priority>0.6</priority></url>`)
        }
      }
    }
  } catch (err) {
    slog('warn', 'sitemap.itv_failed', { err: String(err).slice(0, 200) })
  }

  // Tiempo: el hub va aqui (junto al resto de verticales); las ~8k paginas de
  // municipio viven en sitemap-tiempo.xml aparte (carga tiempo/municipios.json,
  // 1,5 MB — no queremos ese peso en el sitemap principal).
  entries.push(`  <url><loc>${base}/tiempo/</loc><changefreq>daily</changefreq><priority>0.9</priority></url>`)

  // Política: hub + índice de autonómicas + una URL por elección (generales,
  // europeas y 19 territoriales). Vienen del catálogo (existen siempre, aunque
  // aún no haya sondeos). changefreq semanal: el contenido cambia con los sondeos.
  entries.push(`  <url><loc>${base}/politica/</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`)
  entries.push(`  <url><loc>${base}/politica/autonomicas/</loc><changefreq>weekly</changefreq><priority>0.6</priority></url>`)
  entries.push(`  <url><loc>${base}/politica/generales/senado</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`)
  for (const e of ELECCIONES) {
    const ruta = e.tipo === 'autonomica' ? `/politica/autonomicas/${e.id}` : `/politica/${e.id}`
    entries.push(`  <url><loc>${base}${ruta}</loc><changefreq>weekly</changefreq><priority>${e.tipo === 'autonomica' ? '0.6' : '0.8'}</priority></url>`)
  }

  entries.push(`  <url><loc>${base}/acerca</loc><changefreq>monthly</changefreq><priority>0.4</priority></url>`)
  entries.push(`  <url><loc>${base}/privacidad</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>`)
  // /status es una pagina de estado tecnico (auto-refresh), sin intencion de
  // busqueda: fuera del sitemap y con noindex en su plantilla. Gastaba rastreo.
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>`
  return c.text(body, 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' })
})

// ---- SEO: sitemap de farmacias de guardia ----
// Va en un sitemap APARTE (declarado en robots.txt junto al principal) porque
// necesita cargar los 47 snapshots de los colegios y no queremos penalizar el
// sitemap de gasolineras, que es el que mas se pide. Cada fichero se carga UNA
// vez aunque cubra varias provincias (el caso de 'clm').
app.get('/sitemap-guardias.xml', async c => {
  const host = resolveHost(c)
  const scheme = resolveScheme(c)
  const base = scheme + '://' + host
  const today = new Date().toISOString().slice(0, 10)
  const entries: string[] = []
  const cache = new Map<string, GuardiasFile | null>()

  for (const provSlug of Object.keys(GUARDIAS_TERRITORIO_BY_PROVINCIA)) {
    const prov = provinciaBySlug(provSlug)
    const file = guardiasFileForProvincia(provSlug)
    if (!prov || !file) continue
    if (!cache.has(file)) {
      try {
        cache.set(file, await loadSnapshot<GuardiasFile>(c.req.url, file, c.env.ASSETS))
      } catch (err) {
        slog('warn', 'sitemap_guardias.snapshot_failed', { file, err: String(err).slice(0, 160) })
        cache.set(file, null)
      }
    }
    const raw = cache.get(file)
    if (!raw) continue
    // Territorio sin refrescar (>30 h): fuera del sitemap para que Google no
    // rastree paginas cuyo turno ya no mostramos como valido.
    if (!frescuraGuardia(raw.ts).fiable) continue
    const rows = guardiasForProvincia(parseGuardias(raw), prov.id, raw.territorio)
    const lastmod = (raw.ts || '').slice(0, 10) || today
    for (const m of municipiosConGuardia(rows)) {
      entries.push(`  <url><loc>${base}/farmacias/${provSlug}/${m.slug}</loc><lastmod>${lastmod}</lastmod><changefreq>daily</changefreq><priority>0.7</priority></url>`)
    }
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>`
  return c.text(body, 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' })
})

// ---- SEO: sitemap del tiempo (aparte) ----
// La vertical del tiempo tiene ~8.100 municipios en 52 provincias. Van en su
// propio sitemap para no lastrar el principal con la carga de
// tiempo/municipios.json (~1,5 MB). Declarado en robots.txt junto a los otros.
// changefreq=daily: la prediccion se refresca a diario. El pronostico existe
// para CUALQUIER municipio (AEMET precacheado en los importantes, y AEMET
// bajo-demanda / Open-Meteo de reserva en el resto), asi que no filtramos.
app.get('/sitemap-tiempo.xml', async c => {
  const host = resolveHost(c)
  const scheme = resolveScheme(c)
  const base = scheme + '://' + host
  const entries: string[] = []
  let raw: { generado?: string; municipios?: MunicipioLista[] } | null = null
  try {
    raw = await loadSnapshot<{ generado?: string; municipios: MunicipioLista[] }>(
      c.req.url, 'tiempo/municipios.json', c.env.ASSETS)
  } catch (err) {
    slog('warn', 'sitemap_tiempo.snapshot_failed', { err: String(err).slice(0, 200) })
  }
  const munis = catalogoTiempo(raw?.municipios || [])
  // SIN lastmod: el unico dato disponible aqui es `raw.generado` (fecha de la
  // LISTA de municipios, semanas atras), no la de cada prediccion (que se
  // refresca a diario en snapshots aparte). Un lastmod global y estatico con
  // changefreq=daily es contradictorio, asi que lo omitimos.
  // Paginas de provincia (una por provinciaSlug distinto): pocas y de mas valor.
  const provSeen = new Set<string>()
  for (const m of munis) {
    if (!m.provinciaSlug || provSeen.has(m.provinciaSlug)) continue
    provSeen.add(m.provinciaSlug)
    entries.push(`  <url><loc>${base}/tiempo/${m.provinciaSlug}</loc><changefreq>daily</changefreq><priority>0.6</priority></url>`)
  }
  // Paginas de municipio (todas, ~8k): changefreq weekly para no competir por
  // presupuesto de rastreo con las paginas de mayor valor (dominio joven).
  for (const m of munis) {
    if (!m.provinciaSlug || !m.slug) continue
    entries.push(`  <url><loc>${base}/tiempo/${m.provinciaSlug}/${m.slug}</loc><changefreq>weekly</changefreq><priority>0.4</priority></url>`)
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>`
  return c.text(body, 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' })
})

// ---- Paginas legales (HTML simple, sin JS) ----
// El nonce debe coincidir con el del header CSP — sin el atributo el <style>
// inline es bloqueado (style-src no lleva ya 'unsafe-inline'). El caller de
// la ruta es quien genera el nonce via genNonce() y lo pasa a ambos sitios.
function legalPage(title: string, bodyHtml: string, nonce: string, canonical = ''): string {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>${title} · ${BRAND}</title>
<meta name="robots" content="index,follow"/>
<meta name="description" content="${title} de ${BRAND}"/>
${canonical ? `<link rel="canonical" href="${canonical}"/>` : ''}
<link rel="icon" type="image/svg+xml" href="/static/favicon.svg"/>
<link rel="icon" type="image/png" sizes="32x32" href="/static/favicon-32.png"/>
<style nonce="${nonce}">
  ${PORTAL_BASE_CSS}
  .legal-main{max-width:720px;margin:0 auto;padding:32px 20px}
  h1{border-bottom:1px solid var(--eu-line);padding-bottom:18px;font-size:clamp(28px,5vw,42px)}
  h2{margin-top:32px;font-size:24px}
  a{color:var(--eu-accent);text-underline-offset:3px}
  code{background:var(--eu-soft);padding:2px 6px;border-radius:6px;font-size:13px;overflow-wrap:anywhere}
  .back{display:inline-block;margin-bottom:16px;color:var(--eu-muted);text-decoration:none}
  footer{margin-top:40px;padding-top:20px;border-top:1px solid var(--eu-line);font-size:13px;color:var(--eu-muted)}
  ${MASTHEAD_CSS}
</style>
</head><body>
${mastheadHtml()}
<main class="legal-main">
<a class="back" href="/">← Volver al inicio</a>
${bodyHtml}
<footer>
<p><a href="/">Inicio</a> · <a href="/acerca">Acerca y fuentes</a> · <a href="/privacidad">Privacidad</a></p>
<p>${BRAND} · v${APP_VERSION} · Datos oficiales de fuentes públicas.</p>
</footer>
</main>
</body></html>`
}

// ---- /status: pagina publica de estado del servicio ----
// Expone los mismos datos que /api/health (publico) pero renderizados en HTML
// con auto-refresh 60s. Objetivo: cualquier usuario (o external monitor
// tipo uptimerobot) puede ver a simple vista si el servicio esta vivo y si
// el snapshot del Ministerio es fresco.
//
// No depende de JS del cliente — HTML puro para que funcione incluso si la
// CSP es excesivamente estricta o si el user-agent es un crawler/monitor
// sin JS. Datos se calculan server-side en cada request.
app.get('/status', async c => {
  const nonce = genNonce()
  const manifest = await loadSnapshot<ServiceManifest>(c.req.url, 'service-manifest.json', c.env.ASSETS)
  const status = evaluateServices(manifest)
  return c.html(serviceStatusHtml(status, nonce, new URL(c.req.url).searchParams), status.ok ? 200 : 503, {
    ...pageHeaders(nonce, false), 'Cache-Control': 'no-store',
  })
})

// ---- /acerca: transparencia, metodologia y fuentes (E-E-A-T) ----
// Google valora saber QUIEN esta detras, COMO se obtienen los datos y de QUE
// fuentes. Para un dominio joven es una senal de confianza importante. HTML
// simple reutilizando legalPage (masthead + main + footer, con CSP/nonce).
app.get('/acerca', c => {
  const nonce = genNonce()
  const site = canonicalSite(c.env.PUBLIC_ORIGIN, resolveScheme(c), resolveHost(c))
  const html = legalPage('Acerca de España Útil', `
<h1>Acerca de España Útil</h1>
<p><strong>España Útil</strong> reúne en un solo sitio información práctica de fuentes públicas
de España: el tiempo por municipio, los precios de las gasolineras, las farmacias de
guardia, las estaciones de ITV, cargadores eléctricos, calidad del aire, deportes, política y servicios cerca de ti. Todo <strong>gratis,
sin registro obligatorio y sin publicidad</strong>.</p>

<h2>Cómo trabajamos</h2>
<p>No inventamos datos: tomamos la información de <strong>fuentes
oficiales y públicas</strong> y la presentamos de forma legible. Cuando una fuente publica una estimación —por ejemplo, llegadas de metro— la etiquetamos como estimada. Indicamos la fuente y la fecha del dato en cada servicio.
El código y los procesos que descargan los datos se ejecutan de forma automática varias
veces al día.</p>

<h2>De dónde salen los datos</h2>
<ul>
  <li><strong>Precios de carburantes</strong>: <a href="https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/help" rel="noopener">API oficial del Ministerio para la Transición Ecológica y el Reto Demográfico</a>. Se actualiza a diario.</li>
  <li><strong>El tiempo</strong>: <a href="https://www.aemet.es/" rel="noopener">AEMET</a> (Agencia Estatal de Meteorología), con <a href="https://open-meteo.com/" rel="noopener">Open-Meteo</a> como fuente de reserva. Predicción por municipio, actualizada a diario. Los avisos meteorológicos de AEMET son por zona de avisos (no por calle), con su nivel y vigencia; en Hoy y Mi día solo se muestra el aviso en vigor de tu municipio.</li>
  <li><strong>Amanecer y atardecer</strong>: cálculo astronómico propio desde las coordenadas del municipio, en la <a href="/tiempo/">ficha de Tiempo</a> y en la tarjeta de Hoy/Mi día. Aproximado al minuto y para un horizonte sin relieve ni edificios, como las tablas del IGN con las que se contrastó; en un valle el sol visible sale más tarde y se pone antes, y con nubes puede no verse.</li>
  <li><strong>Estaciones de ITV</strong>: datos de la <a href="https://www.dgt.es/" rel="noopener">Dirección General de Tráfico</a> y de los organismos autonómicos competentes.</li>
  <li><strong>Farmacias de guardia</strong>: <a href="https://www.portalfarma.com/" rel="noopener">Colegios Oficiales de Farmacéuticos</a>, provincia por provincia. Los turnos los publica cada colegio y pueden cambiar.</li>
  <li><strong>Elecciones y sondeos</strong>: encuestas recopiladas de <a href="https://es.wikipedia.org/" rel="noopener">Wikipedia</a> (CC BY-SA), con el resultado oficial del <a href="https://infoelectoral.interior.gob.es/" rel="noopener">Ministerio del Interior</a> como referencia.</li>
  <li><strong>Servicios cercanos</strong>: cartografía colaborativa de <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap, bajo ODbL</a>, mediante extractos de Geofabrik. El límite territorial procede de las Unidades Administrativas del IGN, CC-BY 4.0 ign.es. El directorio se comprueba diariamente; la fecha de edición de cada ficha no se cambia al descargarla. <a href="/servicios/">Cobertura y limitaciones del directorio</a>.</li>
  <li><strong>Direcciones y códigos postales</strong>: <a href="https://www.scne.es/productos.html#CartoCiudad" rel="noopener">CartoCiudad, CC BY 4.0 SCNE</a>. El visitante elige la coincidencia; un código postal representa una zona aproximada.</li>
  <li><strong>Bicicletas</strong>: <a href="https://bizi.zaragoza.es/es/mapa-de-disponibilidad" rel="noopener">Bizi Zaragoza</a>, con datos de disponibilidad que caducan por estación. No equivale a cobertura de todas las redes españolas.</li>
  <li><strong>Tráfico e incidencias</strong>: tres partes oficiales según la cobertura, vía <a href="https://nap.dgt.es/" rel="noopener">Punto de Acceso Nacional</a> (CC BY 4.0): la <strong>DGT</strong> en la red estatal (excepto Cataluña y País Vasco, actualización cada minuto), la <strong>Dirección de Tráfico del Gobierno Vasco</strong> en el País Vasco y el <strong>Servei Català de Trànsit</strong> en Cataluña. <a href="/trafico/">Partes, horas y límites por cobertura</a>; <a href="/trafico/cataluna">parte y cámaras de Cataluña</a>. Parte de los registros vascos no traen coordenadas y solo aparecen en el listado por carretera y kilómetros. Las cámaras enlazan a la fuente original; no copiamos sus imágenes ni atribuimos una hora que la fuente no publica.</li>
  <li><strong>Radares fijos y de tramo</strong>: inventario de la <a href="https://nap.dgt.es/dataset/radares-fijos-dgt" rel="noopener">DGT vía Punto de Acceso Nacional</a> (CC BY), red estatal excepto Cataluña y País Vasco, con la fecha de publicación del inventario en el <a href="/cerca?categorias=radares">mapa</a>. No incluye radares móviles y no confirma que una cabina esté activa ni publica el límite de velocidad.</li>
  <li><strong>Zonas de bajas emisiones</strong>: zonas publicadas por los ayuntamientos en el <a href="https://nap.dgt.es/dataset/zonas-de-bajas-emisiones" rel="noopener">Punto de Acceso Nacional de la DGT</a> (CC BY 4.0), en el <a href="/cerca?categorias=zonas-bajas-emisiones">mapa</a> con la fecha de publicación de cada zona y enlace a la información u ordenanza municipal. Cobertura parcial: que no haya pin en un municipio no significa que no tenga zona ni paso libre. El pin marca el centro aproximado del perímetro publicado, no lo delimita, y quién puede entrar lo fija la ordenanza municipal.</li>
  <li><strong>Refugios climáticos de Cataluña</strong>: catálogo municipal publicado por la Generalitat. <a href="/servicios/refugios-cataluna">Fichas, fechas, fuente y condiciones de reutilización</a>. Identifica equipamientos; no confirma que estén activados ni abiertos.</li>
  <li><strong>Festivos y calendario laboral</strong>: relación anual de fiestas laborales publicada en el <a href="https://www.boe.es/" rel="noopener">Boletín Oficial del Estado</a> por la Dirección General de Trabajo (2026: BOE-A-2025-21667; 2027: BOE-A-2026-21254). Incluye las fiestas nacionales y autonómicas; las dos fiestas locales de cada municipio se publican en el boletín de su comunidad o provincia y todavía no están incluidas. <a href="/festivos/">Calendario por municipio</a>.</li>
  <li><strong>Centros de salud y urgencias</strong>: catálogos oficiales del <a href="https://www.sanidad.gob.es/estadEstudios/estadisticas/sisInfSanSNS/ofertaRecursos/centrosSalud/home.htm" rel="noopener">Ministerio de Sanidad</a> de Centros de Atención Primaria del SNS y de Centros de Atención Urgente Extrahospitalaria, año 2026 (actualizados a 31 de diciembre de 2025), citados como fuente primaria del dato. Es un directorio anual, no un dato en vivo: no confirma que un centro esté abierto ahora ni su horario de hoy, y el CSV de urgencias no incluye horario. El catálogo no publica coordenadas; los puntos del mapa se geocodifican desde la dirección oficial con CartoCiudad (CC BY 4.0 SCNE) con su precisión etiquetada, y las fichas sin un punto fiable se conservan en el <a href="/servicios/salud-oficial">listado completo</a>, sin pin. En una emergencia, llama al 112.</li>
  <li><strong>Embalses</strong>: Boletín Hidrológico Semanal de <a href="https://www.miteco.gob.es/es/agua/temas/evaluacion-de-los-recursos-hidricos/boletin-hidrologico.html" rel="noopener">MITECO</a>, embalses peninsulares de más de 5 hm³ con capacidad y reserva provisionales de la semana del parte, siempre con su fecha; no es un dato en directo. La capa oficial no publica el municipio: se muestra el ámbito hidrográfico. <a href="/servicios/embalses">Listado completo</a>.</li>
  <li><strong>Playas y zonas de baño</strong>: censo anual de zonas de aguas de baño de <a href="https://www.miteco.gob.es/es/cartografia-y-sig/ide/descargas/agua/censo-aguas-bano.html" rel="noopener">MITECO</a>, declarado vía NÁYADE, con el año del censo en cada ficha. No existe fuente oficial nacional en vivo de bandera de hoy, medusas ni cierres temporales, así que no se muestra ningún estado del día; calidad del agua y Bandera Azul solo entrarían con su año visible. La capa no publica el municipio: se muestra la provincia o isla. <a href="/servicios/playas-oficial">Listado completo</a>.</li>
  <li><strong>Precio de la luz PVPC</strong>: <a href="https://www.ree.es/es/operacion/sistema-electrico/pvpc" rel="noopener">Red Eléctrica</a> (API pública REData). Precios horarios del término de energía para contratos PVPC, sin impuestos; los de mañana se publican hacia las 20:15. En <a href="/mi-dia">Mi día</a>.</li>
  <li><strong>Paradas de transporte público</strong>: el <a href="https://nap.transportes.gob.es/" rel="noopener">Punto de Acceso Nacional de Transporte Multimodal</a> del Ministerio de Transportes reúne los ficheros GTFS y NeTEx de cada operador, con paradas, rutas y horarios teóricos, bajo su licencia de datos abiertos; su descarga y su API exigen cuenta y clave, así que no copiamos esos ficheros. En el <a href="/cerca?categorias=paradas">mapa</a> se muestran las paradas registradas en OpenStreetMap, con cobertura colaborativa y sin horarios ni llegadas en directo; los horarios teóricos de cada operador se consultan en el NAP y su <a href="https://nap.transportes.gob.es/Home/MapaCobertura" rel="noopener">mapa de coberturas</a>. Que no haya pin no significa que no haya parada ni servicio.</li>
  <li><strong>Renfe y Cercanías</strong>: avisos de Cercanías y Rodalies en curso y retrasos y cancelaciones comunicados en el tiempo real GTFS-RT de <a href="https://data.renfe.com" rel="noopener">Renfe Data</a> (CC BY 4.0), con la hora del parte en <a href="/transporte/renfe">Renfe y Cercanías</a>. Solo se muestra el retraso que Renfe comunica (Alta Velocidad, Larga y Media Distancia); en Cercanías ese feed no trae el retraso de cada tren y no se deduce. Los horarios teóricos se consultan en Renfe y las estaciones del <a href="/cerca?categorias=trenes">mapa</a> son de OpenStreetMap, sin horario en el pin.</li>
  <li><strong>Incendios forestales</strong>: puntos calientes de satélite y mapa de peligro FWI de <a href="https://forest-fire.emergency.copernicus.eu/applications/data-and-services" rel="noopener">EFFIS, Copernicus Emergency Management Service</a> (© European Union, CC BY 4.0), en <a href="/incendios">Incendios forestales</a> con la hora de consulta. Un punto caliente es una anomalía térmica, no un incendio confirmado, y que no haya puntos no significa que no haya fuego; el peligro es previsión meteorológica a unos 10 km, no un aviso oficial. Si ves humo o fuego, llama al 112.</li>
  <li><strong>Oficinas de Correos y Citypaq</strong>: Correos no publica un conjunto nacional reutilizable de oficinas y taquillas (hay una solicitud en <a href="https://datos.gob.es/es/solicitud-de-datos/solicitud-de-datos-de-oficinas-de-correos-de-toda-espana" rel="noopener">datos.gob.es</a>), así que no copiamos su localizador. En el <a href="/cerca?categorias=correos,taquillas-paquetes">mapa</a> se muestran las oficinas postales y taquillas de paquetes registradas en OpenStreetMap, con cobertura colaborativa y horario no garantizado; el horario y los servicios de cada punto se confirman en el <a href="https://www.correos.es/es/es/herramientas/oficinas-buzones-citypaq/detalle" rel="noopener">buscador oficial de Correos</a>, y la <a href="https://epostal.correos.es/OV2PREENVWEB/jsp/_rlvid.jsp.faces?_rap=citaPreviaHandler.abrirPaginaCitaPrevia&amp;_rvip=/jsp/citaPrevia/buscadorOficinasCita.jsp" rel="noopener">cita previa</a> se pide en Correos, solo en oficinas con gestor de turnos.</li>
  <li><strong>Salas de estudio de Madrid</strong>: catálogo del Ayuntamiento de Madrid, CC BY 4.0. <a href="/servicios/salas-estudio-madrid">Listado completo, horarios publicados y excepciones</a>. No informa de plazas libres. Ambos directorios se comprueban diariamente y conservan las fechas originales.</li>
</ul>

<h2>Límites y avisos</h2>
<p>Los datos pueden contener errores de origen o llegar con retraso respecto a la
realidad. <strong>Confirma siempre la información crítica</strong> (horario de una
farmacia, si una ITV necesita cita, el precio en el surtidor) antes de desplazarte.
Durante la veda electoral no se difunden sondeos, conforme a la ley.</p>

<h2>Contacto y correcciones</h2>
<p>Si detectas un dato incorrecto o quieres proponer una mejora, puedes reportarlo
desde la propia web (en las páginas de gasolineras hay un aviso de precio incorrecto)
o <a href="https://github.com/ioritzarroyuelos-ai/gasolineras-espana/issues" rel="noopener">abrir una incidencia en el repositorio del proyecto</a>. Revisamos los avisos a mano.</p>
`, nonce, site.origin + '/acerca')
  return c.html(html, 200, {
    ...pageHeaders(nonce, false),
    'Cache-Control': 'public, max-age=3600',
  })
})

app.get('/privacidad', c => {
  // Generamos nonce por request igual que en la home, y emitimos CSP completa
  // (antes /privacidad respondia sin Content-Security-Policy — un XSS en la
  // pagina legal habria tenido ejecucion libre). turnstile=false porque no hay
  // widget en la pagina legal.
  const nonce = genNonce()
  const site = canonicalSite(c.env.PUBLIC_ORIGIN, resolveScheme(c), resolveHost(c))
  const html = legalPage('Privacidad', `
<h1>Política de privacidad</h1>
<p><strong>Última actualización:</strong> 28 de diciembre de 2026</p>

<p>Esta política cuenta, en lenguaje llano, qué datos tratamos y cuáles no.
La idea de España Útil es simple: <strong>casi todo funciona sin cuenta y sin que
tus datos salgan de tu navegador</strong>. Solo recogemos datos personales
cuando tú decides activarlos (iniciar sesión o suscribirte a las alertas de
Telegram).</p>

<h2>Resumen rápido</h2>
<ul>
  <li>No hace falta registrarse para usar la web.</li>
  <li>No mostramos publicidad ni usamos rastreadores de terceros.</li>
  <li>La única cookie que ponemos es la de tu sesión, y solo si inicias sesión.</li>
  <li>Puedes borrar tus datos tú mismo (cerrar sesión, borrar favoritos, o <code>/stop</code> en Telegram).</li>
</ul>

<h2>Si NO inicias sesión (uso normal)</h2>
<p>Tus ajustes, favoritos, combustible y litros de repostaje se guardan únicamente en el
almacenamiento local (<code>localStorage</code>) de tu navegador. <strong>No se
envían a ningún servidor</strong> y no salen de tu dispositivo. Si borras los
datos del navegador, desaparecen.</p>
<p>Sin sesión, esto incluye el municipio elegido, los bloques y el orden de «Mi día», los favoritos de gasolineras, deportes y lugares, y tus categorías y municipios guardados. Puedes usar «Olvidar municipio», organizar «Mi día» o quitar favoritos con su estrella.</p>

<h2>Si inicias sesión con Google (opcional)</h2>
<p>El inicio de sesión sirve para tener tus favoritos y ajustes en varios
dispositivos. Es totalmente voluntario. Cuando inicias sesión:</p>
<ul>
  <li>Verificamos tu identidad con Google y creamos una <strong>cookie de sesión</strong>
      propia (firmada, <code>HttpOnly</code>, válida 30 días). Solo sirve para
      mantenerte identificado; no rastrea tu navegación.</li>
  <li>Guardamos un identificador opaco de tu cuenta de Google, tu correo, tu
      nombre y tu foto de perfil, asociados a tu sesión.</li>
  <li>Sincronizamos tus favoritos de gasolineras, deportes y lugares, combustible y litros,
      municipio, categorías y municipios guardados, el recordatorio de ITV que decidas crear, y selección y orden de bloques de «Mi día» en la base de datos de claves
      de Cloudflare (Workers KV), bajo una clave ligada a tu identificador de Google.</li>
</ul>
<p>Los favoritos de tu cuenta aparecen en Inicio. Las marcas que hiciste sin sesión
se conservan por separado; puedes añadirlas a tu cuenta desde su menú. Guardamos
una copia local y los cambios pendientes para poder reintentar si falla la conexión.
El estado de la cuenta indica cuándo se han guardado en el servidor.</p>
<p>Un lugar favorito contiene su identificador, nombre, categoría y coordenadas públicas del establecimiento. No guardamos el punto GPS desde el que lo buscaste ni copiamos sus horarios o precios como si siguieran vigentes.</p>
<p><strong>Base legal:</strong> tu consentimiento y la prestación del servicio que
tú pides (la sincronización).</p>
<p><strong>Cómo borrarlos:</strong> al eliminar un favorito u olvidar el municipio con sesión iniciada,
la app actualiza también tu cuenta cuando hay conexión. Cerrar sesión elimina la cookie de
este dispositivo y vuelve a mostrar las marcas guardadas sin sesión; no borra los favoritos de tu cuenta.
Puedes eliminar las copias locales borrando los datos del sitio en tu navegador.
Desde el menú de tu cuenta puedes descargar una copia de tus favoritos y ajustes y vaciarlos con confirmación.
El vaciado se sincroniza cuando hay conexión; el estado de la cuenta indica si queda pendiente.
No cancela Telegram ni cierra otras sesiones de Google, y no equivale a borrar por completo una cuenta.
Si quieres que borremos por completo tus datos sincronizados,
escríbenos (ver <em>Contacto</em>).</p>

<h2>Alertas de precios por Telegram (opcional)</h2>
<p>Si activas las alertas, vinculas tu chat de Telegram con la web. Para ello
guardamos, en nuestra base de datos (Cloudflare D1), tu <strong>identificador de
chat de Telegram</strong> junto con las gasolineras y combustibles que quieres
vigilar. Con eso te enviamos el aviso de precios que hayas elegido y el listado
cuando escribes <code>/precios</code>. El resumen diario se mantiene para quienes
ya lo tenían. Sólo cambiamos a avisos de bajadas cuando eliges ese modo, su bajada
mínima y pulsas «Guardar elección».</p>
<p>Si guardas esa elección, conservamos en Cloudflare Workers KV el modo, el
umbral, el identificador de chat y la versión y fecha del consentimiento. Las
bajadas se calculan con dos capturas oficiales recientes; no usamos un precio
aportado por tu navegador como referencia. Guardamos durante un máximo de tres
días marcas técnicas de entrega y continuación, con un identificador derivado
del chat, para reducir mensajes duplicados y reintentar rechazos confirmados.
La preparación temporal de cada aviso guarda durante un máximo de 24 horas
los precios oficiales de las gasolineras elegidas, vinculados mediante ese
identificador derivado; se comprueba de nuevo el permiso antes de enviar.
Estas marcas no contienen el texto del mensaje ni el chat en claro. No son
datos anónimos: pueden relacionarse con tu suscripción.</p>
<p><strong>Base legal:</strong> tu consentimiento (lo activas tú).</p>
<p><strong>Cómo darte de baja:</strong> escribe <code>/stop</code> al bot y
borramos tus suscripciones y tu elección de precios; desde la web puedes cancelar
sólo precios, sin cancelar ITV. Una entrega que ya haya empezado puede llegar
todavía y los cambios pueden tardar en propagarse entre servidores. Las marcas
técnicas caducan en el plazo indicado. Si bloqueas el bot, también dejamos de
enviarte mensajes y limpiamos tu suscripción.</p>

<h2>Reportar un precio incorrecto (opcional)</h2>
<p>Si nos avisas de que un precio no cuadra, guardamos la gasolinera, el
combustible, el precio que indicas y tu comentario (si escribes uno). Para evitar
abusos guardamos una <strong>huella de tu IP</strong> (un hash que cambia cada día
y no permite identificarte ni seguirte de un día para otro), nunca tu IP en claro.
No escribas datos personales en el comentario: es un campo de texto libre que
revisamos manualmente.</p>
<p><strong>Base legal:</strong> interés legítimo en la calidad de los datos.</p>

<h2>Tu ubicación</h2>
<p>Si concedes permiso de ubicación, usamos tus coordenadas <strong>en el propio
navegador</strong> para calcular distancias a las gasolineras. En algunas funciones,
para traducir tus coordenadas a una dirección, se envían al servidor de España Útil,
que reenvía la consulta a OpenStreetMap <strong>sin tu dirección IP</strong>. No
guardamos tus coordenadas asociadas a ti.</p>
<p>En Servicios cerca de ti, tus municipios guardados son códigos municipales, sin dirección de casa ni GPS preciso. El servidor recibe la zona aproximada del mapa para devolver lugares; las coordenadas GPS precisas y el cálculo de distancias permanecen en el navegador. Si buscas una dirección o código postal, enviamos el texto a CartoCiudad a través de nuestro servidor para obtener los resultados. No incorporamos ese texto a tus preferencias ni al historial de consultas.</p>

<h2>Historial de consultas de servicios (opcional)</h2>
<p>Está desactivado al empezar. Si lo activas, este navegador recuerda hasta 20 consultas de municipios y categorías de los últimos 30 días. No almacena el GPS ni búsquedas de texto libre. El historial no se envía a tu cuenta ni a otros dispositivos y se mantiene separado para cada cuenta en este navegador. Puedes borrarlo o desactivarlo en Todas; al desactivarlo se vacía.</p>

<h2>Avisos de disponibilidad (opcional)</h2>
<p>Si eliges esta opción y marcas su permiso específico, guardamos el identificador de tu chat de Telegram, el lugar público elegido, el tipo de disponibilidad, la modalidad, la hora o vencimiento y la versión y fecha de tu consentimiento. Se gestionan en Cloudflare Durable Objects con almacenamiento SQLite. No necesitamos una sesión de Google, matrícula ni tu posición GPS; vincular el bot o guardar un favorito no activa estos avisos.</p>
<p>Puedes elegir un resumen diario a una hora peninsular, que incluye cero cuando la fuente lo confirma, o un aviso temporal durante una hora cuando haya disponibilidad. Los datos caducados no se presentan como actuales. Puedes cancelar sólo disponibilidad desde la ficha o «Gestionar mis avisos de disponibilidad» en Cerca de ti; <code>/stop</code> cancela también precios e ITV. Una entrega ya iniciada puede llegar todavía. Los registros terminados y las marcas mínimas para impedir duplicados se eliminan automáticamente en un plazo máximo de 30 días; un resumen diario activo se mantiene hasta que lo canceles. No guardamos una historia de cifras de disponibilidad.</p>

<h2>Recordatorio de ITV (opcional)</h2>
<p>Si guardas un recordatorio, conservamos la fecha que tú indicas, un nombre corto para reconocer el vehículo y un identificador aleatorio. No pedimos matrícula ni calculamos el plazo legal. Sin sesión queda en este navegador; con Google se sincroniza en tu cuenta mediante Workers KV. Puedes quitarlo desde ITV o vaciar tus ajustes desde la cuenta.</p>
<p>Descargar el archivo de calendario no lo envía a un proveedor. Tú decides si lo importas y activas las notificaciones. La copia importada se gestiona en tu calendario: cambiar o borrar el recordatorio aquí no modifica esa copia.</p>
<p>Si eliges además recibir avisos de ITV por Telegram y marcas su permiso específico, guardamos en Workers KV la fecha elegida, el identificador del chat vinculado, la versión y fecha de ese consentimiento y un identificador aleatorio. No enviamos a Telegram el nombre del vehículo ni pedimos matrícula. La vinculación funciona sin Google y no activa resúmenes de gasolina. Los avisos se programan 7 días y 1 día antes, durante la mañana en horario de Madrid.</p>
<p>Puedes cancelar sólo el aviso de ITV desde su apartado o todos los avisos con <code>/stop</code>. No se renueva al año siguiente. Los datos caducan como máximo 30 días después de la fecha indicada; las marcas técnicas de entrega, sin chat ni nombre en su contenido, caducan a los 30 días. Al cancelar quitamos la fecha y los índices pendientes; conservamos temporalmente esas marcas para evitar duplicados. Una entrega ya iniciada puede llegar y los cambios pueden tardar en propagarse entre servidores. Cambiar o quitar la fecha local o los ajustes de Google no cancela por sí solo este permiso separado de Telegram.</p>

<h2>Datos técnicos y telemetría (anónimos)</h2>
<p>Para mantener el servicio funcionando y detectar fallos recogemos información
técnica <strong>sin identificarte</strong>:</p>
<ul>
  <li><strong>Errores de la web:</strong> mensaje, traza técnica, página y navegador
      (versión). No se guardan cookies, y la IP no se almacena en la base de datos de
      errores (puede aparecer de forma transitoria en los registros técnicos del
      servidor — ver «Tu dirección IP»).</li>
  <li><strong>Velocidad de carga (Web Vitals):</strong> tiempos de carga y respuesta
      de la página, sin identificador y <strong>sin tu IP</strong>.</li>
  <li><strong>Avisos de seguridad (CSP):</strong> si el navegador bloquea un recurso
      sospechoso, nos llega un informe para revisarlo.</li>
</ul>
<p><strong>Base legal:</strong> interés legítimo en la seguridad y el buen
funcionamiento del servicio.</p>

<h2>Tu dirección IP</h2>
<p>Como cualquier web, nuestro servidor ve tu IP en cada petición (nos la facilita
Cloudflare). La usamos para <strong>limitar el abuso</strong> (evitar que alguien
sature el servicio). Este control es temporal y en memoria. Tu IP puede aparecer
de forma pasajera en los registros técnicos del servidor, que se usan solo para
diagnóstico y no para crear perfiles.</p>

<h2>Con quién se comparten datos</h2>
<p>No vendemos ni cedemos tus datos. Para que la web funcione intervienen estos
servicios:</p>
<ul>
  <li><strong>Cloudflare</strong>: alojamiento, red y bases de datos donde se
      ejecuta y guarda todo lo anterior.</li>
  <li><strong>Mapa</strong>: al abrir el mapa, tu navegador pide las imágenes a
      <code>OpenFreeMap</code>, <code>CARTO</code> e <code>IGN</code> (vista satélite), que reciben tu IP.</li>
  <li><strong>jsDelivr</strong>: sirve iconos y tipografías; recibe tu IP al cargar la web.</li>
  <li><strong>Google</strong>: solo si usas el inicio de sesión; entonces Google
      gestiona la autenticación y tu foto de perfil.</li>
  <li><strong>Telegram</strong>: solo si te suscribes a las alertas.</li>
  <li><strong>OpenStreetMap, Ministerio (precios) y AEMET / Open-Meteo (tiempo)</strong>:
      sus datos llegan a través de nuestro servidor, <strong>sin exponer tu IP</strong>
      a esos servicios.</li>
  <li><strong>CartoCiudad (IGN), fuentes oficiales de ITV y Bizi Zaragoza</strong>: las consultas pasan por nuestro servidor, sin enviarles tu IP. CartoCiudad recibe el texto de dirección o código postal que buscas; las consultas de disponibilidad de Bizi no necesitan tu posición.</li>
  <li><strong>Red Eléctrica (precio de la luz PVPC), MITECO (calidad del aire), Renfe Data (avisos y retrasos ferroviarios), Moveuskadi (Open Data Euskadi) y Consorcio de Transportes de Bizkaia (metro de Bilbao), Punto de Acceso Nacional de la DGT (tráfico, radares, zonas de bajas emisiones) y Servei Català de Trànsit (tráfico de Cataluña)</strong>: las consultas pasan por nuestro servidor, sin enviarles tu IP.</li>
</ul>
<p>La infraestructura y las bases de datos son de Cloudflare (red global). Cloudflare
es una empresa estadounidense adherida a los marcos de transferencia de datos vigentes.</p>

<h2>De dónde salen los datos que mostramos</h2>
<p>La web reúne datos de múltiples fuentes públicas oficiales. Puedes consultar el detalle de las fuentes y la metodología en <a href="/acerca">Acerca y fuentes</a>.</p>

<h2>Cuánto tiempo guardamos las cosas</h2>
<ul>
  <li>Cookie de sesión: 30 días (o hasta que cierres sesión).</li>
  <li>Datos sincronizados (si inicias sesión) y alertas de Telegram: hasta que los borres tú.</li>
  <li>Errores técnicos y reportes de precio: mientras nos sean útiles para mantener el servicio.</li>
</ul>

<h2>Cookies</h2>
<p>No usamos cookies de publicidad ni de seguimiento. La única cookie es la de tu
sesión, y solo existe si inicias sesión.</p>

<h2>Tus derechos</h2>
<p>Tienes derecho a acceder, rectificar y borrar tus datos, y a oponerte a su
tratamiento. En la práctica puedes ejercerlos tú directamente: cerrar sesión,
borrar tus favoritos, darte de baja con <code>/stop</code> en Telegram o borrar los
datos de tu navegador. Para cualquier otra petición, escríbenos.</p>

<h2>Cambios</h2>
<p>Si cambiamos esta política, actualizaremos la fecha del principio.</p>

<h2>Contacto</h2>
<p>Para dudas o para pedir el borrado de tus datos, abre una incidencia en el
repositorio del proyecto.</p>
`, nonce, site.origin + '/privacidad')
  return c.html(html, 200, {
    ...pageHeaders(nonce, false),
    // pageHeaders fija Cache-Control: no-cache para rutas dinamicas con Turnstile,
    // pero la pagina legal es estatica y cacheable por 1h — sobreescribimos despues.
    'Cache-Control': 'public, max-age=3600',
  })
})
}
