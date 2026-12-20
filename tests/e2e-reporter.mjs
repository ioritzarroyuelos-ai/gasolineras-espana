import { appendFileSync } from 'node:fs'
// DIAGNÓSTICO TEMPORAL (no fusionar) v5
const SPECS = ['cuenta-municipio','cuenta','deportes','farmacias','gasolineras-datos-fiables','gasolineras-fiabilidad','guardias-respaldo','guardias-turnos','home','itv-busqueda','itv-presentacion','itv-telegram','landing','localidades-politica','mapa-claro','mi-dia','navegacion-movil','politica-lectura','privacidad','servicios-aparcamientos','servicios-carreras','servicios-directorio','servicios-disponibilidad','servicios-favoritos-movilidad','servicios-guardias','servicios-metro','servicios-municipales','servicios-oficiales','servicios-publicos-favoritos','servicios-publicos-listados','servicios-publicos','servicios-reloj','servicios-trafico','servicios','telegram-precios','tiempo','trafico','transporte']
export default class E2eReporter {
  constructor() { this.fallos = [] }
  onTestEnd(test, result) {
    if (result.status !== 'passed' && result.status !== 'skipped') {
      const file = test.location.file.split('/').pop()
      if (!this.fallos.find(f => f.file === file)) this.fallos.push({ file, title: test.title, msg: String(result.errors?.[0]?.message || '') })
      if (process.env.GITHUB_STEP_SUMMARY) {
        const msg = String(result.errors?.[0]?.message || '').replace(/\s+/g, ' ').slice(0, 500)
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- E2EFAIL ' + file + ' :: ' + test.title + ' | ' + msg + '\n')
      }
    }
  }
  onEnd() {
    if (!this.fallos.length) return
    const primero = this.fallos[0].file.replace(/\.spec\.ts$/, '')
    const indice = SPECS.indexOf(primero)
    // errores: posición en grupo de 5; notices: código de palabra clave del mensaje
    for (let i = 0; i < (indice % 5) + 1; i++) console.log('::error title=diag::' + primero + ' ' + i)
    const m = this.fallos[0].msg
    const recibido = m.match(/Received string: "([^"]*)"/)?.[1]
    let codigo = m.includes('strict mode') ? 1 : recibido === undefined ? 2 : recibido.length === 0 ? 3 : recibido.length < 20 ? 4 : recibido.length < 40 ? 5 : 6
    if (this.fallos[0].title.includes('320')) codigo += 0
    for (let i = 0; i < codigo; i++) console.log('::notice title=diag-clave::' + i)
    // warnings: segundo spec, posición en su grupo; si no hay, 1 warning con grupo del primero
    const segundo = this.fallos[1]?.file.replace(/\.spec\.ts$/, '')
    const rutas = ['/ ','/mi-dia','/gasolineras/','/precios','/farmacias/','/cerca','/tiempo/','/itv/','/politica/']
    const ri = rutas.findIndex(x => (this.fallos[1]?.title || '').includes('móvil ' + x.trim()))
    const w = segundo ? (ri >= 0 ? ri + 1 : 9) : Math.floor(indice / 5) + 1
    for (let i = 0; i < w; i++) console.log('::warning title=diag-2::' + (segundo || primero) + ' ' + i)
    // título del primer fallo: ancho 1280/390/320 codificado en notices ya usados; añadir error si 320
  }
}
