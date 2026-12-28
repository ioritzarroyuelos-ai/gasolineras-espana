import { catalog as SERVICES } from '../../scripts/lib/monitor-message.mjs'
export type ServiceId = keyof typeof SERVICES
export interface ServiceItem { name: string; updatedAt: string | null; count: number; issue?: string }
export interface ServiceManifest { schema: number; revision?: string; services: { id: ServiceId; name: string; maxAgeHours: number; items: ServiceItem[] }[] }
export function evaluateServices(manifest: ServiceManifest | null, now = Date.now()) {
  const services = (Object.keys(SERVICES) as ServiceId[]).map(id => {
    const { name, maxAgeHours } = SERVICES[id]
    const matches = manifest?.schema === 1 && Array.isArray(manifest.services) ? manifest.services.filter(s => s?.id === id) : []
    const source = matches.length === 1 ? matches[0] : null
    const items = Array.isArray(source?.items) && source.items.length ? source.items : [{ name: 'Sin datos de comprobación', updatedAt: null, count: 0 }]
    const issues: (ServiceItem & { ageHours: number | null; problem: string })[] = []
    let oldestUpdate: string | null = null, oldestTime = Infinity
    for (const i of items) {
      const t = i.updatedAt ? Date.parse(i.updatedAt) : NaN
      const ageHours = (now - t) / 3600000
      const fecha = !Number.isFinite(t) ? 'Fecha de actualización no disponible'
        : ageHours < -5 / 60 ? 'Fecha de actualización futura' : ageHours > maxAgeHours ? 'Actualización atrasada' : null
      const problem = [fecha, i.issue].filter(Boolean).join('. ') || (i.count > 0 ? null : 'Sin datos')
      if (problem) issues.push({ ...i, ageHours: Number.isFinite(ageHours) ? Math.round(ageHours * 10) / 10 : null, problem })
      if (Number.isFinite(t) && t < oldestTime) { oldestTime = t; oldestUpdate = i.updatedAt }
    }
    return { id, name, ok: issues.length === 0, maxAgeHours, checked: items.length, healthy: items.length - issues.length, oldestUpdate, issues }
  })
  return { ok: services.every(s => s.ok), checkedAt: new Date(now).toISOString(), publishedRevision: manifest?.revision, scope: 'Copias publicadas; no certifica disponibilidad en directo de las fuentes externas', services }
}
