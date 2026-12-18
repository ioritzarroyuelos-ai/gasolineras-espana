import { webServicio, servicioTileBbox } from './servicios.mjs'

const GENCAT = 'https://analisi.transparenciacatalunya.cat'
const MADRID = 'https://datos.madrid.es/dataset/217921-0-salas-estudio'
// Ministerio de Sanidad: catálogos 2026 de Atención Primaria y de Atención
// Urgente Extrahospitalaria (actualizados a 31-12-2025). La descarga completa
// en CSV se enlaza desde el buscador oficial de centros; no trae coordenadas.
export const SALUD_CATALOGO_FECHA = '2025-12-31T00:00:00.000Z'
export const SALUD_PRIMARIA_CSV = 'https://dana.sanidad.gob.es/estadEstudios/centros.do?localidad=&zonaBasica=&municipio=&botonCentros=1&6578706f7274=1&areaSalud=&provincia=%25&comunidad=%25&accion=Consultar&d-4015022-e=1'
export const SALUD_URGENCIAS_CSV = 'https://dana.sanidad.gob.es/estadEstudios/centros.do?metodo=dispositivosCSV'
export const SERVICIOS_PUBLICOS_FUENTES = Object.freeze([
  Object.freeze({ id: 'refugios-cataluna', nombre: 'Refugios climáticos de Cataluña', categoria: 'refugios-climaticos',
    fuenteUrl: GENCAT + '/Seguretat/Refugis-clim-tics-dels-municipis-de-Catalunya/9gu7-iwci', datosUrl: GENCAT + '/resource/9gu7-iwci.json',
    metaUrl: GENCAT + '/api/views/9gu7-iwci.json', licenciaUrl: 'https://web.gencat.cat/ca/generalitat/dades-indicadors/dades-obertes/llicencies',
    atribucion: "Generalitat de Catalunya. Departament d'Interior i Seguretat Pública.", min: 1000, max: 20000, maxBytes: 8 * 1024 * 1024 }),
  Object.freeze({ id: 'salas-estudio-madrid', nombre: 'Salas de estudio y lectura de Madrid', categoria: 'salas-estudio',
    fuenteUrl: MADRID, datosUrl: MADRID + '/resource/217921-0-salas-estudio-json/download/217921-0-salas-estudio.json',
    metaUrl: MADRID + '/resource/217921-5-salas-estudio/download/estructura_ds_conjuntodatos.pdf',
    licenciaUrl: 'https://creativecommons.org/licenses/by/4.0/', atribucion: 'Ayuntamiento de Madrid. Datos abiertos, CC BY 4.0.', min: 30, max: 1000, maxBytes: 2 * 1024 * 1024 }),
  Object.freeze({ id: 'salud-oficial', nombre: 'Centros de salud y urgencias', categoria: 'centros-salud',
    fuenteUrl: 'https://www.sanidad.gob.es/estadEstudios/estadisticas/sisInfSanSNS/ofertaRecursos/centrosSalud/home.htm', datosUrl: SALUD_PRIMARIA_CSV,
    metaUrl: 'https://dana.sanidad.gob.es/estadEstudios/centrosCA.do',
    licenciaUrl: 'https://www.sanidad.gob.es/estadEstudios/estadisticas/bancoDatos.htm',
    atribucion: 'Ministerio de Sanidad. Catálogo de Centros de Atención Primaria del SNS y Catálogo de Centros de Atención Urgente Extrahospitalaria, año 2026 (actualizados a 31 de diciembre de 2025), como fuente primaria del dato.',
    min: 10000, max: 25000, maxBytes: 16 * 1024 * 1024 }),
  // MITECO: capa oficial del Boletín Hidrológico Semanal (dashboard público
  // del Ministerio). Reserva y capacidad por embalse peninsular >5 hm3,
  // dato semanal provisional con la fecha del parte; nunca en directo.
  Object.freeze({ id: 'embalses', nombre: 'Embalses', categoria: 'embalses',
    fuenteUrl: 'https://www.miteco.gob.es/es/agua/temas/evaluacion-de-los-recursos-hidricos/boletin-hidrologico.html',
    datosUrl: 'https://services-eu1.arcgis.com/RvnYk1PBUJ9rrAuT/arcgis/rest/services/Embalses_Mapa/FeatureServer/0/query',
    metaUrl: 'https://services-eu1.arcgis.com/RvnYk1PBUJ9rrAuT/arcgis/rest/services/Embalses_Mapa/FeatureServer/0?f=json',
    licenciaUrl: 'https://www.miteco.gob.es/es/cartografia-y-sig/ide/descargas.html',
    atribucion: 'Fuente: «© Ministerio para la Transición Ecológica y el Reto Demográfico». Boletín Hidrológico Semanal: embalses peninsulares de más de 5 hm³, datos provisionales sujetos a revisión.',
    min: 300, max: 600, maxBytes: 4 * 1024 * 1024 }),
  // MITECO/NÁYADE: censo anual de zonas de aguas de baño declaradas por las
  // autoridades competentes. Inventario con punto; no hay fuente nacional
  // en vivo de bandera de hoy, medusas ni cierres, y no se inventa.
  Object.freeze({ id: 'playas-oficial', nombre: 'Playas y zonas de baño', categoria: 'playas',
    fuenteUrl: 'https://www.miteco.gob.es/es/cartografia-y-sig/ide/descargas/agua/censo-aguas-bano.html',
    datosUrl: 'https://services-eu1.arcgis.com/RvnYk1PBUJ9rrAuT/arcgis/rest/services/UP_CENSO_AGUAS_BA%C3%91O_2022/FeatureServer/0/query',
    metaUrl: 'https://services-eu1.arcgis.com/RvnYk1PBUJ9rrAuT/arcgis/rest/services/UP_CENSO_AGUAS_BA%C3%91O_2022/FeatureServer/0?f=json',
    licenciaUrl: 'https://www.miteco.gob.es/es/cartografia-y-sig/ide/descargas/agua/censo-aguas-bano.html',
    atribucion: 'Fuente: «© Ministerio para la Transición Ecológica y el Reto Demográfico». Censo de Zonas de Aguas de Baño declarado vía NÁYADE (Ministerio de Sanidad).',
    min: 1500, max: 4000, maxBytes: 8 * 1024 * 1024 }),
])
export const SERVICIOS_PUBLICOS_MAX_SNAPSHOT_BYTES = 12 * 1024 * 1024
export const SERVICIOS_PUBLICOS_MAX_MANIFEST_BYTES = 512 * 1024
export const SERVICIOS_PUBLICOS_MAX_SHARD_BYTES = 128 * 1024
export const SERVICIOS_PUBLICOS_MAX_BUSQUEDA_BYTES = 2 * 1024 * 1024
export const SERVICIOS_PUBLICOS_LISTA_FILAS = 50
export const SERVICIOS_PUBLICOS_MAPA_FILAS = 200
export const SERVICIOS_PUBLICOS_IDENTIDADES_FILAS = 100
export const SERVICIOS_PUBLICOS_MAX_IDENTIDADES_BYTES = 16 * 1024
const source = id => SERVICIOS_PUBLICOS_FUENTES.find(f => f.id === id)
const fail = () => { throw Error('Servicios públicos: datos incompletos, incoherentes o fuera de los límites admitidos.') }
const object = x => !!x && typeof x === 'object' && !Array.isArray(x)
const text = (x, max = 600) => {
  if (x === undefined || x === null || x === '') return null
  if (typeof x !== 'string') fail()
  const v = x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (v.length > max) fail() // Nunca cortar una excepción al final de un horario.
  return v || null
}
const strictIso = x => typeof x === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString() === x
const yesNo = x => typeof x === 'string' && /^s[ií]$/i.test(x.trim()) ? true : typeof x === 'string' && /^no$/i.test(x.trim()) ? false : null
const number = x => typeof x === 'number' ? x : typeof x === 'string' && /^-?\d+(?:\.\d+)?$/.test(x.trim()) ? Number(x) : NaN
export function coordenadasPublicas(id, lat, lon) {
  if (![lat, lon].every(Number.isFinite)) return false
  return id === 'refugios-cataluna' ? lat >= 40.4 && lat <= 43 && lon >= 0 && lon <= 3.5
    : id === 'salas-estudio-madrid' ? lat >= 40.3 && lat <= 40.7 && lon >= -3.9 && lon <= -3.5
    // Península, Baleares, Ceuta y Melilla, o Canarias: la caja no prueba el
    // país; la geocodificación exige además municipio o código postal afines.
    : ['salud-oficial', 'embalses', 'playas-oficial'].includes(id) ? (lat >= 35 && lat <= 44.5 && lon >= -10 && lon <= 4.5) || (lat >= 27 && lat <= 30 && lon >= -19 && lon <= -13) : false
}
function coords(id, latitude, longitude) {
  const lat = number(latitude), lon = number(longitude)
  // Ni corregir decimales, ni invertir ejes, ni usar el centro municipal.
  return coordenadasPublicas(id, lat, lon) ? { lat, lon } : { lat: null, lon: null }
}
function localDate(value, now) {
  if (!value) return null
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?$/.test(value)) fail()
  const checked = value.includes('.') ? value + 'Z' : value + '.000Z'
  if (!strictIso(checked) || value.slice(0, 10) > new Date(now).toISOString().slice(0, 10)) fail()
  // Socrata calendar_date carece de zona horaria: conservar el texto original.
  return value
}
function common(f, id, nombre, municipio) {
  if (!nombre || !municipio) fail()
  return { id, nombre, categoria: f.categoria, lat: null, lon: null, direccion: null, municipio, cp: null, web: null,
    horarioTexto: null, fechaFicha: null, accesibilidad: 'desconocido', accesibilidadTexto: null,
    tipo: null, aguaPotable: null, lavabos: null, climatizacion: null, descanso: null,
    telefono: null, codigo: null, provincia: null, precisionUbicacion: null }
}
async function sha(value) {
  const result = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(result), n => n.toString(16).padStart(2, '0')).join('')
}
export async function normalizaRefugios(rows, fechaDatos, now = Date.now()) {
  const f = source('refugios-cataluna')
  if (!Array.isArray(rows) || rows.length > f.max) fail()
  const items = await Promise.all(rows.map(async r => {
    // La fuente contiene códigos de longitud variable y un identificador AMB
    // no numérico. Se conserva su identidad literal, sin inventar un código INE.
    if (!object(r) || typeof r.indicador_refugi !== 'string' || !/^[^|\u0000-\u001f]{1,80}\|[^|\u0000-\u001f]{1,500}$/.test(r.indicador_refugi) || r.indicador_refugi.split('|')[0] !== r.codi_municipi) fail()
    const municipio = text(r.municipi)
    // Un parque limítrofe aparece con el mismo indicador en dos municipios.
    // Ambas fichas municipales se conservan, sin escoger una como verdadera.
    const item = common(f, 'refugio-cat-' + await sha(r.indicador_refugi + '\n' + municipio), text(r.nom), municipio)
    const accessible = yesNo(r.accessibilitat)
    return { ...item, ...coords(f.id, r.latitud, r.longitud), direccion: text(r.adreca), web: webServicio(r.informacio_web) || null,
      fechaFicha: localDate(r.ultima_actualitzacio, now), accesibilidad: accessible === true ? 'si' : accessible === false ? 'no' : 'desconocido',
      accesibilidadTexto: text(r.accessibilitat), tipo: text(r.tipologia), aguaPotable: yesNo(r.aigua), lavabos: yesNo(r.lavabo),
      climatizacion: yesNo(r.climatitzacio), descanso: yesNo(r.area_descans) }
  }))
  return snapshot(f, items, fechaDatos, now, ['Este catálogo identifica equipamientos; no confirma que estén activados como refugio ni abiertos ahora. Consulta el calendario y las condiciones del municipio.',
    'La fecha de cada ficha se conserva tal como la publica la fuente, sin zona horaria indicada.',
    'Un equipamiento compartido por varios municipios puede tener una ficha por municipio en el catálogo.'])
}
const accessibilityLabels = ['No accesible', 'Accesible', 'Parcialmente accesible para personas con movilidad reducida', 'Sin información de accesibilidad', 'Lengua de signos', 'Señalización podotáctil', 'Bucle de inducción magnético']
function accesibilidadMadrid(value) {
  const raw = text(value), codes = raw?.split(',').map(x => x.trim()) || []
  if (!codes.length || codes.some(x => !/^[0-6]$/.test(x)) || new Set(codes).size !== codes.length) return { accesibilidad: 'desconocido', accesibilidadTexto: raw }
  const primary = codes.filter(x => Number(x) <= 3)
  return { accesibilidad: primary.length === 1 ? ({ 0: 'no', 1: 'si', 2: 'limitado', 3: 'desconocido' })[primary[0]] : 'desconocido',
    accesibilidadTexto: codes.map(x => accessibilityLabels[Number(x)]).join('; ') }
}
export function normalizaSalasMadrid(data, fechaDatos, now = Date.now()) {
  const f = source('salas-estudio-madrid'), rows = data?.['@graph']
  if (!Array.isArray(rows) || rows.length > f.max) fail()
  const items = rows.map(r => {
    if (!object(r) || !/^[1-9]\d{0,15}$/.test(r.id) || !object(r.address)) fail()
    const item = common(f, 'estudio-madrid-' + r.id, text(r.title), text(r.address.locality))
    const url = webServicio(r.relation), web = url && /(?:^|\.)madrid\.es$/i.test(new URL(url).hostname) ? url : null
    const cp = text(r.address['postal-code'])
    if (cp && !/^28\d{3}$/.test(cp)) fail()
    return { ...item, ...coords(f.id, r.location?.latitude, r.location?.longitude), direccion: text(r.address['street-address']), cp, web,
      horarioTexto: text(r.organization?.schedule, 10000), ...accesibilidadMadrid(r.organization?.accesibility) }
  })
  return snapshot(f, items, fechaDatos, now, ['Catálogo municipal de salas de estudio y lectura. No informa de plazas libres ni confirma apertura en este momento.',
    'Los horarios se muestran como texto de la fuente, incluidas sus excepciones. La fecha del archivo no es una comprobación individual de cada sala.'])
}
// --- Centros de salud y urgencias (Ministerio de Sanidad) ---
// Los CSV oficiales no traen coordenadas. Aquí solo se normaliza el
// directorio; el robot geocodifica direcciones en importación con caché y
// precisión etiquetada, y lo que no se ubica con fiabilidad queda sin pin.
const foldHeader = value => String(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const SALUD_COLUMNAS = {
  nombre: ['nombre', 'siap centros nombre', 'nombre centro', 'centro'],
  tipo: ['tipocentro', 'tipo centro', 'tipo de centro', 'tipo'],
  direccion: ['direccion', 'domicilio'],
  cp: ['cp', 'codigo postal', 'cod postal'],
  telefono: ['telefono', 'telefonos', 'telefono contacto', 'telf'],
  localidad: ['localidad'],
  municipio: ['municipio'],
  provincia: ['provincia', 'siap provincias nombre'],
  comunidad: ['comunidad autonoma', 'comunidad', 'siap ccaa nombre'],
  codigo: ['codigo ccn', 'ccn', 'codigo regcess', 'regcess', 'codigo ccn regcess'],
  idcentro: ['idcentro', 'id centro', 'id'],
  horario: ['horario'],
}
function parseCsvSalud(raw) {
  if (typeof raw !== 'string' || raw.length < 10) fail()
  const text0 = raw.replace(/^\uFEFF/, '')
  const firstLine = text0.slice(0, text0.indexOf('\n') > 0 ? text0.indexOf('\n') : text0.length)
  const delimiter = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ','
  const rows = []
  let row = [], field = '', quoted = false
  for (let i = 0; i < text0.length; i++) {
    const c = text0[i]
    if (quoted) {
      if (c === '"') { if (text0[i + 1] === '"') { field += '"'; i++ } else quoted = false }
      else field += c
    } else if (c === '"') quoted = true
    else if (c === delimiter) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text0[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(v => v.trim())) rows.push(row)
      row = []
    } else field += c
  }
  if (quoted) fail()
  row.push(field)
  if (row.some(v => v.trim())) rows.push(row)
  if (rows.length < 2) fail()
  const headers = rows[0].map(foldHeader), index = {}
  for (const [fieldName, aliases] of Object.entries(SALUD_COLUMNAS)) {
    const at = headers.findIndex(h => aliases.includes(h))
    if (at >= 0) index[fieldName] = at
  }
  // Cabecera distinta de la documentada: no se adivinan columnas.
  if (index.nombre === undefined || (index.municipio === undefined && index.localidad === undefined)) fail()
  return rows.slice(1).map(values => {
    const out = {}
    for (const [fieldName, at] of Object.entries(index)) out[fieldName] = values[at] ?? ''
    return out
  })
}
const cleanSalud = (value, max = 300) => {
  if (typeof value !== 'string') return null
  const v = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return v && v.length <= max ? v : null
}
function telefonoSalud(value) {
  const digits = String(value || '').replace(/[^\d+]/g, '')
  return /^\+34\d{9}$/.test(digits) || /^\d{9}$/.test(digits) ? digits : null
}
function cpSalud(value) {
  const v = String(value || '').trim()
  return /^\d{5}$/.test(v) ? v : /^\d{4}$/.test(v) ? '0' + v : null
}
export async function normalizaSalud({ primariaCsv, urgenciasCsv } = {}, fechaDatos = SALUD_CATALOGO_FECHA, now = Date.now()) {
  const f = source('salud-oficial')
  const primaria = parseCsvSalud(primariaCsv), urgencias = parseCsvSalud(urgenciasCsv)
  if (primaria.length < 8000 || primaria.length > 20000 || urgencias.length < 1000 || urgencias.length > 5000) fail()
  const items = []
  let omitidas = 0
  for (const r of primaria) {
    const nombre = cleanSalud(r.nombre), municipio = cleanSalud(r.municipio) || cleanSalud(r.localidad)
    if (!nombre || !municipio) { omitidas++; continue }
    const codigo = cleanSalud(r.codigo, 20), idcentro = cleanSalud(r.idcentro, 20)
    const base = codigo && /^[a-zA-Z0-9-]+$/.test(codigo) ? 'salud-ap-' + codigo.toLowerCase()
      : idcentro && /^[a-zA-Z0-9-]+$/.test(idcentro) ? 'salud-ap-' + idcentro.toLowerCase()
      : 'salud-ap-' + (await sha(nombre + '\n' + (r.direccion || '') + '\n' + municipio)).slice(0, 24)
    items.push({ ...common(f, base, nombre, municipio), tipo: cleanSalud(r.tipo, 120),
      direccion: cleanSalud(r.direccion), cp: cpSalud(r.cp), telefono: telefonoSalud(r.telefono),
      codigo, provincia: cleanSalud(r.provincia, 80), horarioTexto: cleanSalud(r.horario, 2000) })
  }
  for (const r of urgencias) {
    // En este CSV «Nombre» es el dispositivo (PAC, SUAP…) y «Dirección» el
    // centro donde se ubica, no una calle; no hay municipio ni horario.
    const tipo = cleanSalud(r.nombre, 160), ubicacion = cleanSalud(r.direccion), municipio = cleanSalud(r.municipio) || cleanSalud(r.localidad)
    if (!tipo || !municipio) { omitidas++; continue }
    const idcentro = cleanSalud(r.idcentro, 20)
    const base = idcentro && /^[a-zA-Z0-9-]+$/.test(idcentro) ? 'salud-urg-' + idcentro.toLowerCase()
      : 'salud-urg-' + (await sha(tipo + '\n' + (ubicacion || '') + '\n' + municipio)).slice(0, 24)
    items.push({ ...common(f, base, ubicacion || tipo, municipio), tipo,
      cp: cpSalud(r.cp), telefono: telefonoSalud(r.telefono), provincia: cleanSalud(r.provincia, 80),
      horarioTexto: cleanSalud(r.horario, 2000) })
  }
  if (omitidas > items.length * 0.02) fail()
  // Un mismo código con fichas distintas no se fusiona a ciegas: cada ficha
  // conserva identidad propia derivada de su contenido.
  const byId = new Map()
  for (const item of items) byId.set(item.id, [...(byId.get(item.id) || []), item])
  for (const group of byId.values()) {
    if (group.length < 2 || group.every(p => JSON.stringify(p) === JSON.stringify(group[0]))) continue
    for (const item of group) item.id = item.id + '-' + (await sha(item.nombre + '\n' + (item.direccion || '') + '\n' + item.municipio)).slice(0, 8)
  }
  return snapshot(f, items, fechaDatos, now, [
    'Catálogo oficial anual del Ministerio de Sanidad (año 2026, actualizado a 31 de diciembre de 2025): es un directorio, no un dato en vivo. No confirma que un centro esté abierto ahora ni su horario de hoy; en una emergencia llama al 112.',
    'El catálogo nacional no publica coordenadas. El mapa usa CartoCiudad (CC BY 4.0 SCNE) o GPS de Open Data Euskadi (Departamento de Salud) cuando se verifica la correspondencia; se indica su origen en cada ficha. Las fichas sin un punto fiable se conservan en el listado.',
    'Dirección y teléfono se muestran tal como los publica el Ministerio; parte de los centros no publica dirección postal o teléfono. El CSV de urgencias no incluye horario ni municipio: se muestra la localidad y el centro donde se ubica cada dispositivo.',
  ])
}

// --- Embalses (Boletín Hidrológico Semanal, MITECO) y playas (censo NÁYADE) ---
// Ambas capas oficiales son GeoJSON de ArcGIS. Ninguna publica municipio:
// embalses muestra su ámbito hidrográfico y playas la provincia/isla del
// código NUTS3 de su identificador INSPIRE, etiquetados como tales.
const PROVINCIA_NUTS3 = { ES111: 'A Coruña', ES112: 'Lugo', ES113: 'Ourense', ES114: 'Pontevedra', ES120: 'Asturias', ES130: 'Cantabria',
  ES211: 'Araba/Álava', ES212: 'Gipuzkoa', ES213: 'Bizkaia', ES220: 'Navarra', ES230: 'La Rioja', ES241: 'Huesca', ES242: 'Teruel', ES243: 'Zaragoza',
  ES300: 'Madrid', ES411: 'Ávila', ES412: 'Burgos', ES413: 'León', ES414: 'Palencia', ES415: 'Salamanca', ES416: 'Segovia', ES417: 'Soria',
  ES418: 'Valladolid', ES419: 'Zamora', ES421: 'Albacete', ES422: 'Ciudad Real', ES423: 'Cuenca', ES424: 'Guadalajara', ES425: 'Toledo',
  ES431: 'Badajoz', ES432: 'Cáceres', ES511: 'Barcelona', ES512: 'Girona', ES513: 'Lleida', ES514: 'Tarragona', ES521: 'Alicante/Alacant',
  ES522: 'Castellón/Castelló', ES523: 'Valencia/València', ES531: 'Eivissa y Formentera', ES532: 'Mallorca', ES533: 'Menorca',
  ES611: 'Almería', ES612: 'Cádiz', ES613: 'Córdoba', ES614: 'Granada', ES615: 'Huelva', ES616: 'Jaén', ES617: 'Málaga', ES618: 'Sevilla',
  ES620: 'Murcia', ES630: 'Ceuta', ES640: 'Melilla', ES703: 'El Hierro', ES704: 'Fuerteventura', ES705: 'Gran Canaria', ES706: 'La Gomera',
  ES707: 'La Palma', ES708: 'Lanzarote', ES709: 'Tenerife' }
const TIPO_BANO = { coastalBathingWater: 'Zona de baño costera', riverBathingWater: 'Zona de baño fluvial',
  lakeBathingWater: 'Zona de baño en lago o embalse', transitionalBathingWater: 'Zona de baño de transición' }
const fmtNum = (v, dec = 0) => v.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec })
function featuresGeojson(data, f) {
  const rows = data?.features
  if (!Array.isArray(rows) || rows.length < f.min || rows.length > f.max) fail()
  return rows
}
function puntoGeojson(f, feature) {
  const c = feature?.geometry?.coordinates
  if (feature?.geometry?.type !== 'Point' || !Array.isArray(c) || c.length !== 2) return { lat: null, lon: null }
  return coords(f.id, c[1], c[0])
}
export function normalizaEmbalses(data, now = Date.now()) {
  const f = source('embalses'), rows = featuresGeojson(data, f), items = []
  let fecha = null, omitidos = 0
  for (const feature of rows) {
    const r = feature?.properties
    if (!object(r) || !Number.isSafeInteger(r.EMBALSE_ID) || r.EMBALSE_ID < 1) fail()
    const nombre = text(r.embalse_nombre, 160), ambito = text(r.ambito_nombre, 120)
    const capacidad = number(r.agua_total), reserva = number(r.agua_actual)
    if (!nombre || !ambito || !(capacidad > 0) || !(reserva >= 0) || reserva > capacidad * 1.05) fail()
    // La capa redondea la capacidad a hm³ enteros e incluye algunos embalses
    // de 5 hm3 o menos; el boletín es de más de 5, así que se omiten esos.
    if (capacidad <= 5) { omitidos++; continue }
    if (!Number.isFinite(r.fecha) || r.fecha > now || r.fecha < now - 45 * 86400000) fail()
    if (fecha === null) fecha = r.fecha
    else if (r.fecha !== fecha) fail()
    const parte = new Date(fecha).toISOString().slice(0, 10).split('-').reverse().join('/')
    const uso = text(r.Uso, 60)
    items.push({ ...common(f, 'embalse-' + r.EMBALSE_ID, nombre, 'Ámbito ' + ambito), ...puntoGeojson(f, feature),
      tipo: 'Reserva ' + fmtNum(reserva) + ' hm³ de ' + fmtNum(capacidad) + ' hm³ (' + fmtNum(reserva / capacidad * 100, 1) + ' %) · parte semanal provisional del ' + parte + (uso ? ' · uso ' + uso.toLowerCase() : ''),
      codigo: String(r.EMBALSE_ID) })
  }
  if (omitidos > rows.length * 0.1) fail()
  return snapshot(f, items, new Date(fecha).toISOString(), now, [
    'Boletín Hidrológico Semanal de MITECO: solo embalses peninsulares de más de 5 hm³. La reserva es el dato provisional de la semana del parte, sujeto a revisión; no es un dato en directo ni de hoy.',
    'La capa oficial no publica el municipio de cada embalse: la ficha muestra su ámbito hidrográfico. El punto es la localización oficial del embalse, no un acceso ni un aparcamiento.',
    'El porcentaje se calcula con la reserva y la capacidad publicadas en el mismo parte.',
  ])
}
export function normalizaPlayas(data, now = Date.now()) {
  const f = source('playas-oficial'), rows = featuresGeojson(data, f), items = []
  let anyo = null
  for (const feature of rows) {
    const r = feature?.properties
    if (!object(r) || typeof r.localId !== 'string' || !/^ES\d{3}[A-Z]\d{1,10}[A-Z]?$/.test(r.localId) || !Number.isSafeInteger(r.cYear)) fail()
    const provincia = PROVINCIA_NUTS3[r.localId.slice(0, 5)]
    const bruto = text(r.nameTxtInt, 200)
    if (!provincia || !bruto || !TIPO_BANO[r.spZoneType]) fail()
    if (anyo === null) anyo = r.cYear
    else if (r.cYear !== anyo) fail()
    // El censo publica el nombre en mayúsculas; se presenta en caja normal
    // sin añadir acentos ni corregir el nombre oficial.
    const nombre = bruto.toLowerCase().split(' ').map((w, i) => /^pm\d+$/.test(w) ? w.toUpperCase()
      : i > 0 && ['de', 'la', 'el', 'los', 'las', 'y', 'en', 'a', 'del'].includes(w) ? w
      : w.replace(/(^|[-/])([a-záéíóúñü])/g, (_, s, c) => s + c.toUpperCase())).join(' ')
    const web = webServicio(r.link)
    items.push({ ...common(f, 'playa-' + r.localId.toLowerCase(), nombre, provincia), ...puntoGeojson(f, feature),
      tipo: TIPO_BANO[r.spZoneType] + ' · censo ' + anyo, provincia, codigo: r.localId,
      web: web && new URL(web).hostname === 'nayadeciudadano.sanidad.gob.es' ? web : null })
  }
  if (!anyo || anyo < 2020 || anyo > new Date(now).getUTCFullYear()) fail()
  return snapshot(f, items, anyo + '-01-01T00:00:00.000Z', now, [
    'Censo anual de zonas de aguas de baño ' + anyo + ' declarado vía NÁYADE: es un inventario oficial, no el estado de hoy. No existe una fuente oficial nacional en vivo de bandera del día, medusas ni cierres temporales, así que no se muestra ninguna.',
    'La capa oficial no publica el municipio: la ficha muestra la provincia o isla del código territorial de cada zona. El punto es la localización censada, no un acceso ni un aparcamiento.',
    'Calidad del agua y Bandera Azul no se incluyen: solo se mostrarían cruzadas con su año visible.',
  ])
}
function snapshot(f, items, fechaDatos, now, avisos) {
  const unique = new Map()
  for (const item of items) {
    if (unique.has(item.id) && JSON.stringify(unique.get(item.id)) !== JSON.stringify(item)) fail()
    unique.set(item.id, item)
  }
  const sorted = Array.from(unique.values()).sort((a, b) => a.id.localeCompare(b.id)), conCoordenadas = sorted.filter(p => p.lat !== null).length
  if (sorted.length < items.length) avisos.push('Se han unido registros repetidos idénticos de la fuente.')
  if (conCoordenadas < sorted.length) avisos.push('Las fichas sin coordenadas geográficas comprobables se conservan en el listado, sin colocarlas en el mapa.')
  const data = { schema: 1, id: f.id, nombre: f.nombre, consultado: new Date(now).toISOString(), fechaDatos,
    fuenteUrl: f.fuenteUrl, datosUrl: f.datosUrl, licenciaUrl: f.licenciaUrl, atribucion: f.atribucion,
    total: sorted.length, conCoordenadas, sinCoordenadas: sorted.length - conCoordenadas, avisos, items: sorted }
  validaFuentePublica(data, now)
  return data
}
const ITEM_FIELDS = new Set(['id', 'nombre', 'categoria', 'lat', 'lon', 'direccion', 'municipio', 'cp', 'web', 'horarioTexto', 'fechaFicha', 'accesibilidad', 'accesibilidadTexto', 'tipo', 'aguaPotable', 'lavabos', 'climatizacion', 'descanso', 'telefono', 'codigo', 'provincia', 'precisionUbicacion'])
// Campos añadidos después: las copias anteriores no los traen y se leen como
// null; las nuevas siempre los escriben.
const ITEM_FIELDS_NUEVOS = new Set(['telefono', 'codigo', 'provincia', 'precisionUbicacion'])
export function identidadPublicaValida(id, fuenteId) {
  return typeof id === 'string' && (fuenteId === 'refugios-cataluna' ? /^refugio-cat-[a-f0-9]{64}$/.test(id)
    : fuenteId === 'salas-estudio-madrid' ? /^estudio-madrid-[1-9]\d{0,15}$/.test(id)
    : fuenteId === 'salud-oficial' ? /^salud-(ap|urg)-[a-z0-9-]{1,48}$/.test(id)
    : fuenteId === 'embalses' ? /^embalse-[1-9]\d{0,9}$/.test(id)
    : fuenteId === 'playas-oficial' && /^playa-es\d{3}[a-z]\d{1,10}[a-z]?$/.test(id))
}
export function validaServicioPublico(p, fuenteId, now = Date.now()) {
  const f = source(fuenteId)
  if (!f || !Number.isFinite(now) || !object(p) || Object.keys(p).some(k => !ITEM_FIELDS.has(k))
    || [...ITEM_FIELDS].some(k => !ITEM_FIELDS_NUEVOS.has(k) && !(k in p)) || typeof p.id !== 'string' || p.categoria !== f.categoria) fail()
  if (!identidadPublicaValida(p.id, f.id)) fail()
  for (const key of ['nombre', 'municipio']) if (typeof p[key] !== 'string' || !p[key] || text(p[key]) !== p[key]) fail()
  for (const key of ['direccion', 'cp', 'horarioTexto', 'accesibilidadTexto', 'tipo']) if (p[key] !== null && (typeof p[key] !== 'string' || !p[key] || text(p[key], key === 'horarioTexto' ? 10000 : 600) !== p[key])) fail()
  for (const key of ['telefono', 'codigo', 'provincia']) if (p[key] !== undefined && p[key] !== null && (typeof p[key] !== 'string' || !p[key] || text(p[key], 120) !== p[key])) fail()
  if (p.telefono != null && !/^\+?\d{6,15}$/.test(p.telefono)) fail()
  if (p.precisionUbicacion !== undefined && ![null, 'portal', 'calle', 'oficial-euskadi', 'sin-ubicar'].includes(p.precisionUbicacion)) fail()
  if ((p.precisionUbicacion === 'portal' || p.precisionUbicacion === 'calle' || p.precisionUbicacion === 'oficial-euskadi') && p.lat === null) fail()
  if (p.precisionUbicacion === 'sin-ubicar' && p.lat !== null) fail()
  if (p.cp !== null && !/^\d{5}$/.test(p.cp) || p.web !== null && webServicio(p.web) !== p.web || !['si', 'no', 'limitado', 'desconocido'].includes(p.accesibilidad)) fail()
  if (p.fechaFicha !== null && (f.id !== 'refugios-cataluna' || localDate(p.fechaFicha, now) !== p.fechaFicha)) fail()
  for (const key of ['aguaPotable', 'lavabos', 'climatizacion', 'descanso']) if (p[key] !== null && typeof p[key] !== 'boolean') fail()
  if (!(p.lat === null && p.lon === null) && !coordenadasPublicas(f.id, p.lat, p.lon)) fail()
  return p
}
function validaCabecera(data, now) {
  const f = source(data?.id)
  if (!f || !object(data) || data.schema !== 1 || !Number.isFinite(now)) fail()
  for (const key of ['nombre', 'fuenteUrl', 'datosUrl', 'licenciaUrl', 'atribucion']) if (data[key] !== f[key]) fail()
  if (!strictIso(data.consultado) || !strictIso(data.fechaDatos) || Date.parse(data.consultado) > now + 300000 || Date.parse(data.fechaDatos) > Date.parse(data.consultado) || Date.parse(data.fechaDatos) > now || Date.parse(data.fechaDatos) < Date.UTC(2000, 0)) fail()
  if (!Number.isSafeInteger(data.total) || data.total < f.min || data.total > f.max || !Number.isInteger(data.conCoordenadas) || data.conCoordenadas < 0 || data.conCoordenadas > data.total || data.sinCoordenadas !== data.total - data.conCoordenadas) fail()
  if (data.versionGeocodificador !== undefined && (data.id !== 'salud-oficial' || !Number.isSafeInteger(data.versionGeocodificador) || data.versionGeocodificador < 1)) fail()
  if (!Array.isArray(data.avisos) || data.avisos.length > 10 || data.avisos.some(x => typeof x !== 'string' || !x || x.length > 1000)) fail()
  return f
}
export function validaFuentePublica(data, now = Date.now()) {
  const f = validaCabecera(data, now)
  if (!Array.isArray(data.items) || data.items.length !== data.total) fail()
  const ids = new Set()
  let located = 0
  for (const p of data.items) {
    validaServicioPublico(p, f.id, now)
    if (ids.has(p.id)) fail()
    ids.add(p.id)
    if (p.lat === null && p.lon === null) continue
    located++
  }
  if (located !== data.conCoordenadas || new TextEncoder().encode(JSON.stringify(data)).length > SERVICIOS_PUBLICOS_MAX_SNAPSHOT_BYTES) fail()
  return data
}
function descriptor(d, archivo, maxRows, maxBytes) {
  if (!object(d) || d.archivo !== archivo || !Number.isInteger(d.total) || d.total < 1 || d.total > maxRows || !Number.isInteger(d.bytes) || d.bytes < 2 || d.bytes > maxBytes || typeof d.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(d.sha256)) fail()
}
export function validaManifestPublicos(data, now = Date.now()) {
  validaCabecera(data, now)
  if ('items' in data || typeof data.version !== 'string' || !/^[a-f0-9]{64}$/.test(data.version) || !Array.isArray(data.listas) || !data.listas.length || data.listas.length > data.total || !object(data.mapa) || Object.keys(data.mapa).length > 1500) fail()
  let listTotal = 0, mapTotal = 0
  data.listas.forEach((d, i) => { descriptor(d, `listas/${i}.json`, SERVICIOS_PUBLICOS_LISTA_FILAS, SERVICIOS_PUBLICOS_MAX_SHARD_BYTES); listTotal += d.total })
  for (const [zona, pages] of Object.entries(data.mapa)) {
    if (!/^\d{1,3}-\d{1,4}$/.test(zona) || !Array.isArray(pages) || !pages.length || pages.length > data.conCoordenadas) fail()
    servicioTileBbox(zona)
    pages.forEach((d, i) => { descriptor(d, `mapa/${zona}-${i}.json`, SERVICIOS_PUBLICOS_MAPA_FILAS, SERVICIOS_PUBLICOS_MAX_SHARD_BYTES); mapTotal += d.total })
  }
  descriptor(data.busqueda, 'busqueda.json', data.total, SERVICIOS_PUBLICOS_MAX_BUSQUEDA_BYTES)
  if (listTotal !== data.total || mapTotal !== data.conCoordenadas || data.busqueda.total !== data.total) fail()
  // Opcional para leer snapshots anteriores. Las nuevas referencias son sólo
  // posiciones dentro de páginas ya comprobadas, nunca URLs ni coordenadas.
  if (data.identidades !== undefined) {
    if (!Array.isArray(data.identidades) || data.identidades.length !== Math.ceil(data.total / SERVICIOS_PUBLICOS_IDENTIDADES_FILAS)) fail()
    let total = 0, previous = ''
    data.identidades.forEach((d, i) => {
      descriptor(d, `identidades/${i}.json`, SERVICIOS_PUBLICOS_IDENTIDADES_FILAS, SERVICIOS_PUBLICOS_MAX_IDENTIDADES_BYTES)
      if (!identidadPublicaValida(d.desde, data.id) || !identidadPublicaValida(d.hasta, data.id) || d.desde > d.hasta || previous && previous >= d.desde
        || d.total !== Math.min(SERVICIOS_PUBLICOS_IDENTIDADES_FILAS, data.total - total)) fail()
      previous = d.hasta; total += d.total
    })
    if (total !== data.total) fail()
  }
  return data
}
export function validaIdentidadesPublicas(rows, manifest, descriptor) {
  if (!Array.isArray(rows) || rows.length !== descriptor.total || !rows.length) fail()
  let previous = ''; const positions = new Set()
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 3 || !identidadPublicaValida(row[0], manifest.id) || previous && previous >= row[0]
      || !Number.isInteger(row[1]) || row[1] < 0 || row[1] >= manifest.listas.length || !Number.isInteger(row[2]) || row[2] < 0 || row[2] >= manifest.listas[row[1]].total) fail()
    const position = row[1] + ':' + row[2]
    if (positions.has(position)) fail()
    positions.add(position); previous = row[0]
  }
  if (rows[0][0] !== descriptor.desde || rows.at(-1)[0] !== descriptor.hasta) fail()
  return rows
}
export function validaBusquedaPublicos(data, manifest) {
  if (!Array.isArray(data) || data.length !== manifest.total) fail()
  for (const row of data) {
    if (typeof row !== 'string' || !row || row.length > 1201) fail()
  }
  return data
}
export function textoFichaBusquedaPublica(ficha) {
  return normalizaBusquedaPublica([ficha.nombre, ficha.municipio, ficha.tipo].filter(Boolean).join(' '))
}
export function normalizaBusquedaPublica(value) {
  if (typeof value !== 'string') fail()
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}
export function validaIndicePublicos(data, now = Date.now()) {
  if (!object(data) || data.schema !== 1 || !strictIso(data.consultado) || Date.parse(data.consultado) > now + 300000 || !Array.isArray(data.fuentes) || data.fuentes.length !== SERVICIOS_PUBLICOS_FUENTES.length) fail()
  const ids = new Set()
  for (const row of data.fuentes) {
    const f = source(row?.id)
    if (!f || ids.has(row.id) || row.nombre !== f.nombre || !['actual', 'conservada', 'error'].includes(row.estado) || !Number.isInteger(row.total) || row.total < 0 || row.total > f.max) fail()
    ids.add(row.id)
    if (row.estado === 'error') { if (row.ultimoExito !== null || row.fechaDatos !== null || row.total !== 0 || row.bytes !== 0 || row.sha256 !== null || row.manifestBytes !== 0 || row.manifestSha256 !== null) fail() }
    else if (!strictIso(row.ultimoExito) || !strictIso(row.fechaDatos) || Date.parse(row.ultimoExito) > Date.parse(data.consultado) || Date.parse(row.fechaDatos) > Date.parse(row.ultimoExito) || Date.parse(row.fechaDatos) > now || row.total < f.min
      || !Number.isSafeInteger(row.bytes) || row.bytes <= 0 || row.bytes > SERVICIOS_PUBLICOS_MAX_SNAPSHOT_BYTES || typeof row.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(row.sha256)
      || !Number.isSafeInteger(row.manifestBytes) || row.manifestBytes <= 0 || row.manifestBytes > SERVICIOS_PUBLICOS_MAX_MANIFEST_BYTES || typeof row.manifestSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(row.manifestSha256)) fail()
    if (row.estado === 'actual' && row.error !== undefined || row.estado !== 'actual' && (typeof row.error !== 'string' || row.error.length > 300 || !row.error)) fail()
  }
  return data
}

// El JSON oficial madrileño puede contener CR/LF literales en cadenas. Sólo
// escapamos caracteres de control dentro de cadenas; no corregimos estructuras,
// valores, comentarios o comas. JSON.parse sigue rechazando lo demás.
export function leeJsonPublico(raw) {
  if (typeof raw !== 'string') fail()
  let inside = false, escaped = false, out = ''
  for (const c of raw.replace(/^\uFEFF/, '')) {
    if (inside && c.charCodeAt(0) < 32) { if (escaped) fail(); out += '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'); continue }
    out += c
    if (escaped) { escaped = false; continue }
    if (inside && c === '\\') { escaped = true; continue }
    if (c === '"') inside = !inside
  }
  return JSON.parse(out)
}
