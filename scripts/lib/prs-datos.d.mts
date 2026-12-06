export const SERVICIOS_DATOS: readonly string[]
export const LOGIN_BOT: string
export const LOGIN_APP: string
export const NUNCA_CERRAR: ReadonlySet<number>

export type UsuarioPR = { login?: string; id?: number; type?: string }
export type PullDatos = {
  number: number
  title?: string
  state?: string
  html_url?: string
  user?: UsuarioPR
  author?: { login?: string; is_bot?: boolean }
  headRef?: string
  baseRef?: string
  headRepo?: string
  baseRepo?: string
  head?: { ref?: string; repo?: { full_name?: string } }
  base?: { ref?: string; repo?: { full_name?: string } }
}
export type DecisionCierre = {
  cerrar: boolean
  motivo: string
  kind?: string
  marca?: string
  ultima?: string
}
export type DecisionConPR = DecisionCierre & { pr: PullDatos }

export function consultaPRDatos(repo: string, branch: string): string[]
export function seleccionarPRDatos(lista: unknown, repo: string, branch: string): PullDatos | null
export function ramaDatos(kind: string): string
export function esHttp5xx(texto: string): boolean
export function textoError(error: { stderr?: unknown; stdout?: unknown; message?: unknown }): string
export function yaFusionado(texto: string): boolean
export function autoYaArmado(texto: string): boolean
export function autoNoPermitido(texto: string): boolean
export function quiereAplicar(argv: readonly string[]): boolean
export function conReintentos<T>(accion: () => T | Promise<T>, opciones?: { intentos?: number; esperar?: (ms: number) => Promise<void> }): Promise<T>
export function esPRDelRobot(pr: PullDatos): boolean
export function analizarTitulo(titulo: unknown): { kind: string; marca: string } | null
export function ultimaMarcaPorServicio(asuntos: readonly string[]): Record<string, string>
export function decidirCierre(pr: PullDatos, ultimaPorServicio: Record<string, string>): DecisionCierre
export function planear(prs: readonly PullDatos[], asuntos: readonly string[]): { marcas: Record<string, string>; decisiones: DecisionConPR[]; cerrar: DecisionConPR[] }
export function lineaCierre(decision: DecisionConPR): string
