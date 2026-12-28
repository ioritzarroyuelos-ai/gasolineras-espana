export interface Cargador {
  id: string
  nombre: string
  operador: string
  lat: number
  lon: number
  potenciaKw: number
  conectores: string[]
  puntos: number
  fuente: 'dgt' | 'ocm'
  proveedor: 'cargadores-oficiales'
  categorias: string[]
}

export interface CargadoresSnapshot {
  items: Cargador[]
  total: number
  conDgt: boolean
  conOcm: boolean
  consultado: string
}

export const CARGADORES_CATEGORIA: string
export function cargadorDesdeFila(row: unknown): Cargador | null
export function cargadoresDesdeSnapshot(data: unknown): CargadoresSnapshot | null
