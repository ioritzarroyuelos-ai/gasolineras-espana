// 404 con la cabecera común para quien navega; la API sigue en JSON (index.tsx).
import { mastheadHtml, MASTHEAD_CSS } from './masthead'
import { PORTAL_BASE_CSS } from './ui-theme'

export function paginaNoEncontrada(nonce: string): string {
  return '<!doctype html><html lang="es"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    + '<meta name="robots" content="noindex,follow"><title>Página no encontrada · España Útil</title>'
    + '<link rel="icon" href="/static/favicon.svg" type="image/svg+xml">'
    + '<style nonce="' + nonce + '">' + PORTAL_BASE_CSS + MASTHEAD_CSS
    + '.nf-main{max-width:720px;margin:0 auto;padding:32px 20px}'
    + '.nf-main p{color:var(--eu-muted);line-height:1.6}'
    + '.nf-links{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}'
    + '.nf-links a{display:inline-flex;align-items:center;min-height:44px;padding:10px 16px;border:1px solid var(--eu-line);border-radius:6px;background:var(--eu-surface);color:var(--eu-accent);font-weight:650;text-decoration:none}'
    + '</style></head><body>'
    + mastheadHtml(null, { hideMunicipioSearch: true })
    + '<main class="nf-main"><h1>Esta página no existe</h1>'
    + '<p>Puede que el enlace esté mal escrito o que la página se haya movido. '
    + 'Desde aquí llegas a todo lo demás:</p>'
    + '<nav class="nf-links" aria-label="Secciones principales">'
    + '<a href="/">Hoy</a><a href="/gasolineras/">Gasolina</a><a href="/farmacias/">Farmacia</a>'
    + '<a href="/cerca">Mapa</a><a href="/servicios/">Todas</a></nav></main>'
    + '</body></html>'
}
