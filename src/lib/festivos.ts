// Festivos y calendario laboral: fiestas nacionales y de cada comunidad o
// ciudad autónoma según la relación anual que publica el BOE (Dirección
// General de Trabajo). Reverificado el 2026-12-15 contra el texto oficial:
//   2026: Resolución de 17 de octubre de 2025 (BOE-A-2025-21667,
//         BOE núm. 259, de 28/10/2025).
//   2027: Resolución de 8 de octubre de 2026 (BOE-A-2026-21254,
//         BOE núm. 254, de 13/10/2026), ya publicada.
// Cada territorio tiene 12 fiestas (Canarias: 11 más la fiesta insular de
// cada isla, nota 1 de ambas resoluciones; en Arán una fiesta se sustituye,
// nota 2). Actualización anual: cada otoño el BOE publica la relación del
// año siguiente y hay que añadirla aquí; nunca se extrapola un año sin
// publicar.
//
// Las dos fiestas locales de cada municipio NO están en el BOE: se publican
// en el boletín oficial de cada comunidad o provincia (art. 46 del Real
// Decreto 2001/1983) y no existe una fuente oficial única que las reúna
// para los 8.132 municipios. No se inventan ni se copian de recopilaciones
// de terceros: la ficha dice claramente que faltan.

export type AmbitoFestivo = 'nacional' | 'autonomica'
export interface Festivo { fecha: string; nombre: string; ambito: AmbitoFestivo }
export interface TerritorioFestivos { id: string; nombre: string }

export const FESTIVOS_FUENTES = [
  { anio: 2026, referencia: 'BOE-A-2025-21667', titulo: 'Resolución de 17 de octubre de 2025, de la Dirección General de Trabajo', url: 'https://www.boe.es/eli/es/res/2025/10/17/(2)' },
  { anio: 2027, referencia: 'BOE-A-2026-21254', titulo: 'Resolución de 8 de octubre de 2026, de la Dirección General de Trabajo', url: 'https://www.boe.es/eli/es/res/2026/10/08/(1)' },
] as const
export const FESTIVOS_ANIOS = FESTIVOS_FUENTES.map(f => f.anio)

export const TERRITORIOS: TerritorioFestivos[] = [
  { id: 'andalucia', nombre: 'Andalucía' },
  { id: 'aragon', nombre: 'Aragón' },
  { id: 'asturias', nombre: 'Asturias' },
  { id: 'illes-balears', nombre: 'Illes Balears' },
  { id: 'canarias', nombre: 'Canarias' },
  { id: 'cantabria', nombre: 'Cantabria' },
  { id: 'castilla-la-mancha', nombre: 'Castilla-La Mancha' },
  { id: 'castilla-y-leon', nombre: 'Castilla y León' },
  { id: 'cataluna', nombre: 'Cataluña' },
  { id: 'extremadura', nombre: 'Extremadura' },
  { id: 'galicia', nombre: 'Galicia' },
  { id: 'madrid', nombre: 'Comunidad de Madrid' },
  { id: 'murcia', nombre: 'Región de Murcia' },
  { id: 'navarra', nombre: 'Comunidad Foral de Navarra' },
  { id: 'pais-vasco', nombre: 'País Vasco' },
  { id: 'la-rioja', nombre: 'La Rioja' },
  { id: 'comunitat-valenciana', nombre: 'Comunitat Valenciana' },
  { id: 'ceuta', nombre: 'Ciudad de Ceuta' },
  { id: 'melilla', nombre: 'Ciudad de Melilla' },
]

// Código de provincia INE (2 dígitos, inicio del código de municipio) →
// territorio del anexo del BOE.
const TERRITORIO_POR_PROVINCIA: Record<string, string> = {
  '04': 'andalucia', '11': 'andalucia', '14': 'andalucia', '18': 'andalucia',
  '21': 'andalucia', '23': 'andalucia', '29': 'andalucia', '41': 'andalucia',
  '22': 'aragon', '44': 'aragon', '50': 'aragon',
  '33': 'asturias',
  '07': 'illes-balears',
  '35': 'canarias', '38': 'canarias',
  '39': 'cantabria',
  '02': 'castilla-la-mancha', '13': 'castilla-la-mancha', '16': 'castilla-la-mancha',
  '19': 'castilla-la-mancha', '45': 'castilla-la-mancha',
  '05': 'castilla-y-leon', '09': 'castilla-y-leon', '24': 'castilla-y-leon',
  '34': 'castilla-y-leon', '37': 'castilla-y-leon', '40': 'castilla-y-leon',
  '42': 'castilla-y-leon', '47': 'castilla-y-leon', '49': 'castilla-y-leon',
  '08': 'cataluna', '17': 'cataluna', '25': 'cataluna', '43': 'cataluna',
  '06': 'extremadura', '10': 'extremadura',
  '15': 'galicia', '27': 'galicia', '32': 'galicia', '36': 'galicia',
  '28': 'madrid',
  '30': 'murcia',
  '31': 'navarra',
  '01': 'pais-vasco', '20': 'pais-vasco', '48': 'pais-vasco',
  '26': 'la-rioja',
  '03': 'comunitat-valenciana', '12': 'comunitat-valenciana', '46': 'comunitat-valenciana',
  '51': 'ceuta',
  '52': 'melilla',
}

type Fila = [fecha: string, nombre: string, ambito: AmbitoFestivo]
const N: AmbitoFestivo = 'nacional'
const A: AmbitoFestivo = 'autonomica'

// Fiestas comunes a los 19 territorios en cada año (códigos * y ** del BOE).
const COMUNES: Record<number, Fila[]> = {
  2026: [
    ['2026-01-01', 'Año Nuevo', N], ['2026-01-06', 'Epifanía del Señor', N],
    ['2026-04-03', 'Viernes Santo', N], ['2026-05-01', 'Fiesta del Trabajo', N],
    ['2026-08-15', 'Asunción de la Virgen', N], ['2026-10-12', 'Fiesta Nacional de España', N],
    ['2026-12-08', 'Inmaculada Concepción', N], ['2026-12-25', 'Natividad del Señor', N],
  ],
  2027: [
    ['2027-01-01', 'Año Nuevo', N], ['2027-01-06', 'Epifanía del Señor', N],
    ['2027-03-26', 'Viernes Santo', N], ['2027-05-01', 'Fiesta del Trabajo', N],
    ['2027-10-12', 'Fiesta Nacional de España', N], ['2027-11-01', 'Todos los Santos', N],
    ['2027-12-06', 'Día de la Constitución Española', N], ['2027-12-08', 'Inmaculada Concepción', N],
    ['2027-12-25', 'Natividad del Señor', N],
  ],
}

// Fiestas que completan el calendario de cada territorio (códigos ** cuando
// la comunidad mantiene la fiesta nacional sustituible y *** cuando es
// propia), transcritas del anexo del BOE.
const PROPIAS: Record<number, Record<string, Fila[]>> = {
  2026: {
    'andalucia': [['2026-02-28', 'Día de Andalucía', A], ['2026-04-02', 'Jueves Santo', N], ['2026-11-02', 'Día siguiente a Todos los Santos', N], ['2026-12-07', 'Lunes siguiente al Día de la Constitución Española', N]],
    'aragon': [['2026-04-02', 'Jueves Santo', N], ['2026-04-23', 'San Jorge/Día de Aragón', A], ['2026-11-02', 'Día siguiente a Todos los Santos', N], ['2026-12-07', 'Lunes siguiente al Día de la Constitución Española', N]],
    'asturias': [['2026-04-02', 'Jueves Santo', N], ['2026-09-08', 'Día de Asturias', A], ['2026-11-02', 'Día siguiente a Todos los Santos', N], ['2026-12-07', 'Lunes siguiente al Día de la Constitución Española', N]],
    'illes-balears': [['2026-03-02', 'Lunes siguiente al Día de les Illes Balears', A], ['2026-04-02', 'Jueves Santo', N], ['2026-04-06', 'Lunes de Pascua', A], ['2026-12-26', 'San Esteban', A]],
    'canarias': [['2026-04-02', 'Jueves Santo', N], ['2026-05-30', 'Día de Canarias', A], ['2026-11-02', 'Día siguiente a Todos los Santos', N]],
    'cantabria': [['2026-04-02', 'Jueves Santo', N], ['2026-07-28', 'Día de las Instituciones de Cantabria', A], ['2026-09-15', 'La Bien Aparecida', A], ['2026-12-07', 'Lunes siguiente al Día de la Constitución Española', N]],
    'castilla-la-mancha': [['2026-04-02', 'Jueves Santo', N], ['2026-04-06', 'Lunes de Pascua', A], ['2026-06-04', 'Corpus Christi', A], ['2026-11-02', 'Día siguiente a Todos los Santos', N]],
    'castilla-y-leon': [['2026-04-02', 'Jueves Santo', N], ['2026-04-23', 'Fiesta de Castilla y León', A], ['2026-11-02', 'Día siguiente a Todos los Santos', N], ['2026-12-07', 'Lunes siguiente al Día de la Constitución Española', N]],
    'cataluna': [['2026-04-06', 'Lunes de Pascua', A], ['2026-06-24', 'San Juan', A], ['2026-09-11', 'Fiesta Nacional de Cataluña', A], ['2026-12-26', 'San Esteban', A]],
    'extremadura': [['2026-04-02', 'Jueves Santo', N], ['2026-09-08', 'Día de Extremadura', A], ['2026-11-02', 'Día siguiente a Todos los Santos', N], ['2026-12-07', 'Lunes siguiente al Día de la Constitución Española', N]],
    'galicia': [['2026-03-19', 'San José', N], ['2026-04-02', 'Jueves Santo', N], ['2026-06-24', 'San Juan', A], ['2026-07-25', 'Santiago Apóstol/Día Nacional de Galicia', N]],
    'madrid': [['2026-04-02', 'Jueves Santo', N], ['2026-05-02', 'Fiesta de la Comunidad de Madrid', A], ['2026-11-02', 'Día siguiente a Todos los Santos', N], ['2026-12-07', 'Lunes siguiente al Día de la Constitución Española', N]],
    'murcia': [['2026-03-19', 'San José', N], ['2026-04-02', 'Jueves Santo', N], ['2026-06-09', 'Día de la Región de Murcia', A], ['2026-11-02', 'Día siguiente a Todos los Santos', N]],
    'navarra': [['2026-03-19', 'San José', N], ['2026-04-02', 'Jueves Santo', N], ['2026-04-06', 'Lunes de Pascua', A], ['2026-11-02', 'Día siguiente a Todos los Santos', N]],
    'pais-vasco': [['2026-03-19', 'San José', N], ['2026-04-02', 'Jueves Santo', N], ['2026-04-06', 'Lunes de Pascua', A], ['2026-07-25', 'Santiago Apóstol', N]],
    'la-rioja': [['2026-04-02', 'Jueves Santo', N], ['2026-04-06', 'Lunes de Pascua', A], ['2026-06-09', 'Día de La Rioja', A], ['2026-12-07', 'Lunes siguiente al Día de la Constitución Española', N]],
    'comunitat-valenciana': [['2026-03-19', 'San José', N], ['2026-04-06', 'Lunes de Pascua', A], ['2026-06-24', 'San Juan', A], ['2026-10-09', 'Día de la Comunitat Valenciana', A]],
    'ceuta': [['2026-04-02', 'Jueves Santo', N], ['2026-05-27', 'Fiesta Sacrificio-Eidul Adha', A], ['2026-08-05', 'Nuestra Señora de África', A], ['2026-09-02', 'Día de Ceuta', A]],
    'melilla': [['2026-03-20', 'Fiesta del Eid Fitr', A], ['2026-04-02', 'Jueves Santo', N], ['2026-05-27', 'Fiesta Sacrificio-Aid al Adha', A], ['2026-12-07', 'Lunes siguiente al Día de la Constitución Española', N]],
  },
  2027: {
    'andalucia': [['2027-03-01', 'Día de Andalucía', A], ['2027-03-25', 'Jueves Santo', N], ['2027-08-16', 'Lunes siguiente a la Asunción de la Virgen', N]],
    'aragon': [['2027-03-25', 'Jueves Santo', N], ['2027-04-23', 'San Jorge/Día de Aragón', A], ['2027-08-16', 'Lunes siguiente a la Asunción de la Virgen', N]],
    'asturias': [['2027-03-25', 'Jueves Santo', N], ['2027-08-16', 'Lunes siguiente a la Asunción de la Virgen', N], ['2027-09-08', 'Día de Asturias', A]],
    'illes-balears': [['2027-03-01', 'Día de les Illes Balears', A], ['2027-03-25', 'Jueves Santo', N], ['2027-03-29', 'Lunes de Pascua', A]],
    'canarias': [['2027-03-25', 'Jueves Santo', N], ['2027-08-16', 'Lunes siguiente a la Asunción de la Virgen', N]],
    'cantabria': [['2027-03-25', 'Jueves Santo', N], ['2027-07-28', 'Día de las Instituciones de Cantabria', A], ['2027-09-15', 'La Bien Aparecida', A]],
    'castilla-la-mancha': [['2027-03-25', 'Jueves Santo', N], ['2027-05-27', 'Corpus Christi', A], ['2027-05-31', 'Día de Castilla-La Mancha', A]],
    'castilla-y-leon': [['2027-03-25', 'Jueves Santo', N], ['2027-04-23', 'Fiesta de Castilla y León', A], ['2027-08-16', 'Lunes siguiente a la Asunción de la Virgen', N]],
    'cataluna': [['2027-03-29', 'Lunes de Pascua', A], ['2027-06-24', 'Día de San Juan', A], ['2027-09-11', 'Fiesta Nacional de Cataluña', A]],
    'extremadura': [['2027-03-25', 'Jueves Santo', N], ['2027-09-08', 'Día de Extremadura', A], ['2027-10-11', 'Sustitución del 15 de agosto', A]],
    'galicia': [['2027-03-19', 'San José', N], ['2027-03-25', 'Jueves Santo', N], ['2027-05-17', 'Día de las Letras Gallegas', A]],
    'madrid': [['2027-03-19', 'San José', N], ['2027-03-25', 'Jueves Santo', N], ['2027-08-16', 'Lunes siguiente a la Asunción de la Virgen', N]],
    'murcia': [['2027-03-19', 'San José', N], ['2027-03-25', 'Jueves Santo', N], ['2027-06-09', 'Día de la Región de Murcia', A]],
    'navarra': [['2027-03-19', 'San José', N], ['2027-03-25', 'Jueves Santo', N], ['2027-03-29', 'Lunes de Pascua', A]],
    'pais-vasco': [['2027-03-25', 'Jueves Santo', N], ['2027-03-29', 'Lunes de Pascua', A], ['2027-10-07', 'Aniversario del primer Gobierno de Euskadi', A]],
    'la-rioja': [['2027-03-25', 'Jueves Santo', N], ['2027-03-29', 'Lunes de Pascua', A], ['2027-06-09', 'Día de La Rioja', A]],
    'comunitat-valenciana': [['2027-03-19', 'San José', N], ['2027-03-29', 'Lunes de Pascua', A], ['2027-10-09', 'Día de la Comunitat Valenciana', A]],
    'ceuta': [['2027-03-25', 'Jueves Santo', N], ['2027-05-17', 'Eidul Adha-Fiesta Sacrificio', A], ['2027-08-05', 'Nuestra Señora de África', A]],
    'melilla': [['2027-03-10', 'Fiesta del Eid Fitr', A], ['2027-03-25', 'Jueves Santo', N], ['2027-05-17', 'Fiesta Sacrificio-Aid Al Adha', A]],
  },
}

// Notas del anexo que no se pueden asignar a un municipio concreto sin saber
// su isla (Canarias) o si está en Arán: se muestran como aviso, no como
// festivo del municipio.
export const NOTAS_TERRITORIO: Record<string, Record<number, string>> = {
  'canarias': {
    2026: 'A estos 11 se suma la fiesta insular de cada isla (Decreto 61/2025, BOC de 5 de mayo de 2025): El Hierro, 24 de septiembre (Nuestra Señora de los Reyes); Fuerteventura, 18 de septiembre (Nuestra Señora de la Peña); Gran Canaria, 8 de septiembre (Nuestra Señora del Pino); La Gomera, 5 de octubre (Nuestra Señora de Guadalupe); La Palma, 5 de agosto (Nuestra Señora de Las Nieves); Lanzarote y La Graciosa, 15 de septiembre (Nuestra Señora de los Volcanes); Tenerife, 2 de febrero (Virgen de la Candelaria).',
    2027: 'A estos 11 se suma la fiesta insular de cada isla (Decreto 115/2026, BOC de 3 de julio de 2026): El Hierro, 24 de septiembre (Nuestra Señora de los Reyes); Fuerteventura, 17 de septiembre (Nuestra Señora de la Peña); Gran Canaria, 8 de septiembre (Nuestra Señora del Pino); La Gomera, 4 de octubre (Nuestra Señora de Guadalupe); La Palma, 5 de agosto (Nuestra Señora de Las Nieves); Lanzarote y La Graciosa, 15 de septiembre (Nuestra Señora de los Volcanes); Tenerife, 2 de febrero (Virgen de la Candelaria).',
  },
  'cataluna': {
    2026: 'En el territorio de Arán, el 26 de diciembre (Sant Esteve) se sustituye por el 17 de junio (Fiesta de Arán), según la Orden EMT/66/2025 (DOGC de 6 de mayo de 2025).',
    2027: 'En el territorio de Arán, el 29 de marzo (Pasqua Florida) se sustituye por el 17 de junio (Fiesta de Arán), según la Orden EMT/52/2026 (DOGC de 1 de abril de 2026).',
  },
}

export function territorioDeMunicipio(ine: string | undefined): TerritorioFestivos | undefined {
  if (!ine || !/^\d{5}$/.test(ine)) return undefined
  const id = TERRITORIO_POR_PROVINCIA[ine.slice(0, 2)]
  return TERRITORIOS.find(t => t.id === id)
}

export function festivosTerritorio(territorioId: string, anio: number): Festivo[] {
  const comunes = COMUNES[anio]
  const propias = PROPIAS[anio]?.[territorioId]
  if (!comunes || !propias) return []
  return [...comunes, ...propias]
    .map(([fecha, nombre, ambito]) => ({ fecha, nombre, ambito }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
}

/** Día local (Europe/Madrid; Atlantic/Canary en Canarias) en formato ISO. */
export function hoyLocal(ine?: string, now = Date.now()): string {
  const zona = ine && ['35', '38'].includes(ine.slice(0, 2)) ? 'Atlantic/Canary' : 'Europe/Madrid'
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona }).format(new Date(now))
}

export interface ProximoFestivo extends Festivo { dias: number; territorio: TerritorioFestivos }

/**
 * Próximo festivo nacional o autonómico del municipio (hoy incluido).
 * Sin municipio no se elige comunidad: se usa solo el calendario común a
 * todo el país y se dice así. Devuelve undefined cuando el calendario
 * publicado se agota: no se extrapola el año siguiente sin BOE.
 */
export function proximoFestivo(ine?: string, hoy = hoyLocal(ine)): ProximoFestivo | undefined {
  const territorio = territorioDeMunicipio(ine)
  const lista = FESTIVOS_ANIOS.flatMap(anio => territorio
    ? festivosTerritorio(territorio.id, anio)
    : (COMUNES[anio] || []).map(([fecha, nombre, ambito]) => ({ fecha, nombre, ambito })))
    .filter(f => f.fecha >= hoy)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
  const f = lista[0]
  if (!f) return undefined
  const dias = Math.round((Date.parse(f.fecha + 'T00:00:00Z') - Date.parse(hoy + 'T00:00:00Z')) / 86400000)
  return { ...f, dias, territorio: territorio || { id: 'espana', nombre: 'toda España' } }
}

export function fechaFestivo(fecha: string): string {
  const texto = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(fecha + 'T00:00:00Z'))
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export function faltaFestivo(dias: number): string {
  if (dias <= 0) return 'es hoy'
  if (dias === 1) return 'es mañana'
  return 'faltan ' + dias + ' días'
}
