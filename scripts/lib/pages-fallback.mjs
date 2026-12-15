import { sourceTime } from './fuel-trends.mjs'

const FUEL_PORTAL = 'https://geoportalgasolineras.es/geoportal-instalaciones/Inicio'
const PHARMACY_DIRECTORY = 'https://www.farmaceuticos.com/farmacias-de-guardia/'
const PHARMACY_BIZKAIA = 'https://www.cofbizkaia.eus/farmacia_de_guardia/'
const FALLBACK_MARKER = 'data-espana-util-page="fallback"'
const pages = [
  ['index.html', '/', 'España Útil'],
  ['gasolineras/index.html', '/gasolineras/', 'Gasolineras · España Útil'],
  ['status.html', '/status', 'Estado de España Útil'],
  ['farmacias/index.html', '/farmacias/', 'Farmacias de guardia · España Útil'],
]

export function isPagesFallback(html) {
  return html.includes(FALLBACK_MARKER)
}

export function pagesFallbackFiles(meta) {
  const timestamp = sourceTime(meta?.ministryDate)
  const date = Number.isFinite(timestamp) ? new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid', dateStyle: 'long', timeStyle: 'short',
  }).format(timestamp) : null
  const fuelLinks = `<p>${date ? 'Última captura publicada: <strong>' + date + ' (hora peninsular)</strong>. Puede estar desactualizada.' : 'No se puede confirmar la fecha de la última captura.'}</p>
<ul><li><a href="${FUEL_PORTAL}">Consultar precios en el Geoportal oficial</a></li><li><a href="/data/snapshot-meta.json">Ver la fecha de los datos publicados</a></li>`
  const pharmacyLinks = `<p>España Útil no puede confirmar qué farmacias están de guardia en este momento. Consulta el listado oficial de tu provincia.</p>
<ul><li><a href="${PHARMACY_DIRECTORY}">Consultar farmacias de guardia por provincia</a></li><li><a href="${PHARMACY_BIZKAIA}">Consultar farmacias de guardia en Bizkaia</a></li>`
  const files = pages.map(([file, url, title]) => ({
    file,
    content: `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><link rel="canonical" href="https://webapp-3ft.pages.dev${url}">
<style>body{margin:0;background:#f7f8fa;color:#17233b;font:1rem/1.6 system-ui,sans-serif}main{max-width:42rem;margin:6vh auto;padding:1.5rem}a{color:#154aac}li{margin:1rem 0}a:focus-visible{outline:2px solid currentColor;outline-offset:3px}</style>
</head><body><main ${FALLBACK_MARKER}><h1>${title}</h1>
<p>Estás viendo la versión básica de la web. El mapa y las búsquedas no están disponibles en este momento.</p>
${url === '/farmacias/' ? pharmacyLinks : fuelLinks}
${url === '/' || url === '/status' ? '<li><a href="/farmacias/">Consultar farmacias de guardia</a></li>' : ''}
<li><a href="/">Volver a la portada</a></li></ul>
</main></body></html>\n`,
  }))
  // Sin un 404 propio, Pages interpreta index.html como una SPA y sirve
  // su portada con HTTP 200 incluso al pedir una API no disponible.
  files.push({
    file: '404.html',
    content: `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex"><title>Página no encontrada · España Útil</title>
<style>body{margin:0;background:#eef1f2;color:#102a30;font:1rem/1.6 system-ui,sans-serif}main{max-width:42rem;margin:6vh auto;padding:1.5rem}a{color:#0b5563}.mh-bottom{display:none}@media(max-width:650px){body{padding-bottom:74px}.mh-bottom{display:grid;grid-template-columns:repeat(5,1fr);position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:2px solid #102a30;padding-bottom:env(safe-area-inset-bottom,0px)}.mh-bottom a{display:flex;align-items:center;justify-content:center;min-height:56px;font-size:12px;font-weight:700;color:#43565c;text-decoration:none}}</style>
</head><body><main><h1>Esta página no existe</h1><p>Puede que el enlace esté mal escrito o que la página se haya movido. Desde aquí llegas a todo lo demás:</p>
<p><a href="/">Hoy</a> · <a href="/gasolineras/">Gasolina</a> · <a href="/farmacias/">Farmacia</a> · <a href="/cerca">Mapa</a> · <a href="/servicios/">Todas</a></p></main>
<nav class="mh-bottom" aria-label="Acceso rápido"><a href="/">Hoy</a><a href="/gasolineras/">Gasolina</a><a href="/farmacias/">Farmacia</a><a href="/cerca">Mapa</a><a href="/servicios/">Todas</a></nav></body></html>\n`,
  })
  return files
}
