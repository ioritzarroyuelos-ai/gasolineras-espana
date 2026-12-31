export function festivosPorZona(
  consultar: (endpoint: string, params: { fechaInicio: string; fechaFin: string }) => Promise<unknown>,
  avisar?: (error: unknown) => void
): { deMunicipio(municipio: string, dia: string): Promise<unknown[]>; readonly disponible: boolean }
