export interface OfficialFuelSnapshot {
  Fecha: string
  ResultadoConsulta: 'OK'
  ListaEESSPrecio: Array<Record<string, string>>
}
export function parseFuelSnapshot(text: string, opts: { now: number; previousAt?: number }): OfficialFuelSnapshot
export function fetchFuelSnapshot(opts?: {
  read?: (url: string) => Promise<string>
  sleep?: (ms: number) => Promise<void>
  clock?: () => number
  warn?: (message: string) => void
  previousAt?: number
}): Promise<OfficialFuelSnapshot>
