// El robot de avisos solo descarga este módulo y su ejecutable.
// La página de estado y los reintentos usan el mismo catálogo.
export const catalog = {
  gasolineras: { name: 'Gasolineras', maxAgeHours: 24 },
  farmacias: { name: 'Farmacias', maxAgeHours: 30 },
  tiempo: { name: 'Tiempo', maxAgeHours: 12 },
  itv: { name: 'ITV', maxAgeHours: 30 },
  politica: { name: 'Política', maxAgeHours: 30 },
  deportes: { name: 'Deportes', maxAgeHours: 24 },
  servicios: { name: 'Servicios cerca de ti', maxAgeHours: 30 },
  transporte: { name: 'Transporte y tráfico', maxAgeHours: 30 },
  municipios: { name: 'Puntos de referencia de municipios', maxAgeHours: 30 },
  'servicios-municipales': { name: 'Servicios por municipio', maxAgeHours: 30 },
}

const expected = Object.keys(catalog)
const breve = (value, limit) => String(value).replace(/\s+/g, ' ').slice(0, limit).replace(/[\uD800-\uDBFF]$/, '')

export function monitorReport(errors, status, timestamp, origin) {
  if (!Array.isArray(errors)) throw new Error('El servidor no devolvió la lista de errores')
  const valid = typeof status?.ok === 'boolean' && Array.isArray(status.services)
    && status.services.length === expected.length && expected.every(id => status.services.some(s => s?.id === id))
    && status.services.every(s => typeof s.ok === 'boolean' && (s.issues == null || Array.isArray(s.issues) && (!s.ok || !s.issues.length)))
  const servicesOK = valid && status.ok && status.services.every(s => s.ok)
  const lines = [`${errors.length || !servicesOK ? '⚠️' : '✅'} ${breve(timestamp, 60)}`,
    errors.length === 1 ? '1 error nuevo o recurrente pendiente de aviso.' : `${errors.length || 'Cero'} errores nuevos o recurrentes pendientes de aviso.`]
  const details = []
  if (!valid) lines.push('No se pudo comprobar el estado de todos los servicios.')
  else for (const s of status.services) {
    const n = s.issues?.length
    const resumen = s.ok ? 'datos al día' : n === 1 ? '1 incidencia' : `${n ?? '?'} incidencias`
    const nombre = catalog[s.id].name
    lines.push(`${s.ok ? '✓' : '⚠'} ${nombre}: ${resumen}`)
    for (const i of (s.issues || []).slice(0, 3)) details.push(`  ${nombre} · ${breve(i.name, 100)}: ${breve(i.problem, 150)}`)
  }
  // Reservar primero el resumen y el enlace. Solo se reconocen líneas incluidas.
  const link = `${origin}/status`
  let available = 4000 - lines.join('\n').length - 1 - link.length
  const fingerprints = []
  for (const e of errors.slice(0, 10)) {
    const line = `• ${breve(e.count, 16)}× ${breve(e.version || '?', 40)}: ${breve(e.message, 120)}`
    const remaining = errors.length - fingerprints.length - 1
    if (line.length + 1 + (remaining ? `\n(+${remaining} más)`.length : 0) > available) break
    lines.push(line)
    fingerprints.push(e.fingerprint)
    available -= line.length + 1
  }
  const omitted = errors.length - fingerprints.length
  if (omitted) {
    const line = `(+${omitted} más)`
    lines.push(line)
    available -= line.length + 1
  }
  for (const line of details) {
    if (line.length + 1 > available) break
    lines.push(line)
    available -= line.length + 1
  }
  return { message: [...lines, link].join('\n'), fingerprints }
}

export function monitorMessage(errors, status, timestamp, origin) {
  return monitorReport(errors, status, timestamp, origin).message
}
