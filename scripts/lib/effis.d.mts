export interface PuntoCalienteEffis {
  id: string
  fecha: string
  hora: string
  lat: number
  lon: number
  comunidad: string | null
  provincia: string | null
  satelite: string | null
  confianza: number | null
  frpMw: number | null
}

export interface ParteEffis {
  ultimaDeteccion: { fecha: string; hora: string } | null
  hoy: { espana: number; sinConfirmar: number; otrosPaises: number }
  semana: {
    totalRectangulo: number
    espana: number
    otrosPaises: number
    sinConfirmar: number
    puntos: PuntoCalienteEffis[]
  }
  quemadasSemana: number | null
}

export function normalizaEffis(fuentes?: {
  hoy?: unknown[]
  semana?: unknown[]
  detalle?: unknown[]
  quemadas?: unknown[]
}): ParteEffis | null
