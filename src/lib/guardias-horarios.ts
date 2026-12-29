import { avisoExencion } from '../../scripts/lib/guardias-indicaciones.mjs'
import type { Guardia } from './guardias'
import { fechaHoraLocal, instanteLocal } from '../../scripts/lib/fechas.mjs'

const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const desconocida = { conocida: false, abierta: false, todoElDia: false }
type Tramo = [string, string]

function normaliza(s: string) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') }
const modalidadCondicional = /puede ser localizada|localizada fuera (?:del|de) horario (?:de )?apertura/

export function tipoAtencionGuardia(g: Guardia): 'guardia' | 'apertura' | 'localizada' | 'observada' | 'sin_confirmar' {
  const texto = normaliza(g.horario + ' ' + g.horarioDesc)
  if (!g.territorio || avisoExencion(texto)) return 'sin_confirmar'
  // Calendario de Alustante–Checa, diciembre de 2026. El relevo es a las diez.
  if ((g.territorio === 'clm' || g.territorio === 'teruel') && normaliza(g.municipio) === 'checa') {
    const intervalo = iso.exec(g.horario)
    if (intervalo ? intervalo[1] >= '2026-12-28 10:00' && intervalo[2] <= '2027-01-01 10:00'
      : g.fechaTurno && g.fechaTurno >= '2026-12-28' && g.fechaTurno <= '2026-12-31') return 'localizada'
  }
  if (!modalidadCondicional.test(texto) && /localit?zad[ao]|no presencial|puerta cerrada|previo aviso|previa llamada/.test(texto)) return 'localizada'
  if (g.territorio === 'caceres' && texto.includes('en servicio de urgencias en el momento de la consulta')) return 'observada'
  if (['tenerife','valencia'].includes(g.territorio) && !g.horarioDesc.startsWith('Calendario de guardias del colegio')) return 'apertura'
  if (g.territorio === 'caceres') return 'apertura'
  if (modalidadCondicional.test(texto)) return 'guardia'
  if (g.territorio === 'laspalmas' && !g.horarioDesc && !iso.test(g.horario)) return 'sin_confirmar'
  if (g.territorio === 'huesca' && !/farmacia de guardia/.test(texto)) return 'sin_confirmar'
  if (g.territorio === 'palencia' && !g.fechaTurno) return 'sin_confirmar'
  if (/rotacion|por confirmar|confirmar horario/.test(texto)) return 'sin_confirmar'
  return 'guardia'
}

export function fechaValida(fecha: string) {
  const d = new Date(fecha + 'T12:00:00Z')
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) && Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === fecha
}

function desplaza(fecha: string, dias: number) {
  return new Date(Date.parse(fecha + 'T12:00:00Z') + dias * 86400000).toISOString().slice(0, 10)
}

function hora(valor: string) {
  const [h, m = '00'] = valor.split(':')
  return h.padStart(2, '0') + ':' + m
}

function tramo(fecha: string, inicio: string, fin: string, siguiente = false): Tramo | null {
  if (!fechaValida(fecha)) return null
  const a = hora(inicio), b = hora(fin)
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a) || !/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(b)) return null
  if (a === b && !siguiente) return null
  return [fecha + ' ' + a, (b === '24:00' || siguiente || b < a ? desplaza(fecha, 1) : fecha) + ' ' + (b === '24:00' ? '00:00' : b)]
}

function horasSimples(texto: string, fecha: string): Tramo[] {
  // Cada fragmento ha de encajar entero; un festivo, una excepción o una segunda
  // hora incompleta se conservan como texto y se excluyen de los filtros.
  const tramos: Tramo[] = []
  for (const parte of texto.split(/\s*(?:,|;|\sy\s)\s*/i)) {
    const m = /^(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/.exec(parte)
    const t = m && tramo(fecha, m[1], m[2])
    if (!t) return []
    tramos.push(t)
  }
  return tramos
}

// Algunos calendarios indican los extremos con palabras («de hoy a mañana»).
// Sólo se usa un tramo si su texto entero identifica las dos horas.
function horasDelCalendario(texto: string, fecha: string): Tramo[] {
  const tramos: Tramo[] = []
  for (const fragmento of normaliza(texto).split(' / ')) {
    let horario = fragmento.replace(/^guardias (?:de dia|de noche|todo el dia) · /, '')
    horario = horario.replace(/^(?:dia|diurno|noche|nocturno) \(([^()]+)\)$/, '$1')
      .replace(/^desde las /, 'de ').replace(' hasta las ', ' a ')
    const rotulo24 = fragmento.startsWith('guardias todo el dia · ') && horario.endsWith(' (24 horas)')
    if (rotulo24) horario = horario.slice(0, -' (24 horas)'.length)
    const m = /^de (\d{1,2}(?:[:.,]\d{2})?)(?: h(?:oras)?\.?)?(?: de (?:hoy|la manana|la noche))? a (\d{1,2}(?:[:.,]\d{2})?)(?: h(?:oras)?\.?)?(?: (de manana|del dia siguiente|de la noche|de la manana|de hoy))?$/.exec(horario)
    if (!m) return []
    const a = m[1].replace(/[.,]/, ':'), b = m[2].replace(/[.,]/, ':')
    // «De noche, 01:00 a 09:00» por sí solo no dice de cuál madrugada se trata.
    if (/^(?:guardias de noche|noche|nocturno)/.test(fragmento) && Number(a.split(':')[0]) < 9) return []
    const siguiente = m[3] === 'de manana' || m[3] === 'del dia siguiente'
    if (m[3] === 'de hoy' && hora(b) <= hora(a)) return []
    if (rotulo24 && !siguiente && hora(a) !== hora(b)) return []
    const t = tramo(fecha, a, b, siguiente || rotulo24)
    if (!t) return []
    tramos.push(t)
  }
  return tramos
}

function tramosTenerife(g: Guardia, ahora: Date, zona: string) {
  const hoy = fechaHoraLocal(ahora, zona).slice(0, 10)
  // La consulta «open/now» corresponde a su día local; no extrapolar una
  // semana corriente a los festivos o al día posterior al de la consulta.
  const ayer = desplaza(hoy, -1)
  if (hoy !== g.fechaTurno && ayer !== g.fechaTurno) return { texto: 'Horario de hoy por confirmar', tramos: [] }
  const nombre = (fecha: string) => dias[new Date(fecha + 'T12:00:00Z').getUTCDay()]
  const lineas = g.horario.split(/\r?\n/)
  const tramos: Tramo[] = [], etiquetas: string[] = []
  let completoHoy = false
  const esDia = (linea: string, fecha: string) => normaliza(linea.split(':')[0].trim()) === normaliza(nombre(fecha))
  for (const fecha of hoy === g.fechaTurno ? [ayer, hoy] : [ayer]) {
    // El colegio publica desde ayer hasta el mismo día de la semana siguiente.
    // El primer jueves puede continuar el viernes; el último jueves es futuro.
    const indiceHoy = lineas.findIndex(l => esDia(l, hoy))
    const candidatas = fecha === ayer && indiceHoy > 0 ? lineas.slice(0, indiceHoy) : lineas
    const filas = candidatas.filter(l => esDia(l, fecha))
    if (filas.length !== 1) continue
    const fila = filas[0]
    // Las copias antiguas recortaban a 100 caracteres, incluso a mitad de tramo.
    if (g.horarioCompleto === false && fila === lineas[lineas.length - 1]) continue
    const valor = fila.slice(fila.indexOf(':') + 1).trim()
    const partes: Tramo[] = []
    for (const p of normaliza(valor).split(/\s+y\s+/)) {
      const m = /^desde las (\d{1,2}:\d{2}) hasta las (\d{1,2}:\d{2})(?: del ([a-z]+))?\.?$/.exec(p)
      if (!m || (m[3] && m[3] !== normaliza(nombre(desplaza(fecha, 1))))) break
      const t = tramo(fecha, m[1], m[2], !!m[3])
      if (!t) break
      partes.push(t)
    }
    if (!partes.length || partes.length !== valor.split(/\s+y\s+/i).length) {
      if (fecha === hoy) etiquetas.push('Horario de ' + nombre(hoy) + ' por confirmar')
      continue
    }
    if (fecha === hoy) {
      completoHoy = true
      etiquetas.push(nombre(hoy) + ': ' + valor)
      tramos.push(...partes)
    } else {
      const continuidad = partes.find(t => t[1].slice(0, 10) === hoy && fechaHoraLocal(ahora, zona) < t[1])
      if (continuidad) {
        tramos.push(continuidad)
        etiquetas.push('Turno del ' + nombre(fecha) + ' hasta las ' + continuidad[1].slice(-5))
      }
    }
  }
  if (!completoHoy && !etiquetas.length) etiquetas.push('Horario de hoy por confirmar')
  return { texto: etiquetas.join(' · '), tramos }
}

const iso = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\s*-\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2})$/

// Un turno que empezó ayer sólo pertenece a la lista mientras sigue vigente.
export function intervaloDelDia(horario: string, ahoraLocal: string): boolean {
  const m = iso.exec(horario)
  if (!m || m[2] <= m[1]) return false
  const hoy = ahoraLocal.slice(0, 10)
  return m[1].slice(0, 10) === hoy || (m[1] < ahoraLocal && ahoraLocal < m[2])
}

export function horarioParaListado(g: Guardia, fechaConsulta: string, ahora: Date, zona: string, ahoraLocal: string): string | null {
  const horario = g.horario
  if (g.territorio === 'bizkaia' || /^\d{4}-\d\d-\d\d /.test(horario)) {
    const intervalos = horario.split(' / ').filter(h => intervaloDelDia(h, ahoraLocal))
    return intervalos.length ? intervalos.join(' / ') : null
  }
  const hoy = ahoraLocal.slice(0, 10)
  if (fechaConsulta === hoy) return horario
  const sigueVigente = datosHorario(g, ahora, zona).tramos.some(([inicio, fin]) => inicio <= ahoraLocal && ahoraLocal < fin)
  return sigueVigente ? horario : null
}

function datosHorario(g: Guardia, ahora: Date, zona: string): { texto: string; tramos: Tramo[]; turno24h?: boolean } {
  const h = g.horario.trim()
  // El colegio de Huelva identifica estas direcciones como permanentes en su
  // cuadro mensual. Cada consulta confirma únicamente su fecha de referencia.
  if (g.territorio === 'huelva' && g.fechaTurno && h === '24 horas' && g.horarioDesc === 'Atención continuada') {
    const completo = tramo(g.fechaTurno, '00:00', '24:00')
    return { texto: h, tramos: completo ? [completo] : [] }
  }
  if (g.territorio === 'zaragoza' && normaliza(g.municipio.trim()) === 'zaragoza' && g.fechaTurno &&
      normaliza(h) === 'guardias todo el dia · de 9:30 de hoy a 9:30 de manana. de 12 de la noche a 9:15 de la manana, consulte las farmacias de guardia de ayer') {
    // El colegio remite al turno anterior hasta las 09:15 y anuncia el siguiente
    // a las 09:30; solo esas horas comunes permiten confirmar qué farmacia atiende.
    const local = fechaHoraLocal(ahora, zona)
    const enRelevo = local.slice(11) >= '09:15' && local.slice(11) < '09:30'
    const confirmado = tramo(g.fechaTurno, '09:30', '09:15', true)
    // Pasada la medianoche, las farmacias «de ayer» son precisamente estas.
    const aviso = local.slice(0, 10) > g.fechaTurno ? h.replace(/\. DE 12 DE LA NOCHE .*$/i, '') : h
    return { texto: aviso + ' · Entre las 09:15 y las 09:30, llama para confirmar el relevo.',
      tramos: confirmado && !enRelevo ? [confirmado] : [], turno24h: true }
  }
  if (g.territorio === 'pontevedra' && g.fechaTurno && (h === 'Turno diurno' || h === 'Turno nocturno')) {
    const nota = g.horarioDesc.replace(/^Estando de guardia /i, '')
      .replace(/\. Cambio de turno: sábados a las 9:30\.$/i, '').replace(/\.$/, '')
    const tramos = horasDelCalendario(nota, g.fechaTurno).filter(([a, b]) =>
      h === 'Turno diurno' ? a.slice(0, 10) === b.slice(0, 10) : a.slice(0, 10) < b.slice(0, 10))
    return { texto: h, tramos }
  }
  if (g.territorio === 'asturias' && g.fechaTurno && !h && /^lunes a sabado de 9,30 de la manana a 10 de la noche\. domingos y festivos: de 10 de la manana a 10 de la noche\.?$/.test(normaliza(g.horarioDesc))) {
    const local = fechaHoraLocal(ahora,zona)
    // De 09:30 a 10:00 depende del festivo municipal. A partir de las 10:00
    // ambas reglas coinciden. El domingo sí queda identificado por la fecha.
    const domingo = new Date(g.fechaTurno+'T12:00Z').getUTCDay()===0
    const dependeDelFestivo = !domingo && local >= g.fechaTurno+' 09:30' && local < g.fechaTurno+' 10:00'
    const comun = tramo(g.fechaTurno,'10:00','22:00')
    return { texto:'', tramos: comun && !dependeDelFestivo ? [comun] : [] }
  }
  if (g.territorio === 'tenerife' && /(?:lunes|martes|miércoles|jueves|viernes|sábado|domingo):/i.test(h)) return tramosTenerife(g, ahora, zona)
  if (iso.test(h.split(' / ')[0])) {
    const tramos: Tramo[] = [], etiquetas: string[] = []
    for (const parte of h.split(' / ')) {
      const m = iso.exec(parte)
      if (!m || m[2] <= m[1]) return { texto: 'Horario por confirmar: llama antes de acudir', tramos: [] }
      if (g.territorio === 'bizkaia' && m[1].slice(0, 10) !== m[2].slice(0, 10)) {
        etiquetas.push('Desde las ' + m[1].slice(-5) + ' del ' + fechaEscrita(m[1]) + ' hasta las ' + m[2].slice(-5) + ' del ' + fechaEscrita(m[2]))
      } else {
        etiquetas.push(fechaEscrita(m[1]) + ' de ' + m[1].slice(-5) + ' a ' + m[2].slice(-5) + (m[1].slice(0, 10) === m[2].slice(0, 10) ? '' : ' del ' + fechaEscrita(m[2])))
      }
      tramos.push([m[1], m[2]])
    }
    return { texto: etiquetas.join(' · '), tramos }
  }
  const conFecha = /^(\d{2})\/(\d{2})\/(\d{4}) de (\d{1,2}(?::\d{2})?)\s*(?:h\.?|mañana)?\s*a (\d{1,2}(?::\d{2})?)\s*(?:h\.?)?\s*(del día siguiente)?\.?$/i.exec(h)
  if (conFecha) {
    const [, dia, mes, anio, a, b, siguiente] = conFecha
    const t = tramo([anio, mes, dia].join('-'), a, b, !!siguiente)
    return { texto: h, tramos: t ? [t] : [] }
  }
  // Teruel usaba antiguamente un texto «24 horas» de relleno.
  if (g.territorio === 'teruel' && !g.fechaTurno && /24\s*horas/i.test(h)) return { texto: 'Horario por confirmar: llama antes de acudir', tramos: [] }
  if (/^(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/.test(h)) {
    const [a, b] = h.split(/\s*[-–]\s*/)
    if (hora(a) === hora(b)) return { texto: h + ' · Fin del turno por confirmar', tramos: [] }
  }
  const simple = g.territorio === 'jaen' ? h.replace(/^(?:Diurna|Nocturna) /, '') : h.replace(/ \(incluye horario de urgencias\)$/i, '')
  const simples = g.fechaTurno ? horasSimples(simple, g.fechaTurno) : []
  return { texto: h, tramos: !simples.length && g.fechaTurno ? horasDelCalendario(simple, g.fechaTurno) : simples }
}

function fechaEscrita(fecha: string) { return fecha.slice(0, 10).split('-').reverse().join('/') }

export function textoHorarioGuardia(g: Guardia, actualizado?: string, ahora = new Date(), zona = 'Europe/Madrid'): string {
  const { texto } = datosHorario(g, ahora, zona)
  const absoluto = iso.exec(g.horario)
  const nota = g.horarioDesc.trim()
  const repetida = absoluto && (/^Guardia (?:de hoy|24 h \(hoy) \d\d:\d\d (?:[–-]|a mañana) \d\d:\d\d\)?$/i.test(nota)
    || (g.territorio === 'asturias' && /^(?:De |Desde ).* de (?:ayer|hoy|mañana)$/i.test(nota)))
  const detalle = repetida || /^(?:quedan?\s+\d+|abierta$)/i.test(nota) ? '' : nota
  const horario = [...new Set([texto, detalle].filter(Boolean))].join(' · ') || 'Horario por confirmar: llama antes de acudir'
  if (!/\b(?:ayer|hoy|mañana)\b/i.test(horario)) return horario
  const fecha = g.fechaTurno || (actualizado && Number.isFinite(Date.parse(actualizado))
    ? fechaHoraLocal(new Date(actualizado), zona).slice(0, 10) : absoluto?.[1].slice(0, 10))
  if (!fecha || !fechaValida(fecha) || fecha === fechaHoraLocal(ahora, zona).slice(0, 10)) return horario
  const desplazamiento: Record<string, number> = { ayer: -1, hoy: 0, mañana: 1 }
  return horario.replace(/\b(ayer|hoy|mañana)\b/gi, (dia: string, _grupo: string, indice: number) => {
    if (dia.toLowerCase() === 'mañana' && /la $/i.test(horario.slice(0, indice))) return dia
    return fechaEscrita(desplaza(fecha, desplazamiento[dia.toLowerCase()]))
  })
}

function uneTramos(tramos: Tramo[]) {
  const unidos: Tramo[] = []
  for (const [a, b] of tramos.sort((l, r) => l[0].localeCompare(r[0]))) {
    const ultimo = unidos[unidos.length - 1]
    if (ultimo && ultimo[1] >= a) { if (b > ultimo[1]) ultimo[1] = b }
    else unidos.push([a, b])
  }
  return unidos
}

// Una fila por servicio continuo. Los descansos y las modalidades se mantienen separados.
export function agrupaTurnos(filas: Guardia[], ahora: Date, zona: string): Guardia[] {
  const grupos = new Map<string, Guardia[]>()
  for (const g of filas) {
    if (!g.direccion || !g.municipio || tipoAtencionGuardia(g) !== 'guardia'
      || modalidadCondicional.test(normaliza(g.horario + ' ' + g.horarioDesc))) continue
    const clave = JSON.stringify([g.territorio, g.provinciaId, normaliza(g.municipio), g.cp, g.fechaTurno,
      g.direccion.toLowerCase(), g.telefono.replace(/\s/g, ''), g.lat, g.lng])
    const grupo = grupos.get(clave) || []
    grupo.push(g)
    grupos.set(clave, grupo)
  }
  const cambios = new Map<Guardia, Guardia | null>()
  const local = fechaHoraLocal(ahora, zona)
  for (const grupo of grupos.values()) {
    if (grupo.length < 2) continue
    const todos = grupo.flatMap(g => {
      const { tramos, turno24h } = datosHorario(g, ahora, zona)
      const unidos = uneTramos(tramos)
      if (turno24h || unidos.length !== 1) return []
      const [inicio, fin] = unidos[0]
      if (![inicio, fin].every(h => Number.isFinite(instanteLocal(h, zona)))) return []
      return [{ g, inicio, fin }]
    }).sort((a, b) => a.inicio.localeCompare(b.inicio))
    // No prolongar con la guardia nueva una noche anterior ya terminada. Los tramos de
    // la guardia consultada, o partidos a medianoche, sí hacen falta durante sus 24 horas
    // si otros seguidos llegan hasta ahora, sea cual sea la hora de los cortes.
    const llegaHastaAhora = (p: typeof todos[number]) => {
      if (local >= desplaza(p.inicio.slice(0, 10), 1) + p.inicio.slice(10)) return false
      let alcance = p.fin
      for (const s of todos) if (s.inicio <= alcance && s.fin > alcance) alcance = s.fin
      return alcance > local
    }
    const periodos = todos.filter(p => p.fin > local || p.fin.slice(0, 10) === p.inicio.slice(0, 10)
      || ((p.fin.endsWith(' 00:00') || p.inicio.slice(0, 10) >= (p.g.fechaTurno || local)) && llegaHastaAhora(p)))
    let anterior: typeof periodos[number] | undefined
    for (const periodo of periodos) {
      if (!anterior || anterior.fin < periodo.inicio) {
        anterior = periodo
        continue
      }
      const primera = cambios.get(anterior.g) || anterior.g
      if (periodo.fin > anterior.fin) anterior.fin = periodo.fin
      const notas = new Set([primera.horarioDesc, periodo.g.horarioDesc].filter(Boolean))
      cambios.set(anterior.g, { ...primera, horario: anterior.inicio + '-' + anterior.fin, horarioDesc: [...notas].join(' · ') })
      cambios.set(periodo.g, null)
    }
  }
  return cambios.size ? filas.flatMap(g => cambios.has(g) ? cambios.get(g) || [] : g) : filas
}

export function estadoHorarioGuardia(g: Guardia, ahora: Date, zona: string) {
  const tipo = tipoAtencionGuardia(g)
  if (tipo !== 'guardia' && tipo !== 'apertura') return desconocida
  if (modalidadCondicional.test(normaliza(g.horario + ' ' + g.horarioDesc))) return desconocida
  const { tramos, turno24h } = datosHorario(g, ahora, zona)
  if (!tramos.length) return desconocida
  for (const [a, b] of uneTramos(tramos)) {
    const inicio = instanteLocal(a, zona), fin = instanteLocal(b, zona)
    if (!Number.isFinite(inicio) || !Number.isFinite(fin) || fin <= inicio) return desconocida
    if (ahora.getTime() >= inicio && ahora.getTime() < fin) {
      // Un día de reloj local también puede durar 23 o 25 horas reales.
      const diaCompleto = Date.parse(b.replace(' ', 'T') + 'Z') - Date.parse(a.replace(' ', 'T') + 'Z') >= 86400000
      return { conocida: true, abierta: true, todoElDia: diaCompleto || turno24h === true }
    }
  }
  return { conocida: true, abierta: false, todoElDia: false }
}
