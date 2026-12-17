// CartoCiudad no interpreta de forma fiable la dirección postal completa del
// Ministerio. Consultamos vía/portal y localidad; el CP se contrasta después.
const limpia = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const vias = /^(?:barrio|auzunea|auzoa|calle|kalea|avenida|etorbidea|plaza|enparantza|carretera|paseo|camino|travesia|rua|carrer|avinguda|placa|urbanizacion|lugar)\s+/

const municipio = value => limpia(String(value || '').replace(/^(.+),\s*(el|la|los|las|l['’])$/i, '$2 $1'))

function partes(direccion) {
  const clean = direccion.trim().replace(/\s*[,]?\s+s\s*\/\s*n\.?$/i, '')
  const number = clean.match(/(?:,\s*(?:(?:n[º°o.]|n[uú]m\.?|n[uú]mero)\s*)?|\s+(?:(?:n[º°o.]|n[uú]m\.?|n[uú]mero)\s*)?)(\d+[a-z]?)\s*$/i)
  const street = (number ? clean.slice(0, number.index) : clean).trim()
  return { street, road: limpia(street).replace(vias, '').replace(/^(?:de las|de los|de la|del|de)\s+/, ''), portal: number?.[1].toLowerCase() ?? null }
}

export function preparaDireccionSalud(ficha) {
  if (!ficha.direccion || !ficha.municipio) return null
  const p = partes(ficha.direccion)
  if (p.road.length < 3) return null
  return { ...p, query: [p.street, p.portal, ficha.municipio.replace(/^(.+),\s*(el|la|los|las|l['’])$/i, '$2 $1')].filter(Boolean).join(' ') }
}

export function coincideDireccionSalud(ficha, expected, candidate) {
  if (!candidate || !['portal', 'callejero'].includes(candidate.type)
    || !candidate.muni || municipio(candidate.muni) !== municipio(ficha.municipio)
    || candidate.countryCode && candidate.countryCode !== '011'
    || ficha.cp && candidate.postalCode !== ficha.cp
    || typeof candidate.address !== 'string') return false
  const actual = partes(candidate.address.split(',')[0])
  if (actual.road !== expected.road) return false
  if (expected.portal) return candidate.type === 'portal' && candidate.noNumber !== true
    && String(candidate.portalNumber ?? actual.portal ?? '').toLowerCase() === expected.portal
  // No asignar un portal arbitrario a una ficha sin número.
  return candidate.type === 'callejero' || candidate.noNumber === true
}

// Sólo se enriquecen fichas del catálogo nacional, no se crean ni se fusionan
// centros. El vínculo del PAC sin dirección se verificó en ambas fuentes:
// https://www.osakidetza.eus/osi-barrualde-galdakao-puntos-atencion-continuada/webosk00-cercon/es/
export function ubicacionesSaludEuskadi(items, geo) {
  const verified = new Map()
  if (geo?.type !== 'FeatureCollection' || !Array.isArray(geo.features)
    || geo.features.length < 250 || geo.features.length > 2000) return verified
  const byTown = new Map(), ids = new Set()
  for (const f of geo.features) {
    const p = f?.properties, [lon, lat] = Array.isArray(f?.geometry?.coordinates) ? f.geometry.coordinates : []
    if (f?.type !== 'Feature' || f.geometry?.type !== 'Point' || !p?.codigodelcentro
      || !p.municipio || !p.tipodecentro || ids.has(p.codigodelcentro)) continue
    ids.add(p.codigodelcentro)
    if (!Number.isFinite(lat) || lat < 42.4 || lat > 43.5 || !Number.isFinite(lon) || lon < -3.5 || lon > -1.6) continue
    const key = municipio(p.municipio)
    const group = byTown.get(key) || []
    group.push({ p, lat, lon }); byTown.set(key, group)
  }
  if (ids.size < 250) return verified
  for (const item of items) {
    const candidates = byTown.get(municipio(item.municipio))
    if (!candidates || !/^(?:alava|araba|vizcaya|bizkaia|guipuzcoa|gipuzkoa)(?:\s|\/|$)/.test(limpia(item.provincia))) continue
    const expected = preparaDireccionSalud(item), type = limpia(item.tipo)
    const matches = candidates.filter(({ p }) => {
      if (item.id === 'salud-urg-4144') {
        return municipio(item.municipio) === 'durango' && limpia(item.nombre) === 'centro salud landako'
          && type.includes('pac') && p.codigodelcentro === 'entity89760C09' && p.tipodecentro === 'PAC'
          && p.codigopostal === '48200' && limpia(p.direccion).includes('arripausueta 1')
      }
      const compatible = type === 'centro salud' ? p.tipodecentro === 'Centro de Salud'
        : type.startsWith('consultorio') ? p.tipodecentro === 'Consultorio' : false
      if (!compatible || !expected?.portal || !item.cp || item.cp !== p.codigopostal || typeof p.direccion !== 'string') return false
      const postal = p.direccion.split(',').slice(0, 2).join(',')
      const actual = partes(postal)
      return actual.road === expected.road && actual.portal === expected.portal
    })
    if (matches.length === 1) {
      const [{ lat, lon }] = matches
      verified.set(item.id, { lat, lon, precisionUbicacion: 'oficial-euskadi' })
    }
  }
  return verified
}
