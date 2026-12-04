export type ServiceId = 'gasolineras' | 'farmacias' | 'tiempo' | 'itv' | 'politica' | 'deportes' | 'servicios' | 'transporte' | 'municipios' | 'servicios-municipales'
export interface ServiceItem { name: string; updatedAt: string | null; count: number; issue?: string }
export interface ServiceManifest { schema: number; revision?: string; services: { id: ServiceId; name: string; maxAgeHours: number; items: ServiceItem[] }[] }
const SERVICES = { gasolineras: ['Gasolineras', 24], farmacias: ['Farmacias', 30], tiempo: ['Tiempo', 12], itv: ['ITV', 30], politica: ['Política', 30], deportes: ['Deportes', 24], servicios: ['Servicios cerca de ti', 30], transporte: ['Transporte y tráfico', 30], municipios: ['Puntos de referencia de municipios',30], 'servicios-municipales':['Servicios por municipio',30] } as const
export function evaluateServices(manifest: ServiceManifest | null, now = Date.now()) {
  const services = (Object.keys(SERVICES) as ServiceId[]).map(id => {
    const [name, maxAgeHours] = SERVICES[id]
    const source = manifest?.schema === 1 ? manifest.services?.find(s => s.id === id) : null
    const items = Array.isArray(source?.items) && source.items.length ? source.items : [{ name: 'Sin datos de comprobación', updatedAt: null, count: 0 }]
    const issues: (ServiceItem & { ageHours: number | null; problem: string })[] = []
    let oldestUpdate: string | null = null, oldestTime = Infinity
    for (const i of items) {
      const t = i.updatedAt ? Date.parse(i.updatedAt) : NaN
      const ageHours = (now - t) / 3600000
      const problem = !Number.isFinite(t) ? 'Fecha de actualización no disponible' : ageHours < -5 / 60 ? 'Fecha de actualización futura' : ageHours > maxAgeHours ? (i.issue ? `Actualización atrasada. ${i.issue}` : 'Actualización atrasada') : !(i.count > 0) ? 'Sin datos' : i.issue || null
      if (problem) issues.push({ ...i, ageHours: Number.isFinite(ageHours) ? Math.round(ageHours * 10) / 10 : null, problem })
      if (Number.isFinite(t) && t < oldestTime) { oldestTime = t; oldestUpdate = i.updatedAt }
    }
    return { id, name, ok: issues.length === 0, maxAgeHours, checked: items.length, healthy: items.length - issues.length, oldestUpdate, issues }
  })
  return { ok: services.every(s => s.ok), checkedAt: new Date(now).toISOString(), publishedRevision: manifest?.revision, scope: 'Copias publicadas; no certifica disponibilidad en directo de las fuentes externas', services }
}
