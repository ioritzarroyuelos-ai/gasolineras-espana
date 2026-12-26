export interface AvisoRenfe {
  id: string | null
  texto: string
  desde: string | null
  lineas: string[]
  estaciones: number
}

export interface ResumenViajesRenfe {
  fechaDatos: string
  trenes: number
  cancelados: number
  paradasSuprimidas: number
  conRetrasoComunicado?: number
  masDe5Min?: number
  masDe15Min?: number
  maximoMin?: number | null
}

export interface ParteRenfe {
  fechaDatos: string
  avisos: { fechaDatos: string; total: number; avisos: AvisoRenfe[] }
  cercanias: ResumenViajesRenfe
  largaDistancia: ResumenViajesRenfe
}

export function lineaDeRuta(routeId: unknown): string | null
export function normalizaRenfe(
  feeds: { avisos?: unknown; cercanias?: unknown; largaDistancia?: unknown },
  now?: number,
): ParteRenfe | null
