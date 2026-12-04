import { evaluateServices } from '../lib/service-status'
import { mastheadHtml, MASTHEAD_CSS } from './masthead'
import { BRAND } from '../lib/brand'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
type ServiceStatus = ReturnType<typeof evaluateServices>
function listaIncidencias(s: ServiceStatus['services'][number], consulta?: URLSearchParams) {
  const max = 40, total = s.issues.length
  if (total === 0) return ''
  const paginas = Math.ceil(total / max)
  const solicitada = consulta?.get('servicio') === s.id ? Number(consulta.get('pagina')) : 1
  const p = Math.min(paginas, Math.max(1, Math.trunc(solicitada) || 1))
  const enlace = (n: number) => '/status?servicio=' + encodeURIComponent(s.id) + '&amp;pagina=' + n + '#' + encodeURIComponent(s.id)
  const filas = s.issues.slice((p - 1) * max, p * max).map(i => `<li><strong>${esc(i.name)}</strong>: ${esc(i.problem || '')}${i.ageHours !== null && i.ageHours >= 0 ? ` · hace ${i.ageHours} h` : ''}</li>`).join('')
  const nav = paginas <= 1 ? '' : `<nav aria-label="Páginas de incidencias de ${esc(s.name)}">${p > 1 ? `<a href="${enlace(p - 1)}">← Anterior</a> · ` : ''}Página ${p} de ${paginas}${p < paginas ? ` · <a href="${enlace(p + 1)}">Siguiente →</a>` : ''}</nav>`
  return `<details open><summary>Ver incidencias (${total})</summary><ul>${filas}</ul>${nav}</details>`
}
export function serviceStatusHtml(status: ServiceStatus, nonce: string, consulta?: URLSearchParams) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><meta http-equiv="refresh" content="60"><title>Estado del servicio · ${BRAND}</title><style nonce="${nonce}">
  ${MASTHEAD_CSS}
  body{margin:0;font-family:system-ui,sans-serif;color:#1f2937;line-height:1.6}main{max-width:800px;padding:24px 20px;margin:auto}a{color:#166534}.state{padding:16px;border-radius:10px;background:#ecfdf5;border:1px solid #166534}.warning{background:#fff7ed;border-color:#9a3412}section{border-bottom:1px solid #d1d5db;padding:12px 0}h2{font-size:20px}summary{cursor:pointer}li{margin:8px 0}.muted{color:#475569;font-size:14px}time{white-space:nowrap}
  </style></head><body>${mastheadHtml(null, { ruta: '/status' })}<main data-service-status="${status.ok ? 'ok' : 'degraded'}"><a href="/">← Inicio</a><h1>Estado del servicio</h1><p class="state ${status.ok ? '' : 'warning'}"><strong>${status.ok ? 'Datos actualizados en todos los servicios' : 'Hay datos pendientes de actualizar o con incidencias'}</strong></p><p>Comprobamos las copias publicadas. Una incidencia en los datos no significa que toda la web esté caída.</p>
  ${status.services.map(s => `<section id="${esc(s.id)}"><h2>${s.name}: ${s.ok ? 'al día' : 'con incidencias'}</h2><p>${s.healthy} de ${s.checked} comprobaciones correctas. Avisamos al superar ${s.maxAgeHours >= 48 ? s.maxAgeHours / 24 + ' días' : s.maxAgeHours + ' horas'} sin actualización.</p>${s.oldestUpdate ? `<p class="muted">Actualización más antigua: <time>${esc(new Date(s.oldestUpdate).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' }))}</time> (hora peninsular).</p>` : ''}${listaIncidencias(s, consulta)}${s.id === 'tiempo' ? '<p class="muted">Revisamos las predicciones precargadas; otros municipios se consultan al abrir su página.</p>' : ''}${s.id === 'farmacias' ? '<p class="muted">La cobertura y los turnos publicados dependen de cada colegio. Consulta los avisos de tu municipio.</p>' : ''}</section>`).join('')}
  <p class="muted">Se vuelve a comprobar cada 60 segundos. <a href="/api/status">Estado en JSON</a> · <a href="/api/health">Comprobación de precios para despliegues</a></p></main></body></html>`
}
