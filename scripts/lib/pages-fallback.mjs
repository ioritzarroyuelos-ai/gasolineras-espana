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
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Página no disponible · España Útil</title>
</head><body><main><h1>Página no disponible</h1><p>Esta dirección no está disponible en este momento.</p>
<p><a href="/">Volver a la portada de España Útil</a></p></main></body></html>\n`,
  })
  return files
}
