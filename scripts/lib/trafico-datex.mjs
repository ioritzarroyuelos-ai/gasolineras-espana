// Tráfico DATEX II: lógica PURA compartida por el Worker
// (src/lib/trafico-datex.ts), el mapa único (src/client/servicios.js) y los
// tests. Sin red ni DOM. El XML completo nunca llega al navegador: el Worker
// lo descarga, lo normaliza aquí y sirve JSON.
//
// Fuentes verificadas en vivo el 2026-12-16 en el Punto de Acceso Nacional
// (nap.dgt.es):
// - DGT (red estatal, excepto Cataluña y País Vasco, que publican sus
//   propios partes): DATEX II v3.7, actualizado cada minuto.
//   https://nap.dgt.es/datex2/v3/dgt/SituationPublication/datex2_v37.xml
// - Dirección de Tráfico del Gobierno Vasco (DT-GV, CC BY, actualización
//   declarada cada 9 minutos): DATEX II v1.
//   https://nap.dgt.es/datex2/dt-gv/SituationPublication/all/content.xml
//   Parte de sus registros traen coordenadas y otros solo carretera + km
//   (AlertC/referencia): el pin del mapa solo va donde hay coordenadas
//   reales; el resto se conserva en el listado sin inventar posiciones.
// Cataluña sigue entrando por el SCT (src/lib/trafico-sct.ts).
//
// Solo se muestran incidencias activas ya iniciadas y no caducadas según la
// propia fuente. Si la hora de publicación del parte caducó, el parte vuelve
// «sin_actualizar» y sin incidencias: un parte viejo no se presenta como
// actual. Los tipos y efectos se traducen a lenguaje llano sin inventar una
// gravedad que la fuente no dé.

export const TRAFICO_CATEGORIA = 'trafico'

// La DGT publica cada minuto y la DT-GV declara 9 minutos; más allá de estos
// márgenes el parte deja de presentarse como actual.
export const TRAFICO_MAX_EDAD_MS = { dgt: 10 * 60000, 'dt-gv': 25 * 60000 }

const MAX_REGISTROS = 4000

// Tipo de incidencia en lenguaje llano, por código DATEX (causa, detalle o
// tipo de registro, lo que la fuente dé). Lo no reconocido no se inventa:
// queda como «Incidencia publicada».
const TIPOS = {
  roadMaintenance: 'Obras de mantenimiento',
  roadworks: 'Obras',
  constructionWork: 'Obras',
  maintenanceWorks: 'Obras de mantenimiento',
  constructionWorks: 'Obras',
  snowploughsInUse: 'Quitanieves trabajando',
  accident: 'Accidente',
  rearCollision: 'Accidente por alcance',
  vehicleOffRoad: 'Vehículo fuera de la calzada',
  vehicleObstruction: 'Vehículo obstaculizando la vía',
  vehicleStuck: 'Vehículo detenido en la calzada',
  brokenDownVehicle: 'Vehículo averiado',
  vehicleOnFire: 'Vehículo ardiendo',
  vehicleWithOverwideLoad: 'Vehículo con carga especial',
  vehicleCarryingHazardousMaterials: 'Vehículo con mercancías peligrosas',
  obstruction: 'Obstáculo en la calzada',
  obstructionOnTheRoad: 'Obstáculo en la calzada',
  objectOnTheRoad: 'Objeto en la calzada',
  generalObstruction: 'Obstáculo en la calzada',
  environmentalObstruction: 'Obstáculo en la calzada',
  rockfalls: 'Desprendimientos',
  flooding: 'Inundación de la calzada',
  forestFire: 'Incendio junto a la carretera',
  poorEnvironment: 'Condiciones adversas',
  fog: 'Niebla',
  visibilityReduced: 'Visibilidad reducida',
  frost: 'Heladas',
  strongWinds: 'Viento fuerte',
  badWeather: 'Mal tiempo',
  snowOnTheRoad: 'Nieve en la calzada',
  weatherRelatedRoadConditions: 'Condiciones meteorológicas adversas',
  nonWeatherRelatedRoadConditions: 'Estado de la calzada',
  roadSurfaceInPoorCondition: 'Firme en mal estado',
  slipperyRoad: 'Calzada deslizante',
  infrastructureDamageObstruction: 'Daños en la vía',
  damagedRoadSurface: 'Firme dañado',
  abnormalTraffic: 'Tráfico lento',
  slowTraffic: 'Tráfico lento',
  speedManagement: 'Limitación de velocidad',
  speedRestrictionInOperation: 'Limitación de velocidad',
  weightRestrictionInOperation: 'Limitación de peso',
  roadOrCarriagewayOrLaneManagement: 'Medida de circulación',
  activities: 'Actividad en la vía',
  motorSportRaceMeeting: 'Prueba deportiva del motor',
  bicycleRace: 'Carrera ciclista',
  athleticsMeeting: 'Prueba deportiva',
  generalInstructionOrMessageToRoadUsers: 'Aviso a conductores',
  driveCarefully: 'Aviso: circula con precaución',
  genericSituationRecord: 'Incidencia publicada',
}

// Efecto sobre la circulación, solo cuando la fuente lo declara.
const EFECTOS = {
  roadClosed: 'Carretera cortada',
  roadBlocked: 'Carretera cortada',
  carriagewayClosures: 'Calzada cortada',
  laneClosures: 'Carril o carriles cortados',
  lanesBlocked: 'Carril o carriles cortados',
  roadPartiallyObstructed: 'Calzada parcialmente obstaculizada',
  singleAlternateLineTraffic: 'Paso alterno por un solo carril',
  narrowLanes: 'Carriles estrechados',
  lanesDeviated: 'Carriles desviados',
  newRoadworksLayout: 'Trazado provisional por obras',
  intermittentShortTermClosures: 'Cortes intermitentes de corta duración',
  useOfSpecifiedLanesOrCarriagewaysAllowed: 'Uso de carriles indicados',
  doNotUseSpecifiedLanesOrCarriageways: 'Carriles no utilizables',
  keepToTheLeft: 'Mantente a la izquierda',
  congested: 'Circulación congestionada',
  impossible: 'Circulación imposible según la fuente',
  freeFlow: 'Circulación fluida según la fuente',
  longDelays: 'Retenciones largas según la fuente',
  delaysOfUncertainDuration: 'Retenciones de duración incierta según la fuente',
}

const texto = (value, max) => {
  const limpio = String(value ?? '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
  return limpio.length > max ? limpio.slice(0, max) : limpio
}

// Una sola pasada por registro: mapa nombre local -> valores de texto, sea
// cual sea el prefijo de espacio de nombres (sit:, loc:, _0:…). El parte
// DGT ronda los 6 MB y el Worker tiene un presupuesto de CPU corto: nada de
// reescanear el registro por cada campo.
function campos(registro) {
  const mapa = new Map()
  const re = /<(?:[\w.-]+:)?([A-Za-z][\w.-]*)(?:\s[^>]*)?>([^<]*)<\/(?:[\w.-]+:)?\1>/g
  for (const m of registro.matchAll(re)) {
    const valor = m[2].trim()
    if (!valor) continue
    const lista = mapa.get(m[1])
    if (lista) lista.push(valor); else mapa.set(m[1], [valor])
  }
  return mapa
}
const valores = (mapa, tag) => mapa.get(tag) || []
const primero = (mapa, tag) => valores(mapa, tag)[0] || ''

const numero = value => /^-?\d+(?:\.\d+)?$/.test(String(value ?? '').trim()) ? Number(value) : NaN
const instante = value => {
  const n = Date.parse(String(value ?? '').trim())
  return Number.isFinite(n) ? n : NaN
}

// Coordenadas reales del registro (punto o extremos del tramo; se usa el
// primer punto publicado). Fuera de la caja de España no se atribuye punto.
function coordenadas(mapa) {
  const lats = valores(mapa, 'latitude'), lons = valores(mapa, 'longitude')
  for (let i = 0; i < Math.min(lats.length, lons.length); i++) {
    const lat = numero(lats[i]), lon = numero(lons[i])
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= 26 && lat <= 44.5 && lon >= -19 && lon <= 5.5 && lat !== 0 && lon !== 0) {
      return { lat, lon }
    }
  }
  return { lat: null, lon: null }
}

function kmDgt(mapa) {
  const kms = valores(mapa, 'kilometerPoint').map(numero).filter(Number.isFinite)
  if (!kms.length) return {}
  return { kmInicio: Math.min(...kms), ...(kms.length > 1 && Math.max(...kms) !== Math.min(...kms) ? { kmFin: Math.max(...kms) } : {}) }
}

function kmDtGv(mapa) {
  // Referencia carretera+km: distancia del punto de referencia en metros.
  const kms = valores(mapa, 'referencePointDistance').map(numero).filter(Number.isFinite).map(m => m / 1000)
  if (!kms.length) return {}
  return { kmInicio: Math.min(...kms), ...(kms.length > 1 && Math.max(...kms) !== Math.min(...kms) ? { kmFin: Math.max(...kms) } : {}) }
}

// Municipio/provincia vascos: descriptores TPEG (townName) y área
// administrativa de la referencia. «Desconocida» no es una provincia.
function lugarDtGv(registro) {
  const municipio = texto((registro.match(/<[^>]*value>([^<]+)<\/[^>]*value>\s*<\/[^>]*descriptor>\s*<[^>]*tpegDescriptorType>townName</) || [])[1], 80)
  const provincia = texto((registro.match(/administrativeArea>\s*<[^>]*value>([^<]+)</) || [])[1], 80)
  return {
    ...(municipio ? { municipio: municipio.charAt(0) + municipio.slice(1).toLowerCase() } : {}),
    ...(provincia && !/^desconocida$/i.test(provincia)
      ? { provincia: provincia.charAt(0) + provincia.slice(1).toLowerCase() } : {}),
  }
}

function direccion(registro, fuente, mapa) {
  if (fuente === 'dgt') {
    if (primero(mapa, 'tpegDirectionRoad') === 'both') return 'ambos sentidos'
    const destino = texto(primero(mapa, 'roadDestination'), 80)
    return destino ? 'sentido ' + (destino === destino.toUpperCase() ? destino.charAt(0) + destino.slice(1).toLowerCase() : destino) : ''
  }
  const nombrada = texto(valores(mapa, 'directionNamed')[0], 80)
  if (!nombrada) return ''
  return /^ambos$/i.test(nombrada) ? 'ambos sentidos' : 'sentido ' + nombrada.charAt(0) + nombrada.slice(1).toLowerCase()
}

function incidencia(registro, fuente, now) {
  const apertura = registro.match(/^<[^>]*situationRecord\b[^>]*>/)
  if (!apertura) return null
  const idCrudo = (apertura[0].match(/\bid="([^"]+)"/) || [])[1] || ''
  const tipoRegistro = (apertura[0].match(/xsi:type="[^:"]*:([A-Za-z]+)"/) || [])[1] || ''
  if (!/^[\w-]{1,64}$/.test(idCrudo)) return null
  const mapa = campos(registro)
  if (primero(mapa, 'validityStatus') !== 'active') return null
  const inicio = instante(primero(mapa, 'overallStartTime'))
  const fin = instante(primero(mapa, 'overallEndTime'))
  // Caducadas fuera; las previstas que aún no han empezado tampoco se
  // presentan como incidencias de ahora.
  if (!Number.isFinite(inicio) || inicio > now) return null
  if (Number.isFinite(fin) && fin <= now) return null
  const carretera = texto(fuente === 'dgt' ? primero(mapa, 'roadName') : primero(mapa, 'roadNumber'), 40)
  const codigos = [
    primero(mapa, 'causeType'),
    ...['roadMaintenanceType', 'vehicleObstructionType', 'obstructionType', 'environmentalObstructionType',
      'poorEnvironmentType', 'accidentType', 'abnormalTrafficType', 'speedManagementType',
      'infrastructureDamageType', 'nonWeatherRelatedRoadConditionType', 'constructionWorkType',
      'weatherRelatedRoadConditionType', 'publicEventType', 'generalInstructionToRoadUsersType',
    ].map(tag => primero(mapa, tag)),
    tipoRegistro.charAt(0).toLowerCase() + tipoRegistro.slice(1),
  ]
  const tipo = codigos.map(c => TIPOS[c]).find(Boolean) || 'Incidencia publicada'
  const efecto = [
    primero(mapa, 'roadOrCarriagewayOrLaneManagementType'),
    primero(mapa, 'trafficRestrictionType'),
    primero(mapa, 'effectOnRoadLayout'),
    primero(mapa, 'impactOnTraffic'),
    primero(mapa, 'delaysType'),
  ].map(c => EFECTOS[c]).find(Boolean) || ''
  const actualizado = instante(primero(mapa, 'situationRecordVersionTime'))
  const lugar = fuente === 'dgt'
    ? {
        ...(texto(primero(mapa, 'municipality'), 80) ? { municipio: texto(primero(mapa, 'municipality'), 80) } : {}),
        ...(texto(primero(mapa, 'province'), 80) ? { provincia: texto(primero(mapa, 'province'), 80) } : {}),
      }
    : lugarDtGv(registro)
  const sentido = direccion(registro, fuente, mapa)
  return {
    id: (fuente === 'dgt' ? 'dgt-' : 'dtgv-') + idCrudo,
    nombre: carretera ? tipo + ' en la ' + carretera : tipo,
    tipo,
    ...(efecto ? { efecto } : {}),
    ...(carretera ? { carretera } : {}),
    ...(fuente === 'dgt' ? kmDgt(mapa) : kmDtGv(mapa)),
    ...lugar,
    ...(sentido ? { sentido } : {}),
    inicio: new Date(inicio).toISOString(),
    ...(Number.isFinite(fin) ? { fin: new Date(fin).toISOString() } : {}),
    ...(Number.isFinite(actualizado) ? { actualizado: new Date(actualizado).toISOString() } : {}),
    ...coordenadas(mapa),
  }
}

/**
 * XML DATEX II completo -> parte normalizado o null si el documento no tiene
 * la forma esperada (se falla cerrado). `fuente` es 'dgt' o 'dt-gv'.
 */
export function normalizaDatex(xml, fuente, now = Date.now()) {
  if (typeof xml !== 'string' || !xml || !(fuente in TRAFICO_MAX_EDAD_MS)) return null
  const cabecera = campos(xml.slice(0, 4000))
  const publicado = instante(primero(cabecera, 'publicationTime'))
  if (!Number.isFinite(publicado) || publicado > now + 15 * 60000) return null
  const registros = xml.split(/(?=<(?:[\w.-]+:)?situationRecord\b)/)
    .filter(parte => /situationRecord\b/.test(parte.slice(0, 80)))
    .map(parte => { const fin = parte.search(/<\/(?:[\w.-]+:)?situationRecord>/); return fin >= 0 ? parte.slice(0, fin) : parte })
  if (!registros.length || registros.length > MAX_REGISTROS) return null
  const porId = new Map()
  for (const registro of registros) {
    const item = incidencia(registro, fuente, now)
    if (item && !porId.has(item.id)) porId.set(item.id, item)
  }
  const caducaMs = publicado + TRAFICO_MAX_EDAD_MS[fuente]
  const actual = now < caducaMs
  const items = actual
    ? [...porId.values()].sort((a, b) =>
        (a.carretera || '').localeCompare(b.carretera || '', 'es') || (a.kmInicio ?? 0) - (b.kmInicio ?? 0))
    : []
  const conCoordenadas = items.filter(item => item.lat !== null).length
  return {
    fechaDatos: new Date(publicado).toISOString(),
    caduca: new Date(caducaMs).toISOString(),
    estado: actual ? 'actual' : 'sin_actualizar',
    total: items.length,
    conCoordenadas,
    sinCoordenadas: items.length - conCoordenadas,
    items,
  }
}

/** Valida el parte de /api/trafico/dgt o /api/trafico/pais-vasco en el
 * cliente y lo convierte en fichas del mapa único, o null si no tiene la
 * forma esperada. Solo entran fichas con coordenadas reales; las demás se
 * conservan en el listado de la sección. */
export function validaParteTrafico(data, fuente) {
  if (!data || typeof data !== 'object' || data.schema !== 1 || !Array.isArray(data.items)) return null
  if (!['dgt', 'dt-gv'].includes(fuente) || data.fuente !== fuente) return null
  if (!['actual', 'sin_actualizar'].includes(data.estado)) return null
  if (!Number.isFinite(Date.parse(data.fechaDatos)) || !Number.isFinite(Date.parse(data.caduca))) return null
  if (data.estado === 'sin_actualizar' && data.items.length) return null
  const items = []
  for (const item of data.items) {
    if (!item || typeof item !== 'object') return null
    const { id, nombre, tipo, lat, lon, inicio } = item
    if (typeof id !== 'string' || !(fuente === 'dgt' ? /^dgt-[\w-]{1,64}$/ : /^dtgv-[\w-]{1,64}$/).test(id)) return null
    if (typeof nombre !== 'string' || !nombre || nombre.length > 160) return null
    if (typeof tipo !== 'string' || !tipo || tipo.length > 80) return null
    if (!Number.isFinite(Date.parse(inicio))) return null
    if (lat === null && lon === null) continue
    if (typeof lat !== 'number' || typeof lon !== 'number' || lat < 26 || lat > 44.5 || lon < -19 || lon > 5.5) return null
    items.push({ ...item, proveedor: fuente, categorias: [TRAFICO_CATEGORIA], guardable: false })
  }
  return {
    items,
    total: Number.isInteger(data.total) && data.total >= items.length ? data.total : items.length,
    conCoordenadas: items.length,
    sinCoordenadas: Number.isInteger(data.sinCoordenadas) && data.sinCoordenadas >= 0 ? data.sinCoordenadas : 0,
    fechaDatos: data.fechaDatos,
    caduca: data.caduca,
    estado: data.estado,
  }
}
