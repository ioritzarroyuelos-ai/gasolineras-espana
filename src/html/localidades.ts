import { serviciosLocalidad, type Localidad, type LocalidadIndex } from '../lib/localidades'
import { MASTHEAD_CSS, mastheadHtml, type SeccionActiva } from './masthead'
import { PORTAL_BASE_CSS } from './ui-theme'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export function localidadHtml(m?: Localidad, encontrados?: LocalidadIndex[], query = '', destino = '/') {
  return '<section class="localidad" aria-labelledby="localidad-titulo" data-localidad="' + esc(m?.ine || '') + '">'
    + '<h2 id="localidad-titulo">' + (m ? 'Tu municipio: ' + esc(m.nombre) : 'Qué necesitas en tu municipio') + '</h2>'
    + '<p id="localidad-info">' + (m ? esc(m.provinciaNombre) : 'Busca tu municipio en la cabecera para consultar precios, guardias, tiempo e ITV.') + '</p>'
    + '<div id="localidad-servicios" class="localidad-servicios">' + (m ? serviciosLocalidad(m).map(s => '<a href="' + esc(s.url) + '"><strong>' + esc(s.titulo) + '</strong><span>' + esc(s.detalle) + '</span></a>').join('') : '') + '</div>'
    + (encontrados ? '<p>Resultados para «' + esc(query) + '»:</p><ul>' + (encontrados.length ? encontrados.map(x => '<li><a href="' + esc(destino) + '?municipio=' + x.ine + '">' + esc(x.nombre + ' · ' + x.provinciaNombre) + '</a></li>').join('') : '<li>No hay coincidencias. Prueba con el nombre completo del municipio.</li>') + '</ul>' : '')
    + '<p class="localidad-nota">Con Google, tu municipio se guarda en tu cuenta; sin sesión, en este navegador. <button type="button" id="localidad-olvidar" hidden>Olvidar municipio</button></p></section>'
}
export const LOCALIDAD_CSS = '.localidad{padding:22px 0;border-top:1px solid var(--eu-line);border-bottom:1px solid var(--eu-line);margin-bottom:24px}.localidad h2{font-size:21px;letter-spacing:-.025em;margin:0 0 8px}.localidad p{font-size:14px;color:var(--eu-muted);margin:8px 0 14px}.localidad-servicios{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.localidad-servicios:empty{display:none}.localidad-servicios a{padding:16px;border:1px solid var(--eu-line);border-radius:16px;color:var(--eu-accent);text-decoration:none;background:var(--eu-surface)}.localidad-servicios a:hover{border-color:var(--eu-accent)}.localidad-servicios strong,.localidad-servicios span{display:block}.localidad-servicios strong{font-size:14px}.localidad-servicios span{font-size:12px;color:var(--eu-muted);margin-top:6px;line-height:1.5}.localidad p.localidad-nota{font-size:12px;margin-bottom:0}.localidad-nota button{font:inherit;color:var(--eu-accent);background:none;border:0;text-decoration:underline;cursor:pointer;min-height:40px}.localidad a:focus-visible{outline:3px solid var(--eu-accent);outline-offset:2px}@media(min-width:900px){.localidad-servicios{grid-template-columns:repeat(4,minmax(0,1fr))}}@media(max-width:360px){.localidad-servicios{grid-template-columns:1fr}}'

const NOMBRE_SECCION: Record<string, string> = {
  cerca: 'Cerca de ti', tiempo: 'El tiempo', gasolineras: 'Gasolineras', farmacias: 'Farmacias',
  itv: 'ITV', politica: 'Política', deportes: 'Deportes', pagina: 'esta página',
}

export function paginaEleccionMunicipio(nonce: string, seccion: string, consulta: string, ruta: string, resultados: Array<LocalidadIndex & { href: string }>, aviso = ''): string {
  const active: SeccionActiva = (['cerca', 'tiempo', 'gasolineras', 'farmacias', 'itv', 'politica', 'deportes'] as const).find(id => id === seccion) || null
  const nombre = NOMBRE_SECCION[seccion] || 'esta página'
  const lista = aviso
    ? '<p>' + esc(aviso) + '</p>'
    : resultados.length
    ? '<ul>' + resultados.map(m => '<li><a data-municipio="' + esc(m.ine) + '" href="' + esc(m.href) + '">' + esc(m.nombre + ' · ' + m.provinciaNombre) + '</a></li>').join('') + '</ul>'
    : (consulta ? '<p>No hay coincidencias. Prueba con el nombre completo del municipio.</p>' : '<p>Escribe el nombre del municipio en la cabecera.</p>')
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Elegir municipio · España Útil</title><meta name="robots" content="noindex,follow">'
    + '<link rel="icon" href="/static/favicon.svg"><style nonce="' + esc(nonce) + '">' + PORTAL_BASE_CSS + MASTHEAD_CSS
    + '.mh-eleccion{max-width:720px;margin:0 auto;padding:28px 20px}.mh-eleccion h1{font-size:28px;margin:0 0 8px}.mh-eleccion p{color:var(--eu-muted)}.mh-eleccion ul{list-style:none;padding:0;margin:16px 0}.mh-eleccion a{display:block;padding:12px 14px;border:1px solid var(--eu-line);border-radius:12px;margin:8px 0;color:var(--eu-accent);text-decoration:none;background:var(--eu-surface)}.mh-eleccion a:hover{border-color:var(--eu-accent)}'
    + '</style></head><body>'
    + mastheadHtml(active, { compact: true, ruta, consulta })
    + '<main class="mh-eleccion"><h1>Elige municipio</h1><p>'
    + (consulta ? 'Resultados para «' + esc(consulta) + '». Seguirás en ' + esc(nombre) + '.' : 'La elección se queda en ' + esc(nombre) + '.')
    + '</p>' + lista + '</main></body></html>'
}
