import { RUTAS_CON_VEDA } from './politica-catalogo.mjs'

// La portada y los grupos dinámicos siguen entrando al Worker. No hace falta
// gastar una invocación por todo path desconocido ni por buscar un asset que
// no existe. El test coteja esta lista con las rutas Hono reales.
const SECTIONS = [
  'mi-dia', 'gasolineras', 'farmacias', 'tiempo', 'itv', 'servicios',
  'politica', 'deportes', 'trafico', 'transporte', 'festivos',
]

export const pagesWorkerIncludes = [
  '/', '/api/*', '/cerca', '/cerca/', '/mapa', '/mapa/', '/todas', '/todas/',
  '/precios-carburantes', '/status',
  '/acerca', '/privacidad', '/robots.txt', '/sitemap.xml',
  '/sitemap-deportes.xml', '/sitemap-guardias.xml', '/sitemap-tiempo.xml',
  ...SECTIONS.flatMap(section => ['/' + section, '/' + section + '/*']),
  ...RUTAS_CON_VEDA.map(election => election.datos),
]
