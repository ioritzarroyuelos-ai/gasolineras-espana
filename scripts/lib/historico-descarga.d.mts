export declare const HISTORICO_TIMEOUT_MS: number
export declare function urlsHistorico(iso: string, ahora?: number): URL[]
export declare function plazoHistorico(url: URL | string): number
export declare function resumeArchivo(snapshot: unknown): { precios: number; provincias: number; carburantes: number; completo: boolean }
export declare function verificaArchivo(day: string, opciones?: { fetcher?: typeof fetch }): Promise<{
  day: string
  estado: 'verificada' | 'fallida'
  origenes: { host: string; estado: string; code?: string; provincias?: number }[]
}>
export declare function descargaSnapshotHistorico(iso: string, opciones?: {
  intentos?: number
  fetcher?: typeof fetch
  esperar?: (ms: number) => Promise<void>
  anotar?: (mensaje: string) => void
}): Promise<{ Fecha: string; ListaEESSPrecio: Record<string,string>[] } | null>
