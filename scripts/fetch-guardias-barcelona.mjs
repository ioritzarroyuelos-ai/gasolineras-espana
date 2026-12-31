#!/usr/bin/env node
// Descarga las farmacias de guardia de la provincia de Barcelona desde
// farmaguia.net (web del COF Barcelona).
//
// El listado único /desktop/data.html?a=posicio responde 404. El sitio nuevo
// llama a /desktop/api/pharmacies y entrega las 500 farmacias más cercanas al
// punto pedido. El robot recorre la provincia por puntos hasta cubrirla
// (scripts/lib/guardias-barcelona.mjs), despacio y sin reintentos: el cupo
// anunciado es 60 por minuto y parece compartido con los visitantes, así que
// se deja una pausa entre consultas y se espera si queda poco. Cualquier
// respuesta que no sea 200 (un 403 puede ser un bloqueo anti-bot; la
// privacidad cita Cloudflare Turnstile) detiene el recorrido. No se envían
// cookies ni un identificador de navegador.
//
// Solo se sustituye la copia si el recorrido cubre la provincia entera y
// reúne el directorio (más de 999 farmacias). Si no, se mantiene el fichero
// anterior y la incidencia explica la causa.

import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fechaMadrid, USER_AGENT } from './lib/guardias-fetch.mjs'
import { barrerDirectorio, leerDirectorio, copiaConIncidencia, INCIDENCIA_COBERTURA, DETALLE_COBERTURA } from './lib/guardias-barcelona.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = process.env.GUARDIAS_OUT_DIR || resolve(__dirname, '..', 'public', 'data')
const OUT_FILE = resolve(DATA_DIR, 'guardias-barcelona.json')

// El servidor ignora los bordes del recuadro y ordena por cercanía al punto.
const apiUrl = (lat, lng) => `https://www.farmaguia.net/desktop/api/pharmacies?lat=${lat}&lng=${lng}&lasw=41.20&losw=1.35&lane=42.45&lone=2.95&open=0`
const PAUSA_MS = 4000, CUPO_MINIMO = 20, ESPERA_CUPO_MS = 45_000
const espera = ms => new Promise(r => setTimeout(r, ms))
let primera = true
const REFERER = 'https://www.farmaguia.net/desktop/ca'

function guardarIncidenciaFija() {
  let prev = null
  try { prev = JSON.parse(readFileSync(OUT_FILE, 'utf8')) } catch { /* sin copia previa */ }
  if (!prev || JSON.stringify(prev.incidencias) === JSON.stringify([INCIDENCIA_COBERTURA])) return
  const tmp = OUT_FILE + '.tmp'
  writeFileSync(tmp, JSON.stringify(copiaConIncidencia(prev, DETALLE_COBERTURA)))
  renameSync(tmp, OUT_FILE)
}

function conservar(detalle) {
  guardarIncidenciaFija()
  console.error(INCIDENCIA_COBERTURA)
  if (detalle) console.error(detalle)
  process.exit(1)
}

async function fetchDirectorio(lat, lng) {
  if (!primera) await espera(PAUSA_MS)
  primera = false
  const res = await fetch(apiUrl(lat, lng), {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: REFERER,
    },
    signal: AbortSignal.timeout(20_000),
  })
  const limit = res.headers.get('x-ratelimit-limit')
  const remaining = res.headers.get('x-ratelimit-remaining')
  if (!res.ok) {
    await res.body?.cancel().catch(() => {})
    const cuota = limit ? ` Cuota ${remaining ?? '?'}/${limit}.` : ''
    throw new Error(`HTTP ${res.status}.${cuota}`)
  }
  // El cupo es por minuto: si queda poco, se deja pasar antes de seguir.
  if (remaining !== null && Number(remaining) < CUPO_MINIMO) await espera(ESPERA_CUPO_MS)
  return res.json()
}

async function main() {
  const fecha = fechaMadrid()
  console.log('Descargando directorio provincial de farmacias (farmaguia.net)...')
  let payload
  try {
    payload = await barrerDirectorio(fetchDirectorio)
    console.log(`  ${payload.total} farmacias en ${payload.consultas} consultas`)
  } catch (e) {
    conservar(e instanceof Error ? e.message : String(e))
  }
  let mapeo
  try {
    mapeo = leerDirectorio(payload)
  } catch (e) {
    conservar(e instanceof Error ? e.message : String(e))
  }
  if (mapeo.descartadasCoord > 0) {
    console.log(`  ${mapeo.descartadasCoord} registros descartados por coords fuera del bbox provincial`)
  }
  console.log(`  ${mapeo.filas.length} farmacias de guardia`)
  if (fechaMadrid() !== fecha) conservar('Cambio de día durante la consulta.')

  const out = {
    ts: new Date().toISOString(),
    source: 'farmaguia.net',
    territorio: 'barcelona',
    guardiasVerificadas: true,
    fecha,
    count: mapeo.filas.length,
    schema: ['lat', 'lng', 'direccion', 'poblacion', 'telefono', 'cp', 'horarioGuardia', 'horarioGuardiaDesc'],
    guardias: mapeo.filas,
  }
  mkdirSync(DATA_DIR, { recursive: true })
  const tmp = OUT_FILE + '.tmp'
  writeFileSync(tmp, JSON.stringify(out))
  renameSync(tmp, OUT_FILE)
  console.log(`OK — ${mapeo.filas.length} guardias guardadas en ${OUT_FILE}`)
}

main().catch(e => {
  console.error('ERROR:', e.message)
  process.exit(1)
})
