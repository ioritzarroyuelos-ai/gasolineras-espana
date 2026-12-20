// La cuenta restaura primero las preferencias; el portal sólo las cambia
// cuando la persona pulsa Guardar, ordena sus bloques o elige sus favoritos.
(async () => {
  const key = 'eu-mi-dia-v1';
  const gasKey = 'gs_favs_v1', sportKey = 'eu-deportes-favoritos-v1';
  const serviceStorageName = 'eu-servicios-favoritos-v1';
  const modules = ['tiempo', 'gasolineras', 'luz', 'deportes', 'farmacias', 'itv', 'politica'];
  const names = { tiempo: 'El tiempo', gasolineras: 'Gasolineras', luz: 'Precio de la luz', deportes: 'Deportes', farmacias: 'Farmacias de guardia', itv: 'ITV', politica: 'Política' };
  const defaults = () => ({ version: 1, visible: modules.slice(0, 4), order: [...modules] });
  const panel = document.querySelector('[data-mi-dia]');
  const homeFavorites = document.getElementById('mis-favoritos');
  const grid = document.getElementById('mi-dia-modulos');
  const status = document.getElementById('mi-dia-estado');
  const organizer = document.getElementById('mi-dia-ajustes');
  const customize = document.getElementById('mi-dia-personalizar');
  const rows = [...document.querySelectorAll('[data-dia-setting]')];
  const cards = [...document.querySelectorAll('[data-dia-module]')];
  const bookmarks = [...document.querySelectorAll('[data-dia-toggle]')];
  if (!panel && !homeFavorites && !bookmarks.length && !document.querySelector('[data-avisos-aemet]')) return;
  await Promise.resolve(window.EUCuenta?.ready).catch(() => {});

  function cleanState(value) {
    if (!value || value.version !== 1) return defaults();
    const valid = list => [...new Set(list.filter(id => modules.includes(id)))];
    return {
      version: 1,
      visible: Array.isArray(value.visible) ? valid(value.visible) : defaults().visible,
      order: Array.isArray(value.order) ? valid([...value.order, ...modules]) : [...modules],
    };
  }
  function readState() {
    try { return cleanState(JSON.parse(localStorage.getItem(key) || 'null')); }
    catch { return defaults(); }
  }
  function hasSavedState() {
    try { return JSON.parse(localStorage.getItem(key) || 'null')?.version === 1; }
    catch { return false; }
  }
  let state = readState(), configured = hasSavedState(), unsaved = false, favoriteAnchorRestored = false;
  const announce = (message, warning = false) => {
    if (!status) return;
    status.classList.toggle('sr-only', !warning);
    status.textContent = message;
  };

  function draw() {
    const focused = document.activeElement;
    for (const button of bookmarks) {
      const id = button.dataset.diaToggle;
      if (!modules.includes(id)) continue;
      const on = configured && state.visible.includes(id);
      button.hidden = false;
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', (on ? 'Quitar ' : 'Añadir ') + names[id] + (on ? ' de mis favoritos' : ' a mis favoritos'));
      button.classList.toggle('is-saved', on);
      const label = button.querySelector('[data-dia-toggle-label]');
      if (label) label.textContent = on ? 'Guardado' : 'Guardar';
    }
    refreshFavorites();
    if (!panel) return;
    if (customize) customize.hidden = false;
    for (const checkbox of document.querySelectorAll('[data-dia-visible]')) {
      checkbox.checked = state.visible.includes(checkbox.dataset.diaVisible);
    }
    const rowParent = rows[0]?.parentNode;
    for (const [index, id] of state.order.entries()) {
      const card = cards.find(node => node.dataset.diaModule === id);
      if (card && grid) { card.hidden = !state.visible.includes(id); grid.append(card); }
      const row = rows.find(node => node.dataset.diaSetting === id);
      if (row && rowParent) {
        rowParent.append(row);
        const up = row.querySelector('[data-dia-up]'), down = row.querySelector('[data-dia-down]');
        if (up) up.disabled = index === 0;
        if (down) down.disabled = index === state.order.length - 1;
      }
    }
    const empty = document.getElementById('mi-dia-vacio');
    if (empty) empty.hidden = state.visible.length !== 0;
    if (focused && focused !== document.activeElement && focused.isConnected && !focused.disabled) focused.focus();
  }

  function save(message) {
    configured = true;
    try { localStorage.setItem(key, JSON.stringify(state)); unsaved = false; window.EUCuenta?.changed(key); announce(message); }
    catch { unsaved = true; announce(message + ' El navegador no permite guardarlo: se mantendrá durante esta visita.', true); }
    draw();
  }
  function setVisible(id, on) {
    if (!modules.includes(id)) return;
    state.visible = on ? [...new Set([...state.visible, id])] : state.visible.filter(item => item !== id);
    save(names[id] + (on ? ' añadido a tus favoritos y a Mi día.' : ' quitado de tus favoritos y de Mi día.'));
  }
  for (const button of bookmarks) button.addEventListener('click', () => {
    const id = button.dataset.diaToggle;
    setVisible(id, !(configured && state.visible.includes(id)));
  });
  for (const checkbox of document.querySelectorAll('[data-dia-visible]')) {
    checkbox.addEventListener('change', () => setVisible(checkbox.dataset.diaVisible, checkbox.checked));
  }
  for (const button of document.querySelectorAll('[data-dia-up], [data-dia-down]')) {
    button.addEventListener('click', () => {
      const up = button.hasAttribute('data-dia-up');
      const id = up ? button.dataset.diaUp : button.dataset.diaDown;
      const from = state.order.indexOf(id), to = from + (up ? -1 : 1);
      if (from < 0 || to < 0 || to >= state.order.length) return;
      [state.order[from], state.order[to]] = [state.order[to], state.order[from]];
      save(names[id] + ' en la posición ' + (to + 1) + '.');
      // Reinsertar un nodo puede perder el foco. Mantenerlo en la misma fila,
      // incluso cuando el botón pulsado acaba de llegar a un extremo.
      const row = rows.find(node => node.dataset.diaSetting === id);
      (button.disabled ? row?.querySelector('button:not(:disabled), input') : button)?.focus();
    });
  }
  for (const button of document.querySelectorAll('[data-dia-reset]')) button.addEventListener('click', () => {
    state = defaults(); save('Mi día vuelve a mostrar el tiempo, gasolineras, el precio de la luz y deportes.');
    customize?.focus();
  });
  function setOrganizer(open) {
    if (!organizer || !customize) return;
    organizer.hidden = !open;
    customize.setAttribute('aria-expanded', String(open));
    if (open) organizer.querySelector('input, button, a')?.focus();
    else customize.focus();
  }
  customize?.addEventListener('click', () => setOrganizer(organizer?.hidden !== false));
  document.getElementById('mi-dia-listo')?.addEventListener('click', () => setOrganizer(false));
  organizer?.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); setOrganizer(false); }
  });

  function readList(storageKey) {
    try { const value = JSON.parse(localStorage.getItem(storageKey) || '[]'); return Array.isArray(value) ? value : []; }
    catch { return []; }
  }
  function gasFavorites() {
    const seen = new Set();
    return readList(gasKey).flatMap(item => {
      if (!item || !/^\d{1,12}$/.test(String(item.id ?? '')) || seen.has(String(item.id))) return [];
      seen.add(String(item.id));
      const provincia = String(item.provinciaId || '');
      const validProvince = /^\d{2}$/.test(provincia) && Number(provincia) >= 1 && Number(provincia) <= 52;
      const params = new URLSearchParams(validProvince ? { prov: provincia, station: String(item.id) } : { action: 'favs' });
      return [{ nombre: [typeof item.rotulo === 'string' && item.rotulo.trim() ? item.rotulo : 'Gasolinera', typeof item.municipio === 'string' ? item.municipio : ''].filter(Boolean).join(' · '), url: '/gasolineras/mapa?' + params }];
    });
  }
  function sportFavorites() {
    const seen = new Set();
    return readList(sportKey).filter(item => {
      if (!item || typeof item.id !== 'string' || typeof item.nombre !== 'string' || typeof item.url !== 'string' || seen.has(item.id)) return false;
      if (!/^\/deportes\/(?:competicion\/|futbol\?|baloncesto\?|motor\?)/.test(item.url)) return false;
      // La misma restricción de enlaces que en Deportes. No interpretar HTML
      // guardado ni aceptar otro origen desde el almacenamiento del navegador.
      try { if (new URL(item.url, location.origin).origin !== location.origin) return false; } catch { return false; }
      seen.add(item.id); return true;
    });
  }
  function drawFavorites(selector, items, emptyText) {
    for (const container of document.querySelectorAll(selector)) {
      const activeLink = container.contains(document.activeElement) ? document.activeElement.closest('a')?.getAttribute('href') : null;
      container.replaceChildren();
      if (!items.length) {
        const p = document.createElement('p'); p.textContent = emptyText; container.append(p); continue;
      }
      const list = document.createElement('ul');
      for (const item of items.slice(0, 6)) {
        const row = document.createElement('li'), link = document.createElement('a');
        link.href = item.url; link.textContent = item.nombre; row.append(link); list.append(row);
      }
      container.append(list);
      if (activeLink) [...list.querySelectorAll('a')].find(link => link.getAttribute('href') === activeLink)?.focus({ preventScroll: true });
      if (items.length > 6) {
        const p = document.createElement('p'); p.textContent = 'Aquí aparecen 6 de tus ' + items.length + ' favoritos. Puedes verlos todos en su sección.'; container.append(p);
      }
    }
  }
  function refreshFavorites() {
    const gas = gasFavorites(), sport = sportFavorites();
    const places = (window.EUCuenta?.servicios?.favoritos() || []).map(item => ({ nombre: item.nombre, url: window.EUCuenta.servicios.urlFavorito(item) })).filter(item => item.url);
    drawFavorites('[data-dia-gas-favs]', gas, 'Guarda una gasolinera con la estrella del mapa y aparecerá aquí.');
    drawFavorites('[data-dia-sport-favs]', sport, 'Pulsa Seguir en un equipo, piloto o competición de Deportes para tenerlo aquí.');
    drawFavorites('[data-dia-service-favs]', places, 'Guarda lugares con la estrella de Servicios cerca de ti y aparecerán aquí.');
    if (!homeFavorites) return;
    const selected = configured ? state.order.filter(id => state.visible.includes(id)) : [];
    const urls = { tiempo: '/tiempo/', gasolineras: '/gasolineras/mapa', luz: '/mi-dia', deportes: '/deportes/', farmacias: '/farmacias/guardia', itv: '/itv/', politica: '/politica/' };
    drawFavorites('[data-home-module-favs]', selected.map(id => ({ nombre: names[id], url: urls[id] })), 'Pulsa Guardar en los bloques de esta página para tenerlos a mano.');
    homeFavorites.hidden = !window.EUCuenta?.user && !gas.length && !sport.length && !places.length && !selected.length;
    if (!homeFavorites.hidden && !favoriteAnchorRestored && location.hash === '#mis-favoritos') {
      favoriteAnchorRestored = true;
      homeFavorites.scrollIntoView({ block: 'start' });
    }
    const note = document.getElementById('home-favorites-note');
    if (note) note.textContent = window.EUCuenta?.user
      ? 'Tus favoritos de esta cuenta, a mano cada vez que entres.'
      : 'Estos favoritos están en este navegador. Entra con Google para guardarlos en tu cuenta.';
  }
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) { state = readState(); configured = hasSavedState(); draw(); }
    if ([gasKey, sportKey, serviceStorageName, null].includes(event.key)) refreshFavorites();
  });
  window.addEventListener('eu:cuenta', event => {
    const detail = event.detail || {};
    if (['account', 'pull', 'import', 'ready'].includes(detail.reason) || detail.keys?.includes(key)) {
      state = readState(); configured = hasSavedState(); unsaved = false; draw();
    } else if (detail.keys?.some(value => [gasKey, sportKey, serviceStorageName].includes(value))) refreshFavorites();
  });
  window.addEventListener('pageshow', () => { if (!unsaved) { state = readState(); configured = hasSavedState(); } draw(); });


  // Avisos AEMET en Hoy/Mi día: banner solo con aviso EN VIGOR ahora para
  // el municipio elegido. Sin aviso en vigor, con AEMET caído o sin
  // municipio no se pinta nada: nunca un «sin avisos» en Hoy. Los próximos
  // avisos se ven en la ficha de Tiempo.
  async function drawAvisosAemet() {
    const cajas = [...document.querySelectorAll('[data-avisos-aemet]')];
    if (!cajas.length) return;
    const ineValido = v => typeof v === 'string' && /^\d{5}$/.test(v) ? v : null;
    let ine = ineValido(new URLSearchParams(location.search).get('municipio'));
    if (!ine) { try { ine = ineValido(localStorage.getItem('espana-util-municipio')); } catch { /* sin almacenamiento */ } }
    if (!ine) ine = cajas.map(caja => ineValido(caja.dataset.ine)).find(Boolean) || null;
    if (!ine) return;
    try {
      const res = await fetch('/api/tiempo/avisos/' + ine, { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const d = await res.json();
      if (!d || d.estado !== 'verificado' || !Array.isArray(d.avisos)) return;
      const ahora = Date.now();
      const gravedad = { amarillo: 1, naranja: 2, rojo: 3 };
      const enVigor = d.avisos.filter(a => a && gravedad[a.nivel]
        && typeof a.fenomeno === 'string' && a.fenomeno.trim()
        && Date.parse(a.inicio) <= ahora && ahora <= Date.parse(a.fin));
      if (!enVigor.length) return;
      const grupos = new Map();
      for (const a of enVigor) {
        const clave = [a.nivel, a.inicio, a.fin].join('/');
        const grupo = grupos.get(clave) || { nivel: a.nivel, fin: a.fin, fenomenos: new Set() };
        grupo.fenomenos.add(a.fenomeno.trim());
        grupos.set(clave, grupo);
      }
      const ordenados = [...grupos.values()]
        .sort((a, b) => gravedad[b.nivel] - gravedad[a.nivel] || Date.parse(a.fin) - Date.parse(b.fin))
        .slice(0, 3);
      const zonaHoraria = ['35', '38'].includes(ine.slice(0, 2)) ? 'Atlantic/Canary' : 'Europe/Madrid';
      const hasta = fin => new Intl.DateTimeFormat('es-ES', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: zonaHoraria,
      }).format(new Date(fin));
      const url = typeof d.url === 'string' && d.url.startsWith('https://www.aemet.es/')
        ? d.url : 'https://www.aemet.es/es/eltiempo/prediccion/avisos';
      for (const caja of cajas) {
        caja.replaceChildren();
        for (const grupo of ordenados) {
          const banner = document.createElement('div');
          banner.className = 'eu-aviso-aemet eu-aviso-aemet-' + grupo.nivel;
          const titulo = document.createElement('strong');
          titulo.textContent = 'Aviso ' + grupo.nivel + ' en vigor · ' + [...grupo.fenomenos].join(' y ');
          const detalle = document.createElement('p');
          detalle.textContent = 'Zona de avisos AEMET: '
            + (typeof d.zona === 'string' && d.zona.trim() ? d.zona.trim() : 'la zona de tu municipio')
            + ' · hasta ' + hasta(grupo.fin) + ' (hora local)';
          banner.append(titulo, detalle);
          if (grupo.nivel === 'rojo') {
            const emergencia = document.createElement('p');
            emergencia.className = 'eu-aviso-112';
            emergencia.textContent = 'En emergencia, llama al 112.';
            banner.append(emergencia);
          }
          const enlace = document.createElement('a');
          enlace.href = url;
          enlace.rel = 'noopener';
          enlace.textContent = 'Ver avisos oficiales de AEMET';
          banner.append(enlace);
          caja.append(banner);
        }
      }
    } catch { /* Sin banner: no se afirma que no haya avisos. */ }
  }

  // Precio de la luz PVPC: llega de /api/pvpc (Red Eléctrica vía servidor).
  // Si la fuente falla se dice y queda el enlace oficial; nunca un precio
  // guardado de otro día.
  async function drawPvpc() {
    const cajas = [...document.querySelectorAll('[data-pvpc]')];
    const hoy = document.querySelector('[data-pvpc-hoy]');
    if (!cajas.length && !hoy) return;
    const precio = v => typeof v === 'number' && Number.isFinite(v)
      ? v.toFixed(4).replace('.', ',') : null;
    const hora = h => h && typeof h.hora === 'string' ? h.hora : null;
    try {
      const res = await fetch('/api/pvpc', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('pvpc');
      const d = await res.json();
      const actual = precio(d?.actual?.precioKwh), barata = d?.hoy?.barata, cara = d?.hoy?.cara;
      const proxima = d?.proximaBarata;
      if (!actual || !precio(barata?.precioKwh) || !precio(cara?.precioKwh)) throw new Error('pvpc');
      const manana = d.manana && precio(d.manana.barata?.precioKwh)
        ? 'Mañana, la hora más barata será las ' + hora(d.manana.barata) + ' (' + precio(d.manana.barata.precioKwh) + ' €/kWh).'
        : 'Los precios de mañana se publican hacia las 20:15.';
      for (const caja of cajas) {
        caja.textContent = '';
        const etiqueta = document.createElement('p');
        etiqueta.className = 'eu-price-label';
        etiqueta.textContent = 'PVPC esta hora (' + hora(d.actual) + ' peninsular)';
        const grande = document.createElement('p');
        grande.className = 'eu-price';
        grande.textContent = actual + ' ';
        const unidad = document.createElement('small');
        unidad.textContent = '€/kWh';
        grande.append(unidad);
        const horas = document.createElement('div');
        horas.className = 'eu-luz-horas';
        const bloque = (titulo, h, clase) => {
          const div = document.createElement('div');
          if (clase) div.className = clase;
          const small = document.createElement('small');
          small.textContent = titulo;
          const b = document.createElement('b');
          b.textContent = hora(h) + ' · ' + precio(h.precioKwh) + ' €/kWh';
          div.append(small, b);
          return div;
        };
        horas.append(
          bloque(proxima && proxima.hora !== barata.hora ? 'Más barata que queda hoy' : 'Hora más barata de hoy', proxima || barata, 'eu-luz-barata'),
          bloque('Hora más cara de hoy', cara),
        );
        const nota = document.createElement('p');
        nota.className = 'eu-muted';
        nota.textContent = manana;
        caja.append(etiqueta, grande, horas, nota);
      }
      if (hoy) {
        const b = hoy.querySelector('b'), span = hoy.querySelector('span');
        if (b) b.textContent = actual + ' €/kWh';
        if (span) span.textContent = 'PVPC de las ' + hora(d.actual) + ' · más barata hoy a las ' + hora(barata);
      }
    } catch {
      for (const caja of cajas) {
        caja.textContent = '';
        const p = document.createElement('p');
        p.className = 'eu-muted';
        p.textContent = 'No se puede comprobar el precio ahora. Consulta los precios publicados por Red Eléctrica.';
        caja.append(p);
      }
      if (hoy) {
        const span = hoy.querySelector('span');
        if (span) span.textContent = 'No se puede comprobar ahora; consulta Red Eléctrica';
      }
    }
  }
  window.addEventListener('focus', refreshFavorites);
  draw();
  void drawAvisosAemet();
  // La luz se pide solo cuando su tarjeta o el dato de Hoy entran en
  // pantalla: la portada no gasta una llamada a la API si nadie la ve.
  const pvpcTargets = [...document.querySelectorAll('[data-pvpc], [data-pvpc-hoy]')];
  if (pvpcTargets.length && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); void drawPvpc(); }
    }, { rootMargin: '200px' });
    for (const target of pvpcTargets) observer.observe(target);
  } else if (pvpcTargets.length) void drawPvpc();
})();
