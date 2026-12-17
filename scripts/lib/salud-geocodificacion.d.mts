interface FichaPostalSalud { direccion: string | null; municipio: string; cp: string | null }
interface DireccionSalud { street: string; road: string; portal: string | null; query: string }
export function preparaDireccionSalud(ficha: FichaPostalSalud): DireccionSalud | null
export function coincideDireccionSalud(ficha: FichaPostalSalud, expected: DireccionSalud, candidate: unknown): boolean
import type { ServicioPublico } from './servicios-publicos.mjs'
export function ubicacionesSaludEuskadi(items: ServicioPublico[], geo: unknown): Map<string, { lat: number; lon: number; precisionUbicacion: 'oficial-euskadi' }>
