// Estas indicaciones también aparecen en las copias anteriores a la separación de avisos.
export function avisoExencion(horario) {
  if (!/\b(?:exent[ao] (?:de (?:la )?)?guardia|sin guardia|no (?:hace|realiza|presta) guardia)\b/i.test(horario)) return ''
  if (/\bacuda a (?:la )?farmacia o (?:al )?PAC\b/i.test(horario)) return 'La farmacia está exenta de guardia. El colegio indica que acudas a la farmacia o al punto de atención continuada (PAC) más cercano.'
  return 'La farmacia está exenta de guardia.' + (/\bacuda a(?:l)? PAC\b/i.test(horario)
    ? ' El colegio indica que acudas al punto de atención continuada (PAC).' : '')
}

// Se comprueba el listado entero antes de retirar turnos ya finalizados.
export function puntosDudososCLM(filas) {
  const direcciones = new Map()
  const dudosos = new Set(['39.8668053,-3.934769'])
  for (const fila of filas) {
    if (!Array.isArray(fila)) continue
    const punto = Number(fila[0]) + ',' + Number(fila[1])
    const calle = String(fila[2]).split('·').pop().trim().toUpperCase()
    if (direcciones.has(punto) && direcciones.get(punto) !== calle) dudosos.add(punto)
    direcciones.set(punto, calle)
  }
  return dudosos
}
