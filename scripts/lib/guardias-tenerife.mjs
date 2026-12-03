// El cliente oficial trata 204 de /open/now como una consulta sin resultados.
// Un cuerpo vacío con HTTP 200 o un error siguen siendo fallos de la fuente.
export async function leerListadoTenerife(response, permitirSinResultados = false) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  if (response.status === 204 && permitirSinResultados) return []
  const data = await response.json()
  if (!Array.isArray(data)) throw new Error('Respuesta de listado inválida')
  return data
}

// Los carteles usan nueve dígitos, pero el directorio puede añadir +34.
export function telefonoColegioTenerife(valor) {
  const texto = String(valor || '').trim()
  if (!/^[+\d().\s-]+$/.test(texto)) return ''
  return /^(?:(?:0034|34))?([6789]\d{8})$/.exec(texto.replace(/\D/g,''))?.[1] || ''
}

export function ubicacionGuardiaTenerife(turno, oficina) {
  // Una misma oficina figura con dos números distintos en las fuentes del
  // Colegio. Conservamos el turno y su teléfono, no un portal ni punto incierto.
  const esTejina = turno.zona === 'VALLE GUERRA-BAJAMAR-TEJINA-TEGUESTE'
    && telefonoColegioTenerife(turno.telefono) === '922540102'
  const portal = valor => /arriba[^\d]*(\d+)/i.exec(String(valor || ''))?.[1]
  const cartel = portal(turno.direccion), directorio = portal(oficina?.direccion)
  if (esTejina && (!cartel || !directorio || cartel !== directorio)) {
    return { direccion: 'Calle Arriba (Tejina)', lat: 0, lng: 0,
      nota: 'Confirma la dirección por teléfono antes de acudir' }
  }
  return { direccion: turno.direccion, lat: Number(oficina?.latitud) || 0,
    lng: Number(oficina?.longitud) || 0, nota: '' }
}
