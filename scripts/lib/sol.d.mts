export interface SolDia {
  amanecer: string
  atardecer: string
  mediodia: string
  duracionMin: number
}

export function solDia(fecha: string, lat: number, lng: number, zona?: string): SolDia | null
export function duracionLuz(minutos: number): string
