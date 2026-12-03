import { expect, test } from 'vitest'
import { omiteZonaDuplicadaCordoba } from '../scripts/lib/guardias-cordoba-zonas.mjs'

const localidades = new Set(['obejo', 'cordoba', 'encinas-reales'])
const slug = texto => texto.toLowerCase().replaceAll(' ', '-')
const fila = (direccion, zona) => ({ direccion, zona })
const filtra = filas => omiteZonaDuplicadaCordoba(filas, localidades, slug)

test('elimina una sola copia de zona con la misma dirección y municipio inequívoco', () => {
  const exacta = fila('FRANCISCO AMIAN, S/N', 'OBEJO')
  const zona = fila(exacta.direccion, 'ZONA OBEJO')
  expect(filtra([zona, exacta])).toEqual([exacta])
  expect(filtra([zona])).toEqual([zona])
  const otroMunicipio = fila(exacta.direccion, 'OTRO MUNICIPIO')
  expect(filtra([exacta, otroMunicipio, zona])).toEqual([exacta, otroMunicipio, zona])
  const otraDireccion = fila('PLAZUELAS, 19', 'ZONA ENCINAS REALES')
  expect(filtra([fila('PLAZUELA,19', 'ENCINAS REALES'), otraDireccion])).toContain(otraDireccion)
})
