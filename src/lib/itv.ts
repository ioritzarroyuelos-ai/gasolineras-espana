// Estaciones de ITV por provincia y municipio.
// El robot conserva el documento y la fecha de cada fuente por separado.

import { slugifyMunicipio } from './municipios'
import { PROVINCIAS } from './provincias'
import { corrigeFichaItv } from '../../scripts/lib/itv-correcciones.mjs'
import type { MunicipioLista } from '../../scripts/lib/tiempo.mjs'
import { rutaMunicipioTiempo } from './tiempo-municipios'

export interface EstacionITV {
  id: string
  codigo?: string
  prov: string        // codigo INE de provincia, 2 digitos
  mun: string
  dir: string
  cp: string
  tel: string
  op: string          // operador (Applus, Itevelesa, Veiasa...)
  lat: number | null  // la fuente valenciana no publica coordenadas
  lng: number | null
  lineas: number | null
  horario: string
  fuente: string
  nombre?: string
  aliasMunicipios?: string[]
  municipioFuente?: string
  municipioVerificadoEn?: string
  municipioFuenteUrl?: string
  citaVerificadoEn?: string
  webVerificadoEn?: string
  verificadoEn?: string
  publicadoEn?: string
  fuenteUrl?: string
  citaUrl?: string
  webUrl?: string
  contactoVerificadoEn?: string
  contactoFuente?: string
  contactoFuenteUrl?: string
  ubicacionVerificadoEn?: string
  ubicacionFuente?: string
  ubicacionFuenteUrl?: string
  direccionVerificadoEn?: string
  direccionFuenteUrl?: string
  operadorVerificadoEn?: string
  operadorFuenteUrl?: string
}

export interface FuenteItvEstado {
  id: string
  nombre: string
  url: string
  consultado: string
  publicado?: string
  estado: 'actualizada' | 'conservada'
  ultimoExito?: string
  error?: string
}

export interface ItvFile {
  v?: number
  generatedAt?: string
  fuentes?: string[]
  fuentesEstado?: FuenteItvEstado[]
  total?: number
  estaciones?: EstacionITV[]
}

export interface MunicipioITV {
  slug: string
  name: string
  count: number
}

export interface ProvinciaITV {
  id: string
  slug: string
  name: string
  count: number
}

const PROV_BY_SLUG = new Map(PROVINCIAS.map(p => [p.slug, p]))
const PROV_BY_ID = new Map(PROVINCIAS.map(p => [p.id, p]))

export function provinciaPorSlug(slug: string | undefined) {
  return slug ? PROV_BY_SLUG.get(slug) ?? null : null
}

// Los municipios llegan en mayusculas ("VILA-REAL", "SANTA CRUZ DE TENERIFE").
// Para <h1> y <title> queda mejor en formato titulo, con las particulas en
// minuscula. Misma regla que en src/lib/guardias.ts.
const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'i', "d'", 'da', 'do', 'dos', 'das'])

export function normalizaNombreMunicipio(raw: string): string {
  const s = String(raw || '').trim().toLowerCase()
  if (!s) return ''
  return s.split(/\s+/).map((w, i) => {
    if (i > 0 && MINUSCULAS.has(w)) return w
    return w.charAt(0).toUpperCase() + w.slice(1)
  }).join(' ')
}

export function parseItv(file: ItvFile | null): EstacionITV[] {
  if (!file || !Array.isArray(file.estaciones)) return []
  return file.estaciones.filter(e => e && typeof e.prov === 'string').map(e => corrigeFichaItv(e))
}

export function estacionesDeProvincia(todas: EstacionITV[], provinciaId: string): EstacionITV[] {
  return todas.filter(e => e.prov === provinciaId)
}

// La ficha principal manda. Sólo se usan los nombres anteriores si el catálogo
// no reconoce el principal y todos los nombres reconocidos apuntan al mismo sitio.
export function agrupaItv(deProvincia: EstacionITV[], catalogoProvincia: MunicipioLista[] = []) {
  const resueltas = new Map<string, MunicipioLista | undefined>()
  function resuelve(nombres: string[]) {
    const lugares = new Set<MunicipioLista>()
    for (const nombre of nombres) {
      for (const parte of nombre.includes('/') ? [nombre, ...nombre.split('/')] : [nombre]) {
        const slug = slugifyMunicipio(parte)
        if (!resueltas.has(slug)) resueltas.set(slug, rutaMunicipioTiempo(catalogoProvincia, slug)?.municipio)
        const lugar = resueltas.get(slug)
        if (lugar) lugares.add(lugar)
      }
    }
    return lugares
  }
  const porSlug = new Map<string, EstacionITV[]>()
  const nombres = new Map<string, string>()
  const anteriores = new Map<string, Set<string>>()
  for (const e of deProvincia) {
    if (!e.mun) continue
    const principal = resuelve([e.mun])
    const candidatos = principal.size ? principal : resuelve(e.aliasMunicipios || [])
    const municipio = candidatos.size === 1 ? [...candidatos][0] : undefined
    const slug = municipio?.slug || slugifyMunicipio(e.mun)
    if (!slug) continue
    if (!porSlug.has(slug)) {
      porSlug.set(slug, [])
      nombres.set(slug, municipio?.nombre || normalizaNombreMunicipio(e.mun))
    }
    porSlug.get(slug)!.push(e)
    for (const nombre of [e.mun, ...(e.aliasMunicipios || [])]) {
      const previo = slugifyMunicipio(nombre)
      if (!anteriores.has(previo)) anteriores.set(previo, new Set())
      anteriores.get(previo)!.add(slug)
    }
  }
  const municipios = Array.from(porSlug, ([slug, lista]) => ({ slug, name: nombres.get(slug)!, count: lista.length }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  return { municipios, porSlug, anteriores }
}

export function estacionesDeMunicipio(deProvincia: EstacionITV[], munSlug: string, catalogoProvincia?: MunicipioLista[]): EstacionITV[] {
  return agrupaItv(deProvincia, catalogoProvincia).porSlug.get(munSlug) || []
}

export function municipiosConItv(deProvincia: EstacionITV[], catalogoProvincia?: MunicipioLista[]): MunicipioITV[] {
  return agrupaItv(deProvincia, catalogoProvincia).municipios
}

// Provincias con estacion, ordenadas por nombre. Para el indice de /itv/.
export function provinciasConItv(todas: EstacionITV[]): ProvinciaITV[] {
  const cuenta = new Map<string, number>()
  for (const e of todas) cuenta.set(e.prov, (cuenta.get(e.prov) || 0) + 1)
  const out: ProvinciaITV[] = []
  for (const [id, count] of cuenta) {
    const p = PROV_BY_ID.get(id)
    if (!p) continue
    out.push({ id, slug: p.slug, name: p.name, count })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

export function telefonosItv(t: string): Array<{ texto: string; href: string }> {
  const numeros = new Set<string>()
  for (const parte of String(t || '').split(/[/,;|\n]+|\s+y\s+/i)) {
    const limpio = parte.replace(/[^0-9+]/g, '')
    const nacional = limpio.replace(/^(?:\+34|0034)/, '')
    if (/^[6789]\d{8}$/.test(nacional)) numeros.add(nacional)
  }
  return [...numeros].map(n => ({ texto: n.slice(0, 3) + ' ' + n.slice(3, 6) + ' ' + n.slice(6), href: 'tel:' + n }))
}

// Los datos externos nunca pueden introducir enlaces que ejecuten código.
export function enlaceOficialItv(value?: string): string {
  if (!value) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch { return '' }
}

export function mapsHref(e: EstacionITV): string {
  if (e.lat != null && e.lng != null && Number.isFinite(e.lat) && Number.isFinite(e.lng) && e.lat >= 27 && e.lat <= 44 && e.lng >= -19 && e.lng <= 5) {
    return 'https://www.google.com/maps/dir/?api=1&destination=' + e.lat + ',' + e.lng
  }
  const direccion = [e.dir, e.direccionVerificadoEn && e.cp, e.mun].filter(Boolean).join(' ')
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(direccion)
}
