import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function agrupaGasolinerasPorProvincia(snapshot) {
  if (!snapshot || typeof snapshot.Fecha !== 'string' || !Array.isArray(snapshot.ListaEESSPrecio) || !snapshot.ListaEESSPrecio.length) {
    throw Error('Copia de gasolineras no válida para generar los archivos provinciales')
  }
  const { ListaEESSPrecio, ...metadatos } = snapshot
  const partes = new Map()
  for (const estacion of ListaEESSPrecio) {
    const id = estacion?.IDProvincia
    if (typeof id !== 'string' || !/^(?:0[1-9]|[1-4][0-9]|5[0-2])$/.test(id)) continue
    if (!partes.has(id)) partes.set(id, { ...metadatos, ListaEESSPrecio: [] })
    partes.get(id).ListaEESSPrecio.push(estacion)
  }
  if (!partes.size) throw Error('Copia de gasolineras sin provincias válidas')
  return partes
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const data = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data')
  const partes = agrupaGasolinerasPorProvincia(JSON.parse(await readFile(join(data, 'stations.json'), 'utf8')))
  const salida = join(data, 'stations-prov')
  await mkdir(salida, { recursive: true })
  await Promise.all([...partes].map(([id, snapshot]) => writeFile(join(salida, id + '.json'), JSON.stringify(snapshot))))
  console.log(`Gasolineras: ${partes.size} ficheros provinciales generados.`)
}
