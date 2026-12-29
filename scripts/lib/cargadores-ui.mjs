// Conversión PURA del snapshot de cargadores (/data/chargers.json) a fichas
// del mapa único. Sin red ni DOM: la usa src/client/servicios.js y se prueba
// en tests/cargadores-ui.test.ts.
//
// El snapshot lo produce scripts/fetch-chargers.mjs desde el registro oficial
// del MITERD publicado por la DGT (DATEX2, CC BY), con complemento opcional
// de Open Charge Map (CC BY-SA). Es un directorio ESTÁTICO: ubicación,
// operador, conector y potencia publicados. Nunca confirma que un punto
// esté libre, funcionando o a qué precio; eso no se promete en la interfaz.
//
// Fila compacta: [lat, lng, title, operator, maxKw, connectors(csv), points, fuente]

export const CARGADORES_CATEGORIA = 'cargadores-electricos'

const texto = (value, max) => {
  const limpio = String(value ?? '').replace(/\s+/g, ' ').trim()
  return limpio.length > max ? limpio.slice(0, max) : limpio
}
const entero = (value, max) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), max) : 0
}

/** Una fila del snapshot -> ficha, o null si no es comprobable. */
export function cargadorDesdeFila(row) {
  if (!Array.isArray(row) || row.length < 8) return null
  if (!['dgt', 'ocm'].includes(row[7])) return null
  const [lat, lon] = row
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  // Misma caja defensiva que el productor (península, Baleares, Canarias,
  // Ceuta y Melilla); fuera de ella no se atribuye cobertura.
  if (lat < 26 || lat > 44.5 || lon < -19 || lon > 5.5 || lat === 0 || lon === 0) return null
  const nombre = texto(row[2], 90) || 'Punto de recarga'
  const operador = texto(row[3], 60)
  const conectores = [...new Set(String(row[5] ?? '').split(',').map(c => texto(c, 16)).filter(Boolean))].slice(0, 6)
  return {
    // Dos filas del mismo operador en el mismo sitio pueden ofrecer cargas distintas.
    id: 'cargador-' + encodeURIComponent(JSON.stringify(row.slice(0, 8))),
    nombre,
    operador,
    lat,
    lon,
    potenciaKw: entero(row[4], 1000),
    conectores,
    puntos: entero(row[6], 500),
    fuente: row[7],
    proveedor: 'cargadores-oficiales',
    categorias: [CARGADORES_CATEGORIA],
  }
}

/**
 * Snapshot completo -> { items, consultado, total, conDgt, conOcm } o null si el
 * documento no tiene la forma esperada (se falla cerrado: mejor avisar que
 * mostrar un directorio inventado).
 */
export function cargadoresDesdeSnapshot(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.chargers)) return null
  const vistos = new Set(), items = []
  for (const row of data.chargers) {
    const item = cargadorDesdeFila(row)
    if (!item || vistos.has(item.id)) continue
    vistos.add(item.id); items.push(item)
  }
  if (!items.length) return null
  return {
    items,
    total: items.length,
    conDgt: items.some(item => item.fuente === 'dgt'),
    conOcm: items.some(item => item.fuente === 'ocm'),
    consultado: typeof data.ts === 'string' && Number.isFinite(Date.parse(data.ts)) ? data.ts : '',
  }
}
