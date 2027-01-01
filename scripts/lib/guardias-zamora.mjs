// El calendario del colegio de Zamora identifica cada turno con
// «edit-<mes>-<semana>-<día de la semana>-<día>-<turno>-detalles<campo>».
// El mes llega con cero delante de enero a septiembre («01») y sin él en
// octubre, noviembre y diciembre; se aceptan las dos formas.
export function patronTurnoZamora(mes, dia, turno) {
  const m = Number(mes)
  return new RegExp('^edit-' + (m < 10 ? '0?' : '') + m + '-\\d+-\\d+-' + Number(dia) + '-' + turno + '-detalles(nombre|direccion|telefono)$')
}
