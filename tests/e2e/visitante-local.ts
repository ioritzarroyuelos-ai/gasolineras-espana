import { test, type APIRequestContext, type Page } from '@playwright/test'

// Un visitante por prueba e intento. Las consultas directas no pasan por page.route.
export function visitanteLocal() {
  const info = test.info()
  const target = new URL(String(info.project.use.baseURL))
  if (info.config.metadata.live === true || !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) return null
  const id = info.testId.replace(/[^a-f0-9]/gi, '').slice(-12).match(/.{1,4}/g)!.join(':')
  return { origin: target.origin, headers: { 'cf-connecting-ip': `2001:db8:${info.workerIndex.toString(16)}:${info.retry}::${id}` } }
}

export async function aislarVisitante(page: Page) {
  const local = visitanteLocal()
  if (local) await page.route(url => url.origin === local.origin && url.pathname.startsWith('/api/'), route => route.fallback({
    headers: { ...route.request().headers(), ...local.headers },
  }))
}

export async function consulta(request: APIRequestContext, url: string) {
  const local = visitanteLocal()
  if (!local) return request.get(url)
  let destino = new URL(url, local.origin)
  // Volver a comprobar el origen antes de reenviar la cabecera en un salto.
  for (let saltos = 0; saltos <= 20; saltos++) {
    if (destino.origin !== local.origin) return request.get(destino.href)
    const respuesta = await request.get(destino.href, { headers: local.headers, maxRedirects: 0 })
    const siguiente = respuesta.headers().location
    if (!siguiente || ![301, 302, 303, 307, 308].includes(respuesta.status())) return respuesta
    destino = new URL(siguiente, destino)
  }
  throw Error('Demasiadas redirecciones en la consulta local')
}
