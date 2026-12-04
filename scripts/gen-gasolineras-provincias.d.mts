export interface SnapshotProvincial {
  Fecha: string
  ListaEESSPrecio: Array<{ IDProvincia: string; [campo: string]: unknown }>
  [metadato: string]: unknown
}

export function agrupaGasolinerasPorProvincia(snapshot: unknown): Map<string, SnapshotProvincial>
