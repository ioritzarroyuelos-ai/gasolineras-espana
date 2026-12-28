export interface ZonaBajasEmisiones {
  id: string
  idOficial: string
  nombre: string
  estado: 'activa' | 'inactiva' | 'desconocida'
  descripcion?: string
  urlInfo?: string
  distintivosCitados?: string[]
  fechaPublicacion: string
  puntosPerimetro: number
  lat: number
  lon: number
}

export interface ZbeMunicipio {
  fechaPublicacion: string
  zonas: ZonaBajasEmisiones[]
  sinCoordenadas: number
}

export interface InventarioZbe {
  fechaDatos: string
  estado: 'actual' | 'parcial'
  total: number
  activas: number
  inactivas: number
  municipiosComprobados: number
  municipiosPublicados: number
  faltantes: string[]
  sinCoordenadas: number
  duplicadasOmitidas: number
  items: ZonaBajasEmisiones[]
}

export interface FichaZbe extends ZonaBajasEmisiones {
  proveedor: 'zbe-dgt'
  categorias: string[]
  guardable: false
}

export interface InventarioZbeValidado {
  items: FichaZbe[]
  total: number
  activas: number
  inactivas: number
  municipiosComprobados: number | null
  municipiosPublicados: number | null
  faltantes: string[]
  sinCoordenadas: number
  fechaDatos: string
  estado: 'actual' | 'parcial'
}

export const ZBE_CATEGORIA: string
export function avisoSinCoordenadas(total: number): string
export const ZBE_FICHEROS: { fichero: string; municipio: string }[]
export function normalizaZbeMunicipio(xml: unknown, fichero: string, now?: number): ZbeMunicipio | null
export function combinaZbe(
  partes: { fichero: string; municipio: string; resultado: ZbeMunicipio | null }[],
  faltantes?: string[],
): InventarioZbe | null
export function validaInventarioZbe(data: unknown): InventarioZbeValidado | null
