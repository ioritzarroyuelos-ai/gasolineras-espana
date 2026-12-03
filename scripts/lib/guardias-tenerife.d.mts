export function leerListadoTenerife(response: Response, permitirSinResultados?: boolean): Promise<unknown[]>
export function telefonoColegioTenerife(valor: unknown): string
export function ubicacionGuardiaTenerife(
  turno: { zona: string; telefono: string; direccion: string },
  oficina?: { direccion?: string; latitud?: string | number; longitud?: string | number } | null,
): { direccion: string; lat: number; lng: number; nota: string }
