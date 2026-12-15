// Festivos y calendario laboral: HTML útil sin JavaScript, misma piel del
// portal (gris frío, verde azulado, ámbar solo en el próximo festivo).
import { escapeHtml as esc } from './html'
import { PORTAL_BASE_CSS } from './ui-theme'
import { mastheadHtml, MASTHEAD_CSS } from './masthead'
import { ogSocialTags, originFromCanonical } from './seo'
import type { LocalidadIndex } from '../lib/localidades'
import {
  FESTIVOS_ANIOS, FESTIVOS_FUENTES, NOTAS_TERRITORIO, TERRITORIOS,
  faltaFestivo, fechaFestivo, festivosTerritorio, proximoFestivo,
  type Festivo, type TerritorioFestivos,
} from '../lib/festivos'

export interface FestivosPageData {
  nonce: string
  canonical: string
  hoy: string
  municipio?: LocalidadIndex
  territorio?: TerritorioFestivos
  query?: string
  encontrados?: LocalidadIndex[]
}

function fila(f: Festivo, hoy: string, proxima: boolean): string {
  const pasado = f.fecha < hoy
  return `<li class="fe-fila${pasado ? ' fe-pasado' : ''}${proxima ? ' fe-proxima' : ''}">`
    + `<time datetime="${esc(f.fecha)}">${esc(fechaFestivo(f.fecha))}</time>`
    + `<span class="fe-nombre">${esc(f.nombre)}${proxima ? ' <strong class="fe-cuenta">· próximo festivo</strong>' : ''}</span>`
    + `<small>${f.ambito === 'nacional' ? 'Nacional' : 'Autonómica'}${pasado ? ' · ya pasó' : ''}</small></li>`
}

export function buildFestivosPage(data: FestivosPageData): string {
  const { nonce, canonical, hoy, municipio, territorio } = data
  const proximo = proximoFestivo(municipio?.ine, hoy)
  const lugar = municipio ? municipio.nombre : territorio ? territorio.nombre : 'España'
  const title = `Festivos en ${lugar} ${FESTIVOS_ANIOS.join(' y ')} · España Útil`
  const description = `Calendario laboral oficial de ${lugar}: festivos nacionales y autonómicos de ${FESTIVOS_ANIOS.join(' y ')} según el BOE, con el próximo festivo y cuánto falta. Las dos fiestas locales de cada municipio se publican en su boletín autonómico o provincial.`
  const listas = territorio ? FESTIVOS_ANIOS.map(anio => {
    const festivos = festivosTerritorio(territorio.id, anio)
    const nota = NOTAS_TERRITORIO[territorio.id]?.[anio]
    const fuente = FESTIVOS_FUENTES.find(f => f.anio === anio)
    return `<section aria-labelledby="fe-${anio}"><h2 id="fe-${anio}">Festivos de ${anio} en ${esc(territorio.nombre)}</h2>`
      + `<p class="fe-muted">${festivos.length} fiestas nacionales y autonómicas según el BOE${territorio.id === 'canarias' ? ' (más la fiesta de cada isla)' : ''}. Fuente: <a href="${esc(fuente?.url || '')}" rel="noopener noreferrer">${esc(fuente?.titulo || '')} (${esc(fuente?.referencia || '')})</a>.</p>`
      + `<ul class="fe-lista">${festivos.map(f => fila(f, hoy, proximo?.fecha === f.fecha)).join('')}</ul>`
      + (nota ? `<p class="fe-nota">${esc(nota)}</p>` : '') + '</section>'
  }).join('') : ''
  const buscador = `<form action="/festivos/" method="get" role="search" class="fe-buscador"><label for="fe-municipio">Busca tu municipio</label><div class="fe-busca-fila"><input id="fe-municipio" name="q" type="search" value="${esc(data.query || '')}" placeholder="Por ejemplo, Durango" minlength="2" maxlength="70" required><button>Buscar</button></div>`
    + (data.query ? `<ul class="fe-resultados">${data.encontrados?.length ? data.encontrados.map(m => `<li><a href="/festivos/?municipio=${esc(m.ine)}">${esc(m.nombre)} · ${esc(m.provinciaNombre)} →</a></li>`).join('') : '<li>No se han encontrado municipios con ese nombre.</li>'}</ul>` : '')
    + '</form>'
  const territorios = `<nav class="fe-territorios" aria-label="Calendario por comunidad autónoma"><h2>Por comunidad autónoma</h2><ul>${TERRITORIOS.map(t => `<li><a href="/festivos/?territorio=${esc(t.id)}"${territorio?.id === t.id ? ' aria-current="page"' : ''}>${esc(t.nombre)}</a></li>`).join('')}</ul></nav>`
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light"><meta name="theme-color" content="#0b5563"><title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${esc(canonical)}"><meta name="robots" content="${municipio || data.query ? 'noindex,follow' : 'index,follow'}"><link rel="icon" href="/static/favicon.svg" type="image/svg+xml"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical)}">${ogSocialTags(originFromCanonical(canonical))}<style nonce="${esc(nonce)}">${PORTAL_BASE_CSS}${MASTHEAD_CSS}
.fe-main{max-width:1120px;margin:auto;padding:28px 16px 56px}.fe-main h1{font-size:clamp(28px,5vw,40px);margin:8px 0 12px}.fe-main h2{font-size:24px;margin:34px 0 10px}.fe-main a{color:var(--eu-accent)}.fe-main p{max-width:80ch;line-height:1.6}.fe-eyebrow{font-size:12px;letter-spacing:.08em;text-transform:uppercase;font-weight:750;color:var(--eu-muted);margin:0}.fe-muted{color:var(--eu-muted)}
.fe-proximo{background:var(--eu-surface);border:1px solid var(--eu-line);border-left:5px solid var(--eu-amber);border-radius:6px;padding:18px 20px;margin:20px 0}.fe-proximo small{display:block;font-size:11px;letter-spacing:.08em;text-transform:uppercase;font-weight:750;color:var(--eu-muted)}.fe-proximo b{display:block;font-size:26px;font-weight:800;letter-spacing:-.02em;margin:6px 0 2px}.fe-proximo span{color:var(--eu-muted)}
.fe-buscador{margin:22px 0}.fe-buscador label{font-weight:700;display:block;margin-bottom:8px}.fe-busca-fila{display:flex;gap:8px;flex-wrap:wrap}.fe-busca-fila input{flex:1 1 220px;min-height:46px;padding:10px 12px;border:1px solid #7d969d;border-radius:6px;background:var(--eu-surface);color:var(--eu-ink);font:inherit}.fe-busca-fila button{min-height:46px;padding:10px 18px;border:0;border-radius:6px;background:var(--eu-accent);color:#fff;font:inherit;font-weight:700;cursor:pointer}.fe-resultados{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:6px}.fe-resultados a{display:flex;align-items:center;min-height:44px;padding:8px 12px;background:var(--eu-surface);border:1px solid var(--eu-line);border-radius:6px;text-decoration:none}
.fe-lista{list-style:none;margin:14px 0;padding:0;background:var(--eu-surface);border:1px solid var(--eu-line);border-radius:6px;overflow:hidden}.fe-fila{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;padding:13px 16px;border-top:1px solid var(--eu-line)}.fe-fila:first-child{border-top:0}.fe-fila time{font-weight:700}.fe-fila .fe-nombre{grid-column:1}.fe-fila small{grid-row:1/3;grid-column:2;align-self:center;color:var(--eu-muted);text-align:right}.fe-pasado{opacity:.55}.fe-proxima{background:var(--eu-soft)}.fe-cuenta{color:#8a6400}
.fe-nota,.fe-falta{background:var(--eu-surface);border:1px solid var(--eu-line);border-radius:6px;padding:16px 18px}.fe-territorios ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}.fe-territorios a{display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;background:var(--eu-surface);border:1px solid var(--eu-line);border-radius:6px;text-decoration:none;font-weight:650}.fe-territorios a[aria-current]{background:var(--eu-soft);color:var(--eu-ink)}
.fe-footer{padding:24px;text-align:center;border-top:1px solid var(--eu-line)}.fe-footer a{color:var(--eu-accent)}
@media(min-width:760px){.fe-main{padding:36px 24px 64px}.fe-fila{grid-template-columns:280px minmax(0,1fr) auto}.fe-fila .fe-nombre{grid-column:2}.fe-fila small{grid-column:3;grid-row:1}}
</style></head><body>${mastheadHtml('todas', { compact: true })}<main class="fe-main">
<p class="fe-eyebrow">Calendario laboral oficial</p>
<h1>Festivos en ${esc(lugar)}</h1>
<p>Fiestas laborales nacionales y autonómicas de ${FESTIVOS_ANIOS.join(' y ')} según la relación que publica cada año el Boletín Oficial del Estado. ${municipio ? `El calendario de ${esc(municipio.nombre)} es el de ${esc(territorio?.nombre || '')}.` : 'Elige tu municipio para ver el calendario de tu comunidad autónoma.'}</p>
${proximo ? `<section class="fe-proximo" aria-labelledby="fe-proximo-titulo"><small id="fe-proximo-titulo">Próximo festivo${municipio ? ' en ' + esc(municipio.nombre) : ' en toda España'}</small><b>${esc(proximo.nombre)} · ${esc(fechaFestivo(proximo.fecha))}</b><span>${esc(faltaFestivo(proximo.dias))} · fiesta ${proximo.ambito === 'nacional' ? 'nacional' : 'autonómica'}${municipio ? '' : '; en tu comunidad puede haber otro antes'}</span></section>` : `<p class="fe-falta">El calendario oficial publicado (${FESTIVOS_ANIOS.join(' y ')}) ya se ha agotado. El del año siguiente se publica en el BOE cada otoño; no lo extrapolamos antes de que exista.</p>`}
${buscador}
${listas}
<section aria-labelledby="fe-locales"><h2 id="fe-locales">¿Y las dos fiestas locales de tu municipio?</h2>
<p class="fe-falta">Todavía no están aquí, y no queremos inventarlas. Cada ayuntamiento fija hasta <strong>dos fiestas locales</strong> al año, que se publican en el boletín oficial de su comunidad autónoma o de su provincia (artículo 46 del Real Decreto 2001/1983); no hay una fuente oficial única que las reúna para todos los municipios. Hasta poder leerlas de esos boletines con la misma fiabilidad que el BOE, esta ficha muestra solo las nacionales y autonómicas, que son ${territorio?.id === 'canarias' ? '11 más la fiesta insular' : '12'} de las 14 fiestas anuales.</p></section>
${territorios}
<section aria-labelledby="fe-fuentes"><h2 id="fe-fuentes">Fuentes y años cubiertos</h2>
<ul>${FESTIVOS_FUENTES.map(f => `<li><strong>${f.anio}</strong>: <a href="${esc(f.url)}" rel="noopener noreferrer">${esc(f.titulo)}, por la que se publica la relación de fiestas laborales para el año ${f.anio} (${esc(f.referencia)})</a>.</li>`).join('')}</ul>
<p class="fe-muted">El BOE publica la relación del año siguiente cada otoño; cuando salga la de ${Math.max(...FESTIVOS_ANIOS) + 1} se añadirá aquí. Un festivo que cae en fin de semana sigue siendo festivo ese día; si tu empresa o convenio lo traslada, eso no lo decide este calendario.</p></section>
</main><footer class="fe-footer"><a href="/">España Útil</a> · <a href="/servicios/">Todas las secciones</a> · <a href="/acerca">Fuentes</a> · <a href="/privacidad">Privacidad</a></footer></body></html>`
}
