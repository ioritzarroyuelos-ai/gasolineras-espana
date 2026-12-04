// Una sola preferencia municipal para todo el portal. El formulario conserva
// su alternativa HTML y cada dato personalizado se vuelve a leer en servidor.
// En la portada y en Mi día la elección sigue siendo ?municipio=. En el resto
// de secciones abre la ficha de ese servicio, o se queda en la página si no hay ficha.
(() => {
  // En móvil la sección activa tiene que verse entera, dentro de la fila
  // desplazable, sin mover la página ni el mapa.
  const nav = document.querySelector('.mh-nav');
  function showNavSection(link) {
    if (!nav || !link) return;
    const navBox = nav.getBoundingClientRect(), box = link.getBoundingClientRect();
    if (navBox.width <= 0 || box.width <= 0) return;
    const viewLeft = Math.max(navBox.left, 0), viewRight = Math.min(navBox.right, document.documentElement.clientWidth);
    const pad = 8;
    const delta = box.left < viewLeft + pad ? box.left - viewLeft - pad
      : box.right > viewRight - pad ? box.right - viewRight + pad : 0;
    if (delta) nav.scrollLeft += delta;
  }
  function revealActive() { showNavSection(nav?.querySelector('[aria-current="page"]')); }
  revealActive();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(revealActive));
  document.fonts?.ready?.then(revealActive).catch(() => {});
  nav?.addEventListener('focusin', event => showNavSection(event.target.closest('a')));
  const key = 'espana-util-municipio';
  const form = document.getElementById('municipio-form');
  const input = form?.querySelector('input'), list = document.getElementById('municipio-resultados');
  const chip = document.getElementById('municipio-elegido'), block = document.querySelector('[data-localidad]');
  const forget = document.getElementById('localidad-olvidar');
  const here = new URL(location.href);
  const personal = /^\/mi-dia\/?$/.test(here.pathname);
  const home = here.pathname === '/';
  const sectionField = form?.querySelector('input[name="en"]');
  const section = sectionField?.value || (personal ? 'mi-dia' : 'inicio');
  const destination = personal ? '/mi-dia' : '/';
  // Los visitantes que ya tienen el mapa instalado pueden conservar un SW
  // antiguo. Comprobar su actualización sin registrar otro ni recargar la página.
  if ((home || personal) && 'serviceWorker' in navigator) {
    const updateWorker = () => {
      try {
        if (!navigator.serviceWorker.controller) return;
        navigator.serviceWorker.getRegistration().then(registration => registration?.update()).catch(() => {});
      } catch { /* Una actualización fallida no impide usar el portal. */ }
    };
    if (document.readyState === 'complete') updateWorker();
    else window.addEventListener('load', updateWorker, { once: true });
  }
  let timer, request, townRequest = 0, initialized = false, forgetting = false;
  const selected = block?.dataset.localidad || '';
  function savedTown() {
    try { const value = localStorage.getItem(key) || ''; return /^\d{5}$/.test(value) ? value : ''; }
    catch { return ''; }
  }

  function storageNotice(text) {
    let notice = document.getElementById('municipio-estado');
    if (!notice) {
      notice = document.createElement('p'); notice.id = 'municipio-estado'; notice.setAttribute('role', 'status');
      (block || form || chip?.parentNode)?.append(notice);
    }
    notice.textContent = text;
  }

  function paginaActual() {
    if (location.pathname === '/municipio') return form?.querySelector('input[name="desde"]')?.value || '';
    return location.pathname + location.search;
  }
  function townUrl(id) {
    if (section === 'mi-dia') return '/mi-dia?municipio=' + id;
    if (section === 'inicio') return '/?municipio=' + id;
    const url = new URL('/municipio', location.origin);
    url.searchParams.set('ine', id);
    url.searchParams.set('en', section);
    const desde = paginaActual();
    if (desde) url.searchParams.set('desde', desde);
    return url.pathname + url.search;
  }
  function rutaDeServicio(url, prefijo) {
    return typeof url === 'string' && (url === prefijo || url.startsWith(prefijo + '/')) && !url.includes('//');
  }
  function enlaceDirecto(m) {
    if (section === 'mi-dia') return '/mi-dia?municipio=' + m.ine;
    if (section === 'inicio') return '/?municipio=' + m.ine;
    const titulo = { gasolineras: 'Gasolineras', farmacias: 'Farmacias de guardia', tiempo: 'El tiempo', itv: 'ITV' }[section];
    const prefijo = { gasolineras: '/gasolineras', farmacias: '/farmacias', tiempo: '/tiempo', itv: '/itv' }[section];
    if (titulo && prefijo && Array.isArray(m.servicios)) {
      const hit = m.servicios.find(s => s && s.titulo === titulo && rutaDeServicio(s.url, prefijo));
      if (hit) return hit.url;
    }
    if (section === 'cerca') {
      const actual = location.pathname.startsWith('/cerca') ? location.pathname + location.search : '/cerca';
      const url = new URL(actual, location.origin);
      url.searchParams.set('municipio', m.ine);
      return url.pathname + url.search;
    }
    return '#municipio-form';
  }
  async function fetchMunicipio(url, signal) {
    let response;
    for (let intento = 0; intento < 4; intento++) {
      response = await fetch(url, signal ? { signal } : undefined);
      if (response.status !== 429 || intento === 3 || signal?.aborted) return response;
      await new Promise(resolve => setTimeout(resolve, 350 * (intento + 1)));
    }
    return response;
  }
  function showTown(ine, reconcilePage) {
    const serial = ++townRequest;
    if (chip) chip.hidden = true;
    // Olvidar una preferencia local no depende de poder descargar su ficha.
    if (forget) forget.hidden = !/^\d{5}$/.test(ine);
    if (!/^\d{5}$/.test(ine)) {
      if (reconcilePage && (home || personal) && selected && !here.searchParams.has('q')) location.replace(destination);
      return;
    }
    fetchMunicipio('/api/localidad/' + ine).then(async response => {
      if (!response.ok) {
        throw Error();
      }
      return response.json();
    }).then(m => {
      if (serial !== townRequest || m.ine !== ine || typeof m.nombre !== 'string') return;
      if (chip) {
        chip.href = enlaceDirecto(m); chip.textContent = 'Tu municipio: ' + m.nombre;
        chip.setAttribute('aria-label', chip.textContent); chip.dataset.municipioNombre = m.nombre; chip.hidden = false;
      }
      // No sustituir el HTML con datos parciales ni redirigir una búsqueda:
      // el servidor vuelve a verificar las fechas de los seis bloques.
      if (reconcilePage && (home || personal) && selected !== ine && !here.searchParams.has('q')) {
        location.replace(townUrl(ine));
      }
    }).catch(() => { /* Los enlaces y la búsqueda del servidor siguen disponibles. */ });
  }
  async function recordar(ine) {
    await Promise.resolve(window.EUCuenta?.ready).catch(() => {});
    try {
      if (savedTown() !== ine) {
        localStorage.setItem(key, ine);
        await window.EUCuenta?.changed(key);
      }
    } catch {
      storageNotice('El navegador no permite recordar tu municipio. Puedes seguir consultándolo en esta página.');
    }
  }
  document.addEventListener?.('click', event => {
    const link = event.target?.closest?.('a[data-municipio]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const ine = link.getAttribute('data-municipio') || '';
    if (!/^\d{5}$/.test(ine)) return;
    event.preventDefault();
    const details = document.querySelector('details.mh-local');
    recordar(ine).finally(() => {
      if (details && link.hash === '#municipio-form') details.open = true;
      else location.assign(link.href);
    });
  });
  document.querySelector('[data-municipio-default]')?.addEventListener('click', () => {
    const details = document.querySelector('details.mh-local');
    if (details) details.open = true;
  });
  form?.addEventListener('submit', () => {
    const field = form.querySelector('input[name="desde"]');
    if (!field || location.pathname === '/municipio') return;
    field.value = location.pathname + location.search;
  });
  // Sólo la selección explícita de la URL inicial se guarda. Una respuesta
  // de la cuenta nunca vuelve a subir la localidad del HTML de otra sesión.
  (async () => {
    await Promise.resolve(window.EUCuenta?.ready).catch(() => {});
    const explicit = here.searchParams.get('municipio');
    if (/^\d{5}$/.test(selected) && explicit === selected) {
      try {
        if (savedTown() !== selected) { localStorage.setItem(key, selected); await window.EUCuenta?.changed(key); }
      } catch { storageNotice('El navegador no permite recordar tu municipio. Puedes seguir consultándolo en esta página.'); }
    }
    initialized = true;
    showTown(explicit === selected && /^\d{5}$/.test(selected) ? selected : savedTown(), !here.searchParams.has('municipio'));
  })();
  window.addEventListener('eu:cuenta', event => {
    if (!initialized || forgetting) return;
    const detail = event.detail || {};
    // Al entrar esperamos a que termine la descarga, no navegamos usando una
    // copia vacía intermedia. Al salir ya se han recuperado las marcas invitadas.
    if (detail.reason === 'pull' || detail.reason === 'import' || (detail.reason === 'account' && !detail.user)) {
      showTown(savedTown(), true);
    }
  });
  window.addEventListener('storage', event => {
    if (initialized && (event.key === key || event.key === null)) showTown(savedTown(), true);
  });
  forget?.addEventListener('click', async () => {
    forgetting = true;
    await Promise.resolve(window.EUCuenta?.ready).catch(() => {});
    try { localStorage.removeItem(key); }
    catch { forgetting = false; storageNotice('El navegador no permite cambiar esta preferencia. No se ha olvidado el municipio.'); return; }
    await window.EUCuenta?.changed(key);
    location.assign(destination);
  });
  if (!input || !list) return;
  input.addEventListener('input', () => {
    clearTimeout(timer); request?.abort(); list.replaceChildren();
    if (input.value.trim().length < 2) return;
    timer = setTimeout(async () => {
      const controller = new AbortController(); request = controller;
      try {
        const response = await fetchMunicipio('/api/localidades?q=' + encodeURIComponent(input.value.trim()), controller.signal);
        if (!response.ok) return;
        const all = await response.json();
        if (controller.signal.aborted || !Array.isArray(all)) return;
        list.replaceChildren(...all.filter(m => m && /^\d{5}$/.test(m.ine) && typeof m.nombre === 'string' && typeof m.provinciaNombre === 'string').map(m => {
          const li = document.createElement('li'), a = document.createElement('a');
          a.href = townUrl(m.ine); a.dataset.municipio = m.ine; a.textContent = m.nombre + ' · ' + m.provinciaNombre; li.append(a); return li;
        }));
      } catch { /* Enter envía el formulario si no hay conexión para sugerencias. */ }
    }, 250);
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') { request?.abort(); clearTimeout(timer); list.replaceChildren(); }
  });
})();
