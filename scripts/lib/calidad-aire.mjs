// Índice Nacional de Calidad del Aire (ICA) de MITECO: lógica PURA compartida
// por el Worker (src/lib/calidad-aire.ts), el mapa único
// (src/client/servicios.js) y los tests. Sin red ni DOM.
//
// Fuente verificada el 2026-12-14 en el catálogo de datos abiertos de MITECO
// (conjunto «Índice Nacional de Calidad del Aire», CC BY 4.0, recogida cada
// hora): https://ica.miteco.es/datos/ica-ultima-hora.csv y su diccionario
// https://ica.miteco.es/datos/DICCIONARIO_DE_DATOS.txt
//
// Columnas: cod_estacion,nombre,tipo,latitud,longitud,activa,fecha,indice,debido_a
// - fecha: hora de la medición en UTC (ISO 8601 sin zona).
// - indice: 1 buena … 6 extremadamente desfavorable; ×10 (10…60) cuando se
//   calculó con menos contaminantes de los que la estación puede medir;
//   0 o vacío cuando no se recibieron datos. El archivo puede traer la misma
//   estación dos veces (una fila vacía y otra con índice): se deduplica
//   quedándose con la fila que trae índice.
// - debido_a: contaminante que causa el índice (PM10, PM2.5, O3, NO2, SO2).
//
// El dato es horario, provisional y no validado (puede incluir modelización
// CAMS). Nunca se presenta como actual si la hora del dato caducó, y no se
// inventa polen: no hay fuente oficial nacional horaria para mostrarlo.

export const AIRE_CATEGORIA = 'calidad-aire'

// Una medición horaria deja de presentarse como actual pasadas 3 horas desde
// su hora: la fuente publica con algo de retraso, pero más allá ya no es «la
// última hora» y se oculta el índice hasta poder renovarlo.
export const AIRE_MAX_EDAD_MS = 3 * 3600000

export const AIRE_ETIQUETAS = {
  1: 'Buena',
  2: 'Razonablemente buena',
  3: 'Regular',
  4: 'Desfavorable',
  5: 'Muy desfavorable',
  6: 'Extremadamente desfavorable',
}

export const AIRE_CONTAMINANTES = {
  'PM10': 'partículas PM10',
  'PM2.5': 'partículas PM2,5',
  'O3': 'ozono (O3)',
  'NO2': 'dióxido de nitrógeno (NO2)',
  'SO2': 'dióxido de azufre (SO2)',
}

const TIPOS = { TRAFICO: 'tráfico', INDUSTRIAL: 'industrial', FONDO: 'fondo' }
const CABECERA = ['cod_estacion', 'nombre', 'tipo', 'latitud', 'longitud', 'activa', 'fecha', 'indice', 'debido_a']

const texto = (value, max) => {
  const limpio = String(value ?? '').replace(/\s+/g, ' ').trim()
  return limpio.length > max ? limpio.slice(0, max) : limpio
}

// CSV mínimo con comillas (los nombres o debido_a pueden traer comas entre
// comillas). Devuelve filas de cadenas; las líneas vacías se descartan.
export function parseCsvAire(text) {
  if (typeof text !== 'string' || !text) return null
  const rows = []
  let row = [], field = '', quoted = false
  const src = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++ } else quoted = false
      } else field += ch
    } else if (ch === '"' && field === '') quoted = true
    else if (ch === ',') { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(cell => cell.trim() !== '')) rows.push(row)
      row = []
    } else field += ch
  }
  if (quoted) return null
  row.push(field)
  if (row.some(cell => cell.trim() !== '')) rows.push(row)
  return rows.length ? rows : null
}

function fechaUtc(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(String(value ?? '').trim())
  if (!m) return NaN
  const n = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
  const d = new Date(n)
  // Rechaza fechas imposibles que Date.UTC desplazaría (p. ej. 31 de febrero).
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return NaN
  return n
}

const numero = value => /^-?\d+(?:\.\d+)?$/.test(String(value ?? '').trim()) ? Number(value) : NaN

// Una fila del CSV -> estación con índice, o un marcador de «sin datos» /
// inválida. Nunca inventa índice, coordenadas ni contaminante.
function estacionDesdeFila(row, now) {
  if (!Array.isArray(row) || row.length !== CABECERA.length) return { invalida: true }
  const [codigo, nombre, tipo, latitud, longitud, activa, fecha, indice, debidoA] = row.map(cell => String(cell ?? '').trim())
  if (!/^\d{6,9}$/.test(codigo)) return { invalida: true }
  if (activa !== 'true') return { codigo, inactiva: true }
  const lat = numero(latitud), lon = numero(longitud)
  // Misma caja defensiva que cargadores (península, Baleares, Canarias,
  // Ceuta y Melilla); fuera de ella no se atribuye cobertura.
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 26 || lat > 44.5 || lon < -19 || lon > 5.5 || lat === 0 || lon === 0) return { codigo, invalida: true }
  const instante = fechaUtc(fecha)
  if (!Number.isFinite(instante) || instante > now + 15 * 60000) return { codigo, invalida: true }
  const bruto = indice === '' ? 0 : /^\d{1,2}$/.test(indice) ? Number(indice) : NaN
  if (!Number.isFinite(bruto)) return { codigo, invalida: true }
  if (bruto === 0) return { codigo, sinDatos: true, instante }
  const parcial = bruto >= 10
  const nivel = parcial ? bruto / 10 : bruto
  if (!Number.isInteger(nivel) || nivel < 1 || nivel > 6) return { codigo, invalida: true }
  const contaminantes = [...new Set(debidoA.split(',').map(c => c.trim()).filter(c => c in AIRE_CONTAMINANTES))]
  return {
    codigo,
    instante,
    item: {
      id: 'aire-' + codigo,
      codigo,
      nombre: texto(nombre, 90) || 'Estación de calidad del aire',
      tipo: TIPOS[tipo] || '',
      lat,
      lon,
      indice: nivel,
      etiqueta: AIRE_ETIQUETAS[nivel],
      parcial,
      debidoA: contaminantes,
      fecha: new Date(instante).toISOString(),
    },
  }
}

/**
 * CSV completo de la última hora -> parte normalizado o null si el documento
 * no tiene la forma esperada (se falla cerrado). Si la hora del dato caducó,
 * el parte vuelve «sin_actualizar» y sin estaciones: un índice viejo no se
 * presenta como actual.
 */
export function normalizaIcaCsv(text, now = Date.now()) {
  const rows = parseCsvAire(text)
  if (!rows || rows.length < 2) return null
  const cabecera = rows[0].map(cell => String(cell ?? '').trim().toLowerCase())
  if (cabecera.length !== CABECERA.length || CABECERA.some((nombre, i) => cabecera[i] !== nombre)) return null
  const porCodigo = new Map()
  let invalidas = 0
  for (const row of rows.slice(1)) {
    const resultado = estacionDesdeFila(row, now)
    if (resultado.invalida) { invalidas++; continue }
    if (resultado.inactiva) continue
    const previa = porCodigo.get(resultado.codigo)
    // Duplicadas: manda la fila con índice; entre dos con índice, la más
    // reciente. Una fila vacía nunca tapa un índice publicado.
    if (!previa || (resultado.item && !previa.item) || (resultado.item && previa.item && resultado.instante >= previa.instante)) {
      porCodigo.set(resultado.codigo, resultado)
    }
  }
  const conIndice = [...porCodigo.values()].filter(r => r.item)
  const sinDatos = [...porCodigo.values()].filter(r => r.sinDatos).length
  if (conIndice.length < 50 || invalidas > rows.length / 2) return null
  const fechaDatosMs = Math.max(...conIndice.map(r => r.instante))
  const caducaMs = fechaDatosMs + AIRE_MAX_EDAD_MS
  const actual = now < caducaMs
  const items = actual
    ? conIndice.map(r => r.item).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    : []
  return {
    fechaDatos: new Date(fechaDatosMs).toISOString(),
    caduca: new Date(caducaMs).toISOString(),
    estado: actual ? 'actual' : 'sin_actualizar',
    total: items.length,
    sinDatos,
    parciales: items.filter(item => item.parcial).length,
    items,
  }
}

/** Valida el parte de /api/calidad-aire en el cliente y lo convierte en
 * fichas del mapa único, o null si no tiene la forma esperada. */
export function validaParteAire(data) {
  if (!data || typeof data !== 'object' || data.schema !== 1 || !Array.isArray(data.items)) return null
  if (!['actual', 'sin_actualizar'].includes(data.estado)) return null
  if (!Number.isFinite(Date.parse(data.fechaDatos)) || !Number.isFinite(Date.parse(data.caduca))) return null
  if (data.estado === 'sin_actualizar' && data.items.length) return null
  const items = []
  for (const item of data.items) {
    if (!item || typeof item !== 'object') return null
    const { id, nombre, lat, lon, indice, etiqueta, parcial, debidoA, fecha } = item
    if (typeof id !== 'string' || !/^aire-\d{6,9}$/.test(id)) return null
    if (typeof nombre !== 'string' || !nombre || nombre.length > 90) return null
    if (typeof lat !== 'number' || typeof lon !== 'number' || lat < 26 || lat > 44.5 || lon < -19 || lon > 5.5) return null
    if (!Number.isInteger(indice) || indice < 1 || indice > 6 || etiqueta !== AIRE_ETIQUETAS[indice]) return null
    if (typeof parcial !== 'boolean' || !Array.isArray(debidoA) || debidoA.some(c => !(c in AIRE_CONTAMINANTES))) return null
    if (!Number.isFinite(Date.parse(fecha))) return null
    items.push({
      ...item,
      proveedor: 'calidad-aire-oficial',
      categorias: [AIRE_CATEGORIA],
      guardable: false,
    })
  }
  if (data.estado === 'actual' && !items.length) return null
  return {
    items,
    total: items.length,
    sinDatos: Number.isInteger(data.sinDatos) && data.sinDatos >= 0 ? data.sinDatos : 0,
    parciales: items.filter(item => item.parcial).length,
    fechaDatos: data.fechaDatos,
    caduca: data.caduca,
    estado: data.estado,
  }
}

/** Estación con índice más cercana a un punto (línea recta), o null. */
export function estacionAireCercana(items, lat, lon) {
  if (!Array.isArray(items) || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  let mejor = null
  for (const item of items) {
    if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) continue
    const dLat = (item.lat - lat) * Math.PI / 180
    const dLon = (item.lon - lon) * Math.PI / 180
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * Math.PI / 180) * Math.cos(item.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2
    const distanciaKm = 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)))
    if (!mejor || distanciaKm < mejor.distanciaKm) mejor = { item, distanciaKm }
  }
  return mejor
}
