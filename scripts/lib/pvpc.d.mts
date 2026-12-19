export interface HoraPvpc {
  inicio: string
  hora: string
  precioKwh: number
}

export interface DiaPvpc {
  fecha: string
  horas: HoraPvpc[]
  barata: HoraPvpc
  cara: HoraPvpc
  mediaKwh: number
}

export interface PartePvpc {
  hoy: DiaPvpc
  manana: DiaPvpc | null
  actual: HoraPvpc | null
  proximaBarata: HoraPvpc | null
  publicado: string | null
}

export const PVPC_ZONA: string
export function fechaHoraPeninsular(ms: number): { fecha: string; hora: string }
export function rangoPvpc(now?: number): { hoy: string; manana: string; start: string; end: string }
export function normalizaPvpc(data: unknown, now?: number): PartePvpc | null
