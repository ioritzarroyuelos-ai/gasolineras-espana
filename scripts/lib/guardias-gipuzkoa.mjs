// Festivos locales del colegio de Gipuzkoa.
//
// La web oficial pide los festivos de cada zona y los envía junto con la
// búsqueda de guardias. Solo le sirven para avisar de que el horario de las
// farmacias voluntarias de horario ampliado (tipo «13h») puede cambiar; esas
// farmacias no se publican aquí. La búsqueda exige el campo, pero acepta la
// lista vacía.
//
// Si esa consulta deja de responder, las guardias siguen saliendo de la
// búsqueda: se envía la lista vacía y no se vuelve a preguntar en esta pasada,
// para no esperar un tiempo de espera agotado por cada zona.
export function festivosPorZona(consultar, avisar = () => {}) {
  const vistos = new Map()
  let caido = false
  const pedir = async (zona, dia) => {
    const clave = dia + '|' + zona
    if (vistos.has(clave)) return vistos.get(clave)
    if (caido) return []
    try {
      const lista = await consultar('festivos/' + zona, { fechaInicio: dia, fechaFin: dia })
      if (!Array.isArray(lista)) throw new Error('Respuesta de festivos sin lista')
      vistos.set(clave, lista)
      return lista
    } catch (error) {
      caido = true
      avisar(error)
      return []
    }
  }
  return {
    // Festivos de las zonas de un municipio («18,18», «19,18»…), sin repetir zona.
    async deMunicipio(municipio, dia) {
      const festivos = []
      for (const zona of new Set(municipio.split(','))) festivos.push(...await pedir(zona, dia))
      return festivos
    },
    get disponible() { return !caido }
  }
}
