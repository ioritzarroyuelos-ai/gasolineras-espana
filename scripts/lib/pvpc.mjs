// Precio de la luz PVPC (Red Eléctrica, REData): lógica pura compartida por
// el Worker (src/lib/pvpc.ts) y los tests. La fuente se reverificó el
// 2026-12-19: GET apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real
// con time_trunc=hour devuelve la serie «PVPC» (id 1001) con un valor por
// hora en €/MWh, junto a la serie spot cuarto-horaria, que no se usa.
// Pedir hoy+mañana antes de ~20:15 devuelve solo hoy: mañana aún no está
// publicado y se declara así, nunca se inventa.
//
// El precio es el término de energía del PVPC 2.0TD (producción + peajes +
// cargos), sin impuestos ni término de potencia, y solo rige en contratos
// PVPC. Los precios horarios son los mismos para todo el territorio español
// independientemente de la zona horaria (ESIOS); las horas se expresan en
// hora peninsular y se etiquetan como tal.

export const PVPC_ZONA = 'Europe/Madrid'

const reloj = new Intl.DateTimeFormat('sv-SE', {
  timeZone: PVPC_ZONA, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

/** Fecha (YYYY-MM-DD) y hora (HH:MM) peninsulares de un instante. */
export function fechaHoraPeninsular(ms) {
  const texto = reloj.format(new Date(ms)).replace('T', ' ')
  return { fecha: texto.slice(0, 10), hora: texto.slice(11, 16) }
}

function sumaDias(fecha, dias) {
  const d = new Date(fecha + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Rango a pedir a REData: hoy y mañana peninsulares. */
export function rangoPvpc(now = Date.now()) {
  const hoy = fechaHoraPeninsular(now).fecha
  const manana = sumaDias(hoy, 1)
  return { hoy, manana, start: hoy + 'T00:00', end: manana + 'T23:59' }
}

function esNumero(v) { return typeof v === 'number' && Number.isFinite(v) }

/**
 * Normaliza la respuesta de REData. Devuelve null si no hay un día en curso
 * completo y coherente (23-25 horas por el cambio de hora); mañana solo se
 * incluye si viene completo. Precios en €/kWh (la fuente da €/MWh).
 */
export function normalizaPvpc(data, now = Date.now()) {
  const serie = Array.isArray(data?.included)
    ? data.included.find(s => s?.type === 'PVPC' || String(s?.id) === '1001')
    : undefined
  const valores = serie?.attributes?.values
  if (!Array.isArray(valores) || !valores.length) return null
  const porFecha = new Map()
  for (const v of valores) {
    const ms = Date.parse(v?.datetime || '')
    if (!Number.isFinite(ms) || !esNumero(v?.value) || v.value < -1000 || v.value > 3000) return null
    const { fecha, hora } = fechaHoraPeninsular(ms)
    if (!porFecha.has(fecha)) porFecha.set(fecha, [])
    porFecha.get(fecha).push({ inicio: new Date(ms).toISOString(), hora, precioKwh: v.value / 1000 })
  }
  const { hoy, manana } = rangoPvpc(now)
  const dia = fecha => {
    const horas = (porFecha.get(fecha) || []).sort((a, b) => a.inicio < b.inicio ? -1 : 1)
    // Día completo: 24 horas (23/25 en el cambio de hora), sin huecos ni
    // duplicados. Un día a medias no se presenta como el día.
    if (horas.length < 23 || horas.length > 25) return null
    for (let i = 1; i < horas.length; i++) {
      if (Date.parse(horas[i].inicio) - Date.parse(horas[i - 1].inicio) !== 3600000) return null
    }
    const barata = horas.reduce((a, b) => b.precioKwh < a.precioKwh ? b : a)
    const cara = horas.reduce((a, b) => b.precioKwh > a.precioKwh ? b : a)
    const mediaKwh = horas.reduce((s, h) => s + h.precioKwh, 0) / horas.length
    return { fecha, horas, barata, cara, mediaKwh }
  }
  const diaHoy = dia(hoy)
  if (!diaHoy) return null
  const actual = diaHoy.horas.find(h => {
    const inicio = Date.parse(h.inicio)
    return inicio <= now && now < inicio + 3600000
  }) || null
  const restantes = diaHoy.horas.filter(h => Date.parse(h.inicio) + 3600000 > now)
  const proximaBarata = restantes.length
    ? restantes.reduce((a, b) => b.precioKwh < a.precioKwh ? b : a)
    : null
  return {
    hoy: diaHoy,
    manana: dia(manana),
    actual,
    proximaBarata,
    publicado: typeof serie.attributes['last-update'] === 'string'
      ? serie.attributes['last-update'] : null,
  }
}
