// Una sola preferencia municipal para todo el portal. El formulario conserva
// su alternativa HTML y cada dato personalizado se vuelve a leer en servidor.
(() => {
  // En móvil todas las secciones caben en una sola fila desplazable. Situamos
  // la actual a la vista sin desplazar verticalmente la página ni el mapa.
  const nav = document.querySelector('.mh-nav');
  function showNavSection(link) {
    if (!nav || !link || nav.scrollWidth <= nav.clientWidth) return;
    const bounds = nav.getBoundingClientRect(), activeBounds = link.getBoundingClientRect();
    nav.scrollLeft += activeBounds.left - bounds.left - (nav.clientWidth - activeBounds.width) / 2;
  }
  showNavSection(nav?.querySelector('[aria-current="page"]'));
  nav?.addEventListener('focusin', event => showNavSection(event.target.closest('a')));
  const key = 'espana-util-municipio';
  const form = document.getElementById('municipio-form');
  const input = form?.querySelector('input'), list = document.getElementById('municipio-resultados');
  const chip = document.getElementById('municipio-elegido'), block = document.querySelector('[data-localidad]');
  const forget = document.getElementById('localidad-olvidar');
  const here = new URL(location.href);
  const personal = /^\/mi-dia\/?$/.test(here.pathname);
  const home = here.pathname === '/';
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
  if (form) form.action = destination;
  let timer, request, townRequest = 0, initialized = false, forgetting = false, saving = false;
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

  function townUrl(id) {
    const url = new URL(destination, location.origin);
    url.searchParams.set('municipio', id);
    return url.pathname + url.search;
  }
  // Portada y Mi día se enlazan con el municipio de su HTML, y abrirlo lo guarda. Si
  // nadie ha elegido el de esta página van sin él, y se llega igual al que esté guardado.
  // Los de elegir municipio no cambian.
  function cleanLinks() {
    for (const link of document.querySelectorAll('a[href*="municipio="]')) {
      if (link.closest('#municipio-resultados, .localidad ul')) continue;
      const url = new URL(link.href);
      if (url.origin !== location.origin || !/^\/(?:mi-dia\/?)?$/.test(url.pathname)) continue;
      url.searchParams.delete('municipio'); link.setAttribute('href', url.pathname + url.search + url.hash);
    }
  }
  function showTown(ine, reconcilePage) {
    const serial = ++townRequest;
    if (reconcilePage) cleanLinks();
    if (chip) chip.hidden = true;
    // Olvidar una preferencia local no depende de poder descargar su ficha.
    if (forget) forget.hidden = !/^\d{5}$/.test(ine);
    if (!/^\d{5}$/.test(ine)) {
      if (reconcilePage && (home || personal) && selected && !here.searchParams.has('q')) location.replace(destination);
      return;
    }
    fetch('/api/localidad/' + ine).then(async response => {
      if (!response.ok) {
        throw Error();
      }
      return response.json();
    }).then(m => {
      if (serial !== townRequest || m.ine !== ine || typeof m.nombre !== 'string') return;
      if (chip) {
        chip.href = townUrl(ine); chip.textContent = 'Tu municipio: ' + m.nombre;
        chip.setAttribute('aria-label', chip.textContent); chip.dataset.municipioNombre = m.nombre; chip.hidden = false;
      }
      // No sustituir el HTML con datos parciales ni redirigir una búsqueda:
      // el servidor vuelve a verificar las fechas de los seis bloques.
      if (reconcilePage && !saving && !warned() && (home || personal) && selected !== ine && !here.searchParams.has('q')) {
        try { sessionStorage.setItem(autoKey, ine); } catch { /* Se tratará como elegido. */ }
        location.replace(townUrl(ine) + new URL(location.href).hash);
      }
    }).catch(() => { /* Los enlaces y la búsqueda del servidor siguen disponibles. */ });
  }
  // Con mala conexión se puede cambiar de página antes de guardar el municipio. Se
  // apunta en esta pestaña y la página siguiente pregunta: no se sabe si la sesión
  // sigue siendo la misma, así que nunca se guarda solo.
  const pendingKey = 'eu-municipio-pendiente', autoKey = 'eu-municipio-automatico';
  function pendingTown() {
    try { const value = sessionStorage.getItem(pendingKey) || ''; return /^\d{5}$/.test(value) ? value : ''; }
    catch { return ''; }
  }
  function setPending(ine) {
    // Si se cortó una redirección, su marca no puede valer para lo que se elige ahora.
    if (ine) try { sessionStorage.removeItem(autoKey); } catch { /* No hay marca. */ }
    try { ine ? sessionStorage.setItem(pendingKey, ine) : sessionStorage.removeItem(pendingKey); } catch { /* Sin apuntarlo, se puede volver a elegir. */ }
  }
  // Guardado sin saber quién hay, sigue apuntado: puede ser de una cuenta.
  // Y si mientras tanto se ha elegido otro, el apunte ya es de ese.
  // Tras publicar puede llegar este fichero con el de la cuenta aún anterior, o sin él.
  // Así no se guarda nada solo: queda apuntado hasta que lleguen los dos.
  const matched = () => typeof window.EUCuenta?.elegir === 'function';
  const kept = ine => savedTown() === ine && (!matched() || window.EUCuenta.guardada(key));
  const saved = ine => { if (window.EUCuenta?.comprobada && kept(ine) && pendingTown() === ine) setPending(''); };
  // La página a la que se llega sola enseña el municipio guardado: nadie lo ha elegido.
  // Se anota en su entrada del historial para que al recargarla siga siendo así.
  let unchosen = false;
  function markAlone() { unchosen = true; try { history.replaceState({ municipioSolo: true }, ''); } catch { /* Se tratará como elegido. */ } }
  // Quita sólo el municipio de la dirección; la búsqueda y la parte de la página siguen.
  function cleanAddress() {
    const url = new URL(location.href);
    if (!(home || personal) || !url.searchParams.has('municipio')) return;
    url.searchParams.delete('municipio'); unchosen = true;
    try { history.replaceState({ municipioSolo: true }, '', url.pathname + url.search + url.hash); } catch { /* Se queda como estaba. */ }
  }
  // Ir a otra parte de la misma página crea una entrada nueva, y volver atrás recupera
  // la anterior: si nadie ha elegido el municipio que lleva, se quita.
  for (const name of ['hashchange', 'popstate']) window.addEventListener(name, () => {
    if (unchosen) { cleanAddress(); markAlone(); }
  });
  function arrivedAlone() {
    try {
      const ine = sessionStorage.getItem(autoKey); sessionStorage.removeItem(autoKey);
      if (ine && ine === selected) markAlone();
      return unchosen = !!history.state?.municipioSolo;
    } catch { return false; }
  }
  // Con un aviso a la vista la página no se va sola: hay que poder leerlo y contestar.
  const warned = () => !!document.querySelector('#municipio-pregunta .aviso');
  function follow() { askPending(); cleanLinks(); showTown(savedTown(), !warned()); }
  // Sólo se da por guardado al abrir una página: mientras otra pestaña cambia de
  // cuenta, el municipio puede coincidir un instante.
  function askPending(opening = false, message = '') {
    const ine = pendingTown(), old = document.getElementById('municipio-pregunta');
    if (!ine || kept(ine)) { if (opening) saved(ine); old?.remove(); return; }
    if (old?.dataset.ine === ine) return;
    old?.remove();
    // Desde que se pregunta manda la respuesta: recargar esta dirección ya no guarda.
    markAlone(); cleanLinks();
    const box = document.createElement('div'), text = document.createElement('p');
    box.id = 'municipio-pregunta'; box.dataset.ine = ine; box.setAttribute('role', 'status');
    const say = name => { text.textContent = 'No dio tiempo a guardar ' + name + ' como tu municipio. ¿Lo guardamos?'; };
    say('el que elegiste');
    // El aviso va aquí: el formulario puede estar plegado en la cabecera.
    const warn = message => {
      const note = box.querySelector('.aviso') || document.createElement('p');
      note.className = 'aviso'; note.textContent = message; box.append(note);
      // La página puede quedarse aquí con otra cuenta: abrir su dirección, también en
      // otra pestaña, no debe guardar el municipio que enseña.
      cleanAddress();
    };
    const button = (label, save) => {
      const node = document.createElement('button'); node.type = 'button'; node.textContent = label;
      node.addEventListener('click', async () => {
        if (save) {
          if (!matched()) { warn('Todavía no se puede guardar. Recarga la página y vuelve a intentarlo.'); follow(); return; }
          // Si se iba al municipio anterior, ya no.
          townRequest++;
          // Con la copia de otra cuenta o sin saber quién hay no se toca nada.
          if (!window.EUCuenta?.comprobada) {
            for (const other of box.querySelectorAll('button')) other.disabled = true;
            saving = true;
            await Promise.resolve(window.EUCuenta?.refresh()).catch(() => {});
            saving = false;
            for (const other of box.querySelectorAll('button')) other.disabled = false;
            askPending();
            if (box.isConnected) warn('No habíamos podido comprobar tu sesión y no se ha guardado. Vuelve a pulsar «Guardar».');
            follow(); return;
          }
        }
        const waiting = warned();
        box.remove(); document.getElementById('municipio-estado')?.remove();
        // Recargar una dirección con municipio lo guarda, sea quien sea quien esté
        // entonces: tras contestar no queda ninguno distinto del que ya estaba guardado.
        const open = new URL(location.href).searchParams.get('municipio');
        if (save || open === ine || open !== savedTown()) cleanAddress();
        cleanLinks();
        if (!save) {
          if (pendingTown() === ine) setPending('');
          if (waiting) follow();
          return;
        }
        // Hasta saber si se ha guardado, la página no se mueve ni vuelve a preguntar.
        const who = window.EUCuenta?.user?.sub;
        saving = true;
        try { await window.EUCuenta.elegir(key, ine); } finally { saving = false; }
        saved(ine);
        // Sigue siendo la misma cuenta, pero no ha quedado ni guardado ni en cola.
        if (window.EUCuenta?.comprobada && window.EUCuenta.user?.sub === who && pendingTown() === ine) {
          askPending(false, 'No se ha podido guardar en este navegador. Vuelve a pulsar «Guardar».');
        }
        follow();
      });
      return node;
    };
    box.append(text, button('Guardar', true), button('No guardar', false));
    if (message) warn(message);
    (document.querySelector('main') || document.body).prepend(box);
    fetch('/api/localidad/' + ine).then(response => response.ok ? response.json() : null)
      .then(m => { if (m?.ine === ine && typeof m.nombre === 'string') say(m.nombre); }).catch(() => {});
  }
  window.addEventListener('click', event => {
    const link = event.target.closest?.('#municipio-resultados a, .localidad ul a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    setPending(new URL(link.href).searchParams.get('municipio') || '');
    document.getElementById('municipio-pregunta')?.remove();
  });
  // Una pregunta sin contestar no se sustituye al recargar: sólo eligiendo otro.
  const alone = arrivedAlone();
  if (alone) cleanLinks();
  if (!alone && !pendingTown() && /^\d{5}$/.test(selected) && here.searchParams.get('municipio') === selected) setPending(selected);
  // Sólo la selección explícita de la URL inicial se guarda. Una respuesta
  // de la cuenta nunca vuelve a subir la localidad del HTML de otra sesión.
  (async () => {
    await Promise.resolve(window.EUCuenta?.ready).catch(() => {});
    const explicit = here.searchParams.get('municipio');
    // Una página a la que se llega sola sigue al municipio guardado, no al revés.
    const chosen = !alone && /^\d{5}$/.test(selected) && explicit === selected;
    if (chosen) {
      if (!matched()) cleanLinks();
      else if (savedTown() === selected || await window.EUCuenta.elegir(key, selected)) saved(selected);
      else { storageNotice('El navegador no permite recordar tu municipio. Puedes seguir consultándolo en esta página.'); }
    }
    initialized = true;
    askPending(true);
    showTown(chosen ? selected : savedTown(), alone || !here.searchParams.has('municipio'));
  })();
  window.addEventListener('eu:cuenta', event => {
    if (!initialized || forgetting || saving) return;
    const detail = event.detail || {};
    // Al entrar esperamos a que termine la descarga, no navegamos usando una
    // copia vacía intermedia. Al salir ya se han recuperado las marcas invitadas.
    if (detail.reason === 'pull' || detail.reason === 'import' || (detail.reason === 'account' && !detail.user)) {
      follow();
    }
  });
  // Al volver atrás la página puede reaparecer tal como se dejó, ya contestada en otra.
  window.addEventListener('pageshow', event => { if (event.persisted && initialized) askPending(); });
  window.addEventListener('storage', event => {
    if (initialized && !saving && (event.key === key || event.key === null)) follow();
  });
  forget?.addEventListener('click', async () => {
    forgetting = true;
    await Promise.resolve(window.EUCuenta?.ready).catch(() => {});
    try { localStorage.removeItem(key); }
    catch { forgetting = false; storageNotice('El navegador no permite cambiar esta preferencia. No se ha olvidado el municipio.'); return; }
    setPending('');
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
        const response = await fetch('/api/localidades?q=' + encodeURIComponent(input.value.trim()), { signal: controller.signal });
        if (!response.ok) return;
        const all = await response.json();
        if (controller.signal.aborted || !Array.isArray(all)) return;
        list.replaceChildren(...all.filter(m => m && /^\d{5}$/.test(m.ine) && typeof m.nombre === 'string' && typeof m.provinciaNombre === 'string').map(m => {
          const li = document.createElement('li'), a = document.createElement('a');
          a.href = townUrl(m.ine); a.textContent = m.nombre + ' · ' + m.provinciaNombre; li.append(a); return li;
        }));
      } catch { /* Enter envía el formulario si no hay conexión para sugerencias. */ }
    }, 250);
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') { request?.abort(); clearTimeout(timer); list.replaceChildren(); }
  });
})();
