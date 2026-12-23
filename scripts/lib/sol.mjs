// Amanecer y atardecer: cálculo astronómico local desde las coordenadas del
// municipio, sin API ni claves. Algoritmo solar NOAA (año fraccionario,
// ecuación del tiempo, declinación y ángulo horario con cenit 90,833°: borde
// superior del disco solar y refracción media, la convención habitual de
// salida y puesta). Contrastado el 2026-12-23 con las tablas oficiales del
// IGN del solsticio (21-12-2026): Madrid 8:34/17:51, Barcelona 8:14/17:25,
// A Coruña 9:03/18:00, Las Palmas 7:49/18:11 hora canaria; el cálculo las
// reproduce con ±1 minuto. Es una hora aproximada para un horizonte llano
// sin relieve ni obstáculos: en un valle o entre edificios el sol visible
// sale más tarde y se pone antes, y con nubes puede no verse.

import { instanteLocal } from './fechas.mjs'

const RAD = Math.PI / 180

function diaDelAno(fecha) {
  const [ano, mes, dia] = fecha.split('-').map(Number)
  return Math.round((Date.UTC(ano, mes - 1, dia) - Date.UTC(ano, 0, 0)) / 86400000)
}

function reloj(minutos) {
  const total = Math.round(minutos)
  const hora = Math.floor(total / 60), minuto = total - hora * 60
  return String(hora).padStart(2, '0') + ':' + String(minuto).padStart(2, '0')
}

/**
 * Sol de un día en un punto: { amanecer, atardecer, mediodia, duracionMin }
 * en hora local de `zona` (HH:MM), o null si la fecha o las coordenadas no
 * son válidas o el sol no sale/se pone ese día (no ocurre en España).
 * `fecha` es el día local YYYY-MM-DD.
 */
export function solDia(fecha, lat, lng, zona = 'Europe/Madrid') {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  // Desfase de la zona ese día (incluye el cambio de hora): mediodía local
  // como instante UTC menos mediodía UTC.
  const mediodiaUtc = instanteLocal(fecha + ' 12:00', zona)
  if (!Number.isFinite(mediodiaUtc)) return null
  const desfaseMin = (Date.parse(fecha + 'T12:00:00Z') - mediodiaUtc) / 60000

  const gamma = 2 * Math.PI / 365 * (diaDelAno(fecha) - 1)
  const ecuacionTiempo = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma)
    - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma)
    - 0.040849 * Math.sin(2 * gamma))
  const declinacion = 0.006918 - 0.399912 * Math.cos(gamma)
    + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma)
    + 0.00148 * Math.sin(3 * gamma)
  const latRad = lat * RAD
  const cosAngulo = Math.cos(90.833 * RAD) / (Math.cos(latRad) * Math.cos(declinacion))
    - Math.tan(latRad) * Math.tan(declinacion)
  if (cosAngulo < -1 || cosAngulo > 1) return null
  const angulo = Math.acos(cosAngulo) / RAD

  // Minutos desde medianoche local. NOAA: salida = 720 - 4*(lng + ángulo)
  // - ecuación del tiempo + desfase; puesta con el ángulo restado.
  const amanecer = 720 - 4 * (lng + angulo) - ecuacionTiempo + desfaseMin
  const atardecer = 720 - 4 * (lng - angulo) - ecuacionTiempo + desfaseMin
  if (amanecer < 0 || atardecer > 1440 || atardecer <= amanecer) return null
  return {
    amanecer: reloj(amanecer),
    atardecer: reloj(atardecer),
    mediodia: reloj((amanecer + atardecer) / 2),
    // Coherente con las horas mostradas (ya redondeadas al minuto).
    duracionMin: Math.round(atardecer) - Math.round(amanecer),
  }
}

/** «9 h 17 min» de luz a partir de la duración en minutos. */
export function duracionLuz(minutos) {
  if (!Number.isFinite(minutos) || minutos <= 0) return ''
  const horas = Math.floor(minutos / 60), resto = Math.round(minutos - horas * 60)
  return horas + ' h ' + String(resto).padStart(2, '0') + ' min'
}
