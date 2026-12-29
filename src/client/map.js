// map — fuente REAL del cliente (migrado de src/html/client/*.ts, B2).
// Escapes SIMPLES (ya no vive en template literal). Se empaqueta con
// scripts/gen-client-bundle.mjs → public/static/app.js. Editar AQUI.

// ---- MAPA ----
var map;
var mapLayers = {};

function initMap() {
  // El mapa arranca SIEMPRE en claro (modo oscuro retirado).

  // PAN_BOUNDS: donde el CENTRO del viewport puede moverse. Mismo enfoque
  // que con UK al norte: apretar el rectangulo para que el mapa NO se
  // pueda desplazar mas alla de lo justo que permite centrar cada zona.
  // maxBounds restringe el CENTRO, no los bordes del viewport.
  //   - N=50: UK queda (casi) fuera del viewport en cualquier pan.
  //     Galicia (lat 42.8) centrable en desktop zoom 6 (center max
  //     lat = 50-6.37 = 43.63 > 42.8). En mobile zoom 5 la vista inicial
  //     se desplaza ligeramente al sur pero toda la peninsula queda visible.
  //   - S=12: Canarias (28.1) y El Hierro (27.7) centrables en mobile
  //     zoom 5 (half-lat Mercator ~15.5 en lat baja; 12+15.5=27.5 ≤ 27.7).
  //     Al centrar Canarias en mobile z5 el viewport llega hasta lat 12.6
  //     — muestra Sahara/Mauritania norte, inevitable por el aspect ratio
  //     del movil. El usuario no puede hacer pan mas al sur de S=12, asi
  //     que Mali, Senegal y el resto del continente quedan inalcanzables.
  //   - W=-25.95: apretado desde -27. Canarias Gran Canaria (lng -15.4) debe
  //     poder CENTRARSE en desktop zoom 6 (half-lng ~10.55). Regla:
  //     center.lng >= W + half-lng → W <= -15.4 - 10.55 = -25.95. Mobile
  //     zoom 5 (half-lng ~8.25) tambien cumple: -25.95+8.25 = -17.7 <= -15.4.
  //     No se aprieta mas porque sino desktop z6 no centra Canarias.
  //   - E=15: Menorca (lng 4.3) centrable en desktop zoom 6
  //     (15-10.55 = 4.45 ≥ 4.3).
  // Encuadre FIJO a Espana (peninsula + Baleares + Ceuta/Melilla + Canarias).
  // El mapa NO se puede desplazar fuera de estos limites: solo zoom. Bounds
  // derivados del contorno real (dissolve de las provincias del IGN).
  var ESPANA_BOUNDS = L.latLngBounds(
    [35.1, -9.7],   // SW — Melilla / Galicia (Canarias va en su recuadro)
    [44.0,  4.5]    // NE — Pirineos / Menorca
  );
  var PAN_BOUNDS = ESPANA_BOUNDS;
  var PENINSULA_BOUNDS = ESPANA_BOUNDS;
  // Las dos vistas del mapa grande (ver setMapRegion): Canarias tambien se ve
  // a pantalla completa, no solo dentro del recuadro.
  PENINSULA_VIEW = ESPANA_BOUNDS;
  CANARIAS_VIEW = L.latLngBounds([27.5, -18.4], [29.5, -13.3]);

  map = L.map('map', {
    zoomControl: false,
    attributionControl: false,
    zoomAnimation: true,
    fadeAnimation: true,
    markerZoomAnimation: true,
    minZoom: 5,   // 5 (no 4) — a zoom 4 el viewport cubre medio globo y
                  // PAN_BOUNDS no alcanza a envolverlo: quedaria pinned.
                  // A zoom 5 mobile peninsula todavia encaja en fitBounds.
    // 19 = ultimo nivel con DATO REAL del PNOA (22,9 cm/px a 40 grados). Dejarlo
    // en 20 hacia que el motor estirase la tesela de z19: exactamente el
    // pixelado que se veia. Preferimos cortar donde acaba la informacion real.
    maxZoom: 19,  // OBLIGATORIO para maplibre-gl-leaflet: si falta, el bridge
                  // lanza "Map has no maxZoom specified" y la promesa del
                  // layer queda sin manejar, rompiendo otros flujos UI.
    maxBounds: PAN_BOUNDS,
    maxBoundsViscosity: 1.0,  // 1.0 = rigido. Sin esto el usuario puede
                              // arrastrar fuera de PAN_BOUNDS con inercia y
                              // ve zonas de Europa central / Atlantico N.
    worldCopyJump: false
  });
  // Vista inicial: peninsula + Baleares centrada. Canarias queda fuera del
  // viewport y el usuario la alcanza arrastrando hacia el SO.
  map.fitBounds(PENINSULA_BOUNDS, { padding: [20, 20], animate: false });

  // Capa base clara: arrancamos en raster "voyager_nolabels" — basemap sin
  // toponimia. Las etiquetas las pintamos nosotros (SPAIN_LABELS) en castellano
  // puro mientras carga el upgrade vectorial. Si MapLibre GL + Liberty carga
  // bien (applyLibertyLanguage), reemplazamos esta capa por un vector tile
  // layer con text-field parcheado a name:es — entonces obtenemos todos los
  // municipios/calles/POIs de OSM, en castellano cuando existe el tag.
  // Sin opcion bounds en los tileLayers: los tiles se piden solo para lo
  // que el viewport cubre, y PAN_BOUNDS ya limita el viewport. Con bounds
  // aparecian manchas grises entre la peninsula y Canarias porque los
  // tiles se cortaban antes de donde llegaba el viewport al arrastrar.
  mapLayers.light = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
    subdomains: 'abcd', maxZoom: 19, minZoom: 5, noWrap: true
  });
  // Capa satelite — ortofoto oficial IGN PNOA. SIN
  // overlay de etiquetas ajeno: el intento inicial con CARTO voyager_only_labels
  // trajo nombres en ingles ("SPAIN", "Seville", "Lisbon", "Morocco"...) y
  // ademas cubrian paises que no son Espana. La toponimia la ponemos con
  // labelLayer (SPAIN_LABELS, ya esta en castellano y filtrada a Espana).
  // maxZoom 19 — ultimo nivel con datos PNOA de esta fuente.
  mapLayers.satellite = L.tileLayer('https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{y}.jpeg', {
    attribution: '<a href="https://www.scne.es">CC BY 4.0 scne.es</a>',
    tms: true,   // el TMS del IGN tiene el eje Y invertido
    maxZoom: 19, minZoom: 5, noWrap: true
  });

  // Activar capa segun tema actual. Si el usuario tenia preferencia "satellite"
  // guardada (desde sesion anterior), la restauramos aqui — asi no parpadea
  // entre raster y satelite al arrancar.
  var savedBasemap = null;
  try { savedBasemap = localStorage.getItem('gs_basemap'); } catch(_) {}
  if (savedBasemap === 'satellite') {
    mapLayers.satellite.addTo(map);
  } else {
    mapLayers.light.addTo(map);
  }

  // Controles: zoom y escala ambos en abajo-derecha, apilados. Leaflet inserta
  // controles bottom-* ANTES del primer hijo (insertBefore), asi que el orden
  // se invierte: el ultimo addTo queda visualmente arriba. Para que la escala
  // quede DEBAJO del zoom (como pidio el usuario), anadimos scale PRIMERO y
  // zoom DESPUES — asi DOM queda [zoom, scale] y visualmente zoom arriba,
  // escala pegada al borde inferior.
  L.control.scale({ position: 'bottomright', imperial: false, maxWidth: 120 }).addTo(map);
  var zoomControl = L.control.zoom({ position: 'topright' }).addTo(map);
  var zoomHost = document.getElementById('map-zoom-controls');
  if (zoomHost) zoomHost.appendChild(zoomControl.getContainer());
  initStationDetail();

  // Capa de etiquetas propias — CCAA + ciudades principales en castellano.
  // Funciona como FALLBACK garantizado: mientras MapLibre GL carga (async) y
  // si falla por cualquier motivo (CDN, sin WebGL, CSP, etc.), el usuario ve
  // al menos la toponimia basica en castellano encima del basemap sin rotulos.
  // Cuando MapLibre GL + Liberty se aplica correctamente (applyLibertyLanguage
  // mas abajo), quitamos esta capa porque el vector tile ya trae TODA la
  // toponimia OSM con name:es.
  labelLayer = L.layerGroup().addTo(map);
  renderLabels();
  map.on('zoomend', renderLabels);

  // ---- Recorte "estilo mapa del tiempo": mascara de mar + provincias ----
  // Tapa todo lo que NO es Espana con mar liso (adios Francia/Africa) y dibuja
  // las 50 provincias encima. Pane propio con z-index entre overlayPane(400) y
  // markerPane(600) para quedar SOBRE las teselas (raster o MapLibre) y DEBAJO
  // de los marcadores de gasolineras.
  map.createPane('spainMask');
  map.getPane('spainMask').style.zIndex = 450;
  map.getPane('spainMask').style.pointerEvents = 'none';
  addSpainOverlay();
  initCanariasInset();

  // Upgrade async a tiles vectoriales en castellano: fetcheamos el style
  // Liberty de OpenFreeMap, parcheamos todas las expresiones text-field para
  // que prioricen name:es con fallback a name:latin/name, y reemplazamos la
  // capa base clara. Si algo falla, nos quedamos en el raster + SPAIN_LABELS.
  // .catch() obligatorio: el bridge maplibre-gl-leaflet rechaza promesas
  // internas cuando el map no esta bien configurado (p.ej. sin maxZoom).
  // Sin catch quedaba "Uncaught (in promise) Map has no maxZoom specified"
  // que en algunas rutas rompia renderStations via estado incoherente del map.
  applyLibertyLanguage().catch(function(e) {
    console.warn('[liberty] upgrade no aplicado, seguimos con raster:', (e && e.message) || e);
  });

  setTimeout(function() {
    map.invalidateSize(true);
    var hasSeo = false;
    try { hasSeo = !!(window.__SEO__ && window.__SEO__.provinciaId); } catch(_) {}
    // Una búsqueda o un enlace a una estación ya ha elegido su encuadre.
    // Este ajuste de tamaño no debe cerrar su ficha ni devolverlo al país entero.
    var provinceControl = document.getElementById('sel-provincia');
    var hasSelection = hasSeo || searchOrigin || (provinceControl && provinceControl.value) || document.body.classList.contains('services-map-page');
    var activeBounds = mapRegion === 'canarias' ? CANARIAS_VIEW : ESPANA_BOUNDS;
    if (!hasSelection && !allStations.length) map.fitBounds(activeBounds, { padding: [6, 6], animate: false });
    // minZoom = nivel al que Espana llena la pantalla (no dejar alejarse mas).
    // Se calcula con getBoundsZoom, NO con map.getZoom(): si el contenedor midio
    // 0 en algun frame, getZoom() seria maxZoom (19) y bloquearia el mapa a nivel
    // calle (minZoom=maxZoom). Acotado a [4,6] por si getBoundsZoom tambien
    // devuelve un valor raro con el contenedor sin medir.
    var z = 5;
    try { z = Math.floor(map.getBoundsZoom(activeBounds, false, L.point(6, 6))); } catch(_) {}
    if (!isFinite(z) || z < 4) z = 4;
    if (z > 6) z = 6;
    map.setMinZoom(z);
    // Restaurar la capa de electrolineras si el usuario la dejo activada.
    try {
      if (!document.body.classList.contains('services-map-page') && localStorage.getItem('gs_chargers') === '1') {
        loadChargers(function() { setChargersVisible(true); });
      }
    } catch (_) {}
  }, 100);
}

// Carga la mascara de mar (Espana recortada de un rectangulo) y las provincias.
// Encadenado para garantizar orden de pintado: primero la mascara, luego las
// provincias encima. Ambas en el pane 'spainMask' y no interactivas.
var SEA_COLOR = '#d6e7ef';
// A partir de este zoom el recorte se OCULTA. La silueta es vectorial a escala
// nacional: al acercarse no puede seguir la costa real y se comeria tierra
// (bahias, rias, puertos). En vista pais/region es donde aporta — quitar
// Francia/Africa —; de cerca el mapa normal es mejor.
var MASK_MAX_ZOOM = 9;
var spainOverlayLayers = [];
function addSpainOverlay() {
  // Mascara: un rectangulo enorme relleno de mar con TODO el territorio espanol
  // recortado como agujeros (peninsula, Baleares, Canarias, Ceuta y Melilla) —
  // por eso las islas dejan ver el satelite. El stroke dibuja la linea de costa;
  // el borde del rectangulo exterior cae fuera del viewport (maxBounds).
  var maskStyle = function(){ return { stroke: false, fillColor: SEA_COLOR, fillOpacity: 1 }; };
  var lineStyle = function(){ return { fill: false, color: '#ffffff', weight: 0.9, opacity: 0.7 }; };
  function addLayer(url, style){
    return fetch(url).then(function(r){ return r.json(); }).then(function(gj){
      var layer = L.geoJSON(gj, { pane: 'spainMask', interactive: false, style: style });
      spainOverlayLayers.push(layer);
      if (map.getZoom() <= MASK_MAX_ZOOM) layer.addTo(map);
    });
  }
  // Primero la mascara de mar; despues, las divisiones provinciales.
  // Dentro de Espana no se pinta nada, asi que se ve el satelite.
  // Sin capa de vecinos: su geometria viene de otra fuente (menos precisa que
  // el contorno del IGN) y en la frontera terrestre dejaba una franja de "mar"
  // entre Portugal/Francia y Espana. Fuera del pais, mar liso y punto.
  addLayer('/data/es-mascara.geojson', maskStyle)
    .then(function(){ return addLayer('/data/es-lineas-provincias.geojson', lineStyle); })
    .then(function(){ map.on('zoomend', syncSpainOverlay); })
    .catch(function(e){ console.warn('[spain-overlay] no aplicado:', (e && e.message) || e); });
}

// ---- Recuadro de Canarias -------------------------------------------------
// Mini-mapa anclado en la esquina que muestra las islas con la MISMA capa base
// que el mapa principal y recortadas por su propia mascara. Gracias a el, el
// mapa grande puede encuadrar solo la peninsula (como en los mapas del tiempo)
// sin perder las gasolineras canarias, que se pintan aqui.
var canariasMap = null;
var canariasCluster = null;
var canariasBase = null;

// El mapa grande trabaja en dos regiones. Canarias NO es un recuadro donde te
// encierran: pulsando el recuadro, el archipielago pasa a ocupar la pantalla
// entera igual que la peninsula, y un boton devuelve a la vista peninsular.
var PENINSULA_VIEW = null;
var CANARIAS_VIEW = null;
var mapRegion = 'peninsula';

function setMapRegion(region, skipRender) {
  if (!map || !PENINSULA_VIEW || !CANARIAS_VIEW || region === mapRegion) return;
  mapRegion = region;
  var b = region === 'canarias' ? CANARIAS_VIEW : PENINSULA_VIEW;
  // Soltamos los limites para poder volar a la otra region y los re-aplicamos
  // al llegar, junto con el minZoom del nuevo encuadre.
  map.setMinZoom(4);
  map.setMaxBounds(null);
  map.fitBounds(b, { padding: [6, 6], animate: false });
  map.setMaxBounds(b);
  map.setMinZoom(Math.max(4, Math.min(6, map.getZoom())));
  updateRegionUI();
  if (chargersMain && map.hasLayer(chargersMain)) setChargersVisible(true);
  if (!skipRender && typeof applyFilters === 'function' && allStations && allStations.length) applyFilters();
}

// Muestra el recuadro (vista peninsular) o el boton de volver (vista canaria).
function updateRegionUI() {
  var box = document.querySelector('.canarias-inset');
  var btn = document.getElementById('btn-volver-peninsula');
  var canarias = mapRegion === 'canarias';
  if (box) box.style.display = canarias ? 'none' : '';
  if (btn) btn.style.display = canarias ? '' : 'none';
}

function insetBaseLayer(satellite) {
  return satellite
    ? L.tileLayer('https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{y}.jpeg', { tms: true, maxZoom: 19, noWrap: true, attribution: '<a href="https://www.scne.es">CC BY 4.0 scne.es</a>' })
    : L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png', { subdomains: 'abcd', maxZoom: 19, noWrap: true });
}

function initCanariasInset() {
  if (canariasMap) return;
  var mapEl = document.getElementById('map');
  if (!mapEl || !mapEl.parentNode || typeof L === 'undefined') return;
  var box = document.createElement('div');
  box.className = 'canarias-inset';
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'Islas Canarias');
  mapEl.parentNode.appendChild(box);

  // Interactivo: el recuadro es un mapa de verdad, no una foto. Se puede hacer
  // zoom y desplazarse, pero acotado al archipielago para no perderse en el
  // Atlantico. minZoom se fija al encuadre completo de las islas.
  var CAN_BOUNDS = L.latLngBounds([27.5, -18.4], [29.5, -13.3]);
  canariasMap = L.map(box, {
    zoomControl: false, attributionControl: false,
    dragging: true, scrollWheelZoom: true, doubleClickZoom: true,
    boxZoom: false, keyboard: false, touchZoom: true,
    maxBounds: CAN_BOUNDS, maxBoundsViscosity: 1.0, maxZoom: 19
  });
  canariasMap.fitBounds(CAN_BOUNDS, { padding: [1, 1], animate: false });
  canariasMap.setMinZoom(canariasMap.getZoom());

  // Boton para abrir Canarias A PANTALLA COMPLETA en el mapa grande. El
  // recuadro es un acceso, no un sitio donde encerrar a quien vive alli.
  var expand = document.createElement('button');
  expand.type = 'button';
  expand.className = 'canarias-expand';
  expand.title = 'Ver Canarias a pantalla completa';
  expand.setAttribute('aria-label', 'Ver Canarias a pantalla completa');
  expand.textContent = 'Ampliar';
  L.DomEvent.disableClickPropagation(expand);
  expand.addEventListener('click', function() { setMapRegion('canarias'); });
  box.appendChild(expand);

  // Boton de vuelta, sobre el mapa grande, visible solo en la vista canaria.
  var back = document.createElement('button');
  back.type = 'button';
  back.id = 'btn-volver-peninsula';
  back.className = 'btn-volver-peninsula';
  back.textContent = '← Peninsula';
  back.style.display = 'none';
  back.addEventListener('click', function() { setMapRegion('peninsula'); });
  mapEl.parentNode.appendChild(back);

  var onSat = false;
  try { onSat = localStorage.getItem('gs_basemap') === 'satellite'; } catch (_) {}
  canariasBase = insetBaseLayer(onSat);
  canariasBase.addTo(canariasMap);

  // Mascara propia: recorta la capa base a las islas; fuera, mar liso.
  fetch('/data/es-mascara-canarias.geojson').then(function(r){ return r.json(); }).then(function(gj){
    if (!canariasMap) return;
    L.geoJSON(gj, {
      interactive: false,
      style: function(){ return { stroke: false, fillColor: SEA_COLOR, fillOpacity: 1 }; }
    }).addTo(canariasMap);
  }).catch(function(){});

  canariasCluster = L.markerClusterGroup({
    maxClusterRadius: 120,
    iconCreateFunction: stationClusterIcon
  });
  canariasMap.addLayer(canariasCluster);
  setTimeout(function(){ if (canariasMap) canariasMap.invalidateSize(); }, 200);
}

// Conmuta la capa base del recuadro junto con la del mapa principal.
function syncCanariasBase(satellite) {
  if (!canariasMap) return;
  if (canariasBase) canariasMap.removeLayer(canariasBase);
  canariasBase = insetBaseLayer(satellite);
  canariasBase.addTo(canariasMap);
}

// true si la estacion cae en Canarias (van al recuadro, no al mapa grande).
function isCanarias(lat, lng) {
  return lng < -11 && lat < 31;
}

// Retira el overlay de Leaflet. Se llama cuando MapLibre ha cargado: alli el
// recorte va DENTRO del style (bajo los nombres), asi que este sobra y ademas
// cortaba la toponimia al pintarse por encima de todo.
function removeSpainOverlay() {
  for (var i = 0; i < spainOverlayLayers.length; i++) {
    if (map.hasLayer(spainOverlayLayers[i])) map.removeLayer(spainOverlayLayers[i]);
  }
  spainOverlayLayers = [];
  map.off('zoomend', syncSpainOverlay);
}

// Muestra u oculta el recorte segun el zoom actual (ver MASK_MAX_ZOOM).
function syncSpainOverlay() {
  var show = map.getZoom() <= MASK_MAX_ZOOM;
  for (var i = 0; i < spainOverlayLayers.length; i++) {
    var l = spainOverlayLayers[i];
    if (show && !map.hasLayer(l)) l.addTo(map);
    else if (!show && map.hasLayer(l)) map.removeLayer(l);
  }
}

// Poligono simplificado que cubre unicamente territorio espanol: Peninsula
// Iberica (siguiendo la frontera con Portugal/Francia), Baleares, Canarias,
// Ceuta y Melilla. Lo usamos como filter "within" en cada capa de texto del
// estilo Liberty — asi MapLibre GL solo renderiza labels cuyos features caen
// DENTRO de Espana. Portugal, Francia, Marruecos, Argelia, Gibraltar, Andorra
// quedan sin toponimia.
//
// Precision: ~30 vertices en Peninsula, suficiente para distinguir Portugal
// de Espana en la frontera y no es demasiado lento de evaluar. Archipielagos
// son cajas rectangulares (no hay islas de otro pais en esos bboxes).
var SPAIN_GEOMETRY = {
  type: 'MultiPolygon',
  coordinates: [
    // Peninsula — en sentido antihorario, aproximando frontera con Portugal
    // (oeste) y Francia (norte / Pirineos).
    [[[-9.30, 43.20], [-9.50, 42.80], [-8.88, 42.17], [-8.22, 42.15],
      [-7.05, 41.95], [-6.93, 41.00], [-7.35, 40.20], [-7.20, 39.67],
      [-7.50, 38.85], [-7.35, 38.25], [-7.50, 37.50], [-7.43, 37.20],
      [-6.95, 36.80], [-6.50, 36.45], [-5.85, 36.00], [-5.35, 36.15],
      [-4.40, 36.68], [-3.50, 36.70], [-2.90, 36.70], [-1.80, 36.75],
      [-0.75, 37.60], [0.20, 39.40], [0.55, 40.70], [1.30, 41.00],
      [3.30, 41.90], [3.30, 42.30], [1.70, 42.40], [0.70, 42.70],
      [-0.30, 42.80], [-1.40, 43.05], [-1.75, 43.35], [-2.93, 43.45],
      [-3.80, 43.48], [-4.85, 43.55], [-6.20, 43.65], [-7.42, 43.79],
      [-8.20, 43.75], [-9.30, 43.20]]],
    // Baleares (bbox amplio — no hay islas de otro pais cerca)
    [[[1.00, 38.55], [4.60, 38.55], [4.60, 40.20], [1.00, 40.20], [1.00, 38.55]]],
    // Canarias (bbox amplio)
    [[[-18.30, 27.30], [-13.20, 27.30], [-13.20, 29.60], [-18.30, 29.60], [-18.30, 27.30]]],
    // Ceuta
    [[[-5.43, 35.84], [-5.23, 35.84], [-5.23, 35.95], [-5.43, 35.95], [-5.43, 35.84]]],
    // Melilla
    [[[-3.03, 35.22], [-2.88, 35.22], [-2.88, 35.35], [-3.03, 35.35], [-3.03, 35.22]]]
  ]
};

// Fetch + patch + apply del style Liberty de OpenFreeMap.
// Dos patches:
//   1) text-field -> coalesce(name:es, name:latin, name)  — fuerza castellano
//      incluso si la layer pedia originalmente name:en/name:fr/name:latin.
//   2) filter    -> ["all", originalFilter, ["within", SPAIN_GEOMETRY]]  — solo
//      renderiza texto si la feature cae DENTRO de Espana. Portugal, Francia,
//      Marruecos, Argelia, Andorra, Gibraltar quedan sin ningun label.
function applyMapVisualHierarchy(style) {
  if (!style || !Array.isArray(style.layers)) return style;
  style.layers.forEach(function(layer) {
    var id = layer.id || '', source = layer['source-layer'];
    var paint = layer.paint || (layer.paint = {});
    if (layer.type === 'background') paint['background-color'] = '#f3f5f6';
    if (id === 'natural_earth') paint['raster-opacity'] = 0.12;
    if (layer.type === 'fill') {
      if (source === 'water') paint['fill-color'] = SEA_COLOR;
      else if (source === 'park' || /wood|grass|cemetery|pitch/.test(id)) paint['fill-color'] = '#e2ecdf';
      else if (source === 'landcover') paint['fill-color'] = '#edf0e8';
      else if (source === 'landuse' || source === 'aeroway') paint['fill-color'] = '#ecefef';
      else if (source === 'building') paint['fill-color'] = '#e0e5e7';
    }
    if (layer.type === 'fill-extrusion' && source === 'building') {
      paint['fill-extrusion-color'] = '#e0e5e7';
      paint['fill-extrusion-opacity'] = 0.7;
    }
    if (layer.type === 'line') {
      if (source === 'waterway') paint['line-color'] = '#bbd6e3';
      else if (source === 'park') paint['line-color'] = '#d3dfd0';
      else if (source === 'boundary') paint['line-color'] = '#c5ced3';
      else if (source === 'transportation' && !/rail/.test(id)) {
        var major = /motorway|trunk|primary/.test(id), casing = /casing/.test(id);
        paint['line-color'] = major ? (casing ? '#d8d2c1' : '#f5edd9') : (casing ? '#dfe4e6' : '#ffffff');
      }
    }
    if (layer.type !== 'symbol') return;
    var layout = layer.layout || (layer.layout = {});
    if (layout['text-field']) {
      paint['text-color'] = '#56636d';
      paint['text-halo-color'] = '#ffffff';
      paint['text-halo-width'] = 1.5;
      layout['text-allow-overlap'] = false;
      layout['text-ignore-placement'] = false;
      layout['text-padding'] = 3;
    }
    if (/^label_city/.test(id)) {
      layer.maxzoom = 16;
      paint['text-color'] = '#354651';
      layout['text-size'] = ['interpolate', ['linear'], ['zoom'], 5, 11, 12, 15, 16, 16];
    } else if (id === 'label_town') layer.minzoom = Math.max(layer.minzoom || 0, 8);
    else if (id === 'label_village') layer.minzoom = Math.max(layer.minzoom || 0, 11);
    else if (id === 'label_other') layer.minzoom = Math.max(layer.minzoom || 0, 14);
    else if (id === 'highway-name-major') layer.minzoom = 11;
    else if (id === 'highway-name-minor') layer.minzoom = Math.max(layer.minzoom || 0, 15);
    else if (id === 'highway-name-path') layer.minzoom = Math.max(layer.minzoom || 0, 17);
    else if (source === 'poi') {
      layer.minzoom = Math.max(layer.minzoom || 0, id === 'poi_r20' ? 18 : 17);
      layout['icon-allow-overlap'] = false;
      layout['icon-ignore-placement'] = false;
      paint['icon-opacity'] = 0.75;
    } else if (id === 'airport') layer.minzoom = Math.max(layer.minzoom || 0, 12);
  });
  return style;
}

async function applyLibertyLanguage() {
  // Esperamos a que los scripts MapLibre carguen (son defer, asi que pueden
  // no estar listos cuando initMap() corre).
  var tries = 0;
  while ((typeof L.maplibreGL !== 'function' || typeof window.maplibregl === 'undefined') && tries < 40) {
    await new Promise(function(r) { setTimeout(r, 50); });
    tries++;
  }
  if (typeof L.maplibreGL !== 'function' || typeof window.maplibregl === 'undefined') return;
  try {
    // Timeout duro 6s — si el CDN de OpenFreeMap esta lento o caido, nos
    // quedamos con el raster + SPAIN_LABELS. Sin AbortController, un stall
    // en este fetch dejaba la Promise pendiente indefinidamente consumiendo
    // recursos y podia interferir con otros flujos del cliente.
    var libCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var libTid  = libCtrl ? setTimeout(function() { libCtrl.abort(); }, 6000) : 0;
    var resp = await fetch('https://tiles.openfreemap.org/styles/liberty', {
      credentials: 'omit',
      signal: libCtrl ? libCtrl.signal : undefined
    });
    if (libTid) clearTimeout(libTid);
    if (!resp.ok) return;
    var style = applyMapVisualHierarchy(await resp.json());

    // Recorte de Espana DENTRO del style, no como overlay encima del mapa.
    // Motivo: un overlay de Leaflet se pinta sobre TODO y cortaba los nombres
    // (p.ej. "Cadiz" partido por el borde). Metiendo la mascara como una capa
    // fill situada JUSTO ANTES de las capas de texto, el recorte tapa el
    // terreno de fuera pero la toponimia se dibuja encima y queda intacta.
    var esMask = null, esLines = null;
    try {
      var mr = await fetch('/data/es-mascara.geojson');
      if (mr.ok) esMask = await mr.json();
      var lr = await fetch('/data/es-lineas-provincias.geojson');
      if (lr.ok) esLines = await lr.json();
    } catch (_) {}

    // opts.mascara: incluir el poligono del contorno IGN. Solo hace falta en el
    // mapa normal, para tapar tierra extranjera (Portugal, Francia, Marruecos).
    // En satelite NO se usa: PNOA ya viene recortado a Espana de origen.
    function insertSpainLayers(st, opts) {
      if (!st || !Array.isArray(st.layers)) return st;
      opts = opts || {};
      st.sources = st.sources || {};
      var extra = [];
      // Oceano en azul liso con precision METRICA, del propio tile vectorial.
      // Es quien manda en la COSTA: un vertice cada ~0,5 m a z14.
      extra.push({
        id: 'omt-ocean-fill', type: 'fill', source: 'openmaptiles', 'source-layer': 'water',
        // minzoom 9: por debajo el oceano viene de Natural Earth como poligono
        // global y tapaba el pais entero (mapa azul). Desde z9 son datos OSM.
        minzoom: 9,
        filter: ['==', ['get', 'class'], 'ocean'],
        paint: { 'fill-color': SEA_COLOR, 'fill-opacity': 1 }
      });
      // El contorno IGN solo tapa tierra extranjera y SOLO en vista general:
      // su resolucion (un vertice cada ~3,5 km) cortaba muelles al acercarse,
      // asi que se apaga a partir de MASK_MAX_ZOOM. De la costa ya se ocupa la
      // capa de oceano de arriba, que es tres ordenes de magnitud mas precisa.
      if (opts.mascara && esMask) {
        st.sources['es-mask'] = { type: 'geojson', data: esMask };
        extra.push({
          id: 'es-mask-fill', type: 'fill', source: 'es-mask',
          maxzoom: MASK_MAX_ZOOM + 1,
          paint: { 'fill-color': SEA_COLOR, 'fill-opacity': 1 }
        });
      }
      if (esLines) {
        st.sources['es-lines'] = { type: 'geojson', data: esLines };
        extra.push({
          id: 'es-prov-lines', type: 'line', source: 'es-lines',
          paint: { 'line-color': '#ffffff', 'line-width': 0.9, 'line-opacity': 0.6 }
        });
      }
      // Reordenamos en tres bloques: primero TODO lo que no es texto (terreno,
      // agua, carreteras, fronteras), luego la mascara, y al final los rotulos.
      // Insertar "antes del primer symbol" no bastaba: el estilo trae capas de
      // terreno y fronteras DESPUES de ese punto y se pintaban encima del
      // recorte — por eso segian viendose Francia y Marruecos sin satelite.
      var noTexto = [], texto = [];
      for (var q = 0; q < st.layers.length; q++) {
        var ly = st.layers[q];
        if (!ly) continue;
        if (ly.type === 'symbol') texto.push(ly); else noTexto.push(ly);
      }
      st.layers = noTexto.concat(extra, texto);
      return st;
    }

    // Patch recursivo de text-field. Capturamos CUALQUIER key que empiece por
    // 'name' (name, name:latin, name:en, name:nonlatin, name_en, name_es,
    // name_int, ...) salvo las espanolas, y las reescribimos al mismo coalesce
    // agresivo. Liberty usa mezcla de sintaxis con dos puntos y con underscore
    // (name_en es el fallback ingles por defecto) — ahora los cubrimos todos.
    // Orden del coalesce: name:es > name_es > name:latin > name — garantiza
    // castellano siempre que OSM / OpenMapTiles tengan el tag, y cae a texto
    // original como ultimo recurso.
    function patchGet(expr) {
      if (Array.isArray(expr)) {
        if (expr[0] === 'get' && typeof expr[1] === 'string') {
          var k = expr[1];
          var isNameKey = k === 'name' ||
                          k.indexOf('name:') === 0 ||
                          k.indexOf('name_') === 0;
          var isSpanish = k === 'name:es' || k === 'name_es';
          if (isNameKey && !isSpanish) {
            return ['coalesce',
              ['get', 'name:es'],
              ['get', 'name_es'],
              ['get', 'name:latin'],
              ['get', 'name']
            ];
          }
        }
        return expr.map(patchGet);
      }
      if (expr && typeof expr === 'object') {
        var out = {};
        for (var kk in expr) if (Object.prototype.hasOwnProperty.call(expr, kk)) out[kk] = patchGet(expr[kk]);
        return out;
      }
      return expr;
    }

    // Combina el filter original con "within Espana" — preserva la logica de
    // Liberty (rank, class, etc.) y anade el recorte geografico encima.
    var spatialFilter = ['within', SPAIN_GEOMETRY];
    function addSpanishFilter(originalFilter) {
      if (!originalFilter) return spatialFilter;
      return ['all', originalFilter, spatialFilter];
    }

    if (Array.isArray(style.layers)) {
      for (var i = 0; i < style.layers.length; i++) {
        var layer = style.layers[i];
        if (!layer || !layer.layout) continue;
        if (!layer.layout['text-field']) continue;
        // 1) Castellano siempre
        layer.layout['text-field'] = patchGet(layer.layout['text-field']);
        // 2) Solo dentro de Espana
        layer.filter = addSpanishFilter(layer.filter);
      }
    }

    // Montamos el vector tile layer y lo swap-eamos por el raster claro.
    // minZoom/maxZoom: el bridge maplibre-gl-leaflet valida que el layer
    // conozca sus limites de zoom — sin ellos lanza "Map has no maxZoom".
    // Mapa normal: si necesita la mascara para tapar tierra extranjera.
    insertSpainLayers(style, { mascara: true });
    var libertyLayer = L.maplibreGL({
      style: style,
      minZoom: 4,
      maxZoom: 19,
      attribution: '&copy; <a href="https://openfreemap.org/">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    });
    // Swap SIEMPRE la referencia mapLayers.light por el Liberty vector, aunque
    // el usuario tenga satelite activo en este momento. Si solo lo swap-eabamos
    // cuando wasLight=true, al arrancar en satelite Liberty nunca reemplazaba
    // mapLayers.light y al volver a mapa normal el usuario veia el raster
    // voyager_nolabels + SPAIN_LABELS duplicandose con la toponimia de Liberty
    // cuando alternaba temas.
    var wasLight = map.hasLayer(mapLayers.light);
    if (wasLight) map.removeLayer(mapLayers.light);
    mapLayers.light = libertyLayer;
    if (wasLight) libertyLayer.addTo(map);

    // ---- VERSION HIBRIDA PARA VISTA SATELITE ----
    // El usuario quiere que la vista satelite tenga EXACTAMENTE la misma
    // toponimia que la normal — mismos municipios, calles, barrios, POIs —
    // la unica diferencia debe ser el fondo (ortofoto en lugar de mapa).
    //
    // Para conseguirlo construimos un style derivado del Liberty parcheado
    // que:
    //   1) Anade una source raster con IGN PNOA.
    //   2) Mete al principio de layers una raster layer que pinta el
    //      satelite como fondo.
    //   3) Elimina las layers background/fill/fill-extrusion/line de
    //      Liberty (las que dibujarian tierra/agua/carreteras encima y
    //      taparian el satelite). Dejamos SOLO las symbol — que son las
    //      que llevan el texto (castellano + filtro Espana ya aplicados).
    //   4) Refuerza el halo blanco de todos los symbol para que el texto
    //      contraste bien sobre zonas oscuras de la ortofoto (bosques,
    //      sombras, mar).
    //
    // Es un unico L.maplibreGL — no 2 instancias simultaneas (eso no lo
    // soporta el bridge maplibre-gl-leaflet, lo comprobamos en 2026-04-24).
    // El swap satelite<->normal intercambia capas pero nunca hay 2 vivas a
    // la vez, asi que funciona.
    var satStyle = JSON.parse(JSON.stringify(style));
    satStyle.sources = satStyle.sources || {};
    // Ortofoto oficial del IGN (PNOA Maxima Actualidad):
    //  - Solo cubre Espana; fuera devuelve tesela TRANSPARENTE. Es decir, el
    //    recorte del pais lo da la propia fuente con precision oficial, sin
    //    poligonos que corten muelles y puertos.
    //  - Envia Access-Control-Allow-Origin:* , asi que MapLibre GL puede leer
    //    el tile por fetch() sin pasar por nuestro proxy.
    //  - Es un TMS: eje Y invertido. En MapLibre GL eso se declara con
    //    scheme:'tms' (ver abajo), NO con {-y} en la plantilla.
    // Verificado el 2026-07-18: z19 OK en Madrid y en Santa Cruz de Tenerife,
    // z20 devuelve 404 (el TMS se pregenera hasta z19).
    satStyle.sources['pnoa'] = {
      type: 'raster',
      tiles: [
        'https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{y}.jpeg'
      ],
      // El servicio del IGN es TMS (eje Y invertido). OJO: en MapLibre GL esto
      // se indica con scheme:'tms' y {y} normal — el {-y} de la plantilla es
      // sintaxis de LEAFLET y MapLibre no la interpreta: no cargaba ninguna
      // tesela y el mapa se veia azul entero.
      scheme: 'tms',
      tileSize: 256,
      maxzoom: 19,
      attribution: '<a href="https://www.scne.es">CC BY 4.0 scne.es</a>'
    };
    // Reconstruimos layers: raster satelite primero, luego solo las symbol
    // originales (con halo reforzado para contraste sobre ortofoto).
    var satLayers = [
      // 1) Mar de fondo. Es lo que se ve alli donde PNOA no tiene datos: el
      //    oceano y todo lo que no es Espana (Francia, Portugal, Africa).
      { id: 'sea-bg', type: 'background', paint: { 'background-color': SEA_COLOR } },
      // 2) Ortofoto oficial del IGN, que solo cubre Espana.
      { id: 'satellite-base', type: 'raster', source: 'pnoa', minzoom: 0, maxzoom: 22 },
      // 3) Oceano en azul liso con precision METRICA del propio tile vectorial.
      //    minzoom 9: por debajo, OpenMapTiles sirve el oceano desde Natural
      //    Earth como un poligono global que tapaba TODO el pais (el mapa se
      //    veia azul entero). Desde z9 ya son datos OSM y solo cubre agua.
      //    Ahi abajo no hace falta: PNOA solo tiene datos en Espana, asi que
      //    el recorte lo da la propia ortofoto sobre el fondo azul.
      { id: 'omt-ocean', type: 'fill', source: 'openmaptiles', 'source-layer': 'water',
        minzoom: 9,
        filter: ['==', ['get', 'class'], 'ocean'],
        paint: { 'fill-color': SEA_COLOR, 'fill-opacity': 1 } }
    ];
    if (Array.isArray(satStyle.layers)) {
      for (var sj = 0; sj < satStyle.layers.length; sj++) {
        var L2 = satStyle.layers[sj];
        if (!L2 || L2.type !== 'symbol') continue;  // solo texto/iconos
        var patched = JSON.parse(JSON.stringify(L2));
        patched.paint = patched.paint || {};
        // Halo blanco grueso + texto oscuro: legible sobre cualquier
        // terreno de la ortofoto (asfalto, bosque, mar, nieve).
        patched.paint['text-halo-color'] = 'rgba(255,255,255,0.95)';
        patched.paint['text-halo-width'] = 2;
        patched.paint['text-halo-blur'] = 0.5;
        if (!patched.paint['text-color']) {
          patched.paint['text-color'] = '#1a1a1a';
        }
        satLayers.push(patched);
      }
    }
    satStyle.layers = satLayers;
    // Satelite: SIN mascara. PNOA ya viene recortado a Espana con precision
    // oficial, asi que solo anadimos las lineas de provincia (y el oceano, que
    // ya va en satLayers).
    insertSpainLayers(satStyle, { mascara: false });
    // Quitamos glyphs/sprite no-bloqueantes: no hace falta tocarlos, ya
    // vienen en el style original y el bridge los reutiliza.

    var satLayer = L.maplibreGL({
      style: satStyle,
      minZoom: 4,
      maxZoom: 19,
      attribution: '<a href="https://www.scne.es">IGN PNOA · CC BY 4.0 scne.es</a> &mdash; &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://openfreemap.org/">OpenFreeMap</a>'
    });
    // Swap la referencia mapLayers.satellite (raster PNOA inicial) por el
    // nuevo vector-hibrido. Si el usuario ya tenia satelite activo, hacemos
    // el swap en vivo (quitar raster, anadir hibrido).
    var wasSat = map.hasLayer(mapLayers.satellite);
    if (wasSat) map.removeLayer(mapLayers.satellite);
    mapLayers.satellite = satLayer;
    if (wasSat) satLayer.addTo(map);

    // Liberty trae toda la toponimia en castellano y filtrada a Espana, tanto
    // en vista normal como en la satelite-hibrida: encima NO queremos
    // SPAIN_LABELS porque duplicaria texto. Quitamos labelLayer si el mapa
    // esta en light o satelite ahora; en dark seguimos necesitando
    // SPAIN_LABELS como unica fuente (dark sigue siendo raster nolabels).
    if (labelLayer && (wasLight || wasSat)) {
      map.removeLayer(labelLayer);
      labelLayer = null;
      map.off('zoomend', renderLabels);
    }
    // El recorte ya viaja dentro del style de MapLibre, por debajo del texto:
    // retiramos el overlay de Leaflet para no duplicarlo ni tapar nombres.
    removeSpainOverlay();
  } catch (e) {
    // Silent — nos quedamos con el raster + SPAIN_LABELS que ya estan activos.
  }
}

// ---- ETIQUETAS EN CASTELLANO ----
// Capa propia de texto encima del mapa. Como los tiles vienen sin nombres,
// pintamos nosotros solo lo que queremos ver (Espana) y en el idioma correcto.
//
// Estilo: imitamos a CartoDB Voyager — texto pequeno (10-12px), peso medio,
// gris azulado con halo blanco. Mayusculas suaves para CCAA, sin transformar
// para ciudades. Nada de titulos "ESPANA" gigantes en el centro.
//
// Cada entrada: { t: texto, p: [lat, lng], c: clase CSS, mn: zoom minimo,
// mx: zoom maximo }. Rangos NO solapados (CCAA hasta 7, ciudades desde 8) para
// que el mapa no se llene de texto a zoom intermedio.
//
// Nombres cortos en CCAA que coinciden con capital (Madrid, Murcia, La Rioja
// comparten texto con la ciudad): solo la ciudad a zoom alto; a zoom bajo se
// ven como region sin redundancia.
var labelLayer = null;
var SPAIN_LABELS = [
  // Comunidades autonomas — zoom 5-7. Nombres cortos de uso comun.
  { t: 'Galicia',            p: [42.75, -7.90], c: 'map-label-ccaa', mn: 5, mx: 7 },
  { t: 'Asturias',           p: [43.30, -6.00], c: 'map-label-ccaa', mn: 5, mx: 7 },
  { t: 'Cantabria',          p: [43.20, -4.00], c: 'map-label-ccaa', mn: 6, mx: 7 },
  { t: 'País Vasco',         p: [43.05, -2.60], c: 'map-label-ccaa', mn: 6, mx: 7 },
  { t: 'Navarra',            p: [42.70, -1.65], c: 'map-label-ccaa', mn: 6, mx: 7 },
  { t: 'La Rioja',           p: [42.30, -2.50], c: 'map-label-ccaa', mn: 7, mx: 7 },
  { t: 'Aragón',             p: [41.50, -0.70], c: 'map-label-ccaa', mn: 5, mx: 7 },
  { t: 'Cataluña',           p: [41.80,  1.50], c: 'map-label-ccaa', mn: 5, mx: 7 },
  { t: 'Castilla y León',    p: [41.80, -4.50], c: 'map-label-ccaa', mn: 5, mx: 7 },
  { t: 'Madrid',             p: [40.55, -3.70], c: 'map-label-ccaa', mn: 6, mx: 7 },
  { t: 'Castilla-La Mancha', p: [39.55, -3.30], c: 'map-label-ccaa', mn: 5, mx: 7 },
  { t: 'Extremadura',        p: [39.20, -6.10], c: 'map-label-ccaa', mn: 5, mx: 7 },
  { t: 'C. Valenciana',      p: [39.60, -0.70], c: 'map-label-ccaa', mn: 6, mx: 7 },
  { t: 'Murcia',             p: [38.00, -1.80], c: 'map-label-ccaa', mn: 7, mx: 7 },
  { t: 'Andalucía',          p: [37.40, -4.80], c: 'map-label-ccaa', mn: 5, mx: 7 },
  { t: 'Baleares',           p: [39.70,  3.00], c: 'map-label-ccaa', mn: 6, mx: 7 },
  { t: 'Canarias',           p: [28.30,-15.80], c: 'map-label-ccaa', mn: 5, mx: 7 },
  { t: 'Ceuta',              p: [35.89, -5.32], c: 'map-label-ccaa', mn: 8, mx: 10 },
  { t: 'Melilla',            p: [35.29, -2.94], c: 'map-label-ccaa', mn: 8, mx: 10 },

  // Grandes ciudades (>200k hab o capital de provincia muy visible) — zoom 8+.
  // Visibles desde vista regional.
  { t: 'Madrid',     p: [40.4168, -3.7038], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Barcelona',  p: [41.3851,  2.1734], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Valencia',   p: [39.4699, -0.3763], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Sevilla',    p: [37.3891, -5.9845], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Zaragoza',   p: [41.6488, -0.8891], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Málaga',     p: [36.7213, -4.4214], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Murcia',     p: [37.9922, -1.1307], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Palma',      p: [39.5696,  2.6502], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Las Palmas de Gran Canaria', p: [28.1235, -15.4363], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Bilbao',     p: [43.2630, -2.9350], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Alicante',   p: [38.3452, -0.4810], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Córdoba',    p: [37.8882, -4.7794], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Valladolid', p: [41.6523, -4.7245], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Vigo',       p: [42.2406, -8.7207], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Gijón',      p: [43.5322, -5.6611], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Granada',    p: [37.1773, -3.5986], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'A Coruña',   p: [43.3623, -8.4115], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Oviedo',     p: [43.3614, -5.8593], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Pamplona',   p: [42.8125, -1.6458], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Santa Cruz de Tenerife', p: [28.4636, -16.2518], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Santander',  p: [43.4623, -3.8099], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Toledo',     p: [39.8628, -4.0273], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Vitoria-Gasteiz', p: [42.8467, -2.6716], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Albacete',   p: [38.9943, -1.8585], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Jaén',       p: [37.7796, -3.7849], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Salamanca',  p: [40.9701, -5.6635], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Logroño',    p: [42.4627, -2.4450], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Burgos',     p: [42.3439, -3.6969], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Cádiz',      p: [36.5271, -6.2886], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Almería',    p: [36.8340, -2.4637], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Badajoz',    p: [38.8794, -6.9707], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Cartagena',  p: [37.6257, -0.9966], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Elche',      p: [38.2655, -0.6983], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Jerez de la Frontera', p: [36.6850, -6.1261], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Tarragona',  p: [41.1189,  1.2445], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Lleida',     p: [41.6176,  0.6200], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Girona',     p: [41.9794,  2.8214], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Castellón de la Plana', p: [39.9864, -0.0513], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Huelva',     p: [37.2614, -6.9447], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'León',       p: [42.5987, -5.5671], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Cáceres',    p: [39.4753, -6.3724], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Ourense',    p: [42.3364, -7.8633], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Pontevedra', p: [42.4310, -8.6445], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Lugo',       p: [43.0097, -7.5567], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Algeciras',  p: [36.1314, -5.4506], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Marbella',   p: [36.5108, -4.8825], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'Santiago de Compostela', p: [42.8782, -8.5448], c: 'map-label-city', mn: 8, mx: 20 },
  { t: 'San Sebastián', p: [43.3183, -1.9812], c: 'map-label-city', mn: 9, mx: 20 },

  // Resto de capitales de provincia y ciudades medianas — zoom 9+. Aparecen al
  // acercar un escalon mas para no saturar la vista regional.
  { t: 'Ávila',      p: [40.6566, -4.6812], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Segovia',    p: [40.9429, -4.1088], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Palencia',   p: [42.0095, -4.5246], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Zamora',     p: [41.5033, -5.7446], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Soria',      p: [41.7636, -2.4640], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Guadalajara', p: [40.6286, -3.1669], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Cuenca',     p: [40.0703, -2.1374], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Ciudad Real', p: [38.9848, -3.9273], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Teruel',     p: [40.3440, -1.1069], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Huesca',     p: [42.1401, -0.4089], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'Mérida',     p: [38.9165, -6.3437], c: 'map-label-city', mn: 9, mx: 20 },
  { t: 'L’Hospitalet de Llobregat', p: [41.3596,  2.0997], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Badalona',   p: [41.4500,  2.2474], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Sabadell',   p: [41.5483,  2.1075], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Terrassa',   p: [41.5662,  2.0086], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Mataró',     p: [41.5381,  2.4446], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Móstoles',   p: [40.3223, -3.8649], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Alcalá de Henares', p: [40.4820, -3.3635], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Fuenlabrada', p: [40.2842, -3.7944], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Leganés',    p: [40.3285, -3.7639], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Getafe',     p: [40.3057, -3.7326], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Alcorcón',   p: [40.3459, -3.8244], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Torrejón de Ardoz', p: [40.4556, -3.4822], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Parla',      p: [40.2377, -3.7674], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Alcobendas', p: [40.5406, -3.6417], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Las Rozas',  p: [40.4929, -3.8734], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Majadahonda', p: [40.4733, -3.8720], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Pozuelo de Alarcón', p: [40.4331, -3.8134], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'San Sebastián de los Reyes', p: [40.5479, -3.6254], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Rivas-Vaciamadrid', p: [40.3594, -3.5206], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Coslada',    p: [40.4243, -3.5596], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Valdemoro',  p: [40.1912, -3.6767], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Aranjuez',   p: [40.0312, -3.6033], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Torrelavega', p: [43.3492, -4.0485], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Getxo',      p: [43.3569, -3.0106], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Barakaldo',  p: [43.2963, -2.9880], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Irún',       p: [43.3380, -1.7891], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Avilés',     p: [43.5547, -5.9248], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Ferrol',     p: [43.4842, -8.2330], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Talavera de la Reina', p: [39.9625, -4.8302], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Ponferrada', p: [42.5460, -6.5960], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Manresa',    p: [41.7283,  1.8247], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Reus',       p: [41.1550,  1.1066], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Vilanova i la Geltrú', p: [41.2241,  1.7257], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Sant Cugat del Vallès', p: [41.4725,  2.0863], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Gandía',     p: [38.9680, -0.1808], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Torrevieja', p: [37.9786, -0.6829], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Benidorm',   p: [38.5411, -0.1225], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Orihuela',   p: [38.0846, -0.9446], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Paterna',    p: [39.5027, -0.4411], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Torrent',    p: [39.4370, -0.4668], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Lorca',      p: [37.6724, -1.6989], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Molina de Segura', p: [38.0543, -1.2116], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Dos Hermanas', p: [37.2830, -5.9217], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Utrera',     p: [37.1850, -5.7810], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Sanlúcar de Barrameda', p: [36.7763, -6.3539], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'El Puerto de Santa María', p: [36.5948, -6.2333], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Chiclana de la Frontera', p: [36.4184, -6.1451], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Estepona',   p: [36.4248, -5.1454], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Fuengirola', p: [36.5417, -4.6245], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Torremolinos', p: [36.6203, -4.4999], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Vélez-Málaga', p: [36.7799, -4.1010], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Motril',     p: [36.7517, -3.5222], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Roquetas de Mar', p: [36.7643, -2.6148], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'El Ejido',   p: [36.7760, -2.8142], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Linares',    p: [38.0951, -3.6357], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Arona',      p: [28.1008, -16.6809], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Telde',      p: [27.9958, -15.4189], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Arrecife',   p: [28.9630, -13.5477], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Ibiza',      p: [38.9067,  1.4206], c: 'map-label-city', mn: 10, mx: 20 },
  { t: 'Maó',        p: [39.8885,  4.2658], c: 'map-label-city', mn: 10, mx: 20 }
];

function renderLabels() {
  if (!labelLayer || !map) return;
  labelLayer.clearLayers();
  var z = map.getZoom();
  for (var i = 0; i < SPAIN_LABELS.length; i++) {
    var lab = SPAIN_LABELS[i];
    if (z < lab.mn || z > lab.mx) continue;
    var icon = L.divIcon({
      className: 'map-label ' + lab.c,
      html: lab.t,
      iconSize: null,     // null = el CSS dimensiona segun el texto
      iconAnchor: [0, 0]  // no centrar; el CSS aplica transform: translate(-50%, -50%)
    });
    L.marker(lab.p, { icon: icon, interactive: false, keyboard: false }).addTo(labelLayer);
  }
}

var clusterGroup = null;
var allStations = [];
var filteredStations = [];
var minP = 0, maxP = 0;

var currentMedianPrice = null;              // mediana del listado filtrado actual
var topCheapIds = {};                       // ids de las 3 estaciones mas baratas (para medallas)

// La unidad depende del producto: los gases GNC/GNL y el hidrógeno se venden por kg.
function fmtPriceUnit(price, fuel) {
  if (price == null) return 'N/D';
  if (!fuel) {
    var selectedFuel = document.getElementById('sel-combustible');
    fuel = selectedFuel ? selectedFuel.value : '';
  }
  return price.toFixed(3).replace('.', ',') + ' €/' + fuelUnit(fuel);
}

// ---- ICONS - price badge pill ----
function makeIcon(color, price, selected) {
  var txt = price ? price.toFixed(3).replace('.', ',') + ' €' : 'Sin precio';
  return L.divIcon({
    html: '<div class="station-price-pill' + (selected ? ' is-selected' : '') + '" data-price-color="' + color + '">'
      + '<span class="station-price-amount">' + txt + '</span></div>',
    className: 'station-price-marker' + (selected ? ' is-selected' : ''),
    iconSize: [78, 36], iconAnchor: [39, 18]
  });
}

function stationClusterIcon(cluster) {
  var prices = cluster.getAllChildMarkers().map(function(marker) { return marker.options._price; })
    .filter(function(price) { return typeof price === 'number' && isFinite(price) && price > 0; });
  var cheapest = prices.length ? Math.min.apply(null, prices) : null;
  var count = cluster.getChildCount();
  return L.divIcon({
    html: '<div class="station-cluster-pill">'
      + '<span class="station-cluster-count">' + count + ' gasolineras</span>'
      + '<span class="station-cluster-from">' + (cheapest == null ? 'Sin precio publicado' : 'desde ' + cheapest.toFixed(3).replace('.', ',') + ' €') + '</span></div>',
    className: 'station-cluster-marker', iconSize: [124, 44], iconAnchor: [62, 22]
  });
}

// La seleccion pertenece a la estacion, no a sus coordenadas: dos estaciones
// distintas pueden compartir punto y deben conservar sus propios botones/datos.
var selectedStationId = '';
var markerByStationId = Object.create(null);
var stationDetailReturnFocus = null;
function updateStationMarkerSelection(marker, selected) {
  if (!marker) return;
  marker.setIcon(makeIcon(marker.options._priceColor, marker.options._price, selected));
  marker.setZIndexOffset(selected ? 1000 : 0);
  var node = marker.getElement();
  if (node) {
    node.setAttribute('aria-pressed', String(selected));
    node.setAttribute('data-station-id', marker.options._stationId);
  }
}
function releaseStationMarker(marker) {
  if (!marker || !marker._detailStandalone) return;
  map.removeLayer(marker);
  marker._detailStandalone = false;
  if (marker.options._region === mapRegion && clusterGroup) clusterGroup.addLayer(marker);
  else if (marker.options._region === 'canarias' && canariasCluster) canariasCluster.addLayer(marker);
}
function showSelectedStationMarker(marker) {
  if (!marker || marker._detailStandalone) return;
  // Una seleccion no debe desaparecer dentro de un grupo al mover el mapa.
  // Separarla del grupo tambien resuelve estaciones con coordenadas identicas.
  if (clusterGroup && clusterGroup.hasLayer(marker)) clusterGroup.removeLayer(marker);
  if (canariasCluster && canariasCluster.hasLayer(marker)) canariasCluster.removeLayer(marker);
  marker._detailStandalone = true;
  marker.addTo(map);
}
function initStationDetail() {
  var close = document.getElementById('btn-station-detail-close');
  if (close && !close.dataset.bound) {
    close.dataset.bound = '1';
    close.addEventListener('click', function() { closeStationDetail(); });
    document.addEventListener('keydown', function(event) {
      var target = event.target;
      var marker = target && target.closest && target.closest('.station-price-marker, .station-cluster-marker');
      if (marker && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        event.stopPropagation();
        // Los divIcon tienen role=button, pero un div no activa click con el
        // teclado por si solo. Usamos el mismo camino que el clic del raton.
        if (!event.repeat) marker.click();
        return;
      }
      if (event.key !== 'Escape' || event.defaultPrevented || !selectedStationId) return;
      if (document.querySelector('.modal-backdrop.show, #login-modal:not([hidden])')) return;
      event.preventDefault();
      closeStationDetail();
    });
  }
}
function closeStationDetail(restoreFocus) {
  var selected = markerByStationId[selectedStationId];
  var returnFocus = stationDetailReturnFocus && stationDetailReturnFocus.isConnected
    ? stationDetailReturnFocus : selected && selected.getElement();
  if (returnFocus && returnFocus.closest && returnFocus.closest('[inert]')) {
    returnFocus = selected && selected.getElement() || document.getElementById('btn-sheet-toggle');
  }
  selectedStationId = '';
  updateStationMarkerSelection(selected, false);
  releaseStationMarker(selected);
  var detail = document.getElementById('station-detail');
  if (detail) { detail.hidden = true; delete detail.dataset.stationId; }
  document.body.classList.remove('station-detail-open');
  document.querySelectorAll('.station-card.active').forEach(function(card) { card.classList.remove('active'); });
  if (restoreFocus !== false && (!returnFocus || !returnFocus.isConnected)) returnFocus = map && map.getContainer();
  if (restoreFocus !== false && returnFocus && returnFocus.isConnected) {
    try { returnFocus.focus({ preventScroll: true }); } catch (_) {}
  }
  stationDetailReturnFocus = null;
}
function keepStationVisible(marker) {
  var detail = document.getElementById('station-detail');
  if (!map || !marker || !detail || detail.hidden) return;
  var mapRect = map.getContainer().getBoundingClientRect();
  var panel = detail.getBoundingClientRect();
  var left = 24, top = 32, right = 24, bottom = 32;
  if (window.innerWidth >= 1024) {
    right = Math.min(Math.max(24, mapRect.right - panel.left + 24), Math.max(24, mapRect.width - 180));
    var sidebar = document.getElementById('sidebar');
    if (sidebar && !sidebar.classList.contains('collapsed')) {
      var side = sidebar.getBoundingClientRect();
      if (side.left <= mapRect.left + 2) left = Math.max(24, side.right - mapRect.left + 24);
    }
  } else {
    bottom = Math.min(Math.max(32, mapRect.bottom - panel.top + 24), Math.max(32, mapRect.height - 140));
  }
  // Solo al abrir. Arrastrar el mapa sigue siendo libre y no se recentra solo.
  map.panInside(marker.getLatLng(), { paddingTopLeft: [left, top], paddingBottomRight: [right, bottom], animate: false });
}
function hydrateStationDetail(node, station, fuel, historyDays) {
  var id = String(stationId(station));
  markVisited(id);
  var price = parsePrice(station[fuel]);
  if (price) pushHistoryPoint(id, fuel, price);
  applyPercentileMarkerPos(node);
  var history = node.querySelector('[data-hist-station]');
  if (history) renderHistoryPanel(history, historyDays || 30);
  var prediction = node.querySelector('[data-predict-station]');
  if (prediction) {
    var current = parseFloat(prediction.getAttribute('data-predict-current') || '');
    fetchPredict(id, prediction.getAttribute('data-predict-fuel'), isFinite(current) ? current : null).then(function(result) {
      // La promesa solo conserva este nodo. No puede escribir sobre otra ficha.
      if (prediction.isConnected) prediction.innerHTML = result ? predictBadgeHTML(result) : '';
    });
  }
  var alert = node.querySelector('[data-pop-alert]');
  if (alert && typeof setPopupAlertBtnState === 'function') {
    setPopupAlertBtnState(alert, isTelegramFavActive(id, alert.getAttribute('data-pop-alert-fuel')));
  }
}
function openStationDetailById(id, options) {
  options = options || {};
  id = String(id);
  var index = filteredStations.findIndex(function(station) { return String(stationId(station)) === id; });
  if (index < 0) return false;
  var station = filteredStations[index];
  var coords = stationLatLng(station);
  var region = coords && isCanarias(coords.lat, coords.lng) ? 'canarias' : 'peninsula';
  if (map && region !== mapRegion) setMapRegion(region);
  var detail = document.getElementById('station-detail');
  var content = document.getElementById('station-detail-content');
  if (!detail || !content) return false;
  var wasOpen = !detail.hidden;
  var sameStation = wasOpen && detail.dataset.stationId === id;
  var scrollTop = sameStation ? content.scrollTop : 0;
  var history = sameStation && content.querySelector('[data-hist-days]');
  var historyDays = history ? parseInt(history.getAttribute('data-hist-days'), 10) : 30;
  var focusedAction = null;
  if (options.focus === false && content.contains(document.activeElement)) {
    var focused = document.activeElement;
    ['data-pop-fav', 'data-pop-share', 'data-pop-copy', 'data-pop-compare', 'data-pop-alert', 'data-hist-range'].some(function(attribute) {
      if (!focused.hasAttribute(attribute)) return false;
      focusedAction = { attribute: attribute, value: focused.getAttribute(attribute) };
      return true;
    });
  }
  if (!wasOpen || options.focus !== false) stationDetailReturnFocus = document.activeElement;
  var previousMarker = markerByStationId[selectedStationId];
  updateStationMarkerSelection(previousMarker, false);
  if (selectedStationId !== id) releaseStationMarker(previousMarker);
  selectedStationId = id;
  var marker = markerByStationId[id];
  if (marker && map) showSelectedStationMarker(marker);
  updateStationMarkerSelection(marker, true);
  if (typeof closeMobileSidebar === 'function') closeMobileSidebar();
  detail.hidden = false;
  detail.dataset.stationId = id;
  detail.setAttribute('aria-label', 'Gasolinera ' + (station.Rotulo || '') + ', ' + (station.Municipio || ''));
  document.body.classList.add('station-detail-open');
  content.innerHTML = buildPopup(station);
  content.scrollTop = scrollTop;
  highlightCard(index);
  var fuel = document.getElementById('sel-combustible').value;
  try { hydrateStationDetail(content, station, fuel, historyDays); }
  catch (error) { console.warn('[ficha] No se pudo completar el contenido adicional:', error); }
  if (options.focus !== false) {
    var close = document.getElementById('btn-station-detail-close');
    if (close) close.focus({ preventScroll: true });
  } else if (focusedAction) {
    content.querySelectorAll('[' + focusedAction.attribute + ']').forEach(function(control) {
      if (control.getAttribute(focusedAction.attribute) === focusedAction.value) control.focus({ preventScroll: true });
    });
  }
  if (options.pan !== false && marker && map) {
    requestAnimationFrame(function() { if (selectedStationId === id) keepStationVisible(marker); });
  }
  return true;
}

// ---- UTILS ----
function parsePrice(v) {
  if (!v || v === '') return null;
  return parseFloat(String(v).replace(',', '.'));
}

function priceColor(price) {
  if (!price) return 'gray';
  var range = maxP - minP;
  if (range < 0.001) return 'green';
  var pct = (price - minP) / range;
  if (pct < 0.33) return 'green';
  if (pct < 0.66) return 'yellow';
  return 'red';
}


// Detecta si una gasolinera es 24H
function is24H(h) {
  if (!h) return false;
  var u = String(h).toUpperCase().replace(/\s/g, '');
  return /^(?:L-D:?)?(?:24H|00:00-24:00)$/.test(u);
}

// Version corta para la tarjeta (primer segmento)
function horarioCard(h) {
  if (!h) return 'Horario no disponible';
  if (is24H(h)) return '&#x2665; Abierto 24 horas';
  var segs = h.split(';').map(function(s){ return s.trim(); }).filter(Boolean);
  if (!segs.length) return esc(h);
  return esc(segs[0]) + (segs.length > 1 ? ' (+' + (segs.length-1) + ' tramos)' : '');
}

// Version completa para el popup (cada tramo en su linea)
function horarioPopup(h) {
  if (!h) return '<span class="popup-muted">Horario no disponible</span>';
  if (is24H(h)) return '<span class="popup-h24">&#x2665; Abierto 24 horas todos los días</span>';
  var segs = h.split(';').map(function(s){ return s.trim(); }).filter(Boolean);
  return segs.map(function(seg) {
    var parts = seg.match(/^([^:]+):\s*(.+)$/);
    if (!parts) return '<div class="popup-segment">' + esc(seg) + '</div>';
    return '<div class="popup-segment-row">'
      + '<span class="popup-seg-day">' + esc(parts[1].trim()) + '</span>'
      + '<span class="popup-seg-hrs">' + esc(parts[2].trim()) + '</span>'
      + '</div>';
  }).join('');
}

var FUELS_POPUP = [
  ['Precio Gasolina 95 E5', 'G-95'],
  ['Precio Gasolina 98 E5', 'G-98'],
  ['Precio Gasoleo A', 'Gasoleo A'],
  ['Precio Gasoleo Premium', 'Gasoleo Prem.'],
  ['Precio Gases licuados del petroleo', 'GLP'],
  ['Precio Gas Natural Comprimido', 'GNC'],
  ['Precio Gas Natural Licuado', 'GNL'],
  ['Precio Hidrogeno', 'H2'],
  ['Precio Diesel Renovable', 'Diesel Renov.'],
];

// Mapeo claves Ministerio → codigos cortos aceptados por POST /api/reports/price
// (whitelist REPORT_FUELS en src/index.tsx). Sin este map, el cliente empaquetaba
// la clave larga ("Precio Gasolina 95 E5") en data-pop-report y el server
// respondia 400 "bad fuel" porque la whitelist son codigos ('95', 'diesel', ...).
// Si la clave no esta aqui, no pintamos el boton de reportar — asi el usuario
// no se come un 400 opaco.
var REPORT_FUEL_CODES = {
  'Precio Gasolina 95 E5':              '95',
  'Precio Gasolina 98 E5':              '98',
  'Precio Gasoleo A':                   'diesel',
  'Precio Gasoleo Premium':             'diesel_plus',
  'Precio Gases licuados del petroleo': 'glp',
  'Precio Gas Natural Comprimido':      'gnc',
  'Precio Gas Natural Licuado':         'gnl',
  'Precio Hidrogeno':                   'hidrogeno',
  'Precio Diesel Renovable':            'diesel_renov'
};

// Dibuja un sparkline SVG alineado por fecha. Acepta:
//   points          : array principal [{d:"YYYY-MM-DD", p:euros}]
//   medianPoints    : array opcional de mediana provincial para pintar linea
//                     de referencia discontinua (misma escala vertical).
// Ambas series comparten eje: calculamos min/max considerando las dos, asi
// la linea de mediana no se sale del SVG si la estacion se dispara. El eje X
// conserva la distancia real entre días. Los huecos cortan las líneas: nunca
// dibujamos un precio confirmado para un día que no se pudo descargar.
function buildSparkline(points, medianPoints) {
  if (!points || points.length < 2) return '';
  // Ventana de fechas: union ordenada de las dos series.
  var dateSet = {};
  points.forEach(function(pp) { dateSet[pp.d] = true; });
  if (medianPoints) medianPoints.forEach(function(mp) { dateSet[mp.d] = true; });
  var dates = Object.keys(dateSet).sort();
  if (dates.length < 2) return '';
  var startTime = Date.parse(dates[0]), endTime = Date.parse(dates[dates.length - 1]);

  // Escala vertical sobre el conjunto completo (estacion + mediana) para
  // evitar que una serie se salga arriba/abajo.
  var allVals = points.map(function(pp) { return pp.p; });
  if (medianPoints) medianPoints.forEach(function(mp) { allVals.push(mp.p); });
  var min = Math.min.apply(null, allVals);
  var max = Math.max.apply(null, allVals);
  var range = max - min || 0.001;
  var w = 220, h = 60;
  function xOf(date) { return ((Date.parse(date) - startTime) / (endTime - startTime) * w).toFixed(1); }
  function yOf(p) {
    return (h - ((p - min) / range) * (h - 4) - 2).toFixed(1);
  }
  function pathFor(series) {
    return series.map(function(pt, i) {
      var x = xOf(pt.d);
      var y = yOf(pt.p);
      var gap = i === 0 || Date.parse(pt.d) - Date.parse(series[i - 1].d) > 86400000;
      return (gap ? 'M' : 'L') + x + ',' + y;
    }).join(' ');
  }
  var path = pathFor(points);
  // Area bajo la curva: cerramos desde el ultimo punto hasta el primero por
  // la base del SVG. Usamos solo los puntos de la estacion (no la mediana).
  var lastX = xOf(points[points.length-1].d);
  var firstX = xOf(points[0].d);
  var area = path + ' L' + lastX + ',' + h + ' L' + firstX + ',' + h + ' Z';
  var first = points[0].p, last = points[points.length-1].p;
  var cls = last > first + 0.005 ? 'sp-up' : (last < first - 0.005 ? 'sp-down' : 'sp-flat');
  // Marcador del ultimo punto: un circulo en el final de la linea principal
  // para que el usuario vea de un vistazo donde estamos hoy. preserveAspectRatio
  // none deforma circulos, asi que usamos un rect cuadrado pequeno (3x3) que
  // al estirarse en X se ve como un punto rectangular — aceptable y muy claro.
  var lastY = yOf(points[points.length - 1].p);
  var svg = '<svg class="sparkline ' + cls + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">'
          + (path.indexOf(' M') < 0 ? '<path class="sp-area" d="' + area + '"/>' : '')
          + '<path d="' + path + '"/>';
  if (medianPoints && medianPoints.length >= 2) {
    svg += '<path class="sp-median" d="' + pathFor(medianPoints) + '"/>';
  }
  svg += '<rect class="sp-dot" x="' + (parseFloat(lastX) - 1.5).toFixed(1) + '" y="' + (parseFloat(lastY) - 1.5).toFixed(1) + '" width="3" height="3"/>';
  svg += '</svg>';
  return svg;
}

// Formatea YYYY-MM-DD como "DD mes" en castellano abreviado ("19 abr").
// Usado en los ejes del chart para que el rango sea autoexplicativo sin
// necesidad de scrollear hasta las stats.
var SPARK_MESES_ES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function formatSparkDate(iso) {
  if (!iso || iso.length < 10) return '';
  var d = parseInt(iso.slice(8, 10), 10);
  var m = parseInt(iso.slice(5, 7), 10) - 1;
  if (isNaN(d) || m < 0 || m > 11) return '';
  return d + ' ' + SPARK_MESES_ES[m];
}

// Panel de historico asincrono. buildPopup() emite el marcador HTML con
// data-atributos; renderHistoryPanel lee esos atributos, hace fetch a
// /api/history/:id (+ /api/history/province/:id en paralelo) y rellena.
// Separado del sparkline para poder reusar el fetch desde toggles de rango.
function buildHistoryPlaceholder(stationId, provinciaId, fuel, fuelLabel, currentPrice) {
  var stAttr = encodeURIComponent(stationId || '');
  var prAttr = encodeURIComponent(provinciaId || '');
  var fAttr  = encodeURIComponent(fuel || '');
  var flAttr = encodeURIComponent(fuelLabel || '');
  var cp     = currentPrice ? currentPrice.toFixed(3) : '';
  return '<div class="popup-trend-top hist-panel"'
       + ' data-hist-station="' + stAttr + '"'
       + ' data-hist-province="' + prAttr + '"'
       + ' data-hist-fuel="' + fAttr + '"'
       + ' data-hist-fuel-label="' + flAttr + '"'
       + ' data-hist-current="' + cp + '"'
       + ' data-hist-days="30">'
       + '<div class="popup-trend-caption">📈 Evolucion (' + esc(fuelLabel || fuel) + ')</div>'
       + '<div class="hist-toggles" role="tablist" aria-label="Rango de historico">'
       + '<button type="button" class="hist-toggle"            data-hist-range="7"   role="tab" aria-selected="false">7d</button>'
       + '<button type="button" class="hist-toggle active"     data-hist-range="30"  role="tab" aria-selected="true">30d</button>'
       + '<button type="button" class="hist-toggle"            data-hist-range="90"  role="tab" aria-selected="false">90d</button>'
       + '<button type="button" class="hist-toggle"            data-hist-range="365" role="tab" aria-selected="false">1a</button>'
       + '</div>'
       + '<div class="hist-body" data-hist-body="1"><div class="hist-loading">⏳ Cargando historial…</div></div>'
       + '</div>';
}

// Hace fetch a los endpoints (estacion + mediana provincial) en paralelo y
// pinta el sparkline + stats dentro del contenedor dado. 'days' es el rango.
// Si el servidor devuelve 503 (dev sin D1) o el station no tiene datos, cae
// al historico local de localStorage — seguimos mostrando algo util.
function renderHistoryPanel(container, days) {
  var stationIdV = decodeURIComponent(container.getAttribute('data-hist-station') || '');
  var provinceId = decodeURIComponent(container.getAttribute('data-hist-province') || '');
  var fuel       = decodeURIComponent(container.getAttribute('data-hist-fuel') || '');
  var fuelLabel  = decodeURIComponent(container.getAttribute('data-hist-fuel-label') || '');
  var currentStr = container.getAttribute('data-hist-current') || '';
  var currentP   = currentStr ? parseFloat(currentStr) : null;
  var body       = container.querySelector('[data-hist-body]');
  if (!body) return;
  // Refresca estado visual de los toggles
  var toggles = container.querySelectorAll('.hist-toggle');
  for (var i = 0; i < toggles.length; i++) {
    var range = toggles[i].getAttribute('data-hist-range');
    var active = range === String(days);
    toggles[i].classList.toggle('active', active);
    toggles[i].setAttribute('aria-selected', active ? 'true' : 'false');
  }
  container.setAttribute('data-hist-days', String(days));
  var requestId = (container.__historyRequestId || 0) + 1;
  container.__historyRequestId = requestId;
  body.innerHTML = '<div class="hist-loading">⏳ Cargando historial…</div>';

  // Fetch estacion (obligatorio) + mediana provincial (opcional, no bloquea).
  // El endpoint provincial valida fuel contra los codigos cortos del Ministerio
  // ("95", "diesel"...), no contra la etiqueta larga del dropdown -- traducimos.
  var fuelCodeForUrl = FUEL_CODES_BY_LABEL[fuel] || fuel;
  var stationUrl = '/api/history/' + encodeURIComponent(stationIdV) + '?days=' + days;
  var medianUrl  = provinceId && FUEL_CODES_BY_LABEL[fuel]
    ? '/api/history/province/' + encodeURIComponent(provinceId) + '?fuel=' + encodeURIComponent(fuelCodeForUrl) + '&days=' + days
    : null;

  var pStation = fetch(stationUrl, { credentials: 'same-origin' }).then(function(r) {
    if (r.status === 503) return { unavailable: true };
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  });
  var pMedian = medianUrl
    ? fetch(medianUrl, { credentials: 'same-origin' }).then(function(r) {
        if (!r.ok) return null;
        return r.json();
      }).catch(function(){ return null; })
    : Promise.resolve(null);

  Promise.all([pStation, pMedian]).then(function(results) {
    if (container.__historyRequestId !== requestId) return;
    var st = results[0], md = results[1];
    if (st && st.unavailable) {
      renderFallbackLocal(body, stationIdV, fuel, days);
      return;
    }
    // El servidor devuelve la serie indexada por codigo corto ("95",
    // "diesel"...), pero fuel aqui es la etiqueta larga del Ministerio
    // ("Precio Gasolina 95 E5"). Reusamos fuelCodeForUrl (mismo mapeo); si no
    // esta en el mapa (GLP/H2 sin tracking D1) cae al fallback local.
    var series = (st && st.series && st.series[fuelCodeForUrl]) || [];
    // Remap a formato interno {d, p} que usa buildSparkline.
    var points = series.map(function(p) { return { d: p.date, p: p.price }; });
    var medianPoints = null;
    if (md && md.median && md.median.length >= 2) {
      medianPoints = md.median.map(function(p) { return { d: p.date, p: p.price }; });
    }
    var missing = st && st.missing_dates && st.missing_dates[fuelCodeForUrl] || [];
    if (points.length < 2 && !missing.length) {
      // Fallback a localStorage si no hay 2 puntos historicos aun (primer
      // dia tras deploy o estacion sin tracking suficiente).
      renderFallbackLocal(body, stationIdV, fuel, days);
      return;
    }
    renderHistoryBody(body, points, medianPoints, currentP, fuelLabel, fuel);
    if (missing.length) {
      var note = document.createElement('p');
      note.className = 'trend-label u-mt-2';
      note.textContent = 'Falta la captura de ' + missing.length + (missing.length === 1 ? ' día' : ' días')
        + ' en este periodo. La gráfica deja esos días sin datos.';
      body.appendChild(note);
    }
  }).catch(function() {
    // Un cambio posterior de rango tiene prioridad sobre esta respuesta.
    if (container.__historyRequestId !== requestId) return;
    renderFallbackLocal(body, stationIdV, fuel, days);
  });
}

function renderFallbackLocal(body, stationIdV, fuel, days) {
  var local = getHistory()[stationIdV + '|' + fuel] || [];
  if (local.length < 2) {
    body.innerHTML = '<div class="hist-empty">Sin datos suficientes para este rango</div>';
    return;
  }
  // Aplicamos un cutoff por 'days' para que el slider local respete el rango.
  var cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  var cutoffStr = cutoff.toISOString().slice(0, 10);
  var filtered = local.filter(function(pt) { return pt.d >= cutoffStr; });
  if (filtered.length < 2) {
    body.innerHTML = '<div class="hist-empty">Sin datos suficientes para este rango</div>';
    return;
  }
  renderHistoryBody(body, filtered, null, null, fuel, fuel);
  var note = document.createElement('div');
  note.className = 'trend-label u-mt-2';
  note.textContent = 'ℹ Datos locales (servidor sin historial)';
  body.appendChild(note);
}

// Pinta el cuerpo del panel: sparkline + stats (min/max/media) + badge de
// "precio historicamente bajo". Extraido para poder llamarlo desde fallback
// local y desde la via normal.
function renderHistoryBody(body, points, medianPoints, currentPrice, fuelLabel, fuel) {
  var vals = points.map(function(p) { return p.p; });
  var min = Math.min.apply(null, vals);
  var max = Math.max.apply(null, vals);
  var avg = vals.reduce(function(a, b) { return a + b; }, 0) / vals.length;
  var fmt = function(v) { return fmtPriceUnit(v, fuel); };
  // Badge "historicamente bajo": precio actual <= percentil 10 del periodo.
  // Usamos una copia ordenada para no mutar el array original.
  var sorted = vals.slice().sort(function(a, b) { return a - b; });
  var p10 = sorted[Math.max(0, Math.floor(sorted.length * 0.1) - 1)];
  var p90 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))];
  var lowBadge = '';
  var highBadge = '';
  if (currentPrice && sorted.length >= 5) {
    // El +/- 0.0005 absorbe redondeos de eurosToCents en el servidor (precios
    // son multiplos de 0.001 €/L en las dos puntas).
    if (currentPrice <= p10 + 0.0005) {
      lowBadge = '<div class="hist-lowbadge">🏆 Precio historicamente bajo</div>';
    } else if (currentPrice >= p90 - 0.0005) {
      // Senal inversa: si ha estado mas barato la mayoria de dias, espera;
      // el combustible en Espana suele volver a su banda en 1-2 semanas.
      highBadge = '<div class="hist-highbadge">💸 Precio historicamente alto</div>';
    }
  }
  // Tendencia total sobre la ventana mostrada
  var first = vals[0], last = vals[vals.length - 1];
  var delta = last - first;
  var trendClass = delta > 0.005 ? 'trend-up' : (delta < -0.005 ? 'trend-down' : '');
  var trendArrow = delta > 0.005 ? '↑' : (delta < -0.005 ? '↓' : '→');
  var trendTxt = '<div class="trend-label u-mt-2 ' + trendClass + '">'
               + trendArrow + ' ' + (delta >= 0 ? '+' : '') + delta.toFixed(3).replace('.', ',') + ' €/' + fuelUnit(fuel) + ' en ' + points.length + ' observaciones</div>';

  var legend = medianPoints
    ? '<div class="hist-legend">'
      + '<span><span class="hist-legend-swatch hist-legend-price"></span>Esta estación</span>'
      + '<span><span class="hist-legend-swatch hist-legend-median"></span>Mediana provincial</span>'
      + '</div>'
    : '';

  // Envolvemos el sparkline en un grid con eje Y a la izquierda (max arriba,
  // min abajo) y eje X debajo (fecha inicio izquierda, fecha fin derecha).
  // Antes el SVG iba "pelado" y el usuario no sabia que rango de fechas ni
  // que precios mostraba — solo veia dos lineas sin contexto.
  var firstDate = points[0].d;
  var lastDate = points[points.length - 1].d;
  var chartHtml = '<div class="hist-chart">'
    + '<div class="hist-chart-y">'
      + '<span class="hist-chart-y-max">' + fmt(max) + '</span>'
      + '<span class="hist-chart-y-min">' + fmt(min) + '</span>'
    + '</div>'
    + '<div class="hist-chart-canvas">' + buildSparkline(points, medianPoints) + '</div>'
    + '<div class="hist-chart-x">'
      + '<span>' + formatSparkDate(firstDate) + '</span>'
      + '<span>' + formatSparkDate(lastDate) + '</span>'
    + '</div>'
  + '</div>';

  body.innerHTML = chartHtml
    + legend
    + '<div class="hist-stats">'
    + '<div class="hist-stat"><div class="hist-stat-label">Min</div><div class="hist-stat-value">' + fmt(min) + '</div></div>'
    + '<div class="hist-stat"><div class="hist-stat-label">Media</div><div class="hist-stat-value">' + fmt(avg) + '</div></div>'
    + '<div class="hist-stat"><div class="hist-stat-label">Max</div><div class="hist-stat-value">' + fmt(max) + '</div></div>'
    + '</div>'
    + trendTxt
    + lowBadge
    + highBadge;
}

// Ship 10: calcula el percentil del precio dentro del conjunto filtrado.
// Devuelve:
//   { rank, pct, cheaperThanPct, quintile, total }
// donde:
//   rank            → posicion 1-based (1 = mas barato)
//   pct             → percentil [0..100] del precio (0 = mas barato, 100 = mas caro)
//   cheaperThanPct  → % de estaciones a las que supera en barato (pct invertido)
//   quintile        → 0..4 (0 = top 20% mas barato, 4 = bottom 20%)
//   total           → N de estaciones con precio valido en el conjunto
// Devuelve null si no hay >=3 estaciones con precio (histograma sin sentido).
function computePricePercentile(price, stations, fuel) {
  if (!price || !stations || !fuel) return null;
  var prices = [];
  for (var i = 0; i < stations.length; i++) {
    var p = parsePrice(stations[i][fuel]);
    if (p != null) prices.push(p);
  }
  if (prices.length < 3) return null;
  prices.sort(function(a, b) { return a - b; });
  // Rank: primer indice donde prices[idx] >= price. 1-based.
  var rank = 1;
  for (var j = 0; j < prices.length; j++) {
    if (prices[j] < price) rank = j + 2;
    else break;
  }
  if (rank > prices.length) rank = prices.length;
  // pct 0..100: donde cae el precio en la distribucion. 0 = mas barato posible.
  var pct = ((rank - 1) / Math.max(1, prices.length - 1)) * 100;
  if (pct < 0) pct = 0; if (pct > 100) pct = 100;
  var cheaperThanPct = Math.max(0, Math.min(100, Math.round(100 - pct)));
  var quintile = Math.min(4, Math.floor(pct / 20));
  return {
    rank: rank, pct: pct, cheaperThanPct: cheaperThanPct,
    quintile: quintile, total: prices.length
  };
}

// Dibuja un mini-histograma en 5 bins (quintiles) con marcador en la posicion
// de la estacion. Colores: verde (top 20%) → rojo (peor 20%), pasando por
// amarillo/naranja. El marcador es una linea vertical negra/blanca (adaptada a
// dark) en la posicion proporcional al percentil.
function buildPercentileHistogram(info) {
  if (!info) return '';
  var bins = [
    '<div class="ph-bin ph-bin--q0"></div>',
    '<div class="ph-bin ph-bin--q1"></div>',
    '<div class="ph-bin ph-bin--q2"></div>',
    '<div class="ph-bin ph-bin--q3"></div>',
    '<div class="ph-bin ph-bin--q4"></div>'
  ].join('');
  // Clamp marker al [2%..98%] para que no desaparezca en los bordes con el
  // knob de 10px de diametro (centrado via translateX(-50%)).
  var rawPct = typeof info.pct === 'number' && isFinite(info.pct) ? info.pct : 0;
  var markerPct = Math.max(2, Math.min(98, rawPct));
  var label;
  if (info.rank === 1) {
    label = '🏆 La más barata de su zona (' + info.total + ' estaciones)';
  } else if (info.quintile === 0) {
    label = 'Top 20% más barato — más barata que el ' + info.cheaperThanPct + '% (' + info.total + ')';
  } else if (info.quintile === 4) {
    label = 'Peor 20% — solo supera al ' + info.cheaperThanPct + '% (' + info.total + ')';
  } else {
    label = 'Más barata que el ' + info.cheaperThanPct + '% de su zona (' + info.total + ')';
  }
  var markerTitle = 'Tú: posición ' + info.rank + ' de ' + info.total;
  // IMPORTANTE: no usamos style="left:X%" inline porque el CSP (style-src sin
  // 'unsafe-inline') los bloquea y el marcador acaba en left:auto = 0 (extremo
  // izquierdo, zona verde) aunque el precio sea el mas caro. En su lugar
  // guardamos el porcentaje en data-pct y hydrateStationDetail aplica
  // element.style.left en runtime (asignacion JS no cae bajo style-src).
  // Ver commit que corrige este bug para contexto completo.
  return '<div class="popup-percentile" aria-label="' + esc(label) + '">'
       +   '<div class="ph-track">'
       +     '<div class="ph-bins">' + bins + '</div>'
       +     '<div class="ph-marker" title="' + esc(markerTitle) + '" data-pct="' + markerPct.toFixed(1) + '"></div>'
       +   '</div>'
       +   '<div class="ph-label ph-label--q' + info.quintile + '">' + label + '</div>'
       + '</div>';
}

// Ship 25.6 (fix) — Aplica el left:X% del marcador via JS una vez que el
// contenido de la ficha esta en el DOM. Lo llama hydrateStationDetail. Esta separacion existe porque CSP con style-src sin
// 'unsafe-inline' strippea los style inline del HTML y el marcador acabaria
// siempre en la zona verde (left default=0) aunque el precio fuese el mas caro.
function applyPercentileMarkerPos(popupNode) {
  if (!popupNode) return;
  var nodes = popupNode.querySelectorAll('.ph-marker[data-pct]');
  for (var i = 0; i < nodes.length; i++) {
    var pct = parseFloat(nodes[i].getAttribute('data-pct'));
    if (isFinite(pct)) nodes[i].style.left = pct.toFixed(1) + '%';
  }
}

// Enlaces por coordenadas: cada proveedor recibe el destino de esta estación.
function buildNavigationLinks(lat, lng, name) {
  if (!coordinatesInSpain(lat, lng)) return '';
  var coords = lat.toFixed(6) + ',' + lng.toFixed(6);
  return '<div class="popup-nav-section"><h3 class="popup-nav-title">Cómo llegar</h3><div class="popup-nav-row">'
    + '<a class="popup-nav-btn popup-nav-google" href="https://www.google.com/maps/dir/?api=1&amp;destination=' + coords + '&amp;travelmode=driving" target="_blank" rel="noopener">Google Maps</a>'
    + '<a class="popup-nav-btn popup-nav-waze" href="https://www.waze.com/ul?ll=' + coords + '&amp;navigate=yes" target="_blank" rel="noopener">Waze</a>'
    + '<a class="popup-nav-btn popup-nav-apple" href="https://maps.apple.com/?daddr=' + coords + '&amp;q=' + encodeURIComponent(name || 'Destino') + '&amp;dirflg=d" target="_blank" rel="noopener">Apple Maps</a>'
    + '</div></div>';
}

function buildPopup(s) {
  var fuel = document.getElementById('sel-combustible').value;
  var fuelEntry = FUELS_POPUP.find(function(f){ return f[0] === fuel; });
  var fuelLabel = fuelEntry ? fuelEntry[1] : fuel;
  var mainPrice = parsePrice(s[fuel]);
  var mainColor = mainPrice ? priceColor(mainPrice) : 'gray';
  var id = stationId(s);
  var fav = isFav(id);

  var lat = parseFloat((s['Latitud'] || '').replace(',', '.'));
  var lng = parseFloat((s['Longitud (WGS84)'] || '').replace(',', '.'));
  var hasCoords = coordinatesInSpain(lat, lng);

  // Estado abierta/cerrada
  var status = isOpenNow(s['Horario'], s);
  var statusHtml = '';
  if (status) {
    statusHtml = status.open
      ? '<span class="status-chip status-open">● Abierta' + (status.closesAt ? ' hasta ' + esc(status.closesAt) : '') + '</span>'
      : '<span class="status-chip status-closed">● Cerrada' + (status.opensAt ? ' hasta ' + esc(status.opensAt) : '') + '</span>';
  }

  // Ship 25.6: Badge "Solo socios" para Costco. El Ministerio publica sus
  // precios (obligados por ley) pero repostar requiere tarjeta Costco Club.
  // Aviso en el popup para que el usuario no conduzca hasta ahi sin saberlo.
  var rotuloUpper = (s['Rotulo'] || '').toUpperCase();
  if (rotuloUpper.indexOf('COSTCO') >= 0) {
    statusHtml = (statusHtml ? statusHtml + ' ' : '')
      + '<span class="status-chip status-members">🔑 Solo socios Costco Club</span>';
  }

  // Distancia orientativa en línea recta. El recorrido real lo calcula la app de navegación.
  var distHtml = '';
  var distanceOrigin = searchOrigin || munCenter;
  if (distanceOrigin && hasCoords) {
    var kmPop = distanceKm(distanceOrigin.lat, distanceOrigin.lng, lat, lng);
    var originLabel = searchOrigin ? 'tu ubicación' : 'el centro de la zona elegida';
    distHtml = '<span class="popup-distance">' + kmPop.toFixed(1).replace('.', ',') + ' km en línea recta desde ' + originLabel + '</span>';
  }

  // Compara la cantidad elegida con el precio intermedio del listado; no estima trayectos.
  var savingsHtml = '';
  if (fuelUnit(fuel) === 'L' && mainPrice && currentMedianPrice && currentMedianPrice > mainPrice) {
    var tankP = getRefuelLitres();
    var grossP = (currentMedianPrice - mainPrice) * tankP;
    if (grossP >= 0.5) {
      savingsHtml = '<div class="savings-badge u-mt-6">' + grossP.toFixed(2).replace('.', ',') + ' € menos por ' + tankP + ' L'
        + '<span class="savings-sub">Frente al precio intermedio del listado. No incluye el desplazamiento.</span></div>';
    }
  }

  // Predictor: placeholder que carga al abrir la ficha. Solo si hay
  // mainPrice (si la estacion no tiene precio publicado, no hay nada que
  // predecir). Marcamos el contenedor con data-predict-* para que el
  // hidratador de la ficha dispare fetchPredict. Siempre pinta el combustible
  // como codigo corto (95/98/diesel/diesel_plus) — el cliente filtra los que
  // no estan en FUEL_CODES_BY_LABEL.
  var predictPlaceholder = '';
  if (mainPrice && FUEL_CODES_BY_LABEL[fuel]) {
    predictPlaceholder = '<div class="predict-slot"'
      + ' data-predict-station="' + esc(id) + '"'
      + ' data-predict-fuel="' + esc(fuel) + '"'
      + ' data-predict-current="' + mainPrice.toFixed(3) + '"></div>';
  }

  // Panel de historico asincrono. Renderizamos el placeholder en el HTML del
  // contenido; el fetch (y la pintura del sparkline) empiezan despues de
  // insertarlo en la ficha. Esto evita bloquear la apertura y nos
  // deja variar el rango (7/30/90/1a) sin rebuild completo.
  // Si la estacion no vende este combustible (mainPrice null), no pintamos
  // el panel de historico — "Sin datos suficientes" sonaria a dato roto cuando
  // en realidad la estacion simplemente no distribuye ese producto.
  var provinciaId = s['IDProvincia'] || '';
  var sparkHtml = mainPrice ? buildHistoryPlaceholder(id, provinciaId, fuel, fuelLabel, mainPrice) : '';

  var navBtns = hasCoords ? buildNavigationLinks(lat, lng, s['Rotulo'] || 'Gasolinera')
    : '<p class="hint">Ubicación en el mapa pendiente de confirmar. Comprueba la dirección antes de acudir.</p>';

  // Acciones (fav, share, copiar, comparar)
  // El boton "Comparar" cambia de label segun si la estacion ya esta en la
  // seleccion. Dos clicks consecutivos sobre la misma estacion la toggle
  // (anadir/quitar), y al llegar a 2 el siguiente click abre el modal en
  // vez de apilar una 3a (vease handler en el delegado).
  var inCompare = compareIds && compareIds.indexOf(id) !== -1;
  var actionBtns =
      '<div class="popup-actions">'
    + '  <button data-pop-fav="' + esc(id) + '" aria-pressed="' + fav + '" aria-label="' + (fav ? 'Quitar de favoritas' : 'Añadir a favoritas') + '">'
    + (fav ? '★ Favorita' : '☆ Guardar')
    + '  </button>'
    + '  <button data-pop-compare="' + esc(id) + '" aria-pressed="' + inCompare + '" aria-label="' + (inCompare ? 'Quitar de comparativa' : 'Añadir a comparativa') + '">'
    + (inCompare ? '⚖️ En comparativa' : '⚖️ Comparar')
    + '</button>'
    + '  <button data-pop-share="' + esc(id) + '" aria-label="Compartir gasolinera">📤 Compartir</button>'
    + '  <button data-pop-copy="' + esc((s['Direccion']||'') + ', ' + (s['Municipio']||'')) + '" aria-label="Copiar dirección">📋 Copiar</button>'
    + '</div>';

  // Ship 27: boton "Activar alerta" por Telegram. Usa el combustible
  // seleccionado en el mapa. Solo si la estacion vende ese combustible
  // (mainPrice) y el codigo es conocido. El estado inicial (activa/no) se lee
  // del cache local de suscripciones; el toggle lo maneja el delegado en ui.ts
  // (data-pop-alert). El resumen se manda cada manana a las 8:00.
  var alertRow = '';
  var alertFuelCode = FUEL_CODES_BY_LABEL[fuel];
  if (mainPrice && alertFuelCode) {
    var alertOn = (typeof isTelegramFavActive === 'function') && isTelegramFavActive(id, alertFuelCode);
    alertRow =
        '<div class="popup-alert-row">'
      + '<button class="popup-alert-btn" data-pop-alert="' + esc(id) + '" data-pop-alert-fuel="' + esc(alertFuelCode) + '"'
      + ' aria-pressed="' + alertOn + '" aria-label="' + (alertOn ? 'Quitar alerta de precio' : 'Activar alerta de precio por Telegram') + '">'
      + (alertOn ? '🔔 Alerta activa' : '🔔 Activar alerta')
      + '</button>'
      + '</div>';
  }

  // priceColor() ya devuelve uno de {green,yellow,red,gray}; lo usamos como
  // sufijo de clase (.popup-price-main--green, .popup-header--green, etc.).
  // Asi evitamos style inline con color calculado en tiempo real sin tener
  // que mantener una tabla de casos especiales en JS.
  // El Ministerio publica "" (cadena vacia) cuando la estacion NO distribuye
  // ese combustible — p.ej. una cooperativa agricola que solo vende Gasoleo B.
  // Mensaje explicito en vez de "Sin precio" para que el usuario no piense
  // que es un fallo de carga de datos.
  var priceDisplay = mainPrice
    ? '<strong class="popup-price-main popup-price-main--' + mainColor + '">' + mainPrice.toFixed(3).replace('.', ',') + ' <span class="popup-price-main-unit">€/' + fuelUnit(fuel) + '</span></strong>'
    : '<span class="popup-price-none">No se vende aquí</span>';

  // Ship 8: link de reporte. Solo lo mostramos si hay precio publicado — si
  // no hay, no tiene sentido reportar "precio incorrecto". data-pop-report
  // lleva el contexto minimo (id|fuelCode|precio|rotulo) para que el handler en
  // features.ts abra el modal con los datos prefijados sin pasar por lookup.
  // fuelCode = codigo corto ('95','diesel',...) — el server valida contra la
  // misma whitelist (REPORT_FUELS). Si el combustible seleccionado no tiene
  // traduccion conocida, no pintamos el boton.
  var reportLink = '';
  var reportFuelCode = REPORT_FUEL_CODES[fuel];
  if (mainPrice && reportFuelCode) {
    var repPayload = id + '|' + reportFuelCode + '|' + mainPrice.toFixed(3) + '|' + (s['Rotulo'] || 'Gasolinera');
    reportLink = '<button class="popup-report-link" data-pop-report="' + esc(repPayload) + '" type="button">'
               + '🚩 Reportar precio incorrecto'
               + '</button>';
  }

  // Ship 10: mini-histograma de posicion (percentil) del precio dentro del
  // conjunto filtrado actual. Contexto relativo inmediato — "esta gasolinera
  // es la mas barata de tu busqueda" / "te quedan 10% mas baratas". Solo
  // sobre filteredStations porque la comparacion tiene que ser con lo que el
  // usuario esta viendo (si filtra REPSOL, percentil dentro de REPSOL).
  var percentileHtml = '';
  if (mainPrice && filteredStations && filteredStations.length >= 3) {
    var pInfo = computePricePercentile(mainPrice, filteredStations, fuel);
    if (pInfo) percentileHtml = buildPercentileHistogram(pInfo);
  }

  return '<div class="popup-root">'
    // Cabecera — la gradiente del fondo se pinta por clase .popup-header--<color>
    + '<div class="popup-header popup-header--' + mainColor + '">'
    + '  <div class="popup-header-title">⛽ ' + esc(s['Rotulo'] || 'Gasolinera') + '</div>'
    + '  <div class="popup-header-sub">📍 ' + esc(s['Direccion'] || '') + ', ' + esc(s['Municipio'] || '') + distHtml + '</div>'
    + (statusHtml ? '  <div class="popup-header-status">' + statusHtml + '</div>' : '')
    + '</div>'
    // Precio
    + '<div class="popup-price-row">'
    + '  <span class="popup-fuel-label">' + esc(fuelLabel) + '</span>'
    + '  ' + priceDisplay
    + '</div>'
    + navBtns
    + actionBtns
    + savingsHtml
    + alertRow
    // Horario (uso --mb4 porque la caption del horario lleva mb:4 a diferencia
    // de la de Evolucion, que es mb:2 por defecto)
    + '<div class="popup-trend-top">'
    + '  <div class="popup-trend-caption popup-trend-caption--mb4">🕐 Horario</div>'
    + horarioPopup(s['Horario'])
    + '</div>'
    + sparkHtml
    + percentileHtml
    + predictPlaceholder
    + reportLink
    + '</div>';
}

// ---- RENDER MARKERS ----
function renderMarkers(stations) {
  if (document.body.classList.contains('services-map-page') && !document.body.classList.contains('sv-fuel-mode')) return;
  // Si initMap fallo (typeof L === 'undefined' por adblocker/red), 'map'
  // es undefined y llamar map.removeLayer tumbaria el render de la lista.
  // Bailamos silenciosamente: el banner de fallo del mapa ya esta visible,
  // la lista y los filtros siguen funcionando sin pins.
  if (typeof map === 'undefined' || !map) return;
  var previousSelection = markerByStationId[selectedStationId];
  if (previousSelection && previousSelection._detailStandalone) map.removeLayer(previousSelection);
  if (clusterGroup) map.removeLayer(clusterGroup);
  markerByStationId = Object.create(null);
  if (canariasCluster) canariasCluster.clearLayers();  // el recuadro se repuebla abajo

  var fuel = document.getElementById('sel-combustible').value;
  var prices = stations.map(function(s) { return parsePrice(s[fuel]); }).filter(function(p) { return p !== null; });
  minP = prices.length ? Math.min.apply(null, prices) : 0;
  maxP = prices.length ? Math.max.apply(null, prices) : 0;

  // Los grupos reservan espacio para cantidad + precio minimo sin superponerse.
  clusterGroup = L.markerClusterGroup({
    maxClusterRadius: function() { return window.innerWidth < 1024 ? 120 : 90; },
    showCoverageOnHover: false,
    iconCreateFunction: stationClusterIcon
  });

  var bounds = [];
  stations.forEach(function(s) {
    var lat = parseFloat((s['Latitud'] || '').replace(',', '.'));
    var lng = parseFloat((s['Longitud (WGS84)'] || '').replace(',', '.'));
    if (!coordinatesInSpain(lat, lng)) return;

    var price = parsePrice(s[fuel]);
    var color = priceColor(price);
    var stId = String(stationId(s));
    var marker = L.marker([lat, lng], {
      icon: makeIcon(color, price, selectedStationId === stId),
      title: (s.Rotulo || 'Gasolinera') + ': ' + fmtPriceUnit(price, fuel),
      _price: price || 0, _priceColor: color, _stationId: stId,
      _region: isCanarias(lat, lng) ? 'canarias' : 'peninsula',
      zIndexOffset: selectedStationId === stId ? 1000 : 0
    });
    markerByStationId[stId] = marker;
    marker.on('add', function() {
      var node = marker.getElement();
      if (node) {
        node.setAttribute('data-station-id', stId);
        node.setAttribute('aria-pressed', String(selectedStationId === stId));
      }
    });
    marker.on('click', function() { openStationDetailById(stId); });
    // Las canarias van al recuadro; el resto, al mapa grande. Solo estas
    // ultimas cuentan para el fitBounds, para que la peninsula llene la vista.
    // Manda la region activa: sus estaciones van al mapa GRANDE y cuentan para
    // el encuadre. En vista peninsular, las canarias alimentan el recuadro.
    var enCan = isCanarias(lat, lng);
    var alPrincipal = (mapRegion === 'canarias') ? enCan : !enCan;
    if (alPrincipal) {
      clusterGroup.addLayer(marker);
      bounds.push([lat, lng]);
    } else if (enCan && canariasCluster) {
      canariasCluster.addLayer(marker);
    }
  });

  map.addLayer(clusterGroup);

  var keepSelection = selectedStationId && markerByStationId[selectedStationId]
    && markerByStationId[selectedStationId].options._region === mapRegion;
  if (selectedStationId && !keepSelection) closeStationDetail(false);
  if (keepSelection) openStationDetailById(selectedStationId, { focus: false, pan: false });

  if (bounds.length > 0 && (!document.body.classList.contains('services-map-page') || document.body.classList.contains('sv-fuel-mode'))) {
    // animate:false a proposito: un fitBounds ANIMADO a un area grande (una
    // provincia entera) con maxBounds activo acaba en el minZoom (nivel pais) en
    // vez del zoom correcto — bug de Leaflet con maxBoundsViscosity. El encuadre
    // de resultados es un "salto" a lo cargado; instantaneo es correcto y natural.
    try { if (!keepSelection) map.fitBounds(bounds, Object.assign({}, mapFitPadding(), { maxZoom: 14, animate: false })); }
    catch(e) {}
  }
}

function highlightCard(idx) {
  document.querySelectorAll('.station-card').forEach(function(el) { el.classList.remove('active'); });
  var card = document.querySelector('[data-idx="' + idx + '"]');
  if (card) {
    card.classList.add('active');
    var sidebar = document.getElementById('sidebar');
    var list = document.getElementById('station-list');
    if (!sidebar || !list || (window.innerWidth < 1024 ? !sidebar.classList.contains('open') : sidebar.classList.contains('collapsed'))) return;
    var rowRect = card.getBoundingClientRect(), listRect = list.getBoundingClientRect();
    var delta = rowRect.top < listRect.top ? rowRect.top - listRect.top
      : rowRect.bottom > listRect.bottom ? rowRect.bottom - listRect.bottom : 0;
    if (delta) list.scrollTo({ top: list.scrollTop + delta, behavior: scrollBehavior('smooth') });
  }
}

// ---- CAPA DE ELECTROLINERAS (puntos de recarga de coche electrico) ----
// Datos: /data/chargers.json (robot fetch-chargers.mjs → registro oficial del
// MITERD via DGT + Open Charge Map si hay key). Formato array-of-arrays; schema:
//   [lat, lng, title, operator, maxKw, connectors(csv), points, fuente]
// La capa es INDEPENDIENTE del cluster de gasolineras y de los filtros de
// precio: se carga bajo demanda al pulsar el toggle y se puede ocultar. Vive
// tanto en el mapa completo como en las paginas por provincia/municipio (misma
// shell); el viewport de cada pagina ya acota lo que se ve.
var chargersMain = null;    // markerClusterGroup en el mapa grande
var chargersInset = null;   // markerClusterGroup en el recuadro de Canarias
var chargersData = null;    // fichas de Servicios o filas del directorio
var chargersLoading = false;
var chargersUpdatedAt = '';
var chargerMarkers = new Map();
var focusedCharger = null;

// Color del pin/cluster por velocidad de carga. Gama azul→morada, distinta del
// verde/precio de las gasolineras para que no se confundan las dos capas.
function evColor(kw) {
  if (kw >= 100) return '#7c3aed';  // ultrarrapida (>=100 kW)
  if (kw >= 22)  return '#2563eb';  // rapida (22-99 kW)
  return '#0891b2';                 // normal/lenta (<22 kW)
}

// Pin en forma de gota con un rayo blanco. Color por potencia va como atributo
// fill del SVG (no style inline: la CSP style-src sin unsafe-inline lo bloquea).
function evIcon(kw) {
  var col = evColor(kw);
  var svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="34" viewBox="0 0 26 34">',
    '<defs><filter id="evsh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.6" flood-color="rgba(0,0,0,0.4)"/></filter></defs>',
    '<path filter="url(#evsh)" fill="' + col + '" stroke="#fff" stroke-width="1.5" d="M13 1C6.9 1 2 5.9 2 12c0 7.2 9.4 18.3 10.2 19.2 .4 .5 1.2 .5 1.6 0C14.6 30.3 24 19.2 24 12 24 5.9 19.1 1 13 1z"/>',
    '<path fill="#fff" d="M14.2 6.2l-5 7.1h3.1l-1.3 5.3 5-7.4h-3.2z"/>',
    '</svg>'
  ].join('');
  return L.divIcon({ html: svg, className: '', iconSize: [26, 34], iconAnchor: [13, 33], popupAnchor: [0, -30] });
}

// Icono de cluster EV (azul, con el conteo). Compartido por mapa e inset.
function evClusterIcon(cluster) {
  var count = cluster.getChildCount();
  var sz = count > 200 ? 52 : count > 50 ? 44 : 36;
  var fs = count > 99 ? 'cluster-icon-count--fs9' : 'cluster-icon-count--fs11';
  return L.divIcon({
    html: '<div class="cluster-icon cluster-icon--s' + sz + ' cluster-icon--ev">' +
          '<span class="cluster-icon-count ' + fs + '">' + count + '</span></div>',
    className: '', iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2]
  });
}

function chargerDateLabel(value) {
  var date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return 'Fecha del directorio no disponible';
  return 'Directorio consultado el ' + date.toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

function buildChargerPopup(row) {
  var title = row[2], op = row[3], kw = row[4], conn = row[5], pts = row[6], src = row[7];
  var chips = [];
  if (kw > 0)  chips.push('<span class="ev-chip ev-chip--kw">' + kw + ' kW</span>');
  if (pts > 0) chips.push('<span class="ev-chip">' + pts + (pts > 1 ? ' puntos' : ' punto') + '</span>');
  (conn ? String(conn).split(',') : []).forEach(function(cc) {
    if (cc) chips.push('<span class="ev-chip">' + esc(cc) + '</span>');
  });
  var srcLabel = src === 'ocm'
    ? 'Open Charge Map (CC BY-SA)'
    : 'MITERD · DGT (datos oficiales)';
  return '<div class="ev-pop">' +
    '<p class="ev-pop-title">' + esc(title || 'Punto de recarga') + '</p>' +
    (op ? '<p class="ev-pop-op">' + esc(op) + '</p>' : '') +
    '<div class="ev-pop-stats">' + chips.join('') + '</div>' +
    '<p class="ev-pop-src">Fuente: ' + srcLabel + '</p>' +
    '<p class="ev-pop-src">' + esc(chargerDateLabel(chargersUpdatedAt)) + '</p>' +
    '<p class="ev-pop-note">No indica si está libre o funcionando. Confirma con el operador.</p>' +
    '<p class="ev-pop-directions">Cómo llegar</p>' + buildNavigationLinks(row[0], row[1], title) +
    '</div>';
}

// Crea (una vez) los cluster groups. El del inset solo si el recuadro existe.
function ensureChargerLayers() {
  if (!chargersMain) {
    chargersMain = L.markerClusterGroup({
      maxClusterRadius: function(z) { return z <= 5 ? 34 : z <= 7 ? 46 : 56; },
      iconCreateFunction: evClusterIcon
    });
  }
  if (!chargersInset && canariasMap) {
    chargersInset = L.markerClusterGroup({ maxClusterRadius: 40, iconCreateFunction: evClusterIcon });
  }
}

// Reparte los puntos en el cluster grande (peninsula/Baleares/Ceuta/Melilla) y
// en el del recuadro (Canarias), igual que las gasolineras. Idempotente.
function populateChargers() {
  ensureChargerLayers();
  if (!chargersMain || !chargersData) return;
  chargersMain.clearLayers();
  chargerMarkers.clear();
  if (chargersInset) chargersInset.clearLayers();
  for (var i = 0; i < chargersData.length; i++) {
    var ficha = chargersData[i];
    // En Servicios la lista ya ha descartado duplicados. Las demás páginas
    // reciben directamente las filas compactas del directorio.
    var row = Array.isArray(ficha) ? ficha : [ficha.lat, ficha.lon, ficha.nombre, ficha.operador,
      ficha.potenciaKw, ficha.conectores.join(','), ficha.puntos, ficha.fuente];
    var lat = row[0], lng = row[1];
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;
    var m = L.marker([lat, lng], { icon: evIcon(row[4] || 0) });
    m.bindPopup(buildChargerPopup(row), { maxWidth: 250, className: 'custom-popup' });
    var group = isCanarias(lat, lng) && chargersInset ? chargersInset : chargersMain;
    group.addLayer(m);
    if (ficha.id) chargerMarkers.set(ficha.id, { marker: m, group: group });
  }
}

function focusCharger(id) {
  var entry = chargerMarkers.get(id);
  if (!entry || !map || !map.hasLayer(chargersMain)) return;
  focusedCharger = entry;
  var point = entry.marker.getLatLng();
  setMapRegion(isCanarias(point.lat, point.lng) ? 'canarias' : 'peninsula');
  map.setView(point, Math.max(map.getZoom(), 16), { animate: false });
  entry.group.zoomToShowLayer(entry.marker, function() {
    if (focusedCharger === entry && map.hasLayer(entry.group)) entry.marker.openPopup();
  });
}
// La usa servicios.js, que es otro fichero.
window.focusCharger = focusCharger;

// Descarga /data/chargers.json una sola vez (cache-first) y puebla los cluster.
function loadChargers(done) {
  if (chargersData) { if (done) done(); return; }
  if (chargersLoading) return;
  chargersLoading = true;
  // En /cerca, servicios.js ya descarga el mismo snapshot para la lista y
  // comparte la promesa: una sola bajada para mapa y lista.
  var shared = window.EUChargersJson;
  (shared && typeof shared.then === 'function' ? shared : fetch('/data/chargers.json', { cache: 'no-cache' })
    .then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }))
    .then(function(d) {
      chargersUpdatedAt = shared ? d.consultado : (d && d.ts) || '';
      chargersData = shared ? d.items : (d && d.chargers) || [];
      populateChargers();
      chargersLoading = false;
      if (done) done();
    })
    .catch(function(e) {
      chargersLoading = false;
      if (typeof showToast === 'function') showToast('No se pudieron cargar las electrolineras.', 'error');
      console.warn('[chargers] carga fallida:', (e && e.message) || e);
    });
}

// Muestra u oculta la capa en el mapa grande y en el recuadro de Canarias.
function setChargersVisible(show) {
  if (typeof map === 'undefined' || !map) return;
  if (show) {
    ensureChargerLayers();
    if (chargersMain && !map.hasLayer(chargersMain)) map.addLayer(chargersMain);
    // El grupo canario sigue a las islas cuando se amplía el recuadro.
    if (chargersInset && canariasMap) {
      var target = mapRegion === 'canarias' ? map : canariasMap;
      var other = target === map ? canariasMap : map;
      if (other.hasLayer(chargersInset)) other.removeLayer(chargersInset);
      if (!target.hasLayer(chargersInset)) target.addLayer(chargersInset);
    }
  } else {
    focusedCharger = null;
    if (chargersMain && map.hasLayer(chargersMain)) map.removeLayer(chargersMain);
    if (chargersInset && map.hasLayer(chargersInset)) map.removeLayer(chargersInset);
    if (chargersInset && canariasMap && canariasMap.hasLayer(chargersInset)) canariasMap.removeLayer(chargersInset);
  }
}

// Toggle #btn-electrolineras. Carga perezosa en la primera activacion; recuerda
// la preferencia en localStorage.gs_chargers. La restauracion del estado
// guardado la hace initMap() al final (cuando el mapa ya existe).
(function() {
  var btn = document.getElementById('btn-electrolineras');
  if (!btn) return;
  var saved = false;
  try { saved = localStorage.getItem('gs_chargers') === '1'; } catch (_) {}
  if (saved) {
    btn.setAttribute('aria-pressed', 'true');
    btn.setAttribute('aria-label', 'Ocultar electrolineras');
  }
  btn.addEventListener('click', function() {
    var show = btn.getAttribute('aria-pressed') !== 'true';
    if (show) loadChargers(function() { setChargersVisible(true); });
    else setChargersVisible(false);
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    btn.setAttribute('aria-label', show ? 'Ocultar electrolineras' : 'Mostrar electrolineras (puntos de recarga eléctrica)');
    try { localStorage.setItem('gs_chargers', show ? '1' : '0'); } catch (_) {}
  });
})();

// ---- TOGGLE VISTA SATELITE ----
// Alterna entre basemap normal (Liberty vector con toda la toponimia de OSM,
// en castellano y filtrada a Espana) y basemap satelite HIBRIDO (mismo
// Liberty vector pero con ortofoto IGN como fondo — misma toponimia,
// unico cambio el fondo). Ambos comparten el mismo conjunto de datos:
// municipios, calles, barrios, POIs, ... en castellano.
//
// Fallback si Liberty no cargo: mapLayers.satellite sigue siendo un
// L.TileLayer raster del IGN y usamos SPAIN_LABELS (labelLayer) como unica
// fuente de etiquetas. Lo detectamos con isSatVector().
//
// Probamos con un 2o MapLibre GL layer (solo symbols del style) sobre el
// raster — no funciono: el bridge maplibre-gl-leaflet no soporta 2
// instancias de L.maplibreGL en el mismo Leaflet map. La solucion actual
// usa UNA instancia cuyo style ya integra el raster como base.
//
// La preferencia se guarda en localStorage.gs_basemap.
(function() {
  var btn = document.getElementById('btn-satellite');
  if (!btn) return;
  function updateBasemapLabel(satellite) {
    var label = btn.querySelector('.satellite-button-label');
    if (label) label.textContent = satellite ? 'Mapa' : 'Satélite';
    btn.title = satellite ? 'Volver al mapa' : 'Ver fotografía aérea del IGN';
  }

  // true si el satelite activo es vector-hibrido (Liberty lo ha upgradeado);
  // false si seguimos con el raster PNOA inicial.
  function isSatVector() {
    return !!(mapLayers.satellite && !(mapLayers.satellite instanceof L.TileLayer));
  }

  // Asegura que labelLayer existe y esta en el mapa. Solo para fallback
  // (Liberty no cargo). Con satelite vector-hibrido NO se llama — Liberty
  // ya trae la toponimia completa.
  function ensureLabelLayer() {
    if (typeof map === 'undefined' || !map) return;
    if (!labelLayer) {
      labelLayer = L.layerGroup().addTo(map);
      map.on('zoomend', renderLabels);
    } else if (!map.hasLayer(labelLayer)) {
      labelLayer.addTo(map);
    }
    renderLabels();
  }

  // Sync inicial: si el localStorage decia 'satellite', el initMap ya habra
  // activado esa capa (raster por ahora; applyLibertyLanguage la upgradea
  // despues). Reflejamos aria-pressed y si seguimos en fallback-raster
  // garantizamos SPAIN_LABELS.
  try {
    if (localStorage.getItem('gs_basemap') === 'satellite') {
      btn.setAttribute('aria-pressed', 'true');
      updateBasemapLabel(true);
      btn.setAttribute('aria-label', 'Volver al mapa normal');
      if (!isSatVector()) ensureLabelLayer();
    }
  } catch (_) {}

  btn.addEventListener('click', function() {
    var onSat = map.hasLayer(mapLayers.satellite);
    if (onSat) {
      // Volver al basemap normal (siempre claro).
      map.removeLayer(mapLayers.satellite);
      mapLayers.light.addTo(map);

      // Reglas de etiquetas al salir del satelite:
      //   - light-raster (Liberty no aplicado) -> SPAIN_LABELS ON.
      //   - light con Liberty -> SPAIN_LABELS OFF (Liberty trae la toponimia).
      var needLabels = mapLayers.light instanceof L.TileLayer;
      if (needLabels) {
        ensureLabelLayer();
      } else {
        if (labelLayer && map.hasLayer(labelLayer)) {
          map.removeLayer(labelLayer);
        }
      }

      try { localStorage.setItem('gs_basemap', 'map'); } catch (_) {}
      syncCanariasBase(false);   // el recuadro de Canarias sigue al principal
      btn.setAttribute('aria-pressed', 'false');
      updateBasemapLabel(false);
      btn.setAttribute('aria-label', 'Ver mapa en vista satelite');
    } else {
      // Cambiar a satelite — quitamos el basemap normal.
      if (map.hasLayer(mapLayers.light)) map.removeLayer(mapLayers.light);
      mapLayers.satellite.addTo(map);

      // Si el satelite es vector-hibrido, Liberty ya trae la toponimia
      // completa en el style: quitamos SPAIN_LABELS para no duplicar. Si
      // es fallback-raster, necesitamos SPAIN_LABELS como unica fuente.
      if (isSatVector()) {
        if (labelLayer && map.hasLayer(labelLayer)) {
          map.removeLayer(labelLayer);
        }
      } else {
        ensureLabelLayer();
      }

      try { localStorage.setItem('gs_basemap', 'satellite'); } catch (_) {}
      syncCanariasBase(true);   // el recuadro de Canarias sigue al principal
      btn.setAttribute('aria-pressed', 'true');
      updateBasemapLabel(true);
      btn.setAttribute('aria-label', 'Volver al mapa normal');
    }
  });
})();
