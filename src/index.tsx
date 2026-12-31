import { Hono } from 'hono'
import { originAllowed } from './lib/pure'
import { APP_VERSION } from './lib/version'
import { runDailyIngest, runWeeklyPurge } from './lib/history-cron'
// Infra compartida del servidor en src/lib/runtime.ts. index solo usa lo del
// middleware /api/* (originAllowed/ALLOWED_ORIGINS/apiLimiter/clientKey/slog), el cron
// (authorizeCron) y el handler de errores (slog). El resto de la infra la importan
// directamente los modulos de ruta. Los tipos del snapshot se re-exportan para ellos.
import { slog, clientKey, apiLimiter, ALLOWED_ORIGINS, authorizeCron, genNonce, pageHeaders } from './lib/runtime'
import { paginaNoEncontrada } from './html/no-encontrado'
import type { MinistryResponse } from './lib/runtime'
export type { MinistryResponse, StationRecord } from './lib/runtime'
// Sub-apps de ruta (src/routes/*): cada registerXRoutes registra su grupo sobre `app`.
import { registerTiempoRoutes } from './routes/tiempo'
import { registerItvRoutes } from './routes/itv'
import { registerFarmaciasRoutes } from './routes/farmacias'
import { registerGasolinerasRoutes } from './routes/gasolineras'
import { registerAuthRoutes } from './routes/auth'
import { registerHomeRoutes } from './routes/home'
import { registerCercaRoutes } from './routes/cerca'
import { registerServiciosRoutes } from './routes/servicios'
import { registerServiciosMunicipalesRoutes } from './routes/servicios-municipales'
import { registerServiciosItvRoutes } from './routes/servicios-itv'
import { registerServiciosGuardiasRoutes } from './routes/servicios-guardias'
import { registerBicisRoutes } from './routes/bicis'
import { registerTraficoRoutes } from './routes/trafico'
import { registerCalidadAireRoutes } from './routes/calidad-aire'
import { registerPvpcRoutes } from './routes/pvpc'
import { registerFestivosRoutes } from './routes/festivos'
import { registerCamarasRoutes } from './routes/camaras'
import { registerTransporteRoutes } from './routes/transporte'
import { registerServiciosPublicosRoutes } from './routes/servicios-publicos'
import { registerAparcamientosRoutes } from './routes/aparcamientos'
import { registerRadaresRoutes } from './routes/radares'
import { registerZbeRoutes } from './routes/zbe'
import { registerRenfeRoutes } from './routes/renfe'
import { registerIncendiosRoutes } from './routes/incendios'
import { registerTelegramItvRoutes } from './routes/telegram-itv'
import { registerTelegramDisponibilidadRoutes } from './routes/telegram-disponibilidad'
import type { DisponibilidadBinding } from './lib/disponibilidad-telegram'
import { registerMetaRoutes } from './routes/meta'
import { registerAdminRoutes } from './routes/admin'
import { registerDataRoutes } from './routes/data'
import { registerHistoryRoutes } from './routes/history'
import { registerTelegramRoutes } from './routes/telegram'
import { registerPoliticaRoutes } from './routes/politica'
import { registerDeportesRoutes } from './routes/deportes'

// ---- ENV ----
// Exportado para que los sub-modulos de rutas (src/routes/*) tipen `app` y el
// contexto sin duplicar el shape. Es import type-only alli -> sin ciclo en runtime.
// ASSETS: binding automatico de Cloudflare Pages (sirve /public).
// TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY: opcionales. Si estan, /api/ingest
//   exige token valido. Si faltan, el reto se omite (modo dev sin cuenta Cloudflare).
// HEALTH_ADMIN_TOKEN: si se define, /api/health solo devuelve detalle (snapshot,
//   cache sizes) cuando la peticion trae 'X-Admin-Token: <valor>'. Sin header,
//   devuelve solo { ok, ts }. Sin env var, devuelve todo (modo dev).
// DB: binding D1 con el historico de precios (migrations/0001_price_history.sql).
//   Solo esta presente en deploys con el binding configurado — en dev sin D1,
//   los endpoints de historico responden 503 "historia no disponible".
// PUBLIC_ORIGIN: dominio publico (https://webapp.pages.dev) usado por el cron
//   scheduled() para fetchear el snapshot estatico de /data/stations.json
//   (mismo path que consume loadSnapshot en peticiones normales).
// `meta` de D1 trae el contador de filas afectadas por UPDATE/DELETE — lo
// usamos para construir respuestas tipo { acknowledged: N }. En runtime real
// de Workers esto viene siempre poblado; el tipo opcional es para no romper
// si Cloudflare cambia la forma en el futuro.
type D1RunResult = { meta?: { changes?: number; last_row_id?: number }; success?: boolean }
type D1PreparedStatement = {
  bind: (...values: unknown[]) => D1PreparedStatement
  run: () => Promise<D1RunResult>
  all: <T = unknown>() => Promise<{ results: T[] }>
}
type D1Database = {
  prepare: (sql: string) => D1PreparedStatement
  batch: (statements: D1PreparedStatement[]) => Promise<unknown[]>
  exec: (sql: string) => Promise<unknown>
}
export type Env = {
  ASSETS?: { fetch: (req: Request) => Promise<Response> }
  TURNSTILE_SITE_KEY?: string
  TURNSTILE_SECRET_KEY?: string
  HEALTH_ADMIN_TOKEN?: string
  DB?: D1Database
  PUBLIC_ORIGIN?: string
  // CRON_TOKEN: shared secret entre GitHub Actions y el Worker. GHA manda
  // `Authorization: Bearer <CRON_TOKEN>` en los POST a /api/cron/*. Si no
  // esta definido, los endpoints de cron responden 503 (modo dev sin cron).
  CRON_TOKEN?: string
  // Ship 25: bot de Telegram dedicado para alertas de bajadas de precio.
  // Sustituye a Web Push (Ship 23, retirado). Si alguna falta, los endpoints
  // /api/telegram/* responden 503 y el panel de alertas se oculta del UI.
  //   TELEGRAM_BOT_TOKEN      — secret_text. Dado por @BotFather al crear el bot.
  //   TELEGRAM_BOT_USERNAME   — plain_text. Username sin @, ej: "GasAlertasEsBot".
  //                             Se expone al cliente para construir deep links
  //                             t.me/<username>?start=<token>.
  //   TELEGRAM_WEBHOOK_SECRET — secret_text. Random que pasamos a setWebhook y
  //                             luego validamos en el header
  //                             `X-Telegram-Bot-Api-Secret-Token` de cada update.
  //                             Evita que un atacante simule updates al webhook.
  TELEGRAM_BOT_TOKEN?:      string
  TELEGRAM_BOT_USERNAME?:   string
  TELEGRAM_WEBHOOK_SECRET?: string
  // Ship 25.2: URL de la plataforma de donaciones/propinas que se renderiza en
  // el boton "Invitame a un cafe" del footer. Si no esta definida o no es una
  // URL http(s) valida, el boton se omite del render (sin layout shift).
  // Valores aceptados: https://ko-fi.com/<handle>, https://buymeacoffee.com/<handle>,
  //                    https://paypal.me/<handle>, https://github.com/sponsors/<handle>.
  // Configurar con: npx wrangler pages secret put SUPPORT_URL --project-name=webapp
  SUPPORT_URL?: string
  // ---- Google OAuth + KV sync (Ship 26) ----
  // GOOGLE_CLIENT_ID: publico, se inyecta en el HTML para inicializar GIS.
  GOOGLE_CLIENT_ID?: string
  // SESSION_SECRET: secret (wrangler pages secret put). Firma los JWT de sesion
  // con HMAC-SHA256. Si falta, /api/auth/* responde 503.
  SESSION_SECRET?: string
  // USER_DATA: KV namespace para sincronizar datos del usuario (favoritas,
  // perfil). Si falta, /api/sync/* responde 503 pero el login
  // sigue funcionando sin persistencia cross-device.
  USER_DATA?: KVNamespace
  DISPONIBILIDAD?: DisponibilidadBinding
  DISPONIBILIDAD_ENABLED?: string
}
// Shape minima de KVNamespace (solo lo que usamos). Evita dep en @cloudflare/workers-types.
type KVNamespace = {
  get: (key: string, opts?: { type?: 'text' | 'json' }) => Promise<unknown>
  put: (key: string, value: string, opts?: { expirationTtl?: number }) => Promise<void>
  delete: (key: string) => Promise<void>
  list: (opts?: { prefix?: string; limit?: number; cursor?: string }) => Promise<{ keys: Array<{ name: string }>; list_complete: boolean; cursor?: string }>
}

const app = new Hono<{ Bindings: Env }>()

// APP_VERSION se importa desde ./lib/version para romper el ciclo de imports
// con ./html/shell. Se expone via /api/health.
export { APP_VERSION }

app.use('/api/*', async (c, next) => {
  // Even origin/rate-limit errors must not cache a personal session response.
  if (/^\/api\/(?:auth\/|me$|sync(?:\/|$))/.test(c.req.path)) c.header('Cache-Control', 'no-store')
  const origin = c.req.header('origin') || ''
  const host   = c.req.header('host')   || ''
  if (!originAllowed(origin, host, ALLOWED_ORIGINS)) {
    slog('warn', 'cors.block', { origin, host, path: c.req.path })
    return c.json({ error: 'forbidden origin' }, 403)
  }

  // Rate-limit salvo OPTIONS (preflight) y /api/health (monitorizacion)
  if (c.req.method !== 'OPTIONS' && c.req.path !== '/api/health') {
    const rl = apiLimiter.check(clientKey(c))
    if (!rl.allowed) {
      slog('warn', 'ratelimit.block', { key: clientKey(c), path: c.req.path })
      return c.json({ error: 'rate limited' }, 429, {
        'Retry-After': String(rl.retryAfterSec),
        'X-RateLimit-Limit': '120',
        'X-RateLimit-Remaining': '0',
      })
    }
    c.header('X-RateLimit-Limit', '120')
    c.header('X-RateLimit-Remaining', String(rl.remaining))
  }

  await next()
  if (origin) {
    c.header('Access-Control-Allow-Origin', origin)
    c.header('Vary', 'Origin')
  }
})


// ---- Portada (/) + Observatorio (/precios-carburantes) ----
// Rutas en src/routes/home.ts (incluye el helper franjaTiempo). Se registran aqui
// para que `/` siga siendo la primera ruta. Ambas son paths estaticos exactos: no
// hay shadowing con las rutas namespaced de los verticales.
registerHomeRoutes(app)
registerServiciosRoutes(app)
registerServiciosMunicipalesRoutes(app)
registerServiciosItvRoutes(app)
registerServiciosGuardiasRoutes(app)
registerBicisRoutes(app)
registerTraficoRoutes(app)
registerCalidadAireRoutes(app)
registerPvpcRoutes(app)
registerFestivosRoutes(app)
registerCamarasRoutes(app)
registerTransporteRoutes(app)
registerServiciosPublicosRoutes(app)
registerAparcamientosRoutes(app)
registerRadaresRoutes(app)
registerZbeRoutes(app)
registerRenfeRoutes(app)
registerIncendiosRoutes(app)
registerCercaRoutes(app)

// ---- Gasolineras (precios del Ministerio) ----
// Rutas en src/routes/gasolineras.ts: /gasolineras (301), /api/gasolineras/municipios,
// /gasolineras/ (buscador), /gasolineras/mapa (SPA), /gasolineras/:slug (SEO provincia)
// y /gasolineras/:prov/:mun (SEO municipio). Orden interno critico (/gasolineras/mapa
// ANTES de /gasolineras/:slug); preservado en el modulo.
registerGasolinerasRoutes(app)

// ---- Farmacias de guardia ----
// Rutas en src/routes/farmacias.ts: /farmacias, /farmacias/, /farmacias/guardia,
// /api/guardias/municipios, /farmacias/:prov, /farmacias/:prov/:mun. Orden interno
// critico (/farmacias/guardia ANTES de /farmacias/:prov); preservado en el modulo.
registerFarmaciasRoutes(app)

// Vertical del tiempo (AEMET + Open-Meteo). Rutas en src/routes/tiempo.ts:
// /api/tiempo/municipios, /tiempo, /tiempo/, /tiempo/:prov, /tiempo/:prov/:mun.
// Se registran aqui para preservar el orden relativo al resto de verticales.
registerTiempoRoutes(app)

// ---- ITV (datos del FeatureServer de la DGT) ----
// Rutas en src/routes/itv.ts: /api/itv/municipios, /itv/, /itv, /itv/precios,
// /itv/:prov, /itv/:prov/:mun. El orden interno importa (/itv/precios ANTES de
// /itv/:provinciaSlug); se preserva dentro del modulo.
registerItvRoutes(app)

// ---- Política (elecciones + sondeos de Wikipedia) ----
// Rutas en src/routes/politica.ts: /api/politica/elecciones, /politica, /politica/,
// /politica/autonomicas(/), /politica/autonomicas/:comunidad, /politica/:eleccionId.
// Orden interno crítico (/politica/autonomicas ANTES de /politica/:eleccionId);
// preservado en el módulo. La veda (LOREG 69.7) se evalúa por request.
registerPoliticaRoutes(app)
registerDeportesRoutes(app)

// ---- SEO: robots.txt ----
// ---- META/SEO ----
// Rutas en src/routes/meta.ts: /robots.txt, /sitemap*.xml, /status, /privacidad.
// Paths estaticos exactos (sin :param, sin catch-all) -> orden neutro.
registerMetaRoutes(app)

// Alias con los nombres visibles de la barra inferior: /mapa y /todas.
app.get('/mapa', c => c.redirect('/cerca' + new URL(c.req.url).search, 301))
app.get('/mapa/', c => c.redirect('/cerca' + new URL(c.req.url).search, 301))
app.get('/todas', c => c.redirect('/servicios/' + new URL(c.req.url).search, 301))
app.get('/todas/', c => c.redirect('/servicios/' + new URL(c.req.url).search, 301))

// ---- API ----

// ---- Auth (Google Sign-In + sesion JWT + sync KV) ----
// Rutas en src/routes/auth.ts: /api/auth/google, /api/auth/logout, /api/me,
// /api/sync (GET) y /api/sync/:key (PUT/DELETE). Degradacion: sin
// GOOGLE_CLIENT_ID/SESSION_SECRET -> 503; sin USER_DATA -> /api/sync 503.
registerAuthRoutes(app)

// ---- Core de datos + histórico (API) ----
// Rutas en src/routes/data.ts (provincias/municipios/estaciones/geocode/health/tiles)
// y src/routes/history.ts (history/stats/predict/export). Orden data→history preservado.
registerDataRoutes(app)
registerHistoryRoutes(app)

// ---- CRON (disparados por GitHub Actions) ----
// Cloudflare Pages no soporta Cron Triggers nativos (solo Workers puros los
// tienen). Asi que aqui exponemos dos endpoints HTTP POST protegidos por un
// `Authorization: Bearer <CRON_TOKEN>` que GHA invoca con curl en horario
// programado. Si CRON_TOKEN no esta definido (dev), respondemos 503 sin hacer
// nada — evita que cualquiera los active sin intencion.
//
// GHA workflows:
//   cron-ingest.yml comprueba el histórico publicado; D1 es solo respaldo.
//   cron-purge.yml limpia el respaldo por lotes, sin cambiar la retención.
// authorizeCron vive en src/lib/runtime.ts (compartido por cron/telegram/admin).

// Estos endpoints son privados; los detalles de infraestructura van a logs, no a CI.
app.post('/api/cron/ingest', async c => {
  const auth = await authorizeCron(c)
  if (!auth.ok) return c.json(auth.body, auth.status as 401 | 503, { 'Cache-Control': 'no-store' })
  const result = await runDailyIngest(c.env)
  if (!result.ok) {
    slog('error', 'cron.ingest.failed', { reason: result.reason, err: result.detail })
    return c.json({ ok: false, reason: result.reason }, result.reason === 'stale_or_invalid_snapshot' ? 409 : 500, { 'Cache-Control': 'no-store' })
  }
  slog('info', 'cron.ingest.ok', result)
  return c.json(result, 200, { 'Cache-Control': 'no-store' })
})

app.post('/api/cron/purge', async c => {
  const auth = await authorizeCron(c)
  if (!auth.ok) return c.json(auth.body, auth.status as 401 | 503, { 'Cache-Control': 'no-store' })
  const result = await runWeeklyPurge(c.env)
  if (!result.ok) {
    slog('error', 'cron.purge.failed', { reason: result.reason, err: result.detail })
    return c.json({ ok: false, reason: result.reason }, 500, { 'Cache-Control': 'no-store' })
  }
  slog('info', 'cron.purge.ok', result)
  return c.json(result, 200, { 'Cache-Control': 'no-store' })
})

// ---- Alertas Telegram (Ship 25) ----
// Rutas en src/routes/telegram.ts: /api/telegram/* (8) + /api/cron/telegram-check.
registerTelegramRoutes(app)
registerTelegramItvRoutes(app)
registerTelegramDisponibilidadRoutes(app)

// ---- Telemetría / Admin ----
// Rutas en src/routes/admin.ts (csp-report, client-error, admin/*, reports/price,
// ingest, vitals). Registradas tras el resto de /api/* y antes de onError.
registerAdminRoutes(app)

// ---- Global error handler ----
// Cualquier excepcion no capturada en un handler llega aqui. Hono por defecto
// devuelve el mensaje + stack en el body: inaceptable para produccion (leak de
// paths, nombres de funciones, dependencias). Devolvemos un 500 generico y
// mandamos el detalle a logs server-side.
app.onError((err, c) => {
  slog('error', 'unhandled', {
    path: c.req.path,
    method: c.req.method,
    err: String(err).slice(0, 300),
  })
  return c.json({ error: 'internal' }, 500, { 'Cache-Control': 'no-store' })
})

// 404: quien navega (Accept: text/html) recibe una página con la cabecera
// común y enlaces a las secciones; la API y el resto conservan el JSON
// estándar, sin detalles del route tree ni fallback de assets.
app.notFound(c => {
  const accept = c.req.header('accept') || ''
  if (!c.req.path.startsWith('/api/') && accept.includes('text/html')) {
    const nonce = genNonce()
    return c.html(paginaNoEncontrada(nonce), 404, {
      ...pageHeaders(nonce, false), 'Cache-Control': 'no-store',
    })
  }
  return c.json({ error: 'not_found' }, 404, { 'Cache-Control': 'no-store' })
})

export default app
