export type FuenteTrafico = 'dgt' | 'dt-gv'

export interface IncidenciaTrafico {
  id: string
  nombre: string
  tipo: string
  efecto?: string
  carretera?: string
  kmInicio?: number
  kmFin?: number
  municipio?: string
  provincia?: string
  sentido?: string
  inicio: string
  fin?: string
  actualizado?: string
  lat: number | null
  lon: number | null
}

export interface ParteTrafico {
  fechaDatos: string
  caduca: string
  estado: 'actual' | 'sin_actualizar'
  total: number
  conCoordenadas: number
  sinCoordenadas: number
  items: IncidenciaTrafico[]
}

export interface FichaTrafico extends IncidenciaTrafico {
  proveedor: FuenteTrafico
  categorias: string[]
  guardable: false
}

export interface ParteTraficoValidado {
  items: FichaTrafico[]
  total: number
  conCoordenadas: number
  sinCoordenadas: number
  fechaDatos: string
  caduca: string
  estado: 'actual' | 'sin_actualizar'
}

export const TRAFICO_CATEGORIA: string
export const TRAFICO_MAX_EDAD_MS: Record<FuenteTrafico, number>
export function normalizaDatex(xml: unknown, fuente: FuenteTrafico, now?: number): ParteTrafico | null
export function validaParteTrafico(data: unknown, fuente: FuenteTrafico): ParteTraficoValidado | null
