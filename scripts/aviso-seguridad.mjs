#!/usr/bin/env node
// Avisa por Telegram cuando la revisión diaria de seguridad falla. Mientras tanto
// los datos se siguen publicando (scripts/solo-datos.mjs) y el código queda parado.
import { pathToFileURL } from 'node:url'

const NOMBRES = { 'npm-audit': 'npm audit', 'osv-scan': 'OSV-Scanner', gitleaks: 'gitleaks' }

/**
 * @param {Record<string, {result?: string}>} trabajos El contexto «needs» de GitHub Actions.
 * @param {string} [url]
 * @returns {string | null} El mensaje, o null si no hay nada que avisar.
 */
export function avisoSeguridad(trabajos, url) {
  const fallidos = Object.entries(trabajos ?? {}).filter(([, t]) => t?.result !== 'success' && t?.result !== 'skipped').map(([id]) => NOMBRES[id] ?? id)
  if (!fallidos.length) return null
  return ['⚠️ España Útil: la revisión diaria de seguridad ha fallado en ' + fallidos.join(', ') + '.',
    'Los datos se siguen publicando. Los cambios de código quedan parados hasta resolverlo.', url].filter(Boolean).join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { RESULTADOS, RUN_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = process.env
  const mensaje = avisoSeguridad(JSON.parse(RESULTADOS || '{}'), RUN_URL)
  if (!mensaje) console.log('La revisión diaria ha terminado bien: no hay aviso.')
  else if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) console.log('::warning::TELEGRAM_* no configurado: no se envía el aviso')
  else {
    try {
      const respuesta = await fetch(`${process.env.TELEGRAM_API || 'https://api.telegram.org'}/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST', signal: AbortSignal.timeout(15000),
        body: new URLSearchParams({ chat_id: TELEGRAM_CHAT_ID, text: mensaje, disable_web_page_preview: 'true' }),
      })
      if (!respuesta.ok) throw Error(`HTTP ${respuesta.status}`)
      console.log('Aviso enviado.')
    } catch (error) { console.log(`::warning::No se pudo enviar el aviso por Telegram: ${error?.name === 'TimeoutError' ? 'sin respuesta' : String(error?.message).slice(0, 40)}`) }
  }
}
