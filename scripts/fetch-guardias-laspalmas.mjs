#!/usr/bin/env node
// v1.16 — Descarga las farmacias de guardia de Las Palmas (Gran Canaria,
// Lanzarote, Fuerteventura) desde la API WordPress publica del COF Las
// Palmas (vcomm-buscador-farmacias plugin).
//
// Fuente:
//   1. GET https://www.coflaspalmas.es/es/buscador-de-farmacias/
//      → extraer "nonce" del bloque vbf_vars + cookies de sesion
//   2. POST https://www.coflaspalmas.es/wp-admin/admin-ajax.php
//      Body: action=bearer_authentication_with_params&nonce=X
//            &vbf_req_endpoint=/farmacias-abiertas
//            &vbf_req_es_listado_geo=false
//            &vbf_req_solo_guardias=true&vbf_req_aplica_filtro_fecha=true&vbf_req_fecha=AAAA-MM-DD
//      Devuelve un JSON con TODAS las guardias del dia con coordenadas
//      nativas (lat, lng), direccion, telefono, municipio, CP, tipo y
//      ventana horaria ISO. Tipico: ~28 farmacias/dia para los 3 archipielagos.
//
// Schema input (campos relevantes):
//   { uuid, nombre, coordenadas:[lat,lng], telefono, direccion,
//     municipio, codigo_postal,
//     guardias:[{ tipo_guardia, guardia_horario_fecha_inicio,
//                 guardia_horario_fecha_fin }] }
//
// Schema output (compatible con el resto de guardias-*.json):
//   [lat, lng, direccion, poblacion, telefono, cp, horarioGuardia, horarioGuardiaDesc]
//
// Umbral defensivo:
//   - Si <5 farmacias unicas → abort.

import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fechaHoraLocal } from './lib/fechas.mjs'
import { desplazaFecha } from './lib/guardias-fetch.mjs'
import { parametrosGuardias } from './lib/guardias-vcomm.mjs'
import { compruebaRelevoLasPalmas, filasLasPalmas, turnosLasPalmas } from './lib/guardias-fuentes.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const DATA_DIR = resolve(ROOT, 'public', 'data')
const OUT_FILE = resolve(DATA_DIR, 'guardias-laspalmas.json')

const PAGE_URL = 'https://www.coflaspalmas.es/es/buscador-de-farmacias/'
const AJAX_URL = 'https://www.coflaspalmas.es/wp-admin/admin-ajax.php'
const USER_AGENT = 'cercaya-guardias/1.16 (+https://webapp-3ft.pages.dev)'

// Bbox provincia Las Palmas (Gran Canaria + Lanzarote + Fuerteventura).
// Margen amplio: La Graciosa (29.27N) y Punta Pesebre Fuerteventura (28.06N).
const BBOX_LP = { minLat: 27.6, maxLat: 29.5, minLng: -16.0, maxLng: -13.3 }

// Step 1: GET la pagina del buscador para obtener nonce + cookies. El
// nonce vive en una variable global JS:
//   <script>var vbf_vars = {"nonce":"abc123def","ajax_url":"..."};</script>
async function fetchNonceAndCookies() {
  const res = await fetch(PAGE_URL, {
    headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html' },
  })
  if (!res.ok) throw new Error(`GET pagina ${res.status}`)
  const html = await res.text()
  const m = html.match(/"nonce":"([a-f0-9]+)"/i)
  if (!m) throw new Error('nonce no encontrado en HTML')
  // Capturar cookies (Set-Cookie puede venir multiple veces).
  const setCookies = res.headers.getSetCookie?.() || []
  const cookieHeader = setCookies
    .map(c => c.split(';')[0])
    .filter(Boolean)
    .join('; ')
  return { nonce: m[1], cookie: cookieHeader }
}

// Step 2: POST al endpoint AJAX con el nonce y la sesion. Reintentos por si
// el nonce caduca o la sesion se pierde (raro).
async function fetchGuardias(nonce, cookie, fecha, attempts = 4) {
  let lastErr
  for (let i = 1; i <= attempts; i++) {
    try {
      const body = parametrosGuardias(nonce, fecha).toString()
      const headers = {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': USER_AGENT,
        'Accept': 'application/json',
        'Referer': PAGE_URL,
        'Origin': 'https://www.coflaspalmas.es',
        'X-Requested-With': 'XMLHttpRequest',
      }
      if (cookie) headers['Cookie'] = cookie
      const res = await fetch(AJAX_URL, { method: 'POST', headers, body })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const data = await res.json()
      if (!data?.success) throw new Error('respuesta no success')
      return data.data
    } catch (e) {
      lastErr = e
      console.error(`    intento ${i}/${attempts}: ${e.message}`)
      if (i < attempts) await new Promise(r => setTimeout(r, i * 3000))
    }
  }
  throw lastErr
}

// Title case Unicode-aware.
function titleCase(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/(^|[^\p{L}])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase())
}

function clean(s, max) {
  let t = String(s || '').replace(/\s+/g, ' ').trim()
  return max ? t.slice(0, max) : t
}

function parseCoord(arr) {
  if (!Array.isArray(arr) || arr.length < 2) return null
  const lat = parseFloat(arr[0])
  const lng = parseFloat(arr[1])
  if (!isFinite(lat) || !isFinite(lng)) return null
  if (lat < BBOX_LP.minLat || lat > BBOX_LP.maxLat) return null
  if (lng < BBOX_LP.minLng || lng > BBOX_LP.maxLng) return null
  return [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]
}

async function main() {
  console.log('Obteniendo nonce + cookies del COF Las Palmas...')
  const { nonce, cookie } = await fetchNonceAndCookies()

  console.log('Descargando guardias Las Palmas (POST admin-ajax.php)...')
  const local = () => fechaHoraLocal(new Date(), 'Atlantic/Canary')
  const ahora = local(), fecha = ahora.slice(0, 10)
  const lista = []
  const dias = ahora.slice(11) < '09:00' ? [fecha, desplazaFecha(fecha, -1)] : [fecha]
  for (const dia of dias) {
    lista.push(...filasLasPalmas(await fetchGuardias(nonce, cookie, dia), dia))
  }

  // Dedupe por uuid (cada uuid puede aparecer 1+ veces si hay multiples
  // ventanas horarias el mismo dia).
  const dedupe = new Map()
  for (const f of lista) {
    if (!f.uuid || !f.direccion || !f.municipio) throw new Error('Las Palmas: ficha incompleta')
    const coord = parseCoord(f.coordenadas)
    if (!coord) throw new Error('Las Palmas: ubicación sin comprobar')
    for (const { horario, nota } of turnosLasPalmas(f.guardias)) {
      const key = String(f.uuid) + '|' + nota
      if (!dedupe.has(key)) dedupe.set(key, {
        coord, nota,
        nombre: titleCase(clean(f.nombre, 80)),
        direccion: clean(f.direccion, 120),
        telefono: clean(f.telefono, 30).replace(/\s+/g, ''),
        municipio: titleCase(clean(f.municipio, 60)),
        cp: clean(f.codigo_postal, 5),
        horarios: new Set(),
      })
      if (horario) dedupe.get(key).horarios.add(horario)
    }
  }

  console.log(`  ${dedupe.size} farmacias unicas tras dedupe`)

  if (dedupe.size < 5) {
    throw new Error(`Solo ${dedupe.size} farmacias con coord validas. Abortamos.`)
  }

  const filas = []
  for (const f of dedupe.values()) {
    const dirFinal = `${f.nombre} · ${f.direccion}`
    const horarioGuardia = Array.from(f.horarios).sort().join(' / ')
    filas.push([
      f.coord[0],
      f.coord[1],
      dirFinal.slice(0, 140),
      f.municipio,
      f.telefono,
      f.cp,
      horarioGuardia,
      f.nota,
    ])
  }

  const fin = local()
  if (!fin.startsWith(fecha)) throw new Error('Cambió el día durante la consulta de Las Palmas')
  const guardias = compruebaRelevoLasPalmas(filas, fin)
  const out = {
    fecha, guardiasVerificadas: true,
    ts: new Date().toISOString(),
    source: 'coflaspalmas.es',
    sourceUrl: PAGE_URL,
    coordenadasOficiales: true,
    territorio: 'laspalmas',
    count: guardias.length,
    schema: ['lat', 'lng', 'direccion', 'poblacion', 'telefono', 'cp', 'horarioGuardia', 'horarioGuardiaDesc'],
    guardias,
  }

  mkdirSync(DATA_DIR, { recursive: true })
  writeFileSync(OUT_FILE, JSON.stringify(out))
  console.log(`OK — ${guardias.length} guardias guardadas en ${OUT_FILE}`)
}

main().catch(e => {
  console.error('ERROR:', e.message)
  process.exit(1)
})
