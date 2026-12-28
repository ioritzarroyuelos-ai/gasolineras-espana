type ServiceId = 'gasolineras' | 'farmacias' | 'tiempo' | 'itv' | 'politica' | 'deportes' | 'servicios' | 'transporte' | 'municipios' | 'servicios-municipales'
export const catalog: Record<ServiceId, { name: string; maxAgeHours: number }>
export function monitorReport(errors: { fingerprint: string }[], status: unknown, timestamp: string, origin: string): { message: string; fingerprints: string[] }
export function monitorMessage(errors: unknown, status: unknown, timestamp: string, origin: string): string
