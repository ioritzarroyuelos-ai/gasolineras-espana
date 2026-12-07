import { monitorMessage } from './lib/monitor-message.mjs'
const { CRON_TOKEN, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = process.env
const origin = process.env.PUBLIC_ORIGIN || 'https://webapp-3ft.pages.dev'
async function json(stage, url, options = {}, allowDegraded = false) {
  let res
  try { res = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) }) }
  catch { throw new Error(stage + ': sin respuesta de red') }
  if (!res.ok && !(allowDegraded && res.status === 503)) throw new Error(stage + ': HTTP ' + res.status)
  try { return await res.json() }
  catch { throw new Error(stage + ': respuesta sin JSON válido') }
}
async function main() {
  if (!CRON_TOKEN || !TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) throw new Error('Falta configuración del monitor')
  const headers = { Authorization: `Bearer ${CRON_TOKEN}` }
  const errors = await json('Lectura de errores', `${origin}/api/admin/errors?unnotified=1&limit=100`, { headers })
  let status = null
  try { status = await json('Estado público', `${origin}/api/status`, {}, true) } catch { console.warn('No se pudo consultar el estado del servicio') }
  if (!Array.isArray(errors?.errors) || !Number.isSafeInteger(Date.parse(errors.ts)))
    throw new Error('Lectura de errores: el formato no es válido')
  const fingerprints = errors.errors.map(e => e?.fingerprint)
  if (fingerprints.some(f => typeof f !== 'string' || !/^[a-f0-9]{1,16}$/.test(f)))
    throw new Error('Lectura de errores: firmas no válidas')
  const message = monitorMessage(errors.errors, status, new Date().toISOString(), origin)
  const sent = await json('Envío a Telegram', `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: message, disable_web_page_preview: true }),
  })
  if (sent.ok !== true) throw new Error('Telegram no confirmó la entrega')
  if (fingerprints.length) {
    const q = new URLSearchParams({ fingerprints: fingerprints.join(','), before: String(Date.parse(errors.ts)) })
    await json('Acuse en D1', `${origin}/api/admin/errors/ack?${q}`, { method: 'POST', headers })
  }
  console.log(`Monitor entregado; ${fingerprints.length} errores reconocidos`)
}
main().catch(error => {
  // Solo diagnósticos generados aquí: nunca imprimir URLs, tokens ni cuerpos.
  const detail = /^(Lectura de errores|Envío a Telegram|Acuse en D1): (HTTP [1-5]\d{2}|sin respuesta de red|respuesta sin JSON válido|el formato no es válido|firmas no válidas)$/.test(error?.message)
    ? error.message
    : error?.message === 'Falta configuración del monitor' || error?.message === 'Telegram no confirmó la entrega'
      ? error.message : 'error interno no clasificado'
  console.error('ERROR: ' + detail)
  process.exitCode = 1
})
