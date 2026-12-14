export interface EstacionAire {
  id: string
  codigo: string
  nombre: string
  tipo: string
  lat: number
  lon: number
  indice: number
  etiqueta: string
  parcial: boolean
  debidoA: string[]
  fecha: string
}

export interface ParteAire {
  fechaDatos: string
  caduca: string
  estado: 'actual' | 'sin_actualizar'
  total: number
  sinDatos: number
  parciales: number
  items: EstacionAire[]
}

export interface FichaAire extends EstacionAire {
  proveedor: 'calidad-aire-oficial'
  categorias: string[]
  guardable: false
}

export interface ParteAireValidado {
  items: FichaAire[]
  total: number
  sinDatos: number
  parciales: number
  fechaDatos: string
  caduca: string
  estado: 'actual' | 'sin_actualizar'
}

export const AIRE_CATEGORIA: string
export const AIRE_MAX_EDAD_MS: number
export const AIRE_ETIQUETAS: Record<number, string>
export const AIRE_CONTAMINANTES: Record<string, string>
export function parseCsvAire(text: unknown): string[][] | null
export function normalizaIcaCsv(text: unknown, now?: number): ParteAire | null
export function validaParteAire(data: unknown): ParteAireValidado | null
export function estacionAireCercana(
  items: EstacionAire[] | null | undefined,
  lat: number,
  lon: number,
): { item: EstacionAire; distanciaKm: number } | null
