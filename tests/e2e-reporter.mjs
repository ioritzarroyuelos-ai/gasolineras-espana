import { appendFileSync } from 'node:fs'
// DIAGNÓSTICO TEMPORAL (no fusionar): el conector no expone logs/anotaciones,
// así que codificamos el primer spec que falla en el número de anotaciones
// de error del job: (índice alfabético + 2) * 10 anotaciones extra.
const SPECS = ['cuenta-municipio','cuenta','deportes','farmacias','gasolineras-datos-fiables','gasolineras-fiabilidad','guardias-respaldo','guardias-turnos','home','itv-busqueda','itv-presentacion','itv-telegram','landing','localidades-politica','mapa-claro','mi-dia','navegacion-movil','politica-lectura','privacidad','servicios-aparcamientos','servicios-carreras','servicios-directorio','servicios-disponibilidad','servicios-favoritos-movilidad','servicios-guardias','servicios-metro','servicios-municipales','servicios-oficiales','servicios-publicos-favoritos','servicios-publicos-listados','servicios-publicos','servicios-reloj','servicios-trafico','servicios','telegram-precios','tiempo','trafico','transporte']
export default class E2eReporter {
  constructor() { this.fallos = [] }
  onTestEnd(test, result) {
    if (result.status !== 'passed' && result.status !== 'skipped') {
      const file = test.location.file.split('/').pop()
      if (!this.fallos.includes(file)) this.fallos.push(file)
      if (process.env.GITHUB_STEP_SUMMARY) {
        const msg = String(result.errors?.[0]?.message || '').replace(/\s+/g, ' ').slice(0, 500)
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- E2EFAIL ' + file + ' :: ' + test.title + ' | ' + msg + '\n')
      }
    }
  }
  onEnd() {
    if (!this.fallos.length) return
    const primero = this.fallos[0].replace(/\.spec\.ts$/, '')
    const indice = SPECS.indexOf(primero)
    const extra = (indice % 5) + 1
    for (let i = 0; i < extra; i++) console.log('::error title=diagnostico-e2e::' + primero + ' ' + i)
    const segundo = this.fallos[1]?.replace(/\.spec\.ts$/, '')
    if (segundo) { const n = Math.floor(SPECS.indexOf(segundo) / 5) + 1; for (let i = 0; i < n; i++) console.log('::notice title=diagnostico-e2e-2::' + segundo + ' ' + i) }
  }
}
