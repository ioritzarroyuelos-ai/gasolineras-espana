import { escapeHtml as esc } from './html'
import { PORTAL_BASE_CSS } from './ui-theme'
import { mastheadHtml, MASTHEAD_CSS } from './masthead'
import { ogSocialTags, originFromCanonical } from './seo'
import { APP_VERSION } from '../lib/version'
import { SCT_FUENTE, SCT_LICENCIA, type cargaTraficoSct, type IncidenciaSct } from '../lib/trafico-sct'
import type { ParteTraficoRespuesta } from '../lib/trafico-datex'
import type { IncidenciaTrafico } from '../../scripts/lib/trafico-datex.mjs'

type Parte = Awaited<ReturnType<typeof cargaTraficoSct>>
const date = (value: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
function card(item: IncidenciaSct): string {
  return '<article class="tf-card" data-incidencia="' + esc(item.id) + '"><p class="tf-kind">' + esc([item.carretera, item.tipo].filter(Boolean).join(' · ') || 'Incidencia publicada') + '</p><h3>' + esc(item.nombre) + '</h3><p>' + esc(item.descripcion) + '</p><p class="tf-date">Fecha original de la incidencia: <time datetime="' + esc(item.fechaIncidencia) + '">' + esc(date(item.fechaIncidencia)) + '</time>.</p>'
    + (item.lat === null || item.lon === null ? '<p class="tf-note">Sin un punto comprobable en el mapa. Consulta la carretera y los kilómetros indicados por el SCT.</p>' : '<p class="tf-note">Punto de referencia del SCT; no representa todo el tramo afectado.</p>') + '</article>'
}
export function buildTraficoPage({ nonce, canonical, data, index = false }: { nonce: string; canonical: string; data: Parte | null; index?: boolean }): string {
  const title = index ? 'Tráfico e incidencias · España Útil' : 'Tráfico en Cataluña · España Útil'
  const description = index ? 'Incidencias de tráfico de la red estatal (DGT), el País Vasco (Dirección de Tráfico del Gobierno Vasco) y Cataluña (SCT), con carretera, kilómetro y hora de cada parte oficial.' : 'Consulta las incidencias de tráfico publicadas por el Servei Català de Trànsit, con la hora del parte y la fecha original de cada incidencia.'
  const evaluated = Date.now()
  const active = data?.estado === 'actual' && Date.parse(data.fechaDatos) <= evaluated && Date.parse(data.caduca) > evaluated && Date.parse(data.caduca) - Date.parse(data.fechaDatos) === 600000
  const items = active ? data.items : [], located = items.filter(p => p.lat !== null && p.lon !== null), unlocated = items.filter(p => p.lat === null || p.lon === null)
  const summary = !data ? 'No se puede comprobar el tráfico ahora. Esto no significa que las carreteras estén libres.' : !active ? 'El parte está pendiente de actualizar. Se han ocultado las incidencias hasta poder comprobarlas.' : data.total + ' incidencias publicadas por el SCT. Parte actualizado el ' + date(data.fechaDatos) + '.'
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${title}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${esc(canonical)}"><link rel="icon" href="/static/favicon.svg" type="image/svg+xml"><meta property="og:title" content="${title}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical)}">${ogSocialTags(originFromCanonical(canonical))}<style nonce="${esc(nonce)}">${PORTAL_BASE_CSS}${MASTHEAD_CSS}
.tf-main{max-width:1120px;margin:auto;padding:36px 24px 64px}.tf-main h1{font-size:clamp(28px,4vw,40px);margin:10px 0 18px}.tf-main h2{font-size:26px;margin:32px 0 18px}.tf-main h3{font-size:19px;line-height:1.4;margin:8px 0 14px}.tf-main a{color:var(--eu-accent)}.tf-main p{max-width:85ch;line-height:1.6}.tf-links{display:flex;gap:12px;flex-wrap:wrap;margin:22px 0}.tf-links a,.tf-links button{display:inline-flex;align-items:center;min-height:46px;padding:10px 16px;border:1px solid #7b9583;border-radius:12px;font:inherit;font-weight:650;background:#edf4ec;color:#17372b}.tf-links button{cursor:pointer}.tf-links button:disabled{opacity:.65;cursor:wait}.tf-summary{padding:18px 22px;border-left:4px solid #548466;background:#edf4ec;border-radius:6px}.tf-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.tf-card{padding:22px;border:1px solid var(--eu-line);border-radius:18px;background:#fff;overflow-wrap:anywhere}.tf-card p{margin:10px 0}.tf-kind{font-size:13px;font-weight:700;color:#285738}.tf-date,.tf-note{font-size:14px;color:#506255}.tf-note{padding-top:10px;border-top:1px solid var(--eu-line)}.tf-source{padding:22px;background:#f0f3ed;border-radius:16px;margin-top:32px}.tf-footer{padding:24px;text-align:center;border-top:1px solid var(--eu-line)}.tf-footer a{color:#215b3e}.tf-main :focus-visible{outline:3px solid #1462a1;outline-offset:4px}.tf-main [hidden]{display:none!important}.tf-search{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}.tf-search input{flex:1;min-width:200px;min-height:46px;padding:10px 14px;border:1px solid #7b9583;border-radius:12px;font:inherit}.tf-search button{min-height:46px;padding:10px 18px;border:1px solid #7b9583;border-radius:12px;font:inherit;font-weight:650;background:#edf4ec;color:#17372b;cursor:pointer}.tf-coverage{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin:22px 0}@media(max-width:900px){.tf-coverage{grid-template-columns:1fr}}@media(max-width:680px){.tf-main{padding:26px 16px 40px}.tf-grid{grid-template-columns:1fr}.tf-card{padding:18px}.tf-links a,.tf-links button{flex:1;justify-content:center;text-align:center}}
</style></head><body>${mastheadHtml('todas', { compact: true })}<main class="tf-main">
${index ? `<p><a href="/cerca">← Mapa</a></p><h1>Antes de salir, mira el tráfico.</h1><p>Consulta las incidencias con su fuente y hora de publicación: red estatal de la DGT, País Vasco y Cataluña, cada una con su parte oficial.</p><div class="tf-links"><a href="/cerca?categorias=trafico">Ver incidencias en el mapa</a><a href="/trafico/cataluna">Consultar incidencias de Cataluña →</a></div>` :
`<p><a href="/trafico/">← Tráfico y carreteras</a></p><h1>Tráfico en Cataluña</h1><p>Incidencias publicadas por el SCT. El listado se comprueba automáticamente cada minuto mientras esta página está visible.</p><p id="tf-status" class="tf-summary" role="status" aria-live="polite">${esc(summary)}</p><div class="tf-links"><button type="button" id="tf-refresh">Actualizar ahora</button><a href="/cerca">Abrir el mapa</a><a href="#tf-sin-ubicacion" id="tf-unlocated-link">${unlocated.length} sin punto en el mapa</a></div>
<noscript><p>Sin JavaScript esta página conserva el parte cargado al abrirla. Recarga la página antes de usar la información.</p></noscript>
<div id="tf-results" data-caduca="${esc(data?.caduca || '')}" data-fecha-datos="${esc(data?.fechaDatos || '')}" data-evaluado-en="${new Date(evaluated).toISOString()}"${active ? '' : ' hidden'}><section aria-labelledby="tf-located-title"><h2 id="tf-located-title">Con punto de referencia <span id="tf-located-count">(${located.length})</span></h2><div id="tf-located" class="tf-grid">${located.map(card).join('')}</div></section><section id="tf-sin-ubicacion" aria-labelledby="tf-unlocated-title"><h2 id="tf-unlocated-title">Sin punto comprobable <span id="tf-unlocated-count">(${unlocated.length})</span></h2><p>Estas incidencias siguen en el listado. Su ubicación se describe con la carretera, sentido y puntos kilométricos que publica el SCT.</p><div id="tf-unlocated" class="tf-grid">${unlocated.map(card).join('')}</div></section></div>
<section class="tf-source"><h2>Fuente y fechas</h2><p id="tf-source-date">${data ? 'Fecha del parte: ' + esc(date(data.fechaDatos)) + '. Consulta: ' + esc(date(data.consultado)) + '.' : 'Todavía no hay un parte comprobado en esta consulta.'}</p><p>Generalitat de Catalunya. Departament d’Interior i Seguretat Pública. Servei Català de Trànsit.</p><p>Las obras pueden conservar una fecha antigua si siguen en el listado actual. Que una incidencia desaparezca no garantiza que la carretera esté libre. Los textos de la fuente se mantienen en catalán.</p><p><a href="${SCT_FUENTE}" target="_blank" rel="noopener noreferrer">Consultar la fuente oficial</a> · <a href="${SCT_LICENCIA}" target="_blank" rel="noopener noreferrer">Condiciones de reutilización</a></p></section><script src="/static/trafico.js?v=${APP_VERSION}" defer></script>`}
</main><footer class="tf-footer"><a href="/">España Útil</a> · <a href="/privacidad">Privacidad</a> · <a href="/acerca">Fuentes</a></footer></body></html>`
}

const km = (item: IncidenciaTrafico) => item.kmInicio === undefined ? '' :
  'km ' + item.kmInicio.toLocaleString('es-ES', { maximumFractionDigits: 1 }) +
  (item.kmFin === undefined ? '' : ' a ' + item.kmFin.toLocaleString('es-ES', { maximumFractionDigits: 1 }))

function datexCard(item: IncidenciaTrafico, fuente: string): string {
  const donde = [item.carretera, km(item), item.sentido, item.municipio, item.provincia].filter(Boolean).join(' · ')
  return '<article class="tf-card" data-incidencia="' + esc(item.id) + '"><p class="tf-kind">' + esc(fuente) + '</p><h3>' + esc(item.nombre) + '</h3>'
    + (donde ? '<p>' + esc(donde) + '</p>' : '')
    + (item.efecto ? '<p>' + esc(item.efecto) + '.</p>' : '')
    + '<p class="tf-date">Desde el <time datetime="' + esc(item.inicio) + '">' + esc(date(item.inicio)) + '</time>'
    + (item.fin ? ' hasta el <time datetime="' + esc(item.fin) + '">' + esc(date(item.fin)) + '</time>' : '') + '.</p>'
    + (item.lat === null ? '<p class="tf-note">La fuente no publica coordenadas de esta incidencia: se sitúa por carretera y kilómetros, sin pin en el mapa.</p>' : '<p class="tf-note">Punto de referencia publicado por la fuente; no representa todo el tramo afectado.</p>')
    + '</article>'
}

function coverageCard(titulo: string, parte: ParteTraficoRespuesta | null, detalle: string): string {
  const estado = !parte
    ? 'No se puede comprobar este parte ahora. Esto no significa que las carreteras estén libres.'
    : parte.estado !== 'actual'
      ? 'El parte del ' + date(parte.fechaDatos) + ' ha caducado y se han ocultado sus incidencias hasta poder renovarlo.'
      : parte.total.toLocaleString('es-ES') + ' incidencias activas publicadas. Parte del ' + date(parte.fechaDatos) + ' (hora peninsular).'
        + (parte.sinCoordenadas ? ' ' + parte.sinCoordenadas.toLocaleString('es-ES') + ' no traen coordenadas y solo aparecen en el listado.' : '')
  return '<section class="tf-card"><h2>' + esc(titulo) + '</h2><p>' + esc(detalle) + '</p><p class="tf-summary" role="status">' + esc(estado) + '</p>'
    + (parte ? '<p class="tf-note">Fuente: ' + esc(parte.atribucion) + ' <a href="' + esc(parte.fuenteUrl) + '" target="_blank" rel="noopener noreferrer">Ficha oficial en el Punto de Acceso Nacional</a>'
      + (parte.licenciaUrl ? ' · <a href="' + esc(parte.licenciaUrl) + '" target="_blank" rel="noopener noreferrer">Licencia CC BY 4.0</a>' : '') + '</p>' : '')
    + '</section>'
}

export function buildTraficoIndexPage({ nonce, canonical, dgt, dtgv, sct, query, resultados, totalResultados }: {
  nonce: string; canonical: string
  dgt: ParteTraficoRespuesta | null; dtgv: ParteTraficoRespuesta | null; sct: Parte | null
  query: string; resultados: { item: IncidenciaTrafico; fuente: string }[]; totalResultados: number
}): string {
  const title = 'Tráfico e incidencias · España Útil'
  const description = 'Incidencias de tráfico de la red estatal (DGT), el País Vasco (Dirección de Tráfico del Gobierno Vasco) y Cataluña (SCT), con carretera, kilómetro y hora de cada parte oficial.'
  const sctEstado = !sct
    ? 'No se puede comprobar el parte del SCT ahora.'
    : sct.estado === 'actual'
      ? sct.total.toLocaleString('es-ES') + ' incidencias publicadas. Parte del ' + date(sct.fechaDatos) + ' (hora peninsular).'
      : 'El parte del SCT está pendiente de actualizar.'
  const head = buildTraficoPage({ nonce, canonical, data: null, index: true })
  const body = `<p><a href="/cerca">← Mapa</a></p><h1>Antes de salir, mira el tráfico.</h1>
<p>Incidencias publicadas por cada administración, con su fuente y la hora de su parte. No es un único parte de «toda España»: la red estatal la publica la DGT, el País Vasco su Dirección de Tráfico y Cataluña el Servei Català de Trànsit. Que una carretera no aparezca no garantiza que esté libre.</p>
<div class="tf-links"><a href="/cerca?categorias=trafico">Ver incidencias en el mapa</a><a href="/trafico/cataluna">Parte completo de Cataluña →</a></div>
<form class="tf-search" action="/trafico/" method="get" role="search"><label for="tf-q">Busca por carretera, municipio o provincia</label><input id="tf-q" name="q" type="search" value="${esc(query)}" placeholder="Por ejemplo, A-2, Durango o Toledo" minlength="2" maxlength="70"><button>Buscar</button></form>
${query ? `<section aria-labelledby="tf-resultados"><h2 id="tf-resultados">${totalResultados.toLocaleString('es-ES')} incidencias para «${esc(query)}»</h2>${totalResultados > resultados.length ? '<p>Se muestran las primeras ' + resultados.length + '. Afina la búsqueda por carretera o provincia para ver el resto.</p>' : ''}${resultados.length ? '<div class="tf-grid">' + resultados.map(r => datexCard(r.item, r.fuente)).join('') + '</div>' : '<p>Ninguna incidencia activa de la DGT ni del Gobierno Vasco coincide con esa búsqueda en los partes actuales. Esto no confirma que la carretera esté libre; para Cataluña, consulta el parte del SCT.</p>'}</section>` : ''}
<div class="tf-coverage">
${coverageCard('Red estatal · DGT', dgt, 'Carreteras de la red estatal, excepto Cataluña y País Vasco. La DGT actualiza su parte cada minuto.')}
${coverageCard('País Vasco · Gobierno Vasco', dtgv, 'Carreteras del País Vasco, parte de la Dirección de Tráfico del Gobierno Vasco (actualización declarada cada 9 minutos). Parte de los registros solo traen carretera y kilómetros, sin coordenadas.')}
<section class="tf-card"><h2>Cataluña · SCT</h2><p>Carreteras de Cataluña, parte del Servei Català de Trànsit, con sus cámaras enlazadas a la fuente original.</p><p class="tf-summary" role="status">${esc(sctEstado)}</p><div class="tf-links"><a href="/trafico/cataluna">Consultar incidencias de Cataluña →</a></div></section>
</div>
<section class="tf-source"><h2>Cómo leer estos partes</h2><p>Solo se muestran incidencias activas ya iniciadas y no caducadas según cada fuente, con la hora de publicación de su parte. Si un parte caduca sin renovarse, sus incidencias se ocultan en vez de presentarse como actuales. El punto del mapa es la referencia publicada por la fuente, no todo el tramo afectado; las incidencias sin coordenadas se conservan en el listado por carretera y kilómetros, sin inventar su posición.</p></section>`
  return head.replace(/<main class="tf-main">[\s\S]*<\/main>/, () => '<main class="tf-main">' + body + '</main>')
    .replace('<title>' + title + '</title>', '<title>' + title + '</title>')
    .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + esc(description) + '">')
}
