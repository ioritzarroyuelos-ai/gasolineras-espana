// Una sola cabecera para Cerca de ti, Mi día y las seis secciones.
// El buscador conserva su formulario GET para funcionar sin JavaScript.
import { PORTAL_TOKENS } from './ui-theme'
import { APP_VERSION } from '../lib/version'
import { escapeHtml as esc } from './html'
import { rutaInterna } from '../lib/localidades'
import { cuentaHtml, cuentaModalHtml, CUENTA_CSS } from './cuenta'

export type SeccionActiva = 'inicio' | 'cerca' | 'mi-dia' | 'tiempo' | 'gasolineras' | 'farmacias' | 'itv' | 'politica' | 'deportes' | null

const RAIZ_SECCION: Record<Exclude<SeccionActiva, null>, string> = {
  inicio: '/', cerca: '/cerca', 'mi-dia': '/mi-dia', tiempo: '/tiempo/', gasolineras: '/gasolineras/',
  farmacias: '/farmacias/', itv: '/itv/', politica: '/politica/', deportes: '/deportes/',
}

export function mastheadHtml(active: SeccionActiva = null, opts: { compact?: boolean; ruta?: string; consulta?: string } = {}): string {
  const item = (href: string, key: SeccionActiva, label: string): string =>
    '<a href="' + href + '"' + (active === key ? ' class="mh-on" aria-current="page"' : '') + '>' + label + '</a>'
  const municipioTag = opts.compact ? 'details' : 'div'
  const portal = active === 'inicio' || active === 'mi-dia'
  const action = active === 'mi-dia' ? '/mi-dia' : active === 'inicio' ? '/' : '/municipio'
  const en = active && !portal ? active : 'pagina'
  const desde = rutaInterna(opts.ruta || '') || (active && !portal ? RAIZ_SECCION[active] : '')
  const consulta = (opts.consulta || '').slice(0, 70)
  return '<header class="masthead' + (opts.compact ? ' masthead--compact' : '') + '">'
    + '<div class="mh-inner"><a href="/" class="mh-brand" aria-label="España Útil — inicio">'
    + '<img src="/static/logo.svg" alt="" class="mh-logo" width="36" height="36" decoding="async" /><span class="mh-title">España Útil</span></a>'
    + '<div class="mh-actions"><a class="mh-location" data-municipio-default data-municipio-nombre="Municipio" href="#municipio-form" aria-label="Elegir tu municipio">Tu municipio</a>'
    + '<a id="municipio-elegido" class="mh-location" hidden></a>'
    + cuentaHtml() + '</div></div>'
    + '<nav class="mh-nav" aria-label="Secciones">'
    + item('/', 'inicio', 'Inicio') + item('/cerca', 'cerca', 'Cerca de ti') + item('/tiempo/', 'tiempo', 'El tiempo')
    + item('/gasolineras/', 'gasolineras', 'Gasolineras') + item('/farmacias/', 'farmacias', 'Farmacias')
    + item('/itv/', 'itv', 'ITV') + item('/politica/', 'politica', 'Política') + item('/deportes/', 'deportes', 'Deportes') + item('/mi-dia', 'mi-dia', 'Mi día') + '</nav>'
    + '<' + municipioTag + ' class="mh-local">'
    + (opts.compact ? '<summary>Cambiar municipio</summary>' : '')
    + '<form id="municipio-form" action="' + action + '" method="get" role="search" aria-label="Buscar tu municipio"><label for="municipio-busqueda">Tu municipio</label> <input id="municipio-busqueda" type="search" name="q" minlength="2" maxlength="70" placeholder="Nombre del municipio" autocomplete="off" required value="' + esc(consulta) + '" /> <button>Buscar</button>'
    + (portal ? '' : '<input type="hidden" name="en" value="' + en + '" /><input type="hidden" name="desde" value="' + esc(desde) + '" />')
    + '</form>'
    + '<ul id="municipio-resultados" aria-label="Sugerencias de municipios"></ul></' + municipioTag + '>'
    + '</header>' + cuentaModalHtml()
    + '<script src="/static/cuenta.js?v=' + APP_VERSION + '" defer></script>'
    + '<script src="/static/municipio.js?v=' + APP_VERSION + '" defer></script>'
}

// Selectores acotados: no cambian el mapa, tablas o botones de cada sección.
export const MASTHEAD_CSS = PORTAL_TOKENS + `
.masthead{--mh-paper:var(--eu-paper);--mh-ink:var(--eu-ink);--mh-muted:var(--eu-muted);--mh-brand-dark:var(--eu-accent);--mh-brand-soft:var(--eu-soft);--mh-rule:var(--eu-line);position:relative;z-index:1100;background:var(--mh-paper);color:var(--mh-ink);padding:22px 24px 0;border-bottom:1px solid var(--mh-rule);font:14px/1.45 var(--eu-font)}
.masthead *{box-sizing:border-box}.masthead [hidden]{display:none!important}
.masthead .mh-inner{max-width:1120px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0}
.masthead .mh-brand{display:inline-flex;align-items:center;gap:9px;text-decoration:none;color:inherit;flex:none}
.masthead .mh-logo{width:36px;height:36px;display:block;margin:0}
.masthead .mh-title{display:block;font-family:var(--eu-font);font-size:26px;font-weight:800;letter-spacing:-1px;margin:0;color:var(--mh-ink);line-height:1.15}
.masthead .mh-actions{display:flex;align-items:center;justify-content:flex-end;gap:12px;min-width:0}
.masthead .mh-location{display:inline-flex;align-items:center;gap:6px;max-width:220px;min-height:44px;padding:8px 10px;border-radius:12px;color:var(--mh-muted);font-size:12px;text-decoration:none;overflow-wrap:anywhere}
.masthead .mh-location::before{content:'⌖';font-size:20px;flex:none;color:var(--mh-brand-dark)}
.masthead .mh-actions:has(#municipio-elegido:not([hidden])) [data-municipio-default]{display:none}
.masthead .mh-nav{max-width:1120px;margin:18px auto 0;min-width:0;display:flex;flex-wrap:wrap;gap:4px;padding:0 0 12px;border:0}
.masthead .mh-nav a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 17px;border-radius:12px;font-size:13px;font-weight:650;color:var(--mh-muted);text-decoration:none;white-space:nowrap;scroll-margin-inline:8px}
.masthead .mh-nav a:hover,.masthead .mh-location:hover{background:var(--mh-brand-soft);color:var(--mh-brand-dark)}
.masthead .mh-nav a.mh-on{background:var(--mh-brand-soft);color:var(--mh-brand-dark)}
.masthead :focus-visible{outline:3px solid #1462a1;outline-offset:3px}
.masthead .mh-local{max-width:1120px;margin:0 auto;padding:0 0 14px;font-size:14px}.masthead .mh-local summary{cursor:pointer;font-weight:650;padding:5px 0;min-height:30px;color:var(--mh-brand-dark)}
.masthead form{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.masthead label{font-weight:650}.masthead input{font:inherit;padding:10px 12px;border:1px solid #8da596;border-radius:12px;min-width:0;max-width:100%;background:var(--eu-surface);color:var(--eu-ink)}
.masthead button{font:inherit;font-weight:650;min-height:44px;padding:10px 16px;background:var(--mh-brand-dark);color:#fff;border:0;border-radius:12px;cursor:pointer}
.masthead #municipio-resultados{padding:0;list-style:none;margin:4px 0}.masthead #municipio-resultados:empty{margin:0}.masthead #municipio-resultados a{display:block;padding:10px 12px;border-radius:10px;color:var(--mh-brand-dark)}.masthead #municipio-resultados a:hover{background:var(--mh-brand-soft)}
.masthead--compact{padding-top:12px}.masthead--compact .mh-nav{margin-top:6px;padding-bottom:6px}.masthead--compact .mh-title{font-size:23px}.masthead--compact .mh-logo{width:30px;height:30px}
@media(max-width:650px){.masthead{max-width:100%;min-width:0;padding:12px 12px 0}.masthead .mh-inner{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:8px;row-gap:0}.masthead .mh-title{font-size:20px;letter-spacing:-.7px}.masthead .mh-logo{width:28px;height:28px}.masthead .mh-brand{gap:6px;grid-column:1;grid-row:1}.masthead .mh-actions{display:contents}.masthead .mh-account{grid-column:2;grid-row:1}.masthead .mh-location{grid-column:1/-1;grid-row:2;max-width:100%;min-height:36px;padding:4px 0;font-size:12px}.masthead .mh-location::before{font-size:17px}.masthead .mh-nav{display:flex;flex-wrap:nowrap;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin;scrollbar-color:var(--mh-muted) var(--mh-paper);scroll-padding-inline:8px;max-width:100%;width:auto;min-width:0;gap:2px;margin-top:2px;padding:6px 0}.masthead .mh-nav::after{content:"";flex:none;width:12px}.masthead .mh-nav a{flex:0 0 auto;min-width:44px;font-size:12px;padding:8px 12px}.masthead .mh-nav a:focus-visible{outline-offset:-3px}.masthead .mh-local{padding-bottom:10px}.masthead form{gap:6px}.masthead input{flex:1 1 150px;font-size:16px}.masthead label{flex-basis:100%;font-size:13px}.masthead--compact .mh-local:not([open]){padding-bottom:4px}}
@media(max-width:360px){.masthead .mh-title{font-size:18px}.masthead .mh-inner{column-gap:5px}}
@media(max-height:520px){.masthead--compact{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;padding-top:8px}.masthead--compact .mh-inner{grid-column:1/-1}.masthead--compact .mh-nav{grid-column:1;grid-row:2;display:flex;flex-wrap:nowrap;overflow-x:auto;overscroll-behavior-x:contain;max-width:100%;width:auto;min-width:0;margin-top:2px;padding-bottom:4px}.masthead--compact .mh-local{grid-column:2;grid-row:2;max-width:none;margin:0;padding:0 0 4px 8px}.masthead--compact .mh-local[open]{grid-column:1/-1;grid-row:3;padding:0 0 8px}.masthead--compact .mh-local summary{min-height:32px;padding:0}}
` + CUENTA_CSS
