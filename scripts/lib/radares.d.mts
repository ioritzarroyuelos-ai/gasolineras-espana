export interface RadarDgt {
  id: string
  nombre: string
  tipo: 'fijo' | 'tramo'
  carretera?: string
  kmInicio?: number
  kmFin?: number
  sentido?: string
  municipio?: string
  provincia?: string
  lat: number
  lon: number
}

export interface InventarioRadares {
  fechaDatos: string
  estado: 'actual'
  total: number
  fijos: number
  tramos: number
  conCoordenadas: number
  items: RadarDgt[]
}

export interface FichaRadar extends RadarDgt {
  proveedor: 'radares-dgt'
  categorias: string[]
  guardable: false
}

export interface InventarioRadaresValidado {
  items: FichaRadar[]
  total: number
  fijos: number
  tramos: number
  fechaDatos: string
  estado: 'actual'
}

export const RADAR_CATEGORIA: string
export function normalizaRadares(xml: unknown, now?: number): InventarioRadares | null
export function validaInventarioRadares(data: unknown): InventarioRadaresValidado | null
