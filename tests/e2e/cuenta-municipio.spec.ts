import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { aislarVisitante } from './visitante-local'

// Cuenta aislada: se ejercitan el cliente real, las páginas municipales reales
// y sus navegaciones, sin una sesión Google ni escrituras de producción.
const key = 'espana-util-municipio'
type Id = 'ana' | 'bea'
const users = {
  ana: { sub: 'ana', name: 'Ana Prueba', email: 'ana@example.test' },
  bea: { sub: 'bea', name: 'Bea Prueba', email: 'bea@example.test' },
}

async function server(context: BrowserContext, options: { guest?: string; delay?: boolean } = {}) {
  const gate = Promise.withResolvers<void>()
  const state = {
    user: 'ana' as Id | null,
    towns: { ana: '28079', bea: '48027' } as Record<Id, string | null>,
    puts: [] as Array<{ user: Id; value: unknown }>,
    pulls: 0,
    release: () => gate.resolve(),
  }
  if (!options.delay) gate.resolve()
  if (options.guest) await context.addInitScript(({ key, town }) => {
    if (sessionStorage.getItem('municipio-prueba-iniciado')) return
    localStorage.setItem(key, town)
    sessionStorage.setItem('municipio-prueba-iniciado', '1')
  }, { key, town: options.guest })
  await context.route(/\/api\/(?:me|auth\/logout|sync(?:\/[^?]+)?)$/, async route => {
    const request = route.request(), path = new URL(request.url()).pathname
    const headers = { 'Cache-Control': 'no-store' }
    if (path === '/api/me') return route.fulfill({ headers, json: { user: state.user ? users[state.user] : null } })
    if (path === '/api/auth/logout') {
      state.user = null
      return route.fulfill({ headers, json: { ok: true } })
    }
    const user = state.user
    if (!user) return route.fulfill({ status: 401, headers, json: { error: 'unauthenticated' } })
    if (request.headers()['x-account-id'] !== user) return route.fulfill({ status: 409, headers, json: { error: 'account_changed' } })
    if (path === '/api/sync') {
      state.pulls++
      await gate.promise
      return route.fulfill({ headers, json: { data: { [key]: state.towns[user] } } })
    }
    expect(request.method()).toBe('PUT')
    expect(decodeURIComponent(path.slice('/api/sync/'.length))).toBe(key)
    const value = request.postDataJSON()
    state.puts.push({ user, value })
    state.towns[user] = value
    return route.fulfill({ headers, json: { ok: true } })
  })
  return state
}

async function ready(page: Page) {
  // La página puede irse sola a su municipio justo ahora: se espera a la que llega.
  for (let vez = 0; ; vez++) try {
    await page.waitForFunction(() => !!(window as any).EUCuenta)
    await page.evaluate(() => (window as any).EUCuenta.ready); return
  } catch (error) { if (vez > 5 || !/context was destroyed|navigation|reading 'ready'/i.test(String(error))) throw error }
}

test.beforeEach(async ({ page }, info) => {
  test.skip(info.config.metadata.live === true, 'Prueba con cuenta simulada; no comprueba el acceso Google real.')
  await aislarVisitante(page)
})

test('espera la cuenta y después conserva el municipio elegido explícitamente en la URL', async ({ page, context }) => {
  const account = await server(context, { delay: true })
  await page.goto('/?municipio=48027')
  await expect(page.locator('#localidad-titulo')).toHaveText('Tu municipio: Durango')
  await expect.poll(() => account.pulls).toBe(1)
  expect(account.puts).toEqual([])
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull()
  account.release()
  await ready(page)
  await expect.poll(() => account.towns.ana).toBe('48027')
  await expect(page.locator('#municipio-elegido')).toHaveText('Tu municipio: Durango')
  await expect(page).toHaveURL(/\/?municipio=48027$/)
  expect(account.puts).toEqual([{ user: 'ana', value: '48027' }])
})

const pregunta = (page: Page) => page.locator('#municipio-pregunta')
// Mientras cambia la página no se puede leer: se vuelve a intentar.
const lee = async <T>(page: Page, script: () => T): Promise<T> => {
  for (let vez = 0; ; vez++) try { return await page.evaluate(script) } catch (error) { if (vez > 5) throw error; await page.waitForTimeout(200) }
}
const guardado = (page: Page) => lee(page, () => localStorage.getItem('espana-util-municipio'))
// Se elige Durango y se cambia de página antes de que responda la sesión.
async function eligeYSeVa(page: Page, context: BrowserContext, destino = '/politica/') {
  let lenta = true
  await context.route('**/api/me', async route => {
    if (!lenta) return route.fallback()
    await new Promise(resolve => setTimeout(resolve, 60_000)); await route.abort().catch(() => {})
  })
  await page.goto('/?municipio=48027')
  await expect(page.locator('#localidad-titulo')).toHaveText('Tu municipio: Durango')
  lenta = false
  await page.goto(destino); await ready(page)
}
for (const sesion of ['ana', null] as const) for (const respuesta of ['Guardar', 'No guardar']) test(`cambiar de página antes de guardar el municipio lo pregunta (${sesion ?? 'invitado'}: ${respuesta})`, async ({ page, context }) => {
  const account = await server(context, { guest: '41091' })
  account.user = sesion
  await eligeYSeVa(page, context)
  await expect(pregunta(page)).toContainText('guardar Durango como tu municipio')
  expect(account.puts).toEqual([]); expect(await guardado(page)).toBe(sesion ? '28079' : '41091')
  await pregunta(page).getByRole('button', { name: respuesta, exact: true }).click()
  await expect(pregunta(page)).toHaveCount(0)
  const queda = respuesta === 'Guardar' ? '48027' : sesion ? '28079' : '41091'
  await expect.poll(() => guardado(page)).toBe(queda)
  if (sesion) await expect.poll(() => account.towns.ana).toBe(queda)
  expect(account.puts).toEqual(sesion && respuesta === 'Guardar' ? [{ user: 'ana', value: '48027' }] : [])
  await page.goto('/politica/'); await ready(page)
  await expect(page.locator('#municipio-elegido')).toHaveText(/Durango|Madrid|Sevilla/); await expect(pregunta(page)).toHaveCount(0)
})

test('la pregunta espera también en la portada y si cambia la cuenta no guarda nada sola', async ({ page, context }) => {
  const account = await server(context)
  account.towns.bea = '08019'
  await eligeYSeVa(page, context, '/')
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page); await expect(pregunta(page)).toContainText('Durango')
  account.user = 'bea'
  await page.evaluate(() => (window as any).EUCuenta.refresh())
  await expect(page).toHaveURL(/municipio=08019$/); await ready(page)
  await expect(pregunta(page)).toBeVisible(); expect(account.puts).toEqual([])
  await pregunta(page).getByRole('button', { name: 'No guardar' }).click()
  await expect(page).toHaveURL(/municipio=08019$/); await ready(page)
  await expect(pregunta(page)).toHaveCount(0); expect(account.puts).toEqual([])
})

test('si falla la comprobación de la sesión el municipio elegido se pregunta al volver la cuenta', async ({ page, context }) => {
  const account = await server(context)
  let falla = true
  await context.route('**/api/me', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await page.goto('/?municipio=48027'); await ready(page)
  falla = false
  await page.goto('/politica/'); await ready(page)
  await expect(pregunta(page)).toContainText('Durango'); expect(account.puts).toEqual([])
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect.poll(() => account.towns.ana).toBe('48027')
})

for (const contesta of [true, false]) test(`recargar no guarda un municipio ${contesta ? 'rechazado' : 'sin contestar'}`, async ({ page, context }) => {
  const account = await server(context)
  let falla = true
  await context.route('**/api/me', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await page.goto('/?municipio=48027'); await ready(page)
  falla = false
  await page.evaluate(() => { void (window as any).EUCuenta.refresh() })
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  await expect(pregunta(page)).toContainText('Durango')
  if (contesta) await pregunta(page).getByRole('button', { name: 'No guardar' }).click()
  await page.reload(); await ready(page)
  await expect(pregunta(page)).toHaveCount(contesta ? 0 : 1)
  expect(account.puts).toEqual([]); expect(await guardado(page)).toBe('28079')
})

// Con Durango a medias, deja la portada esperando la ficha de Madrid.
async function fichaLenta(page: Page, context: BrowserContext) {
  let sigue = () => {}
  const espera = new Promise<void>(resolve => { sigue = resolve })
  let veces = 0
  await context.route('**/api/localidad/28079', async route => {
    if (++veces > 1) return route.fulfill({ status: 429, json: { error: 'rate limited' } })
    await espera; return route.fallback()
  })
  await eligeYSeVa(page, context, '/')
  await expect(pregunta(page)).toBeVisible(); await expect.poll(() => veces).toBe(1)
  return sigue
}
test('guardar anula la redirección al municipio anterior y no borra una elección posterior', async ({ page, context }) => {
  const account = await server(context)
  const sigue = await fichaLenta(page, context)
  let escribe = () => {}
  const espera = new Promise<void>(resolve => { escribe = resolve })
  await context.route('**/api/sync/*', async route => { await espera; return route.fallback() })
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  sigue(); await page.waitForTimeout(500)
  await expect(page).toHaveURL(/\/$/)
  // Mientras se envía se elige otro, y la navegación se queda a medias.
  await page.evaluate(() => sessionStorage.setItem('eu-municipio-pendiente', '41091'))
  escribe()
  await expect(page).toHaveURL(/municipio=48027$/); await ready(page)
  await expect(pregunta(page)).toContainText('Sevilla')
  expect(account.puts).toEqual([{ user: 'ana', value: '48027' }])
})

test('no guardar deja seguir la redirección que ya estaba en marcha', async ({ page, context }) => {
  const account = await server(context)
  const sigue = await fichaLenta(page, context)
  await pregunta(page).getByRole('button', { name: 'No guardar' }).click()
  sigue()
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  expect(account.puts).toEqual([])
})

test('no guardar en la página del propio municipio no lo guarda al recargar aunque falle la ficha', async ({ page, context }) => {
  const account = await server(context)
  let falla = true
  await context.route('**/api/me', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await context.route('**/api/localidad/28079', route => route.fulfill({ status: 429, json: { error: 'rate limited' } }))
  await page.goto('/?municipio=48027'); await ready(page)
  falla = false
  await page.evaluate(() => { void (window as any).EUCuenta.refresh() })
  await pregunta(page).getByRole('button', { name: 'No guardar' }).click()
  await page.reload(); await ready(page)
  expect(account.puts).toEqual([]); expect(await guardado(page)).toBe('28079')
})

test('si otra pestaña entra en una cuenta y falla la comprobación, se vuelve a preguntar', async ({ page, context }) => {
  const account = await server(context, { guest: '41091' })
  account.user = null; account.towns.bea = '08019'
  await eligeYSeVa(page, context)
  await expect(pregunta(page)).toBeVisible()
  await page.route('**/api/me', route => route.fulfill({ status: 503, json: { error: 'x' } }))
  account.user = 'bea'
  const otra = await context.newPage(); await otra.goto('/politica/'); await ready(otra)
  await expect.poll(() => page.evaluate(() => (window as any).EUCuenta.comprobada)).toBe(false)
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('Vuelve a pulsar')).toBeVisible()
  // Lo del navegador sigue siendo suyo: nada de la cuenta se cuela en su copia.
  expect(await lee(page, () => localStorage.getItem('eu-cuenta-invitado-v1'))).toContain('41091')
  await page.unroute('**/api/me')
  await page.goto('/politica/'); await ready(page)
  await expect.poll(() => guardado(page)).toBe('08019')
  await expect(pregunta(page)).toContainText('Durango')
})

for (const destino of ['/', '/mi-dia']) test(`recargar tras aceptar no recupera el municipio anterior aunque falle la ficha (${destino})`, async ({ page, context }) => {
  const account = await server(context)
  await eligeYSeVa(page, context, destino)
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  await context.route('**/api/localidad/48027', route => route.fulfill({ status: 429, json: { error: 'rate limited' } }))
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect.poll(() => account.puts).toEqual([{ user: 'ana', value: '48027' }])
  await page.reload(); await ready(page)
  expect(account.puts).toEqual([{ user: 'ana', value: '48027' }]); expect(await guardado(page)).toBe('48027')
})

test('elegir otro con la pregunta a la vista la retira y pregunta por el último', async ({ page, context }) => {
  const account = await server(context)
  await eligeYSeVa(page, context, '/?q=Sevilla')
  await expect(pregunta(page)).toContainText('Durango')
  await context.route(/\/\?municipio=41091$/, route => route.abort())
  await page.locator('.localidad a[href$="municipio=41091"]').click()
  await expect(pregunta(page)).toHaveCount(0)
  await page.waitForTimeout(300)
  await page.goto('/politica/'); await ready(page)
  await expect(pregunta(page)).toContainText('Sevilla'); expect(account.puts).toEqual([])
})

test('una comprobación anterior a que otra pestaña entre no da por guardado el municipio', async ({ page, context }) => {
  const account = await server(context, { guest: '41091' })
  account.user = null; account.towns.bea = '08019'
  await eligeYSeVa(page, context)
  await expect(pregunta(page)).toBeVisible()
  let responde = () => {}
  const espera = new Promise<void>(resolve => { responde = resolve })
  await page.route('**/api/me', async route => { await espera; return route.fulfill({ json: { user: null } }) })
  await page.evaluate(() => { void (window as any).EUCuenta.refresh() })
  account.user = 'bea'
  const otra = await context.newPage(); await otra.goto('/politica/'); await ready(otra)
  await expect.poll(() => guardado(otra)).toBe('08019')
  responde(); await page.waitForTimeout(300)
  expect(await page.evaluate(() => (window as any).EUCuenta.comprobada)).toBe(false)
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('Vuelve a pulsar')).toBeVisible()
  // Lo del navegador sigue siendo suyo: nada de la cuenta se cuela en su copia.
  expect(await lee(page, () => localStorage.getItem('eu-cuenta-invitado-v1'))).toContain('41091')
  await page.unroute('**/api/me')
  await page.goto('/politica/'); await ready(page)
  await expect.poll(() => guardado(page)).toBe('08019')
  await expect(pregunta(page)).toContainText('Durango')
})

for (const destino of ['/', '/mi-dia']) for (const guest of ['41091', '48027']) test(`tras un rechazo del servidor el municipio invitado no pasa a la cuenta nueva (${destino}, invitado ${guest})`, async ({ page, context }) => {
  const account = await server(context, { guest })
  account.towns.bea = '28079'
  await eligeYSeVa(page, context, destino)
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  account.user = 'bea'
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  // Va al municipio invitado, comprueba que está Bea y vuelve al suyo.
  await expect.poll(() => lee(page, () => (window as any).EUCuenta?.user?.sub)).toBe('bea')
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  await expect(pregunta(page)).toContainText('Durango')
  expect(account.puts).toEqual([]); expect(account.towns).toEqual({ ana: '28079', bea: '28079' })
})

for (const destino of ['/', '/mi-dia']) for (const caso of ['la sesión había cambiado', 'la sesión cambia después']) test(`lo aceptado no llega a otra cuenta que lo rechaza (${destino}, ${caso})`, async ({ page, context }) => {
  const account = await server(context)
  account.towns.bea = '28079'
  await eligeYSeVa(page, context, destino)
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  await context.route('**/api/localidad/48027', route => route.fulfill({ status: 429, json: { error: 'rate limited' } }))
  if (caso === 'la sesión había cambiado') account.user = 'bea'
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  if (caso === 'la sesión había cambiado') await expect.poll(() => lee(page, () => (window as any).EUCuenta.user?.sub === 'ana' || null)).toBeNull()
  else await expect.poll(() => account.towns.ana).toBe('48027')
  const antes = account.puts.length
  account.user = 'bea'
  await lee(page, () => { void (window as any).EUCuenta.refresh() })
  await expect.poll(() => guardado(page)).toBe('28079')
  if (await pregunta(page).count()) await pregunta(page).getByRole('button', { name: 'No guardar' }).click()
  // Puede estar volviendo sola a su municipio: se recarga cuando ya no se mueve.
  await page.waitForTimeout(800); await ready(page)
  await page.reload(); await ready(page)
  await expect.poll(() => guardado(page)).toBe('28079')
  expect(account.puts).toHaveLength(antes); expect(account.towns.bea).toBe('28079')
})

for (const paso of ['entrar', 'salir']) test(`aceptar después de ${paso} en la misma página no vuelve a preguntar`, async ({ page, context }) => {
  const account = await server(context, { guest: '41091' })
  if (paso === 'entrar') account.user = null
  await eligeYSeVa(page, context)
  await expect(pregunta(page)).toBeVisible()
  if (paso === 'entrar') {
    await context.route('**/api/auth/config', route => route.fulfill({ json: { clientId: 'prueba' } }))
    await context.route('**/api/auth/google', route => { account.user = 'ana'; return route.fulfill({ json: { user: users.ana } }) })
    await page.evaluate(() => { (window as any).google = { accounts: { id: { initialize: (o: any) => { (window as any).entra = o.callback }, renderButton: () => {} } } } })
    await page.locator('#btn-login').click()
    await page.waitForFunction(() => !!(window as any).entra)
    await page.evaluate(() => (window as any).entra({ credential: 'prueba' }))
    await expect.poll(() => guardado(page)).toBe('28079')
  } else {
    await page.evaluate(() => document.getElementById('btn-logout')!.click())
    await expect.poll(() => guardado(page)).toBe('41091')
  }
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('eu-municipio-pendiente'))).toBeNull()
  expect(await guardado(page)).toBe('48027')
  expect(account.puts).toEqual(paso === 'entrar' ? [{ user: 'ana', value: '48027' }] : [])
})

for (const destino of ['/', '/mi-dia']) for (const caso of ['falla la ficha', 'no responde la sesión']) test(`recargar una página abierta sola no guarda su municipio en la cuenta nueva (${destino}, ${caso})`, async ({ page, context }) => {
  const account = await server(context, { guest: '41091' })
  account.towns.bea = '28079'
  await eligeYSeVa(page, context, destino)
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  // A partir de aquí la página de Sevilla no puede volver sola a Madrid.
  await context.route('**/api/localidad/28079', route => route.fulfill({ status: 429, json: { error: 'rate limited' } }))
  let colgada = caso === 'no responde la sesión'
  await context.route('**/api/me', async route => {
    if (!colgada || !page.url().includes('41091')) return route.fallback()
    await new Promise(resolve => setTimeout(resolve, 60_000)); await route.abort().catch(() => {})
  })
  account.user = 'bea'
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page).toHaveURL(/municipio=41091$/)
  await expect.poll(() => lee(page, () => history.state?.municipioSolo)).toBe(true)
  colgada = false
  for (let vez = 0; vez < 2; vez++) {
    await page.reload(); await ready(page)
    await expect.poll(() => guardado(page)).toBe('28079')
  }
  expect(account.puts).toEqual([]); expect(account.towns).toEqual({ ana: '28079', bea: '28079' })
})

test('una copia antigua de la cuenta no da por guardado el municipio elegido', async ({ page, context }) => {
  const account = await server(context)
  account.towns.ana = '48027'
  await page.goto('/politica/'); await ready(page)
  await expect.poll(() => guardado(page)).toBe('48027')
  // Desde otro aparato se cambia a Madrid; aquí se vuelve a elegir Durango y se corta.
  account.towns.ana = '28079'
  let falla = true
  await context.route('**/api/sync', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await eligeYSeVa(page, context)
  await expect.poll(() => lee(page, () => (window as any).EUCuenta.status)).toBe('error')
  expect(await guardado(page)).toBe('48027')
  falla = false
  await page.goto('/politica/'); await ready(page)
  await expect.poll(() => guardado(page)).toBe('28079')
  await expect(pregunta(page)).toContainText('Durango'); expect(account.puts).toEqual([])
})

test('el aviso de volver a guardar se ve con el buscador plegado y se quita al guardar', async ({ page, context }) => {
  const account = await server(context)
  let falla = false
  await context.route('**/api/me', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await eligeYSeVa(page, context)
  await expect(pregunta(page)).toBeVisible()
  // Como si otra pestaña cambiara el propietario: aquí no se puede comprobar quién hay.
  falla = true
  await page.evaluate(() => { const dueno = Object.keys(localStorage).find(k => localStorage.getItem(k) === 'ana')!; localStorage.setItem(dueno, 'bea'); window.dispatchEvent(new StorageEvent('storage', { key: dueno })) })
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('Vuelve a pulsar')).toBeVisible(); expect(account.puts).toEqual([])
  falla = false
  await page.evaluate(() => (window as any).EUCuenta.refresh())
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Vuelve a pulsar')).toHaveCount(0)
  await expect.poll(() => account.towns.ana).toBe('48027')
})

for (const [destino, enlace] of [['/', 'Precio de la luz'], ['/mi-dia', 'Volver al inicio']] as const) for (const respuesta of ['Guardar', 'No guardar']) test(`los enlaces de la página no recuperan el municipio anterior (${destino}, ${respuesta})`, async ({ page, context }) => {
  const account = await server(context, { guest: '48027' })
  account.towns.bea = '28079'
  await eligeYSeVa(page, context, destino)
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  await context.route(/\/api\/localidad\/(28079|48027)$/, route => route.fulfill({ status: 429, json: { error: 'rate limited' } }))
  if (respuesta === 'No guardar') {
    // La sesión pasa a Bea: la página se va sola a Durango, el del navegador, y ahí se queda.
    await context.unroute(/\/api\/localidad\/(28079|48027)$/)
    await context.route('**/api/localidad/28079', route => route.fulfill({ status: 429, json: { error: 'rate limited' } }))
    account.user = 'bea'
    await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(page).toHaveURL(/municipio=48027$/); await ready(page)
    await expect.poll(() => guardado(page)).toBe('28079')
  }
  await pregunta(page).getByRole('button', { name: respuesta, exact: true }).click()
  const queda = respuesta === 'Guardar' ? '48027' : '28079', puts = respuesta === 'Guardar' ? [{ user: 'ana', value: '48027' }] : []
  await expect.poll(() => account.puts).toEqual(puts)
  await page.getByRole('link', { name: enlace }).first().click()
  await page.waitForURL(url => url.pathname === (destino === '/' ? '/mi-dia' : '/')); await ready(page)
  await expect.poll(() => guardado(page)).toBe(queda); await page.waitForTimeout(300)
  expect(account.puts).toEqual(puts)
})

for (const [destino, enlace] of [['/', 'Precio de la luz'], ['/mi-dia', 'Volver al inicio']] as const) for (const caso of ['sesión pendiente', 'sesión con error', 'copia antigua']) test(`los enlaces de una página abierta sola no guardan nada (${destino}, ${caso})`, async ({ page, context }) => {
  const account = await server(context, { guest: '48027' })
  if (caso === 'copia antigua') {
    // Este navegador recuerda Durango para Bea, pero desde otro aparato puso Madrid.
    account.user = 'bea'
    await page.goto('/politica/'); await ready(page); await expect.poll(() => guardado(page)).toBe('48027')
    account.user = 'ana'
  }
  account.towns.bea = '28079'
  await eligeYSeVa(page, context, destino)
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  let falla = true
  const sola = () => falla && page.url().includes('48027')
  if (caso === 'copia antigua') await context.route('**/api/sync', route => sola() ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  else await context.route('**/api/me', async route => {
    if (!sola()) return route.fallback()
    if (caso === 'sesión con error') return route.fulfill({ status: 503, json: { error: 'x' } })
    await new Promise(resolve => setTimeout(resolve, 60_000)); await route.abort().catch(() => {})
  })
  account.user = 'bea'
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page).toHaveURL(/municipio=48027$/)
  await expect.poll(() => lee(page, () => history.state?.municipioSolo)).toBe(true)
  if (caso === 'copia antigua') {
    await ready(page)
    await pregunta(page).getByRole('button', { name: 'No guardar' }).click()
  }
  const link = page.getByRole('link', { name: enlace }).first()
  await expect(link).toHaveAttribute('href', destino === '/' ? '/mi-dia' : '/')
  await link.click(); falla = false
  // Llega al municipio que Bea tiene en su cuenta.
  await expect(page).toHaveURL(destino === '/' ? /\/mi-dia\?municipio=28079$/ : /\/\?municipio=28079$/); await ready(page)
  await expect.poll(() => guardado(page)).toBe('28079')
  expect(account.puts).toEqual([]); expect(account.towns.bea).toBe('28079')
})

test('una referencia antigua sin sitio para actualizarse no da por guardado el municipio', async ({ page, context }) => {
  const account = await server(context)
  account.towns.ana = '48027'
  await page.goto('/politica/'); await ready(page); await expect.poll(() => guardado(page)).toBe('48027')
  account.towns.ana = '28079'
  await page.addInitScript(() => {
    if (sessionStorage.getItem('con-sitio')) return
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (k: string, v: string) { if (/^eu-cuenta-(pendientes|base)/.test(k)) throw new DOMException('lleno', 'QuotaExceededError'); original.call(this, k, v) }
  })
  await eligeYSeVa(page, context)
  await expect.poll(() => guardado(page)).toBe('28079')
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('No se ha podido guardar en este navegador')).toBeVisible(); expect(account.puts).toEqual([])
  await page.evaluate(() => sessionStorage.setItem('con-sitio', '1'))
  await page.goto('/politica/'); await ready(page)
  await expect(pregunta(page)).toContainText('Durango')
})

test('una confirmación reciente no da por guardado lo que otro aparato ha cambiado', async ({ page, context }) => {
  const account = await server(context)
  await page.goto('/?municipio=48027'); await ready(page)
  await expect.poll(() => account.towns.ana).toBe('48027')
  // Otro aparato pone Madrid, y aquí se vuelve a elegir Durango y se corta.
  account.towns.ana = '28079'
  const puts = account.puts.length
  await eligeYSeVa(page, context)
  await expect(pregunta(page)).toContainText('Durango')
  // Al caducar el minuto de margen vuelve Madrid, y la pregunta sigue.
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('eu-cuenta-confirmado')) localStorage.removeItem(k) })
  await page.reload(); await ready(page)
  await expect.poll(() => guardado(page)).toBe('28079')
  await expect(pregunta(page)).toContainText('Durango'); expect(account.puts).toHaveLength(puts)
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect.poll(() => account.towns.ana).toBe('48027'); await expect(pregunta(page)).toHaveCount(0)
})

for (const destino of ['/politica/', '/', '/mi-dia']) test(`sin sitio, si la cuenta vuelve al guardar, el aviso se queda y la página no se mueve (${destino})`, async ({ page, context }) => {
  const account = await server(context)
  let falla = true
  await context.route('**/api/sync', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await eligeYSeVa(page, context, destino)
  await expect(pregunta(page)).toBeVisible()
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (k: string, v: string) { if (k.startsWith('eu-cuenta-pendientes')) throw new DOMException('lleno', 'QuotaExceededError'); original.call(this, k, v) }
  })
  falla = false
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('No se ha podido guardar en este navegador')).toBeVisible()
  await page.waitForTimeout(500)
  await expect(pregunta(page).getByText('No se ha podido guardar en este navegador')).toBeVisible()
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(destino); expect(account.puts).toEqual([])
})

const sinCola = (page: Page) => page.evaluate(() => {
  const original = (window as any).conSitio = Storage.prototype.setItem
  Storage.prototype.setItem = function (k: string, v: string) { if (k.startsWith('eu-cuenta-pendientes')) throw new DOMException('lleno', 'QuotaExceededError'); original.call(this, k, v) }
})
test('una lectura atrasada que coincide con lo elegido no lo da por guardado', async ({ page, context }) => {
  const account = await server(context)
  account.towns.ana = '48027'
  await page.goto('/?municipio=28079'); await ready(page)
  await expect.poll(() => account.towns.ana).toBe('28079')
  const puts = account.puts.length
  // La cuenta tiene Madrid, pero durante un rato todavía responde Durango.
  account.towns.ana = '48027'
  await eligeYSeVa(page, context)
  await expect(pregunta(page)).toContainText('Durango'); await sinCola(page)
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('No se ha podido guardar en este navegador')).toBeVisible()
  expect(account.puts).toHaveLength(puts)
  account.towns.ana = '28079'
  await page.goto('/politica/'); await ready(page)
  await expect(pregunta(page)).toContainText('Durango')
})

for (const destino of ['/', '/mi-dia']) for (const respuesta of ['Guardar', 'No guardar']) test(`un reintento que ya estaba en marcha no quita el aviso (${destino}, ${respuesta})`, async ({ page, context }) => {
  const account = await server(context)
  let veces = 0, sigue = () => {}
  const espera = new Promise<void>(resolve => { sigue = resolve })
  await eligeYSeVa(page, context, '/politica/')
  await context.route('**/api/sync', async route => {
    if (++veces === 1) return route.fulfill({ status: 503, json: { error: 'x' } })
    await espera; return route.fallback()
  })
  // Que no se vaya a Madrid antes de pulsar.
  await context.route('**/api/localidad/28079', route => route.fulfill({ status: 429, json: { error: 'rate limited' } }))
  await page.goto(destino); await ready(page)
  await expect(pregunta(page)).toBeVisible(); await expect.poll(() => veces).toBe(2)
  await sinCola(page)
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  const aviso = pregunta(page).getByText('No se ha podido guardar en este navegador')
  await expect(aviso).toBeVisible()
  await context.unroute('**/api/localidad/28079')
  sigue(); await expect.poll(() => guardado(page)).toBe('28079'); await page.waitForTimeout(500)
  await expect(aviso).toBeVisible(); expect(new URL(page.url()).search).toBe(''); expect(account.puts).toEqual([])
  // Al contestar vuelve a seguir al municipio guardado.
  await page.evaluate(() => { Storage.prototype.setItem = (window as any).conSitio })
  await pregunta(page).getByRole('button', { name: respuesta, exact: true }).click()
  await expect(page).toHaveURL(respuesta === 'Guardar' ? /municipio=48027$/ : /municipio=28079$/); await ready(page)
  await expect(pregunta(page)).toHaveCount(0); expect(account.towns.ana).toBe(respuesta === 'Guardar' ? '48027' : '28079')
})

test('el aviso de sesión sin comprobar no se pierde al recuperarse la sesión', async ({ page, context }) => {
  const account = await server(context)
  let falla = false
  await context.route('**/api/me', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  falla = true
  await page.goto('/?municipio=48027'); await ready(page)
  await page.goto('/'); await expect(page).toHaveURL(/municipio=48027$/); await ready(page)
  // Como invitado con Durango a medias: al guardar vuelve la sesión de Ana.
  await page.evaluate(() => localStorage.setItem('espana-util-municipio', '41091'))
  await lee(page, () => { window.dispatchEvent(new StorageEvent('storage', { key: 'espana-util-municipio' })) })
  await expect(page).toHaveURL(/municipio=41091$/); await ready(page)
  await expect(pregunta(page)).toBeVisible()
  falla = false
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect.poll(() => guardado(page)).toBe('28079'); await page.waitForTimeout(500)
  await expect(pregunta(page).getByText('Vuelve a pulsar')).toBeVisible(); expect(new URL(page.url()).search).toBe('')
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page).toHaveURL(/municipio=48027$/); await ready(page)
  await expect.poll(() => account.puts).toEqual([{ user: 'ana', value: '48027' }])
})

for (const destino of ['/deportes/', '/', '/mi-dia']) test(`rechazar tras un guardado sin sitio no deja el municipio en la página (${destino})`, async ({ page, context }) => {
  const account = await server(context)
  account.towns.bea = '28079'
  await eligeYSeVa(page, context, destino)
  if (destino !== '/deportes/') { await expect(page).toHaveURL(/municipio=28079$/); await ready(page) }
  await expect(pregunta(page)).toBeVisible(); await sinCola(page)
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('No se ha podido guardar en este navegador')).toBeVisible()
  expect(await guardado(page)).toBe('28079')
  await page.evaluate(() => { Storage.prototype.setItem = (window as any).conSitio })
  await pregunta(page).getByRole('button', { name: 'No guardar' }).click()
  await page.waitForTimeout(500); await ready(page)
  await expect(page.locator('a[href*="municipio=48027"]')).toHaveCount(0); expect(page.url()).not.toContain('48027')
  account.user = 'bea'
  await page.goto(destino); await ready(page)
  await expect.poll(() => guardado(page)).toBe('28079'); expect(account.puts).toEqual([])
})

for (const destino of ['/', '/mi-dia']) for (const caso of ['sin sitio', 'sin sesión']) test(`una ficha que llega tarde no quita el aviso (${destino}, ${caso})`, async ({ page, context }) => {
  const account = await server(context, { guest: '28079' })
  let falla = false, sigue = () => {}
  const espera = new Promise<void>(resolve => { sigue = resolve })
  await eligeYSeVa(page, context, '/politica/')
  await context.route('**/api/me', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await context.route('**/api/localidad/28079', async route => { await espera; return route.fallback() })
  falla = caso === 'sin sesión'
  await page.goto(destino); await ready(page)
  await expect(pregunta(page)).toBeVisible()
  if (caso === 'sin sitio') await page.evaluate(() => {
    const original = (window as any).conSitio = Storage.prototype.setItem
    Storage.prototype.setItem = function (k: string, v: string) { if (k === 'espana-util-municipio') throw new DOMException('lleno', 'QuotaExceededError'); original.call(this, k, v) }
  })
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  const aviso = pregunta(page).locator('.aviso')
  await expect(aviso).toBeVisible()
  sigue(); await page.waitForTimeout(600)
  await expect(aviso).toBeVisible(); expect(new URL(page.url()).search).toBe('')
  if (caso === 'sin sitio') await page.evaluate(() => { Storage.prototype.setItem = (window as any).conSitio })
  falla = false
  await pregunta(page).getByRole('button', { name: 'No guardar' }).click()
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  await expect(pregunta(page)).toHaveCount(0); expect(account.puts).toEqual([])
})

for (const reintenta of [true, false]) test(`salir a medias de un guardado sin sitio no deja rastro del municipio (${reintenta ? 'reintenta y rechaza' : 'rechaza'})`, async ({ page, context }) => {
  const account = await server(context)
  account.towns.bea = '28079'
  await page.goto('/politica/'); await ready(page); await expect.poll(() => guardado(page)).toBe('28079')
  let sync = 'falla'
  await context.route('**/api/sync', async route => {
    if (sync === 'falla') return route.fulfill({ status: 503, json: { error: 'x' } })
    if (sync === 'cuelga') { await new Promise(resolve => setTimeout(resolve, 60_000)); return route.abort().catch(() => {}) }
    return route.fallback()
  })
  await eligeYSeVa(page, context, '/politica/')
  await expect(pregunta(page)).toBeVisible(); await sinCola(page)
  sync = 'cuelga'
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click(); await page.waitForTimeout(200)
  expect(await lee(page, () => Object.keys(localStorage).filter(k => (localStorage.getItem(k) || '').includes('48027')))).toEqual([])
  sync = 'falla'
  await page.goto('/deportes/'); await ready(page)
  await expect(pregunta(page)).toBeVisible()
  if (reintenta) {
    await sinCola(page)
    await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(pregunta(page).getByText('No se ha podido guardar en este navegador')).toBeVisible()
    await page.evaluate(() => { Storage.prototype.setItem = (window as any).conSitio })
  }
  await pregunta(page).getByRole('button', { name: 'No guardar' }).click()
  await expect(page.locator('#municipio-elegido')).toHaveAttribute('href', /^\/(\?municipio=28079)?$/)
  sync = 'va'; account.user = 'bea'
  await page.locator('#municipio-elegido').click()
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  await expect.poll(() => guardado(page)).toBe('28079')
  expect(account.puts.filter(put => put.value !== '28079')).toEqual([]); expect(account.towns.bea).toBe('28079')
})

for (const [destino, enlace] of [['/', 'Precio de la luz'], ['/mi-dia', 'Volver al inicio'], ['/', ''], ['/mi-dia', '']] as const) test(`con el programa de la cuenta sin actualizar no se guarda nada en otra cuenta (${destino}, ${enlace || 'recargando'})`, async ({ page, context }) => {
  const account = await server(context)
  account.towns.bea = '08019'
  let anterior = true
  await context.route('**/static/cuenta.js*', async route => {
    if (!anterior) return route.fallback()
    const response = await route.fetch()
    return route.fulfill({ response, body: await response.text() + ';for (const k of ["elegir", "guardada", "comprobada"]) delete window.EUCuenta[k];' })
  })
  await page.goto(destino + '?municipio=48027'); await ready(page)
  expect(await page.evaluate(() => (window as any).EUCuenta.elegir)).toBeUndefined()
  await expect(pregunta(page)).toContainText('Durango')
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('Recarga la página')).toBeVisible(); expect(account.puts).toEqual([])
  anterior = false; account.user = 'bea'
  if (enlace) await page.getByRole('link', { name: enlace }).first().click()
  else await page.reload()
  await expect(page).toHaveURL(/municipio=08019$/); await ready(page)
  await expect.poll(() => guardado(page)).toBe('08019'); expect(account.puts).toEqual([])
  await expect(pregunta(page)).toContainText('Durango')
})

test('el aviso de la dirección se quita al guardar cuando vuelve a haber sitio', async ({ page, context }) => {
  const account = await server(context)
  await page.addInitScript(() => {
    const original = (window as any).conSitio = Storage.prototype.setItem
    Storage.prototype.setItem = function (k: string, v: string) { if (k.startsWith('eu-cuenta-pendientes')) throw new DOMException('lleno', 'QuotaExceededError'); original.call(this, k, v) }
  })
  await page.goto('/?municipio=48027'); await ready(page)
  await expect(page.locator('#municipio-estado')).toBeVisible(); expect(account.puts).toEqual([])
  await page.evaluate(() => { Storage.prototype.setItem = (window as any).conSitio })
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect.poll(() => account.towns.ana).toBe('48027')
  await expect(page.locator('#municipio-estado')).toHaveCount(0); await expect(pregunta(page)).toHaveCount(0)
})

for (const caso of ['al abrir', 'al guardar']) test(`un navegador que no puede crear la revisión avisa y no se queda a medias (${caso})`, async ({ page, context }) => {
  const account = await server(context)
  account.towns.bea = '08019'
  await page.addInitScript(() => { Object.defineProperty(Crypto.prototype, 'randomUUID', { configurable: true, value: undefined }) })
  if (caso === 'al abrir') { await page.goto('/?municipio=48027'); await ready(page) }
  else {
    await eligeYSeVa(page, context, '/politica/')
    await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(pregunta(page).getByText('No se ha podido guardar en este navegador')).toBeVisible()
  }
  await expect(pregunta(page)).toContainText('Durango'); expect(account.puts).toEqual([])
  if (caso === 'al guardar') return
  await expect(page.locator('#municipio-estado')).toBeVisible()
  account.user = 'bea'
  await page.evaluate(() => { void (window as any).EUCuenta.refresh() })
  await expect(page).toHaveURL(/municipio=08019$/); await ready(page); expect(account.puts).toEqual([])
})

for (const caso of ['con aviso', 'abierta sola']) test(`ir a otra parte de la página y recargar no guarda en otra cuenta (${caso})`, async ({ page, context }) => {
  const account = await server(context, { guest: '28079' })
  account.user = null; account.towns.bea = '08019'
  await eligeYSeVa(page, context, '/')
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  let falla = true
  await context.route('**/api/me', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await context.route('**/api/localidad/08019', route => route.fulfill({ status: 429, json: { error: 'rate limited' } }))
  if (caso === 'con aviso') {
    await page.reload(); await ready(page)
    await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(pregunta(page).getByText('Vuelve a pulsar')).toBeVisible()
  }
  // Como un enlace a otra parte de la página: crea una entrada nueva en el historial.
  await page.evaluate(() => { location.href = '#cerca-servicios' })
  await expect(page).toHaveURL(/\/#cerca-servicios$/)
  await expect.poll(() => lee(page, () => history.state?.municipioSolo)).toBe(true)
  account.user = 'bea'; falla = false
  await page.evaluate(() => { void (window as any).EUCuenta.refresh() })
  await expect.poll(() => guardado(page)).toBe('08019')
  if (caso === 'con aviso') {
    const otra = await context.newPage()
    await otra.goto(new URL('#cerca-servicios', page.url()).href); await ready(otra)
    await expect.poll(() => guardado(otra)).toBe('08019'); await otra.waitForTimeout(300)
    expect(account.puts).toEqual([]); await otra.close()
  }
  await page.reload(); await ready(page)
  await expect.poll(() => guardado(page)).toBe('08019')
  expect(account.puts).toEqual([]); await expect(pregunta(page)).toContainText('Durango')
})

test('volver atrás con un aviso a la vista no recupera el municipio en la dirección', async ({ page, context }) => {
  const account = await server(context, { guest: '28079' })
  account.user = null; account.towns.bea = '08019'
  await eligeYSeVa(page, context, '/')
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  let falla = true
  await context.route('**/api/me', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await page.reload(); await ready(page)
  await page.evaluate(() => { location.href = '#cerca-servicios' })
  await expect(page).toHaveURL(/#cerca-servicios$/)
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('Vuelve a pulsar')).toBeVisible()
  await page.evaluate(() => history.back())
  await expect.poll(() => lee(page, () => location.search + location.hash)).toBe('')
  account.user = 'bea'; falla = false
  await page.evaluate(() => { void (window as any).EUCuenta.refresh() })
  await expect.poll(() => guardado(page)).toBe('08019')
  const otra = await context.newPage()
  await otra.goto(new URL('#cerca-servicios', page.url()).href); await ready(otra)
  await expect.poll(() => guardado(otra)).toBe('08019'); await otra.waitForTimeout(300)
  expect(account.puts).toEqual([])
})

for (const destino of ['/', '/mi-dia']) for (const respuesta of ['Guardar', 'No guardar']) test(`volver atrás después de contestar no recupera el municipio anterior (${destino}, ${respuesta})`, async ({ page, context }) => {
  const account = await server(context)
  await eligeYSeVa(page, context, destino)
  await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  await context.route('**/api/localidad/48027', route => route.fulfill({ status: 429, json: { error: 'rate limited' } }))
  await page.evaluate(() => { location.href = '#localidad-titulo' })
  await expect(page).toHaveURL(/#localidad-titulo$/)
  await pregunta(page).getByRole('button', { name: respuesta, exact: true }).click()
  await expect(pregunta(page)).toHaveCount(0)
  const queda = respuesta === 'Guardar' ? '48027' : '28079', puts = respuesta === 'Guardar' ? [{ user: 'ana', value: '48027' }] : []
  await expect.poll(() => account.puts).toEqual(puts)
  await page.evaluate(() => history.back())
  await expect.poll(() => lee(page, () => location.search + location.hash)).toBe('')
  const otra = await context.newPage()
  await otra.goto(new URL('#localidad-titulo', page.url()).href); await ready(otra)
  await expect.poll(() => guardado(otra)).toBe(queda); await otra.waitForTimeout(300)
  expect(account.puts).toEqual(puts)
})

test('recargar después de ir a otra parte de la página vuelve a esa parte', async ({ page, context }) => {
  const account = await server(context)
  await page.goto('/'); await expect(page).toHaveURL(/municipio=28079$/); await ready(page)
  await page.evaluate(() => { location.href = '#cerca-servicios' })
  await expect(page).toHaveURL(/\/#cerca-servicios$/)
  await page.reload()
  await expect(page).toHaveURL(/\/\?municipio=28079#cerca-servicios$/); await ready(page)
  expect(account.puts).toEqual([])
})

for (const destino of ['/', '/mi-dia']) test(`un guardado sin sitio conserva la búsqueda y la parte de la página (${destino})`, async ({ page, context }) => {
  const account = await server(context)
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (k: string, v: string) { if (k.startsWith('eu-cuenta-pendientes')) throw new DOMException('lleno', 'QuotaExceededError'); original.call(this, k, v) }
  })
  await page.goto(destino + '?municipio=48027&q=Bilbao#localidad-titulo'); await ready(page)
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('No se ha podido guardar en este navegador')).toBeVisible()
  expect(await page.evaluate(() => location.pathname + location.search + location.hash)).toBe(destino + '?q=Bilbao#localidad-titulo')
  expect(account.puts).toEqual([])
})

test('si el navegador no tiene sitio para la cola avisa y no pierde la pregunta', async ({ page, context }) => {
  const account = await server(context)
  await eligeYSeVa(page, context)
  await expect(pregunta(page)).toBeVisible()
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (k: string, v: string) { if (k.startsWith('eu-cuenta-pendientes')) throw new DOMException('lleno', 'QuotaExceededError'); original.call(this, k, v) }
  })
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(pregunta(page).getByText('No se ha podido guardar en este navegador')).toBeVisible(); expect(account.puts).toEqual([])
  await page.goto('/politica/'); await ready(page)
  await expect(pregunta(page)).toContainText('Durango')
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect.poll(() => account.towns.ana).toBe('48027'); await expect(pregunta(page)).toHaveCount(0)
})

test('dos fallos seguidos de la sesión no pierden la pregunta', async ({ page, context }) => {
  const account = await server(context)
  let falla = true
  await context.route('**/api/me', route => falla ? route.fulfill({ status: 503, json: { error: 'x' } }) : route.fallback())
  await page.goto('/?municipio=48027'); await ready(page)
  await page.goto('/politica/'); await ready(page); await expect(page.locator('#municipio-elegido')).toHaveText(/Durango/)
  await expect(pregunta(page)).toHaveCount(0)
  falla = false
  await page.goto('/politica/'); await ready(page)
  await expect(pregunta(page)).toContainText('Durango'); expect(account.puts).toEqual([])
})

test('si la cuenta cambia al contestar, se vuelve a preguntar', async ({ page, context }) => {
  const account = await server(context)
  account.towns.bea = '08019'
  await eligeYSeVa(page, context)
  await expect(pregunta(page)).toBeVisible()
  account.user = 'bea'
  await pregunta(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as any).EUCuenta.user)).toBeNull()
  await page.goto('/politica/'); await ready(page)
  await expect(pregunta(page)).toContainText('Durango'); expect(account.puts).toEqual([])
  expect(await guardado(page)).toBe('08019')
})

test('elegir en los resultados del buscador e irse enseguida también lo pregunta', async ({ page, context }) => {
  await server(context)
  await page.goto('/politica/'); await ready(page)
  await page.goto('/?q=Durango'); await ready(page)
  await context.route(/\/\?municipio=48027$/, route => route.abort())
  await page.locator('.localidad a[href$="municipio=48027"]').click()
  await page.waitForTimeout(300)
  await page.goto('/politica/'); await ready(page)
  await expect(pregunta(page)).toContainText('Durango')
})

test('llegar sola al municipio guardado no cuenta como elegirlo', async ({ page, context }) => {
  const account = await server(context)
  account.towns.bea = '08019'
  await page.goto('/politica/'); await ready(page)
  await page.goto('/'); await expect(page).toHaveURL(/municipio=28079$/)
  await ready(page)
  expect(await page.evaluate(() => sessionStorage.getItem('eu-municipio-automatico'))).toBeNull()
  account.user = 'bea'
  await page.goto('/politica/'); await ready(page)
  await expect.poll(() => guardado(page)).toBe('08019'); await expect(pregunta(page)).toHaveCount(0)
  expect(account.puts).toEqual([])
})

test('sin municipio explícito usa la cuenta y al cambiar de cuenta no sube el municipio anterior', async ({ page, context }) => {
  const account = await server(context, { guest: '48027' })
  await page.goto('/')
  await expect(page).toHaveURL(/\/?municipio=28079$/)
  await expect(page.locator('#localidad-titulo')).toHaveText('Tu municipio: Madrid')
  await ready(page)
  account.user = 'bea'
  await page.evaluate(() => { void (window as any).EUCuenta.refresh() })
  await expect(page).toHaveURL(/\/?municipio=48027$/)
  await expect(page.locator('#localidad-titulo')).toHaveText('Tu municipio: Durango')
  await ready(page)
  expect(account.puts).toEqual([])
  expect(account.towns).toEqual({ ana: '28079', bea: '48027' })
})

test('cerrar sesión recupera el municipio invitado sin modificar el de la cuenta', async ({ page, context }) => {
  const account = await server(context, { guest: '48027' })
  await page.goto('/')
  await expect(page.locator('#localidad-titulo')).toHaveText('Tu municipio: Madrid')
  await ready(page)
  await page.locator('#btn-user').click()
  await page.locator('#btn-logout').click()
  await expect(page).toHaveURL(/\/?municipio=48027$/)
  await expect(page.locator('#localidad-titulo')).toHaveText('Tu municipio: Durango')
  await expect(page.locator('#btn-login')).toBeVisible()
  expect(account.user).toBeNull()
  expect(account.towns.ana).toBe('28079')
  expect(account.puts).toEqual([])
})

test('olvidar municipio guarda el borrado antes de navegar y no lo recupera al recargar', async ({ page, context }) => {
  const account = await server(context)
  await page.goto('/mi-dia')
  await expect(page.locator('#localidad-titulo')).toHaveText('Tu municipio: Madrid')
  await ready(page)
  await page.locator('#localidad-olvidar').click()
  await expect(page).toHaveURL(/\/mi-dia$/)
  await expect(page.locator('#localidad-titulo')).toHaveText('Qué necesitas en tu municipio')
  await expect.poll(() => account.towns.ana).toBeNull()
  await page.reload()
  await ready(page)
  await expect(page.locator('#localidad-titulo')).toHaveText('Qué necesitas en tu municipio')
  await expect(page.locator('#municipio-elegido')).toBeHidden()
  expect(account.puts).toEqual([{ user: 'ana', value: null }])
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull()
})

test('un 429 en la ficha municipal permite olvidar la preferencia local sin inventar el nombre', async ({ page, context }) => {
  const account = await server(context, { guest: '28079' })
  account.user = null
  await context.route('**/api/localidad/28079', route => route.fulfill({
    status: 429, headers: { 'Retry-After': '1' }, json: { error: 'rate limited' },
  }))
  const municipalResponse = page.waitForResponse('**/api/localidad/28079')
  await page.goto('/?municipio=28079')
  await ready(page)
  expect((await municipalResponse).status()).toBe(429)
  await expect(page.locator('#localidad-titulo')).toHaveText('Tu municipio: Madrid')
  await expect(page.locator('#municipio-elegido')).toBeHidden()
  await expect(page.locator('#localidad-olvidar')).toBeVisible()
  await page.locator('#localidad-olvidar').click()
  await expect(page).toHaveURL(test.info().project.use.baseURL! + '/')
  await ready(page)
  await expect(page.locator('#localidad-titulo')).toHaveText('Qué necesitas en tu municipio')
  await expect(page.locator('#localidad-olvidar')).toBeHidden()
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull()
  expect(account.puts).toEqual([])
})
