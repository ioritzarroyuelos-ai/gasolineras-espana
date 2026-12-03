// El listado puede repetir un turno ya identificado con una etiqueta de zona.
// Solo descartamos la copia inequívoca dentro del mismo bloque horario.
export function omiteZonaDuplicadaCordoba(filas, localidades, slug) {
  const municipiosPorDireccion = new Map()
  for (const { direccion, zona } of filas) {
    if (!direccion || !zona || /^ZONA\b/i.test(zona)) continue
    const municipio = slug(zona)
    if (!municipio) continue
    const encontrados = municipiosPorDireccion.get(direccion) ?? new Set()
    encontrados.add(municipio)
    municipiosPorDireccion.set(direccion, encontrados)
  }
  return filas.filter(({ direccion, zona }) => {
    const etiqueta = /^ZONA\s+(.+)$/i.exec(zona)
    if (!etiqueta) return true
    const municipio = slug(etiqueta[1]), encontrados = municipiosPorDireccion.get(direccion)
    return !(localidades.has(municipio) && encontrados?.size === 1 && encontrados.has(municipio))
  })
}
