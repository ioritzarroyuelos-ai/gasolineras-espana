// Decide si un cambio estropea alguna fuente ITV que hoy funciona. Lo que ya
// estaba caído se toma del último informe que publicó el robot: se avisa, pero no
// bloquea. Así no hace falta consultar dos veces los portales oficiales.
const ESTADOS_FUENTE = ['verificada', 'cambiada', 'no_disponible'], ESTADOS_TARIFA = ['verificada', 'pendiente'], ESTADOS_CITA = ['actualizada', 'conservada']
const lista = valor => Array.isArray(valor) ? valor : []
const porClave = (valor, clave) => new Map(lista(valor).map(item => [item?.[clave], item]))
const ordenado = valor => Array.isArray(valor) ? valor.map(ordenado)
  : valor && typeof valor === 'object' ? Object.fromEntries(Object.keys(valor).sort().map(clave => [clave, ordenado(valor[clave])])) : valor
const huella = valor => JSON.stringify(ordenado(valor))
const repetidos = (valor, clave) => lista(valor).length !== porClave(valor, clave).size

/** Huella de lo que se contrasta (si cambia, tiene que verificarse de verdad) y lo que vería la web. */
export function definicionesItv({ TARIFAS, TASA_DGT_FUENTE, desglosa, tarifaVigente, tarifaComprobadaHoy }, COMPROBACIONES, informe, ahora) {
  // El mismo informe como si todos los portales respondieran bien hoy.
  const con = (fuente, tarifa) => informe && { ...informe, fuentes: lista(informe.fuentes).map(f => ({ ...f, estado: fuente })), tarifas: lista(informe.tarifas).map(t => ({ ...t, estado: tarifa })) }
  const ideal = con('verificada', 'verificada'), caido = con('no_disponible', 'verificada'), pendiente = con('verificada', 'pendiente')
  const comparables = TARIFAS.filter(t => t.estado === 'verificada')
  const huellaFuente = (id, url) => {
    const { total, checks = [], pages } = COMPROBACIONES[id] || {}
    return huella([url, total ?? null, pages ?? null, checks.map(String).sort()])
  }
  const fuentes = Object.fromEntries(comparables.map(t => [t.slug, huellaFuente(t.slug, t.fuenteUrl)]))
  fuentes['tasa-dgt'] = huellaFuente('tasa-dgt', TASA_DGT_FUENTE)
  const clm = TARIFAS.find(t => t.slug === 'castilla-la-mancha')?.suplementos?.[0]?.fuenteUrl
  if (clm) fuentes['tasa-clm'] = huellaFuente('tasa-clm', clm)
  const urls = { ...Object.fromEntries(comparables.map(t => [t.slug, t.fuenteUrl])), 'tasa-dgt': TASA_DGT_FUENTE, ...(clm && { 'tasa-clm': clm }) }
  const tarifas = Object.fromEntries(comparables.map(t => {
    const depende = [t.slug, 'tasa-dgt', ...(t.slug === 'castilla-la-mancha' ? ['tasa-clm'] : [])]
    const spec = COMPROBACIONES[t.slug]
    const importes = !!spec?.total && ['gasolina', 'diesel'].every((fuel, i) => Math.abs(desglosa(t, t[fuel]).total - spec.total[i]) < 0.001)
    return [t.slug, { huella: huella(t), correcta: importes && tarifaVigente(t, ahora), depende,
      visible: tarifaComprobadaHoy(t.slug, informe, ahora), legible: tarifaComprobadaHoy(t.slug, ideal, ahora),
      prudente: ![caido, pendiente].some(i => tarifaComprobadaHoy(t.slug, i, ahora)) }]
  }))
  return { fuentes, urls, tarifas }
}

/**
 * Lo que el informe de la propuesta tiene que cumplir por sí mismo, haya o no
 * portales caídos: comprobar todas las fuentes, reflejar lo comprobado y que la
 * web enseñe exactamente los precios verificados.
 */
function incoherencias({ tarifas: informe, definiciones }) {
  const errores = [], fuentes = porClave(informe?.fuentes, 'id'), publicadas = porClave(informe?.tarifas, 'slug')
  if (repetidos(informe?.fuentes, 'id') || repetidos(informe?.tarifas, 'slug')) errores.push('El informe de este cambio repite fuentes o tarifas.')
  // La web descarta el informe entero por una sola fila mal formada: tienen que ser
  // exactamente las esperadas, con todos sus campos.
  const fecha = valor => typeof valor === 'string' && Number.isFinite(Date.parse(valor))
  const filaFuente = f => typeof f?.id === 'string' && Object.hasOwn(definiciones.fuentes, f.id) && ESTADOS_FUENTE.includes(f.estado) && fecha(f.checkedAt)
  const filaTarifa = t => typeof t?.slug === 'string' && Object.hasOwn(definiciones.tarifas, t.slug) && ESTADOS_TARIFA.includes(t.estado) && Array.isArray(t.fuentes) && t.fuentes.every(id => typeof id === 'string')
  if (informe && (informe.v !== 1 || !fecha(informe.checkedAt) || !lista(informe.fuentes).every(filaFuente) || !lista(informe.tarifas).every(filaTarifa))) errores.push('El informe de este cambio tiene datos que la web no entiende.')
  // Una comprobación ausente no equivale a un portal oficial caído.
  for (const id of Object.keys(definiciones.fuentes)) if (!ESTADOS_FUENTE.includes(fuentes.get(id)?.estado)) errores.push(`${id}: este cambio no ha llegado a comprobar la fuente.`)
    else if (fuentes.get(id).url !== definiciones.urls[id]) errores.push(`${id}: este cambio ha consultado otra dirección (${fuentes.get(id).url}).`)
  for (const [slug, tarifa] of Object.entries(definiciones.tarifas)) {
    const publicada = publicadas.get(slug), dichas = lista(publicada?.fuentes)
    const mismasFuentes = new Set(dichas).size === dichas.length && dichas.length === tarifa.depende.length && tarifa.depende.every(id => dichas.includes(id))
    const comprobada = tarifa.depende.every(id => fuentes.get(id)?.estado === 'verificada')
    if (!publicada || !mismasFuentes || !ESTADOS_TARIFA.includes(publicada.estado) || (publicada.estado === 'verificada' ? !comprobada : comprobada && tarifa.correcta)) errores.push(`${slug}: el informe de este cambio no refleja lo comprobado.`)
    else if (!tarifa.legible) errores.push(`${slug}: la web no podría leer el informe de este cambio.`)
    else if (!tarifa.prudente || (tarifa.visible && !comprobada)) errores.push(`${slug}: la web mostraría un precio sin comprobar.`)
    else if (comprobada && tarifa.correcta && !tarifa.visible) errores.push(`${slug}: la web no mostraría un precio comprobado.`)
  }
  return errores
}

/**
 * Bloquea lo que el cambio estropea; avisa de lo que ya estaba roto.
 * @param {{definiciones: any, tarifas: any, citas: any}} actual La web publicada, con su último informe.
 * @param {{definiciones: any, tarifas: any, citas: any}} propuesta La web con el cambio.
 * @returns {{bloqueos: string[], avisos: string[]}}
 */
export function comparaItv(actual, propuesta) {
  const bloqueos = incoherencias(propuesta), avisos = []
  // Sólo cuenta lo publicado sobre la misma dirección que usa hoy la web.
  const antes = porClave(lista(actual.tarifas?.fuentes).filter(f => f?.url === actual.definiciones.urls[f?.id]), 'id'), despues = porClave(propuesta.tarifas?.fuentes, 'id')
  for (const [id, definicion] of Object.entries(propuesta.definiciones.fuentes)) {
    const estado = despues.get(id)?.estado, previo = antes.get(id)?.estado
    if (estado === 'verificada' || !ESTADOS_FUENTE.includes(estado)) continue // Sin estado ya está bloqueada.
    if (actual.definiciones.fuentes[id] !== definicion) bloqueos.push(`${id}: este cambio modifica la fuente y no se puede verificar (${estado}).`)
    else if (!ESTADOS_FUENTE.includes(previo) || previo === 'verificada') bloqueos.push(`${id}: ${previo === 'verificada' ? 'funciona en la web actual y falla' : 'no consta en la web actual y falla'} con este cambio (${estado}).`)
    else avisos.push(`${id}: ya fallaba antes de este cambio (${previo}); sigue pendiente (${estado}).`)
  }
  for (const [slug, tarifa] of Object.entries(propuesta.definiciones.tarifas)) {
    const previa = actual.definiciones.tarifas[slug]
    if (tarifa.correcta) continue
    if (!previa || previa.correcta || previa.huella !== tarifa.huella) bloqueos.push(`${slug}: los importes o la vigencia no coinciden con lo contrastado.`)
    else avisos.push(`${slug}: sus importes o su vigencia ya estaban pendientes de revisión.`)
  }
  for (const id of Object.keys(actual.definiciones.fuentes)) {
    if (id in propuesta.definiciones.fuentes) continue
    const previo = antes.get(id)?.estado
    if (previo === 'verificada' || !ESTADOS_FUENTE.includes(previo)) bloqueos.push(`${id}: este cambio retira una fuente ${previo === 'verificada' ? 'que hoy funciona' : 'sin que conste que ya fallaba'}.`)
    else avisos.push(`${id}: este cambio retira una fuente que ya estaba pendiente.`)
  }
  const cita = propuesta.citas?.perfiles?.itvasa, citaPrevia = actual.citas?.perfiles?.itvasa
  if (!ESTADOS_CITA.includes(cita?.estado)) bloqueos.push('La comprobación de citas de este cambio no ha terminado.')
  else if (cita.estado !== 'actualizada') {
    if (citaPrevia?.estado !== 'conservada') bloqueos.push(`Citas ITVASA: ${citaPrevia?.estado === 'actualizada' ? 'funcionan en la web actual y fallan' : 'no constan en la web actual y fallan'} con este cambio (${cita.estado}).`)
    else if (cita.url !== citaPrevia.url) bloqueos.push('Citas ITVASA: este cambio modifica la dirección y no se puede verificar.')
    else avisos.push(`Citas ITVASA: ya fallaban antes de este cambio (${citaPrevia.estado}); siguen pendientes (${cita.estado}).`)
  }
  return { bloqueos, avisos }
}
