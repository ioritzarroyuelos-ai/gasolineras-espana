// Directorio de Farmaguia (COF Barcelona). El listado antiguo
// /desktop/data.html?a=posicio respondía 404. El cliente nuevo pide
// GET /desktop/api/pharmacies (recuadro) o /desktop/api/pharmacies-by-position
// (las N más cercanas). Los campos son los mismos en minúscula: guardia,
// adreca, horari, latitud, longitud, nom, telefon, numeroFarmacia.
//
// Una respuesta de posición o de recuadro no demuestra la provincia: el
// servidor rechaza limit=100 (422 validation.max.numeric) y el recuadro
// devuelve como máximo las 500 más cercanas al punto (total = 500). Hasta
// que llegue el directorio entero, como antes (>999 fichas), no se publica.

export const MIN_DIRECTORIO = 1000
export const MIN_GUARDIAS = 10
export const MAX_GUARDIAS = 500
export const BBOX = { minLat: 41.20, maxLat: 42.45, minLng: 1.35, maxLng: 2.95 }

export const HECHOS_FARMAGUIA = 'Farmaguia responde 404 en /desktop/data.html. GET /desktop/api/pharmacies devuelve como máximo las farmacias más cercanas al punto pedido, y pharmacies-by-position rechaza limit=100 con 422 validation.max.numeric (X-RateLimit-Limit: 60).'
export const COLA_COPIA = 'Se conserva la última copia completa y no se publica un listado parcial.'
// Texto fijo. La causa publicada no incorpora el cuerpo ni las cabeceras de la respuesta.
export const DETALLE_COBERTURA = 'La consulta no ha devuelto el directorio provincial (más de 999 farmacias).'

export function textoIncidencia(detalle) {
  return `${String(detalle || '').trim()} ${HECHOS_FARMAGUIA} ${COLA_COPIA}`.trim()
}

export const INCIDENCIA_COBERTURA = textoIncidencia(DETALLE_COBERTURA)

export function farmaciasDelPayload(payload) {
  if (Array.isArray(payload?.farmacias)) return payload.farmacias
  if (Array.isArray(payload?.data)) return payload.data
  return null
}

export function motivoCobertura(payload) {
  const lista = farmaciasDelPayload(payload)
  if (!lista) return 'La respuesta no trae el directorio de farmacias.'
  const total = payload?.total
  const totalNum = typeof total === 'number' && Number.isFinite(total) ? total : null
  if (totalNum != null && totalNum !== lista.length) {
    return `El listado viene cortado: declara total ${totalNum} y trae ${lista.length}.`
  }
  if (lista.length < MIN_DIRECTORIO) {
    const cifra = totalNum != null ? ` (total ${totalNum})` : ''
    return `La consulta a Farmaguia solo ha devuelto ${lista.length} farmacias${cifra}, por debajo del directorio provincial (más de ${MIN_DIRECTORIO - 1}).`
  }
  return null
}

function campo(f, lower, upper) {
  if (!f || typeof f !== 'object') return undefined
  if (lower in f && f[lower] != null) return f[lower]
  if (upper in f && f[upper] != null) return f[upper]
  return undefined
}

export function esGuardia(f) {
  const v = f && ('guardia' in f || 'Guardia' in f) ? (f.guardia ?? f.Guardia) : undefined
  return v === '1' || v === 1 || v === true
}

export function titleCase(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/(^|[^\p{L}])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase())
}

export function clean(s, max) {
  const t = String(s || '').replace(/\s+/g, ' ').trim()
  return max ? t.slice(0, max) : t
}

export function parseCoord(rawLat, rawLng) {
  const lat = parseFloat(rawLat)
  const lng = parseFloat(rawLng)
  if (!isFinite(lat) || !isFinite(lng)) return null
  if (lat < BBOX.minLat || lat > BBOX.maxLat) return null
  if (lng < BBOX.minLng || lng > BBOX.maxLng) return null
  return [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]
}

// "CL RAMBLES,98  , 08002, BARCELONA" → { calle, cp, ciudad }
export function parseAdreca(raw) {
  const s = clean(raw, 200)
  if (!s) return { calle: '', cp: '', ciudad: '' }
  const partes = s.split(',').map(p => p.trim()).filter(Boolean)
  let cp = ''
  let ciudad = ''
  let cpIdx = -1
  for (let i = partes.length - 1; i >= 0; i--) {
    if (/^\d{5}$/.test(partes[i])) {
      cp = partes[i]
      cpIdx = i
      break
    }
  }
  if (cpIdx >= 0 && cpIdx < partes.length - 1) {
    ciudad = partes.slice(cpIdx + 1).join(', ')
  } else if (cpIdx === -1 && partes.length >= 2) {
    ciudad = partes[partes.length - 1]
  }
  const calleParts = cpIdx >= 0 ? partes.slice(0, cpIdx) : partes.slice(0, -1)
  return { calle: calleParts.join(', ').trim(), cp, ciudad: titleCase(ciudad) }
}

export function mapearGuardias(lista) {
  const dedupe = new Map()
  let descartadasCoord = 0
  for (const f of lista || []) {
    if (!esGuardia(f)) continue
    const coord = parseCoord(campo(f, 'latitud', 'Latitud'), campo(f, 'longitud', 'Longitud'))
    if (!coord) {
      descartadasCoord++
      continue
    }
    const nom = campo(f, 'nom', 'Nom')
    const adreca = campo(f, 'adreca', 'Adreca')
    const numero = campo(f, 'numeroFarmacia', 'NumeroFarmacia')
    const key = String(numero || `${nom}|${adreca}`)
    if (dedupe.has(key)) continue
    const adr = parseAdreca(adreca)
    const horari = clean(campo(f, 'horari', 'Horari'))
    dedupe.set(key, [
      coord[0],
      coord[1],
      `${titleCase(clean(nom, 80))} · ${adr.calle}`.slice(0, 140),
      adr.ciudad,
      clean(campo(f, 'telefon', 'Telefon'), 30).replace(/\s+/g, ''),
      adr.cp,
      horari.toUpperCase() === '24H' ? 'Guardia de 24 horas' : '',
      '',
    ])
  }
  return { filas: [...dedupe.values()], descartadasCoord }
}

export function leerDirectorio(payload) {
  const motivo = motivoCobertura(payload)
  if (motivo) throw new Error(motivo)
  const lista = farmaciasDelPayload(payload)
  const guardiaRaw = lista.filter(esGuardia)
  if (guardiaRaw.length < MIN_GUARDIAS) {
    throw new Error(`Solo ${guardiaRaw.length} guardias. Esperado >30. Abortamos.`)
  }
  if (guardiaRaw.length > MAX_GUARDIAS) {
    throw new Error(`Sospechoso: ${guardiaRaw.length} guardias. Max razonable ~150. Abortamos.`)
  }
  const mapeo = mapearGuardias(lista)
  if (mapeo.filas.length < MIN_GUARDIAS) {
    throw new Error(`Solo ${mapeo.filas.length} farmacias con coord validas. Abortamos.`)
  }
  return mapeo
}

export function copiaConIncidencia(file, texto) {
  if (!file || !Array.isArray(file.guardias) || file.guardias.length === 0) {
    throw new Error('No hay copia válida que conservar')
  }
  const causa = textoIncidencia(texto)
  return { ...file, incidencias: [causa] }
}

// --- Barrido por zonas -------------------------------------------------
// El servicio entrega las 500 farmacias más cercanas al punto pedido, con su
// distancia. Una respuesta completa (500) demuestra todo lo que hay dentro
// del radio de la más lejana; una más corta, el directorio entero. Se pide
// por puntos hasta que esos círculos cubren la provincia. Si no se cubre
// dentro del tope de consultas, no se publica nada.
export const TOPE_RESPUESTA = 500
export const MAX_CONSULTAS = 55
const PASO_LAT = 0.005
// Media diagonal de una celda de la rejilla, más un margen para redondeos.
const MARGEN_M = 450

export function distanciaM(lat1, lng1, lat2, lng2) {
  const rad = g => g * Math.PI / 180
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2
  return 2 * 6371008.8 * Math.asin(Math.sqrt(a))
}

export function rejillaProvincia(bbox = BBOX) {
  const pasoLng = PASO_LAT / Math.cos((bbox.minLat + bbox.maxLat) / 2 * Math.PI / 180)
  const puntos = []
  for (let lat = bbox.minLat; lat <= bbox.maxLat + 1e-9; lat += PASO_LAT) {
    for (let lng = bbox.minLng; lng <= bbox.maxLng + 1e-9; lng += pasoLng) puntos.push([Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5])
  }
  return puntos
}

export async function barrerDirectorio(consulta, { maxConsultas = MAX_CONSULTAS, puntos = rejillaProvincia() } = {}) {
  const fichas = new Map()
  let pendientes = puntos, consultas = 0
  while (pendientes.length) {
    if (consultas >= maxConsultas) throw new Error(`El barrido no ha cubierto la provincia en ${maxConsultas} consultas.`)
    // Se empieza por una esquina y se sigue por el centro de lo que queda sin cubrir.
    const [lat, lng] = pendientes[consultas ? pendientes.length >> 1 : 0]
    const payload = await consulta(lat, lng), lista = farmaciasDelPayload(payload)
    consultas++
    if (!lista) throw new Error('La respuesta no trae el directorio de farmacias.')
    if (lista.length > TOPE_RESPUESTA) throw new Error(`Respuesta inesperada: ${lista.length} farmacias en una consulta.`)
    if (typeof payload.total === 'number' && payload.total !== lista.length) throw new Error(`El listado viene cortado: declara total ${payload.total} y trae ${lista.length}.`)
    // Solo la primera respuesta puede ser el directorio entero: una corta después
    // de una completa contradice que el servicio entregue siempre las más cercanas.
    if (lista.length < TOPE_RESPUESTA && consultas > 1) throw new Error(`Respuesta corta inesperada: ${lista.length} farmacias tras una consulta completa.`)
    let lejana = 0
    for (const f of lista) {
      const numero = campo(f, 'numeroFarmacia', 'NumeroFarmacia')
      fichas.set(String(numero || `${campo(f, 'nom', 'Nom')}|${campo(f, 'adreca', 'Adreca')}`), f)
      const dicha = Number(campo(f, 'distancia', 'Distancia'))
      const medida = distanciaM(lat, lng, Number(campo(f, 'latitud', 'Latitud')), Number(campo(f, 'longitud', 'Longitud')))
      // La distancia declarada tiene que ser la real desde el punto pedido.
      if (!Number.isFinite(dicha) || !Number.isFinite(medida) || Math.abs(dicha - medida) > 50) throw new Error('El servicio no confirma la distancia de sus resultados; no se puede demostrar la cobertura.')
      // El radio solo demuestra la cobertura si la lista llega de cerca a lejos.
      if (dicha < lejana) throw new Error('El servicio no entrega los resultados por cercanía; no se puede demostrar la cobertura.')
      lejana = dicha
    }
    // Menos del tope: el servicio ha entregado todo lo que tiene.
    if (lista.length < TOPE_RESPUESTA) { pendientes = []; break }
    const radio = lejana - MARGEN_M
    if (!(radio > 0)) throw new Error('Zona demasiado densa para demostrar la cobertura.')
    pendientes = pendientes.filter(p => distanciaM(lat, lng, p[0], p[1]) > radio)
  }
  return { data: [...fichas.values()], total: fichas.size, consultas }
}

// Ritmo de las consultas: una pausa entre peticiones y otra más larga si el
// cupo por minuto que anuncia el servicio está bajo. La espera va antes de la
// siguiente petición, con la respuesta anterior ya leída.
export function consultaPausada(pedir, { espera, pausaMs = 4000, cupoMinimo = 20, esperaCupoMs = 45_000 } = {}) {
  let siguiente = 0
  return async (lat, lng) => {
    if (siguiente) await espera(siguiente)
    const { payload, restante } = await pedir(lat, lng)
    siguiente = restante !== null && restante !== undefined && Number(restante) < cupoMinimo ? esperaCupoMs : pausaMs
    return payload
  }
}
