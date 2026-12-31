export const MIN_DIRECTORIO: number
export const MIN_GUARDIAS: number
export const MAX_GUARDIAS: number
export const BBOX: { minLat: number; maxLat: number; minLng: number; maxLng: number }
export const HECHOS_FARMAGUIA: string
export const COLA_COPIA: string
export const DETALLE_COBERTURA: string
export const INCIDENCIA_COBERTURA: string
export function textoIncidencia(detalle: string): string
export function farmaciasDelPayload(payload: { farmacias?: unknown; data?: unknown } | null | undefined): unknown[] | null
export function motivoCobertura(payload: { farmacias?: unknown; data?: unknown; total?: unknown } | null | undefined): string | null
export function esGuardia(f: { guardia?: unknown; Guardia?: unknown } | null | undefined): boolean
export function titleCase(s: unknown): string
export function clean(s: unknown, max?: number): string
export function parseCoord(rawLat: unknown, rawLng: unknown): [number, number] | null
export function parseAdreca(raw: unknown): { calle: string; cp: string; ciudad: string }
export function mapearGuardias(lista: readonly unknown[]): { filas: (string | number)[][]; descartadasCoord: number }
export function leerDirectorio(payload: unknown): { filas: (string | number)[][]; descartadasCoord: number }
export function copiaConIncidencia<T extends { guardias?: unknown }>(file: T, texto: string): T & { incidencias: string[] }
export const TOPE_RESPUESTA: number
export const MAX_CONSULTAS: number
export function distanciaM(lat1: number, lng1: number, lat2: number, lng2: number): number
export function rejillaProvincia(bbox?: { minLat: number; maxLat: number; minLng: number; maxLng: number }): [number, number][]
export function barrerDirectorio(consulta: (lat: number, lng: number) => Promise<unknown>, opciones?: { maxConsultas?: number; puntos?: [number, number][] }): Promise<{ data: unknown[]; total: number; consultas: number }>
export function consultaPausada(pedir: (lat: number, lng: number) => Promise<{ payload: unknown; restante?: string | number | null }>, opciones?: { espera?: (ms: number) => Promise<void>; pausaMs?: number; cupoMinimo?: number; esperaCupoMs?: number }): (lat: number, lng: number) => Promise<unknown>
