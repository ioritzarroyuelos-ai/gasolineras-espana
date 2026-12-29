import { abiertoServicio, distanciaServicio, enlacesServicio, zonasServicios, biciServicioActual, plazoServicio, vigenteServicio, restanteServicio } from '../../scripts/lib/servicios-ui.mjs';
import { servicioTileId, webServicio } from '../../scripts/lib/servicios.mjs';
import { ahoraParteMetro, metroParteActual, metroLlegadasActuales, validaParteMetro } from '../../scripts/lib/metro-ui.mjs';
import { SERVICIOS_PUBLICOS_FUENTES } from '../../scripts/lib/servicios-publicos.mjs';
import { APARCAMIENTOS_MAPA, fuenteAparcamiento } from '../../scripts/lib/aparcamientos-ui.mjs';
import { crearAparcamientosMapa } from './servicios-aparcamientos.js';
import { crearAvisosDisponibilidad } from './servicios-disponibilidad.js';
import { CARGADORES_CATEGORIA, cargadoresDesdeSnapshot } from '../../scripts/lib/cargadores-ui.mjs';
import { AIRE_CATEGORIA, AIRE_CONTAMINANTES, validaParteAire } from '../../scripts/lib/calidad-aire.mjs';
import { TRAFICO_CATEGORIA, validaParteTrafico } from '../../scripts/lib/trafico-datex.mjs';
import { RADAR_CATEGORIA, validaInventarioRadares } from '../../scripts/lib/radares.mjs';
import { ZBE_CATEGORIA, avisoSinCoordenadas, validaInventarioZbe } from '../../scripts/lib/zbe.mjs';

// El motor cartográfico y las gasolineras siguen siendo los del mapa original.
// Las consultas públicas llevan cuadrículas; nunca la posición GPS del visitante.
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  };
  const button = (text, handler) => { const b = el('button', text); b.type = 'button'; b.addEventListener('click', handler); return b; };
  const link = (text, href) => {
    const a = el('a', text, 'sv-action'); a.href = href;
    if (/^https:\/\//.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    return a;
  };
  const safeWeb = value => { try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; } };
  const date = value => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'Europe/Madrid' }).format(new Date(value)) : 'sin fecha confirmada';
  const fold = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const glyphs = { banos: 'WC', 'agua-potable': '≈', aparcamientos: 'P', farmacias: '+', 'farmacias-guardia': '+', hospitales: '+', supermercados: 'S', cajeros: '€', parques: '♧', bibliotecas: 'L', playas: '≈', 'playas-oficial': '≈', embalses: '≋', trenes: 'T', autobuses: 'B', metro: 'M', 'parques-infantiles': '☆', 'camaras-cataluna': 'C', 'calidad-aire': 'A', 'trafico': '!', 'radares': 'R', 'zonas-bajas-emisiones': 'Z', 'salud-oficial': '+' };
  const url = new URL(location.href);
  let categories = [], selected = new Set(), records = new Map(), nextPages = new Map(), source = null, itvSource = null, availableZones = [];
  let origin = null, originLabel = 'desde el centro del mapa', town = '', townName = '', favoritesOnly = url.searchParams.get('favoritos') === '1';
  let revision = 0, controller, mapTimer, searchTimer, searchController, loadKey = '', shown = 60, partial = false, loading = false, fuelMode = false;
  let servicesView = null;
  let layer = null, markerById = new Map(), focusedId = url.searchParams.get('servicio') || '', services, navigation = 0;
  let chargingSource = null, chargingPromise = null, chargingError = false;
  let aireSource = null, airePromise = null, aireError = false, aireExpiryTimer, aireCheckedAt = -Infinity;
  let catalogPromise, lastCatalogCheck = 0;
  let favoriteLookupMessage = null;
  let biciSource = null, biciPromise, biciError = false, biciExpiryTimer;
  let trafficSources = {}, trafficPromise, trafficErrors = new Set(), trafficExpiryTimer;
  let cameraSource = null, cameraPromise, cameraError = false;
  let radarSource = null, radarPromise, radarError = false;
  let zbeSource = null, zbePromise, zbeError = false;
  let metroSource = null, metroPromise, metroError = false, metroExpiryTimer, metroCheckedAt = -Infinity;
  const publicSources = new Map(), publicErrors = new Set();
  let guardiaRound = 0, guardiaExpiryTimer, guardiaRefreshPromise;
  const guardiaSources = new Map(), guardiaRequests = new Map();
  const GUARDIA_CATEGORY = { id: 'farmacias-guardia', nombre: 'Farmacias de guardia · fuentes oficiales', grupo: 'salud', grupoNombre: 'Salud', disponibilidad: true };
  const BICI_CATEGORY = { id: 'bicis-zaragoza', nombre: 'Bizi Zaragoza · bicis y anclajes disponibles', grupo: 'transporte', grupoNombre: 'Transporte público', disponibilidad: true };
  const TRAFFIC_CATEGORY = { id: TRAFICO_CATEGORIA, nombre: 'Tráfico · incidencias publicadas (DGT, Gobierno Vasco y SCT)', grupo: 'salud', grupoNombre: 'Lo esencial', disponibilidad: true };
  const CAMERA_CATEGORY = { id: 'camaras-cataluna', nombre: 'Cámaras de tráfico · Cataluña', grupo: 'movilidad', grupoNombre: 'Movilidad', disponibilidad: true };
  const METRO_CATEGORY = { id: 'metro-bilbao', nombre: 'Metro Bilbao · próximas llegadas', grupo: 'transporte', grupoNombre: 'Transporte público', disponibilidad: true };
  const CHARGING_CATEGORY = { id: CARGADORES_CATEGORIA, nombre: 'Cargadores eléctricos', grupo: 'salud', grupoNombre: 'Lo esencial', disponibilidad: true };
  const AIRE_CATEGORY = { id: AIRE_CATEGORIA, nombre: 'Calidad del aire · índice oficial ICA', grupo: 'salud', grupoNombre: 'Lo esencial', disponibilidad: true };
  const RADAR_CATEGORY = { id: RADAR_CATEGORIA, nombre: 'Radares fijos y de tramo · DGT (red estatal)', grupo: 'salud', grupoNombre: 'Lo esencial', disponibilidad: true };
  const ZBE_CATEGORY = { id: ZBE_CATEGORIA, nombre: 'Zonas de bajas emisiones · DGT (municipios publicados)', grupo: 'salud', grupoNombre: 'Lo esencial', disponibilidad: true };
  const PUBLIC_CATEGORIES = SERVICIOS_PUBLICOS_FUENTES.map(f => ({ id: f.id, nombre: f.nombre + ' · catálogo oficial', grupo: ['refugios-cataluna', 'salud-oficial'].includes(f.id) ? 'salud' : ['embalses', 'playas-oficial'].includes(f.id) ? 'ocio' : 'publicos', grupoNombre: f.id === 'salud-oficial' ? 'Lo esencial' : f.id === 'refugios-cataluna' ? 'Salud' : ['embalses', 'playas-oficial'].includes(f.id) ? 'Deporte y aire libre' : 'Servicios públicos', disponibilidad: true }));
  // Fuentes nacionales: al marcarlas no se fuerza un municipio por defecto.
  const PUBLIC_NACIONALES = new Set(['salud-oficial', 'embalses', 'playas-oficial']);
  const PUBLIC_IDS = new Set(PUBLIC_CATEGORIES.map(c => c.id));
  const PARKING_CATEGORIES = APARCAMIENTOS_MAPA.map(f => ({ id: f.id, nombre: f.nombre, grupo: 'movilidad', grupoNombre: 'Movilidad', disponibilidad: true }));
  const availability = crearAvisosDisponibilidad({ changed: () => render() });
  const parking = crearAparcamientosMapa({ el, link, button, favoriteButton, availabilityButton: (poi) => availability.button('aparcamientos-' + poi.fuenteId, poi), focusPoi, reference, originLabel: () => originLabel,
    active: city => !fuelMode && !favoritesOnly && !document.hidden && selected.has('aparcamientos-' + city),
    changed: () => { if (!fuelMode && !document.hidden) { render(); sourceText(); } },
  });
  const townCache = new Map();
  function townInfo(ine) {
    if (!townCache.has(ine)) townCache.set(ine, json('/api/localidad/' + ine).catch(error => { townCache.delete(ine); throw error; }));
    return townCache.get(ine);
  }
  async function remember() {
    if (town) try { await services?.registrarConsulta({ municipio: town, categorias: chosen() }); }
    catch { notice('La consulta funciona, pero no se pudo guardar en el historial de este navegador.'); }
  }
  const catalogName = id => categories.find(c => c.id === id)?.nombre || id;
  const notice = text => { $('sv-status').textContent = text; };
  const coords = poi => enlacesServicio(poi) !== null;
  const chosen = () => [...selected].sort();
  const osmChosen = () => chosen().filter(id => !['itv', 'bicis-zaragoza', TRAFICO_CATEGORIA, 'camaras-cataluna', 'farmacias-guardia', 'metro-bilbao', CARGADORES_CATEGORIA, AIRE_CATEGORIA, RADAR_CATEGORIA, ZBE_CATEGORIA].includes(id) && !PUBLIC_IDS.has(id) && !fuenteAparcamiento(id));
  const guardiaTurno = () => $('sv-guardias-turno')?.value || 'todas';
  const guardiaCurrent = poi => Number.isFinite(poi._guardiaDeadline) && poi._guardiaDeadline > Date.now() && !guardiaSources.get(poi._guardiaZona)?.failed;
  const trafficCurrent = proveedor => { const parte = trafficSources[proveedor]; return !trafficErrors.has(proveedor) && parte?.estado === 'actual' && vigenteServicio(parte._plazo); };
  const aireCurrent = () => !aireError && aireSource?.estado === 'actual' && vigenteServicio(aireSource._plazo);
  const fechaHora = value => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'sin hora confirmada';
  const biciCurrent = poi => !biciError && poi._estadoComprobado === true && vigenteServicio(poi._plazo);
  const metroNow = (data = metroSource) => ahoraParteMetro(data?.evaluadoEn, data?._inicioMono);
  const metroCurrent = () => !metroError && metroParteActual(metroSource, metroNow());
  function osmStale() {
    return !source || source.desactualizado || !Number.isFinite(Date.parse(source.consultado)) || !Number.isFinite(Date.parse(source.fechaDatos)) || Date.now() - Date.parse(source.consultado) > 30 * 3600000 || Date.now() - Date.parse(source.fechaDatos) > 72 * 3600000;
  }
  function mapInstance() { return window.map && typeof window.map.getBounds === 'function' ? window.map : null; }
  function viewport() {
    const m = mapInstance();
    if (m) { const b = m.getBounds(); return { south: b.getSouth(), north: b.getNorth(), west: b.getWest(), east: b.getEast() }; }
    return origin ? { south: origin.lat - .04, north: origin.lat + .04, west: origin.lon - .04, east: origin.lon + .04 } : null;
  }
  function reference() { const center = mapInstance()?.getCenter(); return origin || (center ? { lat: center.lat, lon: center.lng } : null); }
  function inView(p) { const b = viewport(); return !b || p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east; }
  function osmZones(bounds, bases) {
    if (!availableZones.length) return bases;
    return availableZones.filter(t => bases.includes(t.id.split('.')[0]) && t.bbox[2] > bounds.west && t.bbox[0] <= bounds.east && t.bbox[3] > bounds.south && t.bbox[1] <= bounds.north).map(t => t.id);
  }
  function pointZone(poi) {
    return availableZones.find(t => poi.lon >= t.bbox[0] && poi.lon < t.bbox[2] && poi.lat >= t.bbox[1] && poi.lat < t.bbox[3])?.id || servicioTileId(poi.lat, poi.lon);
  }
  async function json(path, signal) {
    const response = await fetch(path, { signal, headers: { Accept: 'application/json' } });
    if (!response.ok) { const error = new Error(response.status === 404 ? 'not_found' : 'unavailable'); error.status = response.status; throw error; }
    return response.json();
  }
  function sourceText() {
    const box = $('sv-source'); box.replaceChildren();
    guardiasSourceText();
    parking.appendSources(box, selected);
    if (source && osmChosen().length) {
      box.append(el('span', 'Directorio consultado: ' + date(source.consultado) + '. Extracto de datos: ' + date(source.fechaDatos) + '. '));
      box.append(link('© OpenStreetMap · ODbL', 'https://www.openstreetmap.org/copyright'));
      if (source.limiteTerritorial?.atribucion) box.append(el('p', source.limiteTerritorial.atribucion));
      box.append(el('p', 'El directorio se comprueba cada día. La fecha de cada lugar indica cuándo se editó su ficha; no certifica sus horarios actuales.'));
      if (osmStale()) box.append(el('p', 'La actualización está pendiente. Comprueba la información con el establecimiento.', 'sv-warning'));
    }
    if (selected.has('itv') && itvSource) {
      box.append(el('p', 'ITV: ' + itvSource.totalConCoordenadas + ' estaciones con coordenadas publicadas de ' + itvSource.totalDirectorio + ' en el directorio. Revisión del catálogo: ' + date(itvSource.generadoEn) + '. Cada ficha conserva la fecha original de sus coordenadas y enlaces.'));
      box.append(link('Ver todas las estaciones ITV', '/itv/'));
    }
    if (selected.has('bicis-zaragoza')) {
      if (biciSource) box.append(el('p', biciSource.total + ' estaciones en la red. Último parte recibido: ' + new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(biciSource.fechaDatos)) + '.'));
      box.append(link('Disponibilidad oficial de Bizi Zaragoza', 'https://bizi.zaragoza.es/es/mapa-de-disponibilidad'));
      box.append(link('Condiciones de reutilización · Ayuntamiento de Zaragoza', 'https://www.zaragoza.es/sede/portal/aviso-legal'));
      box.append(el('p', 'Origen: Ayuntamiento de Zaragoza · Bizi Zaragoza. Las cifras se actualizan mientras consultas esta capa y pueden cambiar durante el trayecto.'));
      if (biciError) box.append(el('p', 'No se ha podido comprobar la disponibilidad. Se han ocultado las cifras anteriores.', 'sv-warning'));
    }
    if (selected.has(TRAFICO_CATEGORIA)) {
      box.append(link('Ver los partes completos de tráfico por cobertura', '/trafico/'));
      box.append(el('p', 'Tres partes oficiales, cada uno con su cobertura: red estatal de la DGT (excepto Cataluña y País Vasco), País Vasco de la Dirección de Tráfico del Gobierno Vasco y Cataluña del Servei Català de Trànsit. El mapa sitúa los puntos publicados; no representa la longitud de los tramos afectados.'));
      for (const [proveedor, nombre] of [['dgt', 'DGT · red estatal'], ['dt-gv', 'Gobierno Vasco · País Vasco'], ['sct', 'SCT · Cataluña']]) {
        const parte = trafficSources[proveedor];
        if (trafficCurrent(proveedor)) box.append(el('p', nombre + ': ' + parte.total.toLocaleString('es-ES') + ' incidencias activas publicadas, parte del ' + fechaHora(parte.fechaDatos) + ' (hora peninsular).' + (parte.sinCoordenadas ? ' ' + parte.sinCoordenadas.toLocaleString('es-ES') + ' no traen coordenadas y se conservan en el listado completo, sin pin.' : '')));
        else box.append(el('p', nombre + ': No hay un parte reciente comprobable. Esto no significa que sus carreteras estén despejadas.', 'sv-warning'));
      }
      box.append(el('p', 'Los filtros de horario, gratuidad y accesibilidad no se aplican al tráfico.'));
    }
    if (selected.has('camaras-cataluna')) {
      box.append(link('Directorio oficial de cámaras de Cataluña', 'https://analisi.transparenciacatalunya.cat/Transport/C-meres-de-tr-nsit-a-les-carreteres-de-Catalunya/3tzz-6b9y'));
      if (cameraSource) box.append(el('p', cameraSource.conCoordenadas + ' cámaras con ubicación publicada. Fecha del directorio: ' + date(cameraSource.fechaDirectorio) + '.'));
      box.append(el('p', 'Las imágenes se abren en la fuente original. El catálogo no publica su hora: no podemos confirmar que sean imágenes en directo. Los filtros de horario, gratuidad y accesibilidad no se aplican a las cámaras.'));
      if (cameraError) box.append(el('p', 'No se ha podido revisar el directorio. Consulta la fuente oficial.', 'sv-warning'));
    }
    if (selected.has(METRO_CATEGORY.id)) {
      box.append(link('Ver todas las estaciones y llegadas de Metro Bilbao', '/transporte/metro-bilbao'));
      box.append(el('p', 'Fuentes: Moveuskadi y Consorcio de Transportes de Bizkaia (CTB). Son llegadas estimadas, no salidas ni el horario completo. Se comprueban cada 30 segundos mientras consultas esta capa.'));
      if (metroSource) box.append(el('p', metroSource.total + ' estaciones en el catálogo del ' + date(metroSource.fechaDirectorio) + '. Parte de llegadas del ' + new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(metroSource.fechaDatos)) + '.'));
      if (!metroCurrent()) box.append(el('p', 'No hay un parte reciente comprobable. Una lista vacía no confirma que no haya trenes.', 'sv-warning'));
      else if (metroSource.estado === 'parcial') box.append(el('p', 'Parte incompleto: sólo se muestran las llegadas comprobadas.', 'sv-warning'));
      box.append(el('p', 'Los filtros de horario, gratuidad y accesibilidad no se aplican a estas llegadas. La fuente no confirma esos datos.'));
      box.append(link('Moveuskadi · Open Data Euskadi', 'https://opendata.euskadi.eus/catalogo/-/moveuskadi-datos-de-la-red-de-transporte-publico-de-euskadi-operadores-horarios-paradas-calendario-tarifas-etc/'), link('Fuente oficial de llegadas · CTB', 'https://data.ctb.eus/dataset/metro-bilbao-online'), link('Licencia CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'));
    }
    if (selected.has(CARGADORES_CATEGORIA)) {
      if (chargingSource) {
        const fuentes = [chargingSource.conDgt && 'registro oficial del MITERD publicado por la DGT (CC BY)', chargingSource.conOcm && 'Open Charge Map (CC BY-SA)'].filter(Boolean);
        box.append(el('p', chargingSource.total.toLocaleString('es-ES') + (chargingSource.total === 1 ? ' ficha' : ' fichas') + ' en el directorio de recarga. Cada ficha puede reunir varios puntos. Copia consultada: ' + date(chargingSource.consultado) + '.'));
        box.append(el('p', 'Datos del directorio: ' + fuentes.join(' y ') + '. No indica si un punto está libre, funcionando ni su precio.'));
      }
      if (chargingError) box.append(el('p', 'No se ha podido comprobar el directorio de cargadores. Inténtalo de nuevo más tarde.', 'sv-warning'));
      box.append(el('p', 'Los filtros de horario, gratuidad y accesibilidad no se aplican a los cargadores: el registro no los confirma.'));
      box.append(link('Consultar REVE, el mapa oficial de recarga', 'https://www.mapareve.es/'));
    }
    if (selected.has(AIRE_CATEGORIA)) {
      if (aireCurrent()) box.append(el('p', aireSource.total.toLocaleString('es-ES') + ' estaciones con índice de la última hora publicada: ' + fechaHora(aireSource.fechaDatos) + ' (hora peninsular).' + (aireSource.sinDatos ? ' ' + aireSource.sinDatos.toLocaleString('es-ES') + ' estaciones activas no han comunicado datos y no muestran índice.' : '')));
      box.append(el('p', 'Fuente: Índice Nacional de Calidad del Aire de MITECO (CC BY 4.0). Dato horario provisional y no validado, comunicado por las redes de calidad del aire y complementado en caso necesario con modelización CAMS; puede diferir de los informes oficiales.'));
      box.append(el('p', 'Cada estación muestra la peor categoría entre los contaminantes que mide (PM10, PM2,5, O3, NO2 y SO2). «Parcial» significa que se calculó con menos contaminantes de los que la estación puede medir. No incluye polen: no hay una fuente oficial nacional horaria para mostrarlo sin inventar cifras.'));
      if (aireError) box.append(el('p', 'No se ha podido comprobar la calidad del aire. Se han ocultado los índices anteriores.', 'sv-warning'));
      else if (aireSource && !aireCurrent()) box.append(el('p', 'La última hora publicada por MITECO ha caducado (' + fechaHora(aireSource.fechaDatos) + '). Se han ocultado los índices hasta poder renovarlos; esto no significa que el aire esté limpio.', 'sv-warning'));
      box.append(el('p', 'Los filtros de horario, gratuidad y accesibilidad no se aplican a las estaciones de calidad del aire.'));
      box.append(link('Índice oficial de calidad del aire · MITECO', 'https://ica.miteco.es'), link('Licencia CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'));
    }
    if (selected.has(RADAR_CATEGORIA)) {
      if (radarSource) box.append(el('p', radarSource.fijos.toLocaleString('es-ES') + ' cabinas fijas y ' + radarSource.tramos.toLocaleString('es-ES') + ' radares de tramo en el inventario publicado el ' + date(radarSource.fechaDatos) + '.'));
      box.append(el('p', 'Fuente: Dirección General de Tráfico (DGT), vía Punto de Acceso Nacional (CC BY). Cobertura: red estatal de carreteras, excepto Cataluña y País Vasco, donde los radares los gestionan el Servei Català de Trànsit y la Dirección de Tráfico del Gobierno Vasco. Que no haya pines allí no significa que no haya radares.'));
      box.append(el('p', 'Es un inventario, no un dato en vivo: no incluye radares móviles, no confirma que una cabina esté activa y no publica el límite de velocidad. En los tramos, el pin marca el punto medio entre los extremos publicados.'));
      if (radarError) box.append(el('p', 'No se ha podido comprobar el inventario de radares. Esto no significa que no haya radares en esta zona.', 'sv-warning'));
      box.append(el('p', 'Los filtros de horario, gratuidad y accesibilidad no se aplican a los radares.'));
      box.append(link('Conjunto oficial de radares · DGT en el NAP', 'https://nap.dgt.es/dataset/radares-fijos-dgt'), link('Licencia CC BY', 'https://creativecommons.org/licenses/by/4.0/'));
    }
    if (selected.has(ZBE_CATEGORIA)) {
      if (zbeSource) box.append(el('p', zbeSource.total.toLocaleString('es-ES') + ' zonas de bajas emisiones situadas de los ' + (zbeSource.municipiosComprobados ?? zbeSource.municipiosPublicados) + ' municipios comprobados de los ' + zbeSource.municipiosPublicados + ' publicados en el Punto de Acceso Nacional. Publicación más reciente de la fuente: ' + date(zbeSource.fechaDatos) + '.'));
      box.append(el('p', 'Fuente: Dirección General de Tráfico (DGT) y ayuntamientos, vía Punto de Acceso Nacional (CC BY 4.0). Cobertura parcial: solo están los municipios que han publicado su zona allí. Que no haya pin en tu municipio no significa que no tenga zona de bajas emisiones ni que puedas entrar sin restricción.'));
      box.append(el('p', 'La marca señala el centro aproximado de la zona. La ordenanza municipal fija las condiciones de acceso y este mapa no decide si tu vehículo puede entrar. La ficha incluye un enlace municipal cuando la fuente lo facilita.'));
      if (zbeSource?.sinCoordenadas) box.append(el('p', avisoSinCoordenadas(zbeSource.sinCoordenadas), 'sv-warning'));
      if (zbeSource?.faltantes?.length) box.append(el('p', 'No se pudieron comprobar en esta consulta: ' + zbeSource.faltantes.join(', ') + '. Esto no significa que no tengan zona de bajas emisiones.', 'sv-warning'));
      if (zbeError) box.append(el('p', 'No se han podido comprobar las zonas de bajas emisiones. Esto no significa que no haya zonas restringidas en esta zona.', 'sv-warning'));
      box.append(el('p', 'Los filtros de horario, gratuidad y accesibilidad no se aplican a las zonas de bajas emisiones.'));
      box.append(link('Conjunto oficial de zonas de bajas emisiones · DGT en el NAP', 'https://nap.dgt.es/dataset/zonas-de-bajas-emisiones'), link('Licencia CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'));
    }
    for (const definition of SERVICIOS_PUBLICOS_FUENTES) if (selected.has(definition.id)) {
      const data = publicSources.get(definition.id);
      box.append(link('Listado completo · ' + definition.nombre, '/servicios/' + definition.id));
      box.append(el('p', definition.atribucion));
      if (data) {
        box.append(el('p', data.totalDirectorio + ' fichas; ' + data.conCoordenadas + ' con ubicación y ' + data.sinCoordenadas + ' sin coordenadas comprobables. Las que no tienen punto permanecen en el listado.'));
        box.append(el('p', 'Copia comprobada el ' + date(data.consultado) + '. Fecha original del archivo: ' + date(data.fechaDatos) + '.'));
        if (data.desactualizado || Date.now() - Date.parse(data.consultado) >= 30 * 3600000) box.append(el('p', 'Directorio pendiente de renovar. Se conserva una copia anterior con su fecha original.', 'sv-warning'));
      }
      if (publicErrors.has(definition.id)) box.append(el('p', 'No se han podido comprobar todas las fichas de esta zona. Consulta el listado y la fuente oficial.', 'sv-warning'));
      box.append(el('p', definition.id === 'refugios-cataluna' ? 'Este catálogo no confirma que un refugio esté activado ni abierto ahora.' : definition.id === 'salud-oficial' ? 'Catálogo anual del Ministerio de Sanidad (2026, actualizado a 31 de diciembre de 2025): no confirma que un centro esté abierto ahora ni su horario de hoy. Se indica el origen de cada punto comprobado; sin punto fiable, la ficha queda en el listado. En una emergencia, llama al 112.' : definition.id === 'embalses' ? 'Boletín Hidrológico Semanal de MITECO: embalses peninsulares de más de 5 hm³ con la reserva provisional de la semana del parte y su fecha. No es un dato en directo ni de hoy.' : definition.id === 'playas-oficial' ? 'Censo anual de zonas de aguas de baño declarado vía NÁYADE. No hay fuente oficial nacional en vivo de bandera de hoy, medusas ni cierres: no se muestra ningún estado del día.' : 'El catálogo no informa de plazas libres ni confirma apertura en este momento.'));
      box.append(el('p', 'Los filtros de horario y gratuidad no se aplican a este catálogo. Accesible sólo incluye fichas que lo indican expresamente.'));
      box.append(link('Consultar fuente oficial', definition.fuenteUrl), link('Condiciones de reutilización', definition.licenciaUrl));
    }
  }
  function updateUrl() {
    const current = new URL(location.href);
    current.searchParams.set('categorias', chosen().join(','));
    if (town) current.searchParams.set('municipio', town); else current.searchParams.delete('municipio');
    if (favoritesOnly) current.searchParams.set('favoritos', '1'); else current.searchParams.delete('favoritos');
    // Las coordenadas de enlaces guardados son lugares públicos, no el GPS.
    if (!focusedId) ['lat', 'lon', 'servicio'].forEach(key => current.searchParams.delete(key));
    history.replaceState(null, '', current.pathname + current.search + current.hash);
  }
  async function saveCategories() {
    try { await services?.guardarPreferencias({ ...services.preferencias(), categorias: chosen() }); }
    catch { notice('Puedes usar estos filtros, pero no se han podido guardar.'); }
  }
  // Grupos del mapa único: los servicios futuros entran en su grupo sin
  // añadir checks sueltos. El orden es el de la lista.
  const GRUPOS_MAPA = [
    ['esencial', 'Lo esencial', ['cargadores-electricos', 'calidad-aire', 'farmacias-guardia', 'farmacias', 'salud-oficial', 'urgencias', 'hospitales', 'centros-salud', 'desfibriladores', 'aparcamientos', 'banos', 'agua-potable', 'trafico', 'radares', 'zonas-bajas-emisiones', 'camaras-cataluna']],
    ['coche-bici', 'Coche y bici', ['itv', 'aparcabicis', 'bicicletas-publicas', 'bicis-zaragoza', 'reparacion-bicicletas', 'autocaravanas', 'talleres', 'neumaticos', 'lavaderos', 'areas-descanso', 'asistencia-carretera', 'butano', 'peajes']],
    ['barrio', 'Barrio y familia', ['parques-infantiles', 'parques-perros', 'parques', 'mercados', 'supermercados', 'bibliotecas', 'centros-culturales', 'reciclaje', 'reciclaje-pilas', 'reciclaje-aceite', 'donacion-ropa', 'puntos-limpios', 'cajeros', 'ascensores', 'veterinarios', 'donacion-sangre']],
    ['deporte', 'Deporte y aire libre', ['polideportivos', 'piscinas', 'playas-oficial', 'embalses', 'campings']],
    ['tramites', 'Trámites y ayuda', ['atencion-ciudadana', 'policia', 'guardia-civil', 'bomberos', 'sepe', 'seguridad-social', 'hacienda', 'correos', 'paqueteria', 'taquillas-paquetes', 'consignas', 'autobuses', 'trenes', 'metro', 'metro-bilbao', 'paradas', 'taxis', 'wifi']],
    ['cultura', 'Cultura y visita', []],
  ];
  const grupoDe = category => {
    if (category.id.startsWith('aparcamientos-')) return 'esencial';
    for (const [id, , ids] of GRUPOS_MAPA) if (ids.includes(category.id)) return id;
    return { salud: 'esencial', movilidad: 'coche-bici', transporte: 'tramites', cotidiano: 'barrio', publicos: 'tramites', ocio: 'deporte' }[category.grupo] || 'barrio';
  };
  function cuentaGrupos() {
    document.querySelectorAll('#sv-categories > details[data-grupo]').forEach(group => {
      const n = group.querySelectorAll('input[type=checkbox]:checked').length;
      const badge = group.querySelector('.sv-group-count');
      if (badge) badge.textContent = n ? ' · ' + n + (n === 1 ? ' activo' : ' activos') : '';
    });
  }
  function renderCategories() {
    const box = $('sv-categories'); box.replaceChildren();
    const groups = new Map();
    for (const [id, nombre] of GRUPOS_MAPA) {
      const group = el('details'); group.dataset.grupo = id;
      const summary = el('summary', nombre); summary.append(el('span', '', 'sv-group-count'));
      group.append(summary); groups.set(id, group); box.append(group);
    }
    // Gasolineras viven en «Lo esencial» como un check más; los cargadores
    // eléctricos son una categoría más de ese grupo (mapa y lista).
    const fuelLabel = el('label', null, 'sv-category'), fuelInput = el('input');
    fuelInput.type = 'checkbox'; fuelInput.id = 'sv-fuel-check'; fuelInput.checked = fuelMode;
    fuelLabel.append(fuelInput, document.createTextNode('Gasolineras · precios'));
    fuelInput.addEventListener('change', () => { showFuel(fuelInput.checked); cuentaGrupos(); });
    groups.get('esencial').append(fuelLabel);
    for (const category of categories.filter(c => c.total > 0 || c.disponibilidad)) {
      const group = groups.get(grupoDe(category));
      const label = el('label', null, 'sv-category'), input = el('input');
      input.type = 'checkbox'; input.value = category.id; input.checked = selected.has(category.id);
      input.addEventListener('change', () => {
        input.checked ? selected.add(category.id) : selected.delete(category.id);
        navigation++; favoritesOnly = false; focusedId = ''; updateUrl(); syncControls(); saveCategories(); load(true); cuentaGrupos();
        if (input.checked && category.id === 'bicis-zaragoza') chooseTown('50297');
        if (input.checked && category.id === METRO_CATEGORY.id) chooseTown('48020');
        if (input.checked && fuenteAparcamiento(category.id)) chooseTown(fuenteAparcamiento(category.id).municipio);
        if (input.checked && PUBLIC_IDS.has(category.id) && !PUBLIC_NACIONALES.has(category.id)) chooseTown(category.id === 'refugios-cataluna' ? '08019' : '28079');
        if (input.checked && category.id === 'camaras-cataluna') showCataluna();
        remember();
      });
      label.append(input, document.createTextNode(category.nombre)); group.append(label);
    }
    // Grupos cerrados salvo el que contenga algo marcado (al llegar desde
    // una sección, ese grupo se ve abierto; en móvil queda limpio).
    groups.forEach(group => { group.open = !!group.querySelector('input[type=checkbox]:checked'); });
    box.append(el('p', 'Las recargas muestran ubicaciones y características publicadas, no plazas libres en tiempo real.', 'sv-help'));
    cuentaGrupos(); syncControls();
  }
  function syncControls() {
    $('sv-category-count').textContent = '(' + selected.size + ')';
    $('sv-favorites').setAttribute('aria-pressed', String(favoritesOnly));
    const onlyPublic = selected.size > 0 && chosen().every(id => PUBLIC_IDS.has(id) || id === CARGADORES_CATEGORIA || id === AIRE_CATEGORIA || id === TRAFICO_CATEGORIA || id === RADAR_CATEGORIA || id === ZBE_CATEGORIA);
    $('sv-open').disabled = favoritesOnly || onlyPublic; $('sv-free').disabled = favoritesOnly || onlyPublic; $('sv-accessible').disabled = favoritesOnly;
    const filterHelp = $('sv-open').closest('.sv-filters')?.nextElementSibling;
    if (filterHelp?.classList.contains('sv-help')) filterHelp.textContent = onlyPublic
      ? 'Estos catálogos no confirman apertura ni gratuidad: esos filtros están desactivados. Accesible sólo incluye fichas que lo indican expresamente.'
      : 'Los filtros sólo incluyen datos publicados. Un horario desconocido no cuenta como abierto.';
    $('sv-guardias-control').hidden = !selected.has(GUARDIA_CATEGORY.id) || favoritesOnly;
    $('sv-parking-controls').hidden = favoritesOnly || !chosen().some(id => fuenteAparcamiento(id));
  }
  function openLabel(poi) {
    if (poi.proveedor === 'guardias-oficiales') {
      if (!guardiaCurrent(poi)) return { open: null, label: 'Estado pendiente de comprobar' };
      return { open: poi.estado === 'activa', label: ({ activa: 'De guardia ahora según el horario oficial', localizada: 'Guardia localizada · llama antes de acudir', por_confirmar: 'Horario de guardia por confirmar', fuera_de_horario: 'Fuera del horario de guardia publicado' })[poi.estado] || 'Estado pendiente de comprobar' };
    }
    if (poi.proveedor === 'gbfs-zaragoza') {
      const actual = biciCurrent(poi);
      return { open: actual ? poi.estado === 'operativa' : null, label: !actual ? 'Disponibilidad sin confirmar' : poi.estado === 'cerrada' ? 'Estación fuera de servicio' : 'Estación operativa según Bizi' };
    }
    const open = osmStale() ? null : abiertoServicio(poi.horario, poi.lat, poi.lon);
    return { open, label: open === true ? 'Abierto según el horario publicado' : open === false ? 'Cerrado según el horario publicado' : 'Horario sin confirmar' };
  }
  function favoriteButton(poi) {
    const active = services?.esFavorito(poi.id) || false;
    const b = button(active ? '★ Guardado' : '☆ Guardar', async () => {
      if (!services) { notice('No se han podido cargar tus preferencias. Recarga la página para guardar este lugar.'); return; }
      b.disabled = true;
      try {
        const name = poi.nombre.length > 250 ? poi.nombre.slice(0, 249) + '…' : poi.nombre;
        await services.alternarFavorito({ id: poi.id, nombre: name, categoria: poi.categorias?.[0] || poi.categoria, lat: poi.lat, lon: poi.lon });
        const saved = services.esFavorito(poi.id); b.textContent = saved ? '★ Guardado' : '☆ Guardar'; b.setAttribute('aria-pressed', String(saved));
        b.setAttribute('aria-label', (saved ? 'Guardado. Quitar de favoritos: ' : 'Guardar favorito: ') + poi.nombre);
        if (favoritesOnly) render();
      } catch { notice('No se pudo guardar el cambio. Comprueba la conexión y vuelve a intentarlo.'); }
      finally { b.disabled = false; }
    });
    b.setAttribute('aria-pressed', String(active)); b.setAttribute('aria-label', (active ? 'Guardado. Quitar de favoritos: ' : 'Guardar favorito: ') + poi.nombre);
    return b;
  }
  function telefonosOsm(value) {
    const numeros = new Map();
    for (const parte of String(value || '').split(/[;,/]/)) {
      const numero = parte.replace(/[\s().-]/g, '').replace(/^0034/, '+34');
      const valido = numero.match(/^(?:\+34)?([6789]\d{8})$/);
      if (valido && !numeros.has(valido[1])) numeros.set(valido[1], numero);
    }
    return [...numeros.values()];
  }
  function details(poi, popup = false) {
    if (poi.proveedor === 'guardias-oficiales') return guardiaDetails(poi, popup);
    if (['sct', 'dgt', 'dt-gv'].includes(poi.proveedor)) return trafficDetails(poi, popup);
    if (poi.proveedor === 'camara-sct') return cameraDetails(poi, popup);
    if (poi.proveedor === 'metro-bilbao') return metroDetails(poi, popup);
    if (poi.proveedor === 'servicios-publicos') return publicDetails(poi, popup);
    if (poi.proveedor === 'aparcamientos-oficiales') return parking.details(poi, popup);
    if (poi.proveedor === 'cargadores-oficiales') return chargingDetails(poi, popup);
    if (poi.proveedor === 'calidad-aire-oficial') return aireDetails(poi, popup);
    if (poi.proveedor === 'radares-dgt') return radarDetails(poi, popup);
    if (poi.proveedor === 'zbe-dgt') return zbeDetails(poi, popup);
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    card.append(el('p', (poi.categorias || [poi.categoria]).map(catalogName).join(' · '), 'sv-kind'), el('h3', poi.nombre));
    const distance = distanciaServicio(reference(), poi);
    if (distance !== null) card.append(el('p', (distance < 1 ? Math.round(distance * 1000) + ' m' : distance.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' km') + ' ' + originLabel + ' · en línea recta', 'sv-meta'));
    if (poi.direccion || poi.cp || poi.municipio) card.append(el('p', [poi.direccion, poi.cp, poi.municipio].filter(Boolean).join(' · ')));
    if (poi.categorias) {
      const { label } = openLabel(poi); card.append(el('p', label, 'sv-badge'));
      if (poi.horario) card.append(el('p', poi.horario, 'sv-meta'));
      const terms = [];
      if (poi.gratis === true) terms.push('Gratuito según la ficha'); else if (poi.gratis === false) terms.push('De pago');
      if (poi.accesible === 'si') terms.push('Acceso en silla de ruedas indicado');
      else if (poi.accesible === 'limitado') terms.push('Accesibilidad limitada');
      else if (poi.accesible === 'no') terms.push('No accesible en silla de ruedas');
      if (poi.acceso === 'clientes') terms.push('Uso para clientes');
      if (poi.acceso === 'desconocido') terms.push('Condiciones de acceso sin confirmar');
      if (terms.length) card.append(el('p', terms.join(' · '), 'sv-meta'));
      if (poi.ubicacion === 'recinto') card.append(el('p', 'Punto dentro del recinto; puede no coincidir con la entrada.', 'sv-meta'));
      if (poi.categorias.includes('farmacias')) card.append(el('p', 'Esta ficha no confirma una guardia.', 'sv-warning'), link('Consultar guardias oficiales', '/farmacias/guardia'));
      if (poi.categorias.includes('urgencias') || poi.categorias.includes('desfibriladores')) card.append(el('p', 'El mapa no confirma disponibilidad inmediata. Emergencias: 112.', 'sv-warning'));
      if (poi.proveedor === 'itv-oficial') {
        card.append(el('p', 'Dirección comprobada: ' + date(poi.verificadoEn) + '. Coordenadas publicadas por ' + poi.coordenadas.fuente + ', comprobadas el ' + date(poi.coordenadas.verificadoEn) + '.', 'sv-meta'));
        if (poi.desactualizado) card.append(el('p', 'Parte de esta ficha conserva datos anteriores. Confirma con la estación antes de desplazarte.', 'sv-warning'));
      }
      if (poi.proveedor === 'gbfs-zaragoza') {
        const actual = biciCurrent(poi);
        if (actual) {
          card.append(el('p', poi.permiteAlquiler ? poi.bicis + ' bicicletas disponibles' : 'No se pueden retirar bicicletas ahora'));
          card.append(el('p', poi.permiteDevolucion ? poi.anclajes + ' anclajes libres para devolver' : 'No se pueden devolver bicicletas ahora'));
          card.append(el('p', 'Estado comunicado a las ' + new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }).format(new Date(poi.actualizado)) + '. Puede cambiar durante el trayecto.', 'sv-meta'));
        } else card.append(el('p', 'No hay cifras recientes comprobables. Consulta el servicio Bizi antes de desplazarte.', 'sv-warning'));
      }
    } else card.append(el('p', 'Lugar guardado. Abre su ficha para comprobar los datos más recientes.', 'sv-meta'));
    const actions = el('div', null, 'sv-actions');
    const directions = enlacesServicio(poi);
    if (directions) actions.append(link('Google Maps', directions.google), link('Apple Maps', directions.apple), link('Waze', directions.waze));
    const osm = poi.id.startsWith('osm-');
    if (osm) {
      const numeros = telefonosOsm(poi.telefono);
      for (const numero of numeros) actions.append(link(numeros.length > 1 ? 'Llamar al ' + numero : 'Llamar', 'tel:' + numero));
    } else if (/^\+?[\d\s()-]{6,30}$/.test(poi.telefono || '')) actions.append(link('Llamar', 'tel:' + poi.telefono.replace(/[^\d+]/g, '')));
    const web = osm ? webServicio(poi.web) : safeWeb(poi.web); if (web) actions.append(link('Web del servicio', web));
    if (poi.proveedor === 'itv-oficial') {
      if (/^\/itv\//.test(poi.directorioUrl)) actions.append(link('Ficha completa de ITV', poi.directorioUrl));
      if (safeWeb(poi.cita?.url)) actions.append(link(poi.cita.desactualizada ? 'Consultar cita · enlace pendiente de revisar' : 'Pedir cita en la web oficial', poi.cita.url));
      if (safeWeb(poi.tarifas?.url)) actions.append(link(poi.tarifas.desactualizada ? 'Consultar tarifas · revisión pendiente' : 'Tarifas oficiales', poi.tarifas.url));
    }
    if (poi.proveedor === 'gbfs-zaragoza') actions.append(link('Consultar Bizi y sus condiciones', 'https://bizi.zaragoza.es/es/mapa-de-disponibilidad'));
    if (poi.proveedor === 'gbfs-zaragoza') { const alert = availability.button('bicis-zaragoza', poi); if (alert) actions.append(alert); }
    actions.append(favoriteButton(poi));
    if (!popup) actions.append(button(poi.categorias ? 'Ver en el mapa' : 'Abrir ficha', () => focusPoi(poi)));
    card.append(actions);
    if (poi.categorias) {
      if (poi.proveedor === 'itv-oficial') {
        if (safeWeb(poi.fuenteUrl)) card.append(link('Fuente: ' + poi.fuenteNombre, poi.fuenteUrl));
      } else if (poi.proveedor !== 'gbfs-zaragoza') {
        card.append(el('p', 'Ficha editada: ' + date(poi.fechaEdicion), 'sv-meta'));
        if (/^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/.test(poi.fuenteUrl || '')) card.append(link('Ver fuente o comunicar un error', poi.fuenteUrl));
      }
    }
    return card;
  }
  function filteredRecords() {
    if (favoritesOnly) return (services?.favoritos() || []).filter(coords);
    return [...records.values()].filter(p => p.categorias?.some(id => selected.has(id)) && (p.proveedor === 'aparcamientos-oficiales' && p.lat === null || inView(p))
      && (p.proveedor !== 'aparcamientos-oficiales' || parking.matches(p, { libres: $('sv-parking-free').checked, pmr: $('sv-parking-pmr').checked }))
      && (p.proveedor !== 'guardias-oficiales' || guardiaTurno() === 'todas' || guardiaCurrent(p) && p.estado === 'activa' && (guardiaTurno() !== '24h' || p.todoElDia))
      && (['sct', 'dgt', 'dt-gv'].includes(p.proveedor) ? trafficCurrent(p.proveedor) : p.proveedor === 'calidad-aire-oficial' ? aireCurrent() : p.proveedor === 'servicios-publicos' ? !$('sv-accessible').checked || p.accesibilidad === 'si' : ['camara-sct', 'metro-bilbao', 'cargadores-oficiales', 'radares-dgt', 'zbe-dgt'].includes(p.proveedor) || (!$('sv-open').checked || openLabel(p).open === true) && (!$('sv-free').checked || p.gratis === true) && (!$('sv-accessible').checked || p.accesible === 'si')));
  }
  function render() {
    const items = filteredRecords(), ref = reference();
    items.sort((a, b) => (distanciaServicio(ref, a) ?? Infinity) - (distanciaServicio(ref, b) ?? Infinity) || a.nombre.localeCompare(b.nombre, 'es'));
    const box = $('sv-results'); box.replaceChildren();
    items.slice(0, shown).forEach(p => box.append(details(p)));
    $('sv-more').hidden = favoritesOnly || (shown >= items.length && !nextPages.size);
    $('sv-more').disabled = loading;
    if (favoritesOnly) notice(items.length ? items.length + ' lugares guardados. Abre una ficha para comprobar su información actual.' : 'Todavía no tienes lugares guardados. Pulsa la estrella de una ficha para añadirla aquí.');
    else if (loadKey) notice((items.length ? items.length + ' lugares cargados dentro del mapa' : 'No hay coincidencias entre los lugares cargados') + (partial || nextPages.size ? '. La lista está incompleta: carga más o acerca el mapa.' : '. El directorio puede no recoger todos los lugares.') + (loading ? ' Cargando…' : ''));
    if (!favoritesOnly && !loading && selected.has('salud-oficial') && publicSources.has('salud-oficial')
      && !items.some(p => p.fuenteId === 'salud-oficial')) {
      const consulta = town ? townName : '';
      box.append(el('p', 'No vemos puntos del catálogo de salud en esta vista. Puede haber centros en el listado sin un punto comprobado.', 'sv-warning'),
        link('Ver listado de centros de salud', '/servicios/salud-oficial' + (consulta ? '?q=' + encodeURIComponent(consulta) : '')));
    }
    if (items.length > shown) box.append(el('p', 'Mostrando ' + shown + ' de ' + items.length + ' lugares cargados.', 'sv-meta'));
    if (favoriteLookupMessage?.navigation === navigation) notice(favoriteLookupMessage.text);
    const m = mapInstance();
    if (!m || !window.L || fuelMode) return;
    if (!layer) {
      layer = window.L.markerClusterGroup({ maxClusterRadius: 45, showCoverageOnHover: false, iconCreateFunction: cluster => window.L.divIcon({ className: 'sv-cluster', html: String(cluster.getChildCount()), iconSize: [40, 40] }) });
      m.addLayer(layer);
    }
    const visibleIds = new Set(items.filter(p => coords(p) && p.proveedor !== 'cargadores-oficiales').map(p => p.id));
    for (const [id, marker] of markerById) if (!visibleIds.has(id)) { layer.removeLayer(marker); markerById.delete(id); }
    for (const poi of items.filter(p => coords(p) && p.proveedor !== 'cargadores-oficiales')) {
      const existing = markerById.get(poi.id);
      if (existing) {
        const point = existing.getLatLng();
        if (point.lat !== poi.lat || point.lng !== poi.lon) existing.setLatLng([poi.lat, poi.lon]);
        if (existing.isPopupOpen()) existing.setPopupContent(details(poi, true));
        continue;
      }
      const category = poi.categorias?.find(id => selected.has(id)) || poi.categorias?.[0] || poi.categoria;
      const marker = window.L.marker([poi.lat, poi.lon], { title: poi.nombre, icon: window.L.divIcon({ className: 'sv-pin' + (['sct', 'dgt', 'dt-gv'].includes(poi.proveedor) ? ' sv-pin-traffic' : poi.proveedor === 'metro-bilbao' ? ' sv-pin-metro' : ''), html: ['sct', 'dgt', 'dt-gv'].includes(poi.proveedor) ? '!' : poi.proveedor === 'metro-bilbao' ? 'M' : poi.proveedor === 'aparcamientos-oficiales' ? 'P' : glyphs[category] || '•', iconSize: [38, 38], iconAnchor: [19, 19] }) });
      marker.bindPopup(() => details(records.get(poi.id) || poi, true)); layer.addLayer(marker); markerById.set(poi.id, marker);
    }
    if (focusedId && markerById.has(focusedId)) { const marker = markerById.get(focusedId); layer.zoomToShowLayer(marker, () => marker.openPopup()); focusedId = ''; }
  }
  async function fetchPages(pages, signal, serial, round = guardiaRound) {
    const work = [...pages], visited = new Set(pages.map(([zone]) => zone)); let failed = 0;
    async function worker() {
      while (work.length && !signal.aborted) {
        const [zone, page] = work.shift();
        try {
          const itv = zone.startsWith('itv:');
          const bike = zone === 'gbfs:zaragoza';
          const traffic = zone === 'trafico:all';
          const camera = zone === 'camaras:cataluna';
          const metro = zone === 'metro:bilbao';
          const charging = zone === 'cargadores:all';
          const aire = zone === 'aire:all';
          const radares = zone === 'radares:all';
          const zbe = zone === 'zbe:all';
          const parkingCity = zone.startsWith('parking:') ? zone.slice(8) : null;
          const publico = zone.startsWith('publicos:') ? zone.split(':') : null;
          const guardia = zone.startsWith('guardias:');
          const data = parkingCity ? await parking.fetch(parkingCity) : guardia ? await fetchGuardias(zone.slice(9), page, signal, serial, round) : bike ? await fetchBicis() : traffic ? await fetchTraffic() : camera ? await fetchCameras() : metro ? await fetchMetro() : charging ? await fetchChargers() : aire ? await fetchAire() : radares ? await fetchRadares() : zbe ? await fetchZbe() : publico ? await json('/api/servicios/publicos/' + publico[1] + '?zona=' + publico[2] + '&pagina=' + page, signal) : await json(itv ? '/api/servicios/itv?zona=' + zone.slice(4) : '/api/servicios?zona=' + zone + '&categorias=' + encodeURIComponent(osmChosen().join(',')) + '&pagina=' + page, signal);
          if (serial !== revision) return;
          if (guardia && round !== guardiaRound) continue;
          if (!Array.isArray(data.items)) throw Error('invalid');
          if (data.dividida && Array.isArray(data.subzonas)) {
            const bounds = viewport();
            for (const child of data.subzonas) {
              availableZones = availableZones.filter(t => t.id !== child.id && !t.id.startsWith(child.id + '.') && !child.id.startsWith(t.id + '.'));
              availableZones.push(child);
              if (bounds && child.bbox[2] > bounds.west && child.bbox[0] <= bounds.east && child.bbox[3] > bounds.south && child.bbox[1] <= bounds.north && !visited.has(child.id)) {
                if (visited.size >= 32) throw Error('zoom_required');
                visited.add(child.id); work.push([child.id, 0]);
              }
            }
          }
          if (parkingCity) parking.accept(data, records); else if (guardia) acceptGuardias(data, zone.slice(9), page); else if (bike) acceptBicis(data); else if (traffic) acceptTraffic(data); else if (camera) acceptCameras(data); else if (metro) acceptMetro(data); else if (charging) acceptChargers(data); else if (aire) acceptAire(data); else if (radares) acceptRadares(data); else if (zbe) acceptZbe(data); else if (publico) acceptPublicos(data, publico[1]); else data.items.filter(coords).forEach(p => records.set(p.id, p));
          if (itv) itvSource = data; else if (!parkingCity && !guardia && !bike && !traffic && !camera && !metro && !charging && !aire && !radares && !zbe && !publico) source = data;
          if (data.siguientePagina != null) nextPages.set(zone, data.siguientePagina); else nextPages.delete(zone);
          if (guardia && data._failed) { failed++; nextPages.set(zone, page); }
        } catch (error) { if (serial === revision && error.name !== 'AbortError' && (!zone.startsWith('guardias:') || round === guardiaRound)) { failed++; nextPages.set(zone, page); if (zone === 'trafico:all') trafficErrors = new Set(['dgt', 'dt-gv', 'sct']); if (zone === 'gbfs:zaragoza') biciError = true; if (zone === 'camaras:cataluna') cameraError = true; if (zone === 'metro:bilbao') metroError = true; if (zone === 'cargadores:all') chargingError = true; if (zone === 'aire:all') aireError = true; if (zone === 'radares:all') radarError = true; if (zone === 'zbe:all') zbeError = true; if (zone.startsWith('publicos:')) publicErrors.add(zone.split(':')[1]); if (zone.startsWith('guardias:')) failGuardias(zone.slice(9)); if (zone.startsWith('parking:')) parking.fail(zone.slice(8)); } }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    if (serial !== revision) return;
    partial = failed > 0; loading = false; $('sv-results').setAttribute('aria-busy', 'false'); sourceText(); render();
    if (failed) notice('No se han podido comprobar todas las zonas. Los resultados están incompletos; puedes volver a intentar cargar más.');
  }
  function load(force = false) {
    if (fuelMode) return;
    if (favoritesOnly) { controller?.abort(); revision++; clearTimeout(guardiaExpiryTimer); loading = false; $('sv-results').setAttribute('aria-busy', 'false'); syncChargingLayer(); render(); sourceText(); return; }
    const bounds = viewport(), bases = zonasServicios(bounds), zones = osmZones(bounds, bases), key = zones.join(',') + ':' + bases.join(',') + ':' + chosen().join(',') + ':' + guardiaTurno();
    if (!force && key === loadKey) { render(); return; }
    controller?.abort(); controller = new AbortController(); const serial = ++revision;
    guardiaRound++; clearTimeout(guardiaExpiryTimer); guardiaSources.clear();
    records.clear(); nextPages.clear(); publicErrors.clear(); loadKey = ''; partial = false; shown = 60; loading = false;
    syncChargingLayer();
    render(); sourceText();
    if (!selected.size) { notice('Elige al menos un tipo de servicio para buscar en el mapa.'); return; }
    const needsZones = osmChosen().length || selected.has('itv') || selected.has(GUARDIA_CATEGORY.id) || chosen().some(id => PUBLIC_IDS.has(id));
    if (needsZones && (!bases.length || bases.length > 9 || osmChosen().length && zones.length > 16)) { notice('Busca un municipio o acerca el mapa para consultar sus servicios.'); return; }
    loadKey = key; loading = true; $('sv-results').setAttribute('aria-busy', 'true'); notice('Comprobando los servicios de esta zona…');
    const pages = osmChosen().length ? zones.map(zone => [zone, 0]) : [];
    if (selected.has('itv')) pages.push(...bases.map(zone => ['itv:' + zone, 0]));
    if (selected.has(GUARDIA_CATEGORY.id)) pages.push(...bases.map(zone => ['guardias:' + zone, 0]));
    if (selected.has('bicis-zaragoza')) pages.push(['gbfs:zaragoza', 0]);
    if (selected.has(TRAFICO_CATEGORIA)) pages.push(['trafico:all', 0]);
    if (selected.has('camaras-cataluna')) pages.push(['camaras:cataluna', 0]);
    if (selected.has(METRO_CATEGORY.id)) pages.push(['metro:bilbao', 0]);
    if (selected.has(CARGADORES_CATEGORIA)) pages.push(['cargadores:all', 0]);
    if (selected.has(AIRE_CATEGORIA)) pages.push(['aire:all', 0]);
    if (selected.has(RADAR_CATEGORIA)) pages.push(['radares:all', 0]);
    if (selected.has(ZBE_CATEGORIA)) pages.push(['zbe:all', 0]);
    for (const source of APARCAMIENTOS_MAPA) if (selected.has(source.id)) pages.push(['parking:' + source.ciudad, 0]);
    for (const id of PUBLIC_IDS) if (selected.has(id)) pages.push(...bases.map(zone => ['publicos:' + id + ':' + zone, 0]));
    fetchPages(pages, controller.signal, serial);
  }
  function setCenter(p, name) {
    navigation++;
    origin = { lat: p.lat, lon: p.lon }; originLabel = name;
    const m = mapInstance();
    if (m) { window.setMapRegion?.(p.lat < 30 && p.lon < -13 ? 'canarias' : 'peninsula'); m.setView([p.lat, p.lon], 15); }
    if (fuelMode) { servicesView = { center: { lat: p.lat, lng: p.lon }, zoom: 15 }; window.setSearchOrigin?.({ lat: p.lat, lng: p.lon }); window.loadStations?.(); }
    load(true);
  }
  function showCataluna() {
    navigation++; town = ''; origin = null; originLabel = 'desde el centro del mapa';
    $('sv-local-official').replaceChildren(); updateUrl();
    window.setMapRegion?.('peninsula'); mapInstance()?.fitBounds([[40.5, .1], [42.9, 3.4]]);
    if (fuelMode && mapInstance()) servicesView = { center: mapInstance().getCenter(), zoom: mapInstance().getZoom() };
    load(true);
  }
  async function focusPoi(poi) {
    if (poi.proveedor === 'cargadores-oficiales') {
      focusedId = '';
      if (window.isMobile?.()) window.closeMobileSidebar?.();
      window.focusCharger?.(poi.id);
      return;
    }
    if (!poi.categorias && PUBLIC_IDS.has(poi.categoria)) return focusPublicFavorite(poi);
    if (!poi.categorias) {
      town = ''; $('sv-local-official').replaceChildren();
      favoritesOnly = false; selected = new Set([poi.categoria]); focusedId = poi.id; renderCategories(); syncControls();
      setCenter(poi, 'desde el lugar elegido'); updateUrl();
      const currentNavigation = navigation, currentRevision = revision;
      try {
        const zone = poi.categoria === 'itv' ? servicioTileId(poi.lat, poi.lon) : pointZone(poi);
        const bike = poi.categoria === 'bicis-zaragoza', metro = poi.categoria === METRO_CATEGORY.id, camera = poi.categoria === CAMERA_CATEGORY.id;
        const parkingSource = fuenteAparcamiento(poi.categoria);
        const data = parkingSource ? await parking.fetch(parkingSource.ciudad) : bike ? await fetchBicis() : metro ? await fetchMetro() : camera ? await fetchCameras() : await json('/api/servicios/' + (poi.categoria === 'itv' ? 'itv/' : 'lugar/') + encodeURIComponent(poi.id) + '?zona=' + zone);
        if (currentNavigation !== navigation || currentRevision !== revision) return;
        if (metro || camera || parkingSource) {
          parkingSource ? parking.accept(data, records) : metro ? acceptMetro(data) : acceptCameras(data);
          const found = records.get(poi.id);
          if (!found || !coords(found)) {
            favoriteLookupMessage = { navigation, text: 'Este lugar guardado ya no aparece con ubicación comprobable en el catálogo actual. Puedes conservarlo o quitarlo desde Favoritos.' };
            focusedId = ''; render(); sourceText(); return;
          }
          origin = { lat: found.lat, lon: found.lon }; originLabel = 'desde el lugar elegido';
          mapInstance()?.setView([found.lat, found.lon], 16); render(); sourceText();
        }
        else if (bike) { acceptBicis(data); render(); sourceText(); }
        else if (data.item && coords(data.item)) { if (poi.categoria === 'itv') itvSource = data; else source = data; records.set(data.item.id, data.item); render(); sourceText(); }
      } catch (error) {
        if (currentNavigation !== navigation || currentRevision !== revision) return;
        if (error.status === 409) { await refreshCatalogs(); notice('El directorio acaba de cambiar de zona. Vuelve a abrir este favorito para consultar su ficha.'); }
        else { favoriteLookupMessage = { navigation, text: 'No se ha encontrado la ficha actual de este favorito. Puedes conservarlo o quitarlo de tus lugares guardados.' }; notice(favoriteLookupMessage.text); }
      }
    } else { focusedId = poi.id; const m = mapInstance(); if (m) { m.setView([poi.lat, poi.lon], Math.max(m.getZoom(), 16)); render(); } }
    if (window.isMobile?.()) window.closeMobileSidebar?.();
  }
  async function focusPublicFavorite(poi) {
    const account = window.EUCuenta?.user?.sub || null, wasSaved = services?.esFavorito(poi.id);
    navigation++; controller?.abort(); controller = new AbortController(); const serial = ++revision, nav = navigation, signal = controller.signal;
    clearTimeout(mapTimer); town = ''; favoritesOnly = false; focusedId = ''; records.clear(); nextPages.clear(); publicErrors.clear();
    selected = new Set([poi.categoria]); $('sv-local-official').replaceChildren(); renderCategories(); syncControls(); updateUrl(); render();
    loading = true; $('sv-results').setAttribute('aria-busy', 'true'); notice('Comprobando la ficha actual del lugar guardado…');
    const timeout = setTimeout(() => { if (serial === revision) controller?.abort(); }, 8000);
    const current = () => serial === revision && nav === navigation && account === (window.EUCuenta?.user?.sub || null) && (!wasSaved || services?.esFavorito(poi.id));
    try {
      const data = await json('/api/servicios/publicos/' + poi.categoria + '/lugar/' + encodeURIComponent(poi.id), signal);
      if (!current()) return;
      if (data.proveedor !== 'servicios-publicos' || data.fuenteId !== poi.categoria || data.favoritosDisponibles !== true || data.item?.id !== poi.id) throw Error('invalid_publico');
      if (!coords(data.item)) {
        favoriteLookupMessage = { navigation, text: 'Esta ficha ya no tiene una ubicación comprobable. Puedes conservar el favorito o quitarlo desde Favoritos.' };
        render(); sourceText(); return;
      }
      focusedId = poi.id;
      // El lookup por ID encuentra también traslados. Sólo la ubicación actual
      // de la fuente centra el mapa; no se reescribe el favorito en segundo plano.
      setCenter(data.item, 'desde el lugar elegido');
      const targetUrl = '/cerca?' + new URLSearchParams({ categorias: poi.categoria, servicio: poi.id, lat: String(data.item.lat), lon: String(data.item.lon) });
      history.replaceState(null, '', targetUrl);
      acceptPublicos({ ...data, items: [data.item] }, poi.categoria); render(); sourceText();
      if (window.isMobile?.()) window.closeMobileSidebar?.();
    } catch (error) {
      if (!current()) return;
      favoriteLookupMessage = { navigation, text: error.status === 404 ? 'Esta ficha ya no aparece en el directorio actual. Puedes conservar el favorito o quitarlo desde Favoritos.' : 'No se puede comprobar ahora la ficha de este favorito. Vuelve a intentarlo o consulta su fuente oficial.' };
      publicErrors.add(poi.categoria); focusedId = ''; render(); sourceText();
    } finally {
      clearTimeout(timeout);
      if (serial === revision) { loading = false; $('sv-results').setAttribute('aria-busy', 'false'); }
    }
  }
  async function chooseTown(ine) {
    const currentNavigation = ++navigation;
    try {
      const data = await townInfo(ine);
      if (currentNavigation !== navigation) return;
      if (!coords({ lat: data.lat, lon: data.lng })) throw Error('no_coordinates');
      town = ine; townName = data.nombre; favoritesOnly = false; focusedId = ''; $('sv-query').value = data.nombre; $('sv-suggestions').replaceChildren();
      const official = $('sv-local-official'); official.replaceChildren(el('h3', 'También en ' + data.nombre));
      for (const service of data.servicios || []) if (/^\/(?!\/)/.test(service.url)) official.append(link(service.titulo, service.url));
      const save = button('☆ Guardar municipio', async () => {
        if (!services) return;
        const prefs = services.preferencias();
        try { await services.guardarPreferencias({ ...prefs, municipios: [...new Set([...prefs.municipios, ine])] }); save.textContent = '★ Municipio guardado'; renderSaved(); }
        catch { notice('No se ha podido guardar este municipio.'); }
      }); official.append(save);
      updateUrl(); syncControls(); setCenter({ lat: data.lat, lon: data.lng }, 'desde el centro de ' + data.nombre);
      await remember(); renderHistory();
    } catch { if (currentNavigation === navigation) notice('No se ha podido localizar ese municipio. Prueba de nuevo o mueve el mapa.'); }
  }
  async function search() {
    const text = $('sv-query').value.trim(); searchController?.abort(); const pending = new AbortController(); searchController = pending;
    const box = $('sv-suggestions'); box.replaceChildren(); if (text.length < 2) return;
    const foundCategories = categories.filter(c => (c.total > 0 || c.disponibilidad) && fold(c.nombre).includes(fold(text))).slice(0, 6);
    for (const category of foundCategories) {
      const row = el('li'); row.append(button('Servicio: ' + category.nombre, () => { navigation++; selected = new Set([category.id]); favoritesOnly = false; focusedId = ''; box.replaceChildren(); renderCategories(); updateUrl(); saveCategories(); if (category.id === 'bicis-zaragoza') chooseTown('50297'); else if (category.id === METRO_CATEGORY.id) chooseTown('48020'); else if (fuenteAparcamiento(category.id)) chooseTown(fuenteAparcamiento(category.id).municipio); else if (PUBLIC_IDS.has(category.id) && !PUBLIC_NACIONALES.has(category.id)) chooseTown(category.id === 'refugios-cataluna' ? '08019' : '28079'); else load(true); })); box.append(row);
    }
    try {
      const towns = await json('/api/localidades?q=' + encodeURIComponent(text), pending.signal);
      for (const place of towns) { const row = el('li'); row.append(button(place.nombre + ' · ' + place.provinciaNombre, () => chooseTown(place.ine))); box.append(row); }
      if (!box.children.length) box.append(el('li', 'No encontramos municipios o categorías con ese nombre.'));
    } catch (error) { if (error.name !== 'AbortError') box.append(el('li', 'La búsqueda de municipios no está disponible. Puedes mover el mapa.')); }
  }
  async function renderSaved() {
    const box = $('sv-saved-places'); box.replaceChildren(); const fragment = document.createDocumentFragment();
    for (const ine of services?.preferencias().municipios || []) {
      const row = el('span'), b = button('Municipio ' + ine, () => chooseTown(ine)); row.append(b);
      const remove = button('×', async () => {
        const prefs = services.preferencias();
        try { await services.guardarPreferencias({ ...prefs, municipios: prefs.municipios.filter(v => v !== ine) }); renderSaved(); }
        catch { notice('No se ha podido quitar el municipio guardado.'); }
      });
      remove.setAttribute('aria-label', 'Quitar municipio guardado ' + ine); row.append(remove); fragment.append(row);
      townInfo(ine).then(m => { b.textContent = m.nombre; remove.setAttribute('aria-label', 'Quitar municipio guardado ' + m.nombre); }).catch(() => {});
    }
    box.append(fragment);
  }
  function renderHistory() {
    $('sv-history-enabled').checked = services?.historialActivo() || false;
    const box = $('sv-history-list'); box.replaceChildren();
    for (const item of services?.historial() || []) {
      const row = el('li'); const b = button('Municipio ' + item.municipio + ' · ' + item.categorias.map(catalogName).join(', '), () => { selected = new Set(item.categorias); renderCategories(); chooseTown(item.municipio); }); row.append(b); box.append(row);
      townInfo(item.municipio).then(m => { b.textContent = m.nombre + ' · ' + item.categorias.map(catalogName).join(', '); }).catch(() => {});
    }
    if (!box.children.length) box.append(el('li', $('sv-history-enabled').checked ? 'Todavía no hay búsquedas guardadas.' : 'El historial está desactivado.'));
  }
  function locate() {
    if (!navigator.geolocation) { notice('Este navegador no ofrece ubicación. Busca tu municipio.'); return; }
    const currentNavigation = ++navigation;
    const b = $('sv-near'); b.disabled = true; notice('Esperando tu permiso de ubicación…');
    navigator.geolocation.getCurrentPosition(position => {
      b.disabled = false; const p = { lat: Number(position.coords.latitude.toFixed(5)), lon: Number(position.coords.longitude.toFixed(5)) };
      if (currentNavigation !== navigation) return;
      if (!coords(p)) { notice('Tu ubicación está fuera del territorio cubierto. Busca un municipio de España.'); return; }
      town = ''; focusedId = ''; favoritesOnly = false; $('sv-local-official').replaceChildren(); syncControls(); updateUrl();
      // El fragmento no viaja al servidor ni forma parte del historial guardado.
      const current = new URL(location.href); current.hash = 'near=' + p.lat + ',' + p.lon; history.replaceState(null, '', current.pathname + current.search + current.hash);
      setCenter(p, 'desde tu ubicación');
    }, () => { b.disabled = false; if (currentNavigation === navigation) notice('No se ha podido obtener tu ubicación. Puedes buscar tu municipio sin dar permiso.'); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  }
  function showFuel(show) {
    if (show === fuelMode) return;
    const m = mapInstance();
    if (show && m) servicesView = { center: m.getCenter(), zoom: m.getZoom() };
    controller?.abort(); revision++; loading = false;
    $('sv-results').setAttribute('aria-busy', 'false');
    fuelMode = show; $('fuel-content').hidden = !show;
    document.body.classList.toggle('sv-fuel-mode', show);
    $('sv-view-fuel').setAttribute('aria-pressed', String(show)); $('sv-view-services').setAttribute('aria-pressed', String(!show)); const fc = $('sv-fuel-check'); if (fc) fc.checked = show; cuentaGrupos();
    $('sv-results').hidden = show;
    if (!show) { $('loading')?.classList.remove('show'); window.closeStationDetail?.(); refreshMetro(true); }
    if (m && layer) show ? m.removeLayer(layer) : m.addLayer(layer);
    if (m && window.clusterGroup) show ? m.addLayer(window.clusterGroup) : m.removeLayer(window.clusterGroup);
    if (show) {
      const p = reference(); if (p) { window.setSearchOrigin?.({ lat: p.lat, lng: p.lon }); window.loadStations?.(); }
      $('fuel-content').scrollIntoView({ block: 'start', behavior: 'smooth' });
    } else {
      // La búsqueda de carburantes encuadra sus propios resultados. Al volver,
      // conservar la zona de servicios, incluso si terminó una descarga lenta.
      if (m && servicesView) {
        const p = servicesView.center;
        window.setMapRegion?.(p.lat < 30 && p.lng < -13 ? 'canarias' : 'peninsula');
        m.setView(p, servicesView.zoom, { animate: false });
      }
      servicesView = null;
      load(true);
    }
  }
  async function findAddress(event) {
    event.preventDefault();
    const output = $('sv-address-results'), status = $('sv-address-status'), submit = $('sv-address-submit');
    output.replaceChildren(); submit.disabled = true; status.textContent = 'Buscando coincidencias en CartoCiudad…';
    const request = new AbortController(), timeout = setTimeout(() => request.abort(), 35000);
    try {
      const response = await fetch('/api/servicios/buscar-direccion', { method: 'POST', signal: request.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: $('sv-address').value.trim() }) });
      if (!response.ok) throw Error('unavailable');
      const data = await response.json();
      const matches = (data.resultados || []).filter(p => coords({ lat: p.lat, lon: p.lng }));
      status.textContent = matches.length ? 'Comprueba el municipio y elige una coincidencia.' : 'No se encontraron coincidencias. Prueba con calle, número y municipio.';
      for (const result of matches) {
        const row = el('li');
        row.append(button([result.nombre, result.municipio, result.provincia, result.cp, result.precision === 'portal' ? 'Portal' : 'Centro aproximado de la zona'].filter(Boolean).join(' · '), () => {
          town = ''; focusedId = ''; favoritesOnly = false; $('sv-local-official').replaceChildren(); syncControls(); updateUrl();
          const current = new URL(location.href); current.hash = ''; history.replaceState(null, '', current.pathname + current.search);
          setCenter({ lat: result.lat, lon: result.lng }, result.precision === 'portal' ? 'desde el portal elegido' : 'desde el centro aproximado de la zona elegida');
          status.textContent = 'Ubicación elegida: ' + [result.nombre, result.municipio, result.provincia].filter(Boolean).join(' · ');
          output.replaceChildren();
        })); output.append(row);
      }
    } catch { status.textContent = 'No se ha podido comprobar la dirección. Inténtalo de nuevo o busca por municipio.'; }
    finally { clearTimeout(timeout); submit.disabled = false; }
  }
  function guardiasSourceText() {
    const box = $('sv-guardias-sources'); if (!box) return;
    const expanded = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.provincia));
    box.replaceChildren(); box.hidden = !selected.has(GUARDIA_CATEGORY.id) || favoritesOnly;
    if (box.hidden) return;
    box.append(el('h3', 'Guardias: fuentes y avisos'), el('p', 'Sólo se dibujan ubicaciones oficiales verificables. Puede haber otras farmacias en los listados de cada provincia.', 'sv-help'));
    const provinces = new Map(); let pending = false;
    for (const data of guardiaSources.values()) {
      if (data.failed || data.deadline <= Date.now()) pending = true;
      for (const source of data.fuentes || []) {
        const old = provinces.get(source.provincia);
        if (!old || Date.parse(source.consultado) > Date.parse(old.consultado)) provinces.set(source.provincia, source);
      }
    }
    if (pending) box.append(el('p', 'Estado pendiente de comprobar. Los turnos anteriores ya no se consideran activos hasta recibir una nueva comprobación.', 'sv-warning'));
    if (!provinces.size) box.append(link('Consultar los listados oficiales de guardias', '/farmacias/guardia'));
    for (const source of provinces.values()) {
      const section = el('details'); section.dataset.provincia = source.provincia;
      section.open = expanded.has(source.provincia) || source.estado !== 'disponible';
      const state = ({ disponible: 'Fuente consultada', sin_coordenadas: 'Guardias sin ubicación verificable en el mapa', sin_actualizar: 'Actualización pendiente', sin_datos: 'Sin listado automático', error: 'No se pudo comprobar la fuente' })[source.estado] || 'Cobertura por confirmar';
      section.append(el('summary', source.nombre + ' · ' + state));
      section.append(el('p', 'Consulta de la fuente: ' + date(source.consultado) + '. Día del calendario: ' + date(source.fechaReferencia) + '.', 'sv-meta'));
      if (source.cobertura) section.append(el('p', source.cobertura, 'sv-help'));
      for (const warning of new Set(source.warnings || [])) section.append(el('p', warning, 'sv-warning'));
      if (Object.keys(source.avisosMunicipales || {}).length) section.append(el('p', 'Hay avisos para municipios de esta provincia. Revísalos en el listado antes de desplazarte.', 'sv-warning'));
      if (/^\/farmacias\/[a-z0-9-]+$/.test(source.directorioUrl || '')) section.append(link('Ver guardias y avisos de ' + source.nombre, source.directorioUrl));
      const official = safeWeb(source.fuenteUrl); if (official) section.append(link('Consultar fuente oficial', official));
      box.append(section);
    }
  }
  function guardiaDetails(poi, popup) {
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    card.append(el('p', 'Farmacia de guardia · fuente oficial', 'sv-kind'), el('h3', poi.nombre));
    const distance = distanciaServicio(reference(), poi);
    if (distance !== null) card.append(el('p', (distance < 1 ? Math.round(distance * 1000) + ' m' : distance.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' km') + ' ' + originLabel + ' · en línea recta', 'sv-meta'));
    if (poi.municipio) card.append(el('p', poi.municipio));
    card.append(el('p', openLabel(poi).label, 'sv-badge'), el('p', poi.horario || 'Horario por confirmar: llama antes de acudir'));
    card.append(el('p', 'Día del turno: ' + date(poi.fechaTurno) + '. Fuente consultada: ' + date(poi.consultado) + '.', 'sv-meta'));
    card.append(el('p', 'Llama antes de desplazarte. Este turno es temporal y no se guarda como favorito.', 'sv-help'));
    const actions = el('div', null, 'sv-actions'), directions = enlacesServicio(poi);
    if (directions) actions.append(link('Google Maps', directions.google), link('Apple Maps', directions.apple), link('Waze', directions.waze));
    if (poi.telefono) {
      card.append(el('p', 'Teléfono publicado: ' + poi.telefono, 'sv-meta'));
      const numbers = String(poi.telefono).split(/\s*(?:\/|;|,|\s[-–]\s)\s*/).map(value => value.replace(/[^\d+]/g, '').replace(/^0034/, '+34'));
      for (const phone of new Set(numbers.filter(value => /^(?:\+34)?[6789]\d{8}$/.test(value)))) actions.append(link('Llamar ' + phone, 'tel:' + phone));
    }
    if (/^\/farmacias\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(poi.directorioUrl || '')) actions.append(link('Ficha y avisos del municipio', poi.directorioUrl));
    const official = safeWeb(poi.fuenteUrl); if (official) actions.append(link('Fuente oficial de la guardia', official));
    if (!popup) actions.append(button('Ver en el mapa', () => focusPoi(poi)));
    card.append(actions); return card;
  }
  function guardiaDeadline(value, evaluated, started) {
    const expiry = Date.parse(value), server = Date.parse(evaluated);
    // Una respuesta lenta o un reloj visitante atrasado nunca alargan el turno.
    return Number.isFinite(expiry) && Number.isFinite(server) && expiry >= server ? Math.min(expiry, started + expiry - server) : 0;
  }
  function fetchGuardias(zone, page, signal, serial, round) {
    const key = [serial, round, zone, page, guardiaTurno()].join(':');
    if (!guardiaRequests.has(key)) {
      const started = Date.now(), pending = new AbortController(), abort = () => pending.abort();
      if (signal.aborted) pending.abort(); else signal.addEventListener('abort', abort, { once: true });
      const timeout = setTimeout(abort, 15000);
      const promise = (async () => {
        const response = await fetch('/api/servicios/guardias?zona=' + zone + '&turno=' + guardiaTurno() + '&pagina=' + page, { signal: pending.signal, headers: { Accept: 'application/json' } });
        const data = await response.json();
        if ((!response.ok && response.status !== 503) || data.proveedor !== 'guardias-oficiales' || !Array.isArray(data.items) || !Array.isArray(data.fuentes)) throw Error('invalid_guardias');
        return { ...data, _started: started, _failed: !response.ok };
      })().catch(error => { if (error.name === 'AbortError' && !signal.aborted) throw Error('timeout_guardias'); throw error; }).finally(() => { clearTimeout(timeout); signal.removeEventListener('abort', abort); guardiaRequests.delete(key); });
      guardiaRequests.set(key, promise);
    }
    return guardiaRequests.get(key);
  }
  function failGuardias(zone) {
    const old = guardiaSources.get(zone) || {};
    guardiaSources.set(zone, { ...old, failed: true, deadline: 0, retryAt: Date.now() + 30000 });
    scheduleGuardiasExpiry();
  }
  function acceptGuardias(data, zone, page) {
    const deadline = guardiaDeadline(data.revalidarAntes, data.evaluadoEn, data._started);
    guardiaSources.set(zone, { ...data, deadline, failed: data._failed, retryAt: Date.now() + (data._failed ? 30000 : 5000) });
    // Una comprobación de la primera página sustituye el turno anterior entero.
    // Las siguientes páginas sólo completan esta misma lectura.
    if (page === 0) for (const [id, poi] of records) if (poi._guardiaZona === zone) records.delete(id);
    if (!data._failed) for (const poi of data.items.filter(coords)) {
      if (poi.proveedor !== 'guardias-oficiales' || !/^guardia-[a-z]+-[a-f0-9]{32}$/.test(poi.id)) continue;
      records.set(poi.id, { ...poi, guardable: false, categorias: [GUARDIA_CATEGORY.id], _guardiaZona: zone, _guardiaDeadline: Math.min(deadline, guardiaDeadline(poi.estadoHasta, data.evaluadoEn, data._started)) });
    }
    scheduleGuardiasExpiry();
  }
  function scheduleGuardiasExpiry() {
    clearTimeout(guardiaExpiryTimer);
    if (!selected.has(GUARDIA_CATEGORY.id) || favoritesOnly || document.hidden || !guardiaSources.size) return;
    const now = Date.now(), deadlines = [...guardiaSources.values()].map(data => !data.failed && data.deadline > now ? data.deadline : data.retryAt);
    for (const poi of records.values()) if (poi.proveedor === 'guardias-oficiales' && poi._guardiaDeadline > now) deadlines.push(poi._guardiaDeadline);
    const next = Math.min(...deadlines.filter(Number.isFinite));
    if (!Number.isFinite(next)) return;
    guardiaExpiryTimer = setTimeout(() => {
      // Retira lista, pin activo y popup ANTES de esperar la siguiente petición.
      render(); sourceText(); refreshGuardias();
    }, Math.max(1, next - now));
  }
  async function refreshGuardias() {
    if (document.hidden || !selected.has(GUARDIA_CATEGORY.id) || favoritesOnly || !controller || controller.signal.aborted) return;
    if (guardiaRefreshPromise) return guardiaRefreshPromise;
    const zones = zonasServicios(viewport()); if (!zones.length || zones.length > 9) return;
    const round = ++guardiaRound;
    guardiaRefreshPromise = fetchPages(zones.map(zone => ['guardias:' + zone, 0]), controller.signal, revision, round).finally(() => { guardiaRefreshPromise = null; scheduleGuardiasExpiry(); });
    return guardiaRefreshPromise;
  }
  function acceptPublicos(data, id) {
    if (data.proveedor !== 'servicios-publicos' || data.fuenteId !== id || !PUBLIC_IDS.has(id)) throw Error('invalid_publicos');
    const { items, ...metadata } = data; publicSources.set(id, metadata);
    for (const poi of items.filter(coords)) records.set(poi.id, { ...poi, proveedor: 'servicios-publicos', fuenteId: id, categorias: [id], guardable: data.favoritosDisponibles === true });
  }
  function publicDetails(poi, popup) {
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    card.append(el('p', catalogName(poi.fuenteId), 'sv-kind'), el('h3', poi.nombre));
    const distance = distanciaServicio(reference(), poi);
    if (distance !== null) card.append(el('p', (distance < 1 ? Math.round(distance * 1000) + ' m' : distance.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' km') + ' ' + originLabel + ' · en línea recta', 'sv-meta'));
    card.append(el('p', [poi.direccion, poi.cp, poi.municipio].filter(Boolean).join(' · ')));
    if (poi.tipo) card.append(el('p', poi.tipo, 'sv-meta'));
    const features = [];
    if (poi.aguaPotable === true) features.push('Agua potable indicada'); if (poi.lavabos === true) features.push('Lavabos indicados');
    if (poi.climatizacion === true) features.push('Climatización indicada'); if (poi.descanso === true) features.push('Zona de descanso indicada');
    if (features.length) card.append(el('p', features.join(' · ')));
    if (!['embalses', 'playas-oficial'].includes(poi.fuenteId)) card.append(el('p', poi.accesibilidadTexto ? 'Accesibilidad publicada: ' + poi.accesibilidadTexto : 'Accesibilidad sin información publicada.', 'sv-meta'));
    if (poi.horarioTexto) { const more = el('details'); more.append(el('summary', 'Horario publicado y excepciones'), el('p', poi.horarioTexto)); card.append(more); }
    else if (!['embalses', 'playas-oficial'].includes(poi.fuenteId)) card.append(el('p', poi.fuenteId === 'salud-oficial' ? 'Horario no incluido en el catálogo. Confirma el horario con el centro.' : 'Horario sin confirmar. Consulta las condiciones del equipamiento.', 'sv-meta'));
    if (poi.fechaFicha) card.append(el('p', 'Fecha literal de la ficha: ' + poi.fechaFicha.replace('T', ' · ') + ' (zona horaria no publicada).', 'sv-meta'));
    else if (poi.fuenteId === 'embalses') card.append(el('p', 'Dato semanal provisional del Boletín Hidrológico de MITECO, con la fecha del parte en la ficha. No es un dato en directo.', 'sv-meta'));
    else if (poi.fuenteId === 'playas-oficial') card.append(el('p', 'Zona censada en el censo anual indicado. Sin bandera, medusas ni cierre de hoy: no hay fuente nacional en vivo.', 'sv-meta'));
    else card.append(el('p', 'La fuente no publica una fecha individual de esta ficha.', 'sv-meta'));
    card.append(el('p', poi.fuenteId === 'refugios-cataluna' ? 'El catálogo no confirma que esté activado como refugio ni abierto ahora.' : poi.fuenteId === 'salud-oficial' ? 'Catálogo anual del Ministerio de Sanidad (2026): no confirma apertura ahora. Emergencias: 112.' : poi.fuenteId === 'embalses' ? 'El punto es la localización oficial del embalse, no un acceso. La ficha muestra el ámbito hidrográfico: la fuente no publica el municipio.' : poi.fuenteId === 'playas-oficial' ? 'El punto es la localización censada, no un acceso. La ficha muestra la provincia o isla: la fuente no publica el municipio.' : 'No se comprueban plazas libres ni apertura en este momento.', 'sv-warning'));
    if (poi.fuenteId === 'salud-oficial' && poi.precisionUbicacion === 'oficial-euskadi') card.append(link('GPS: Open Data Euskadi · Departamento de Salud', 'https://opendata.euskadi.eus/catalogo/-/centros-de-salud-publicos-en-euskadi/'));
    else if (poi.fuenteId === 'salud-oficial' && poi.precisionUbicacion) card.append(el('p', 'Punto geocodificado desde la dirección oficial (' + (poi.precisionUbicacion === 'portal' ? 'precisión de portal' : 'precisión de calle') + '), no publicado por el Ministerio.', 'sv-meta'));
    if (poi.telefono) card.append(el('p', 'Teléfono publicado: ' + poi.telefono));
    const data = publicSources.get(poi.fuenteId);
    if (data?.desactualizado || Date.now() - Date.parse(data?.consultado) >= 30 * 3600000) card.append(el('p', 'Copia anterior: confirma la información en la fuente.', 'sv-warning'));
    const actions = el('div', null, 'sv-actions'), directions = enlacesServicio(poi);
    if (directions) actions.append(link('Google Maps', directions.google), link('Apple Maps', directions.apple), link('Waze', directions.waze));
    if (/^\+?\d{6,15}$/.test(poi.telefono || '')) actions.append(link('Llamar', 'tel:' + poi.telefono));
    if (safeWeb(poi.web)) actions.append(link(poi.fuenteId === 'playas-oficial' ? 'Ficha en NÁYADE' : 'Consultar el equipamiento', poi.web));
    actions.append(link('Listado completo y fuente', '/servicios/' + poi.fuenteId));
    if (poi.guardable && coords(poi)) actions.append(favoriteButton(poi));
    if (!popup) actions.append(button('Ver en el mapa', () => focusPoi(poi)));
    card.append(actions); return card;
  }
  function metroDetails(poi, popup) {
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    card.append(el('p', metroSource?.origen === 'moveuskadi' ? 'Metro Bilbao · Moveuskadi' : 'Metro Bilbao · CTB', 'sv-kind'), el('h3', poi.nombre));
    const distance = distanciaServicio(reference(), poi);
    if (distance !== null) card.append(el('p', (distance < 1 ? Math.round(distance * 1000) + ' m' : distance.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' km') + ' ' + originLabel + ' · en línea recta', 'sv-meta'));
    const arrivals = metroCurrent() ? metroLlegadasActuales(poi, metroSource, metroNow()) : [];
    if (arrivals.length) {
      card.append(el('p', 'Próximas llegadas estimadas · hora local', 'sv-badge'));
      const hours = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
      for (const a of arrivals) {
        const row = el('p', null, 'sv-metro-arrival'), time = el('time', hours.format(new Date(a.llegada))); time.dateTime = a.llegada;
        row.append(time, document.createTextNode(' · Hacia ' + a.destino), el('small', ' · Parte de las ' + hours.format(new Date(a.fechaParte)), 'sv-meta')); card.append(row);
      }
      if (poi.limitado) card.append(el('p', 'Se muestran las cinco primeras llegadas del parte.', 'sv-meta'));
    } else card.append(el('p', 'Sin próximas llegadas comprobadas. Esto no confirma que no haya trenes.', 'sv-warning'));
    if (metroCurrent()) for (const a of poi.avisos || []) card.append(el('p', 'La fuente indica que un tren hacia ' + a.destino + ' no para aquí.', 'sv-warning'));
    const actions = el('div', null, 'sv-actions'), directions = enlacesServicio(poi);
    if (directions) actions.append(link('Google Maps', directions.google), link('Apple Maps', directions.apple), link('Waze', directions.waze));
    actions.append(link('Todas las estaciones y fuente oficial', '/transporte/metro-bilbao'), favoriteButton(poi));
    if (!popup) actions.append(button('Ver en el mapa', () => focusPoi(poi)));
    card.append(actions); return card;
  }
  // Cargadores eléctricos: directorio estático oficial (sin disponibilidad
  // ni precio en directo). La capa de pines es la de map.js; aquí entran las
  // mismas fichas en la lista, ordenadas por distancia como el resto.
  function syncChargingLayer() {
    if (fuelMode) return;
    if (!selected.has(CARGADORES_CATEGORIA) || favoritesOnly) { window.setChargersVisible?.(false); return; }
    // Arranca (o reutiliza) la descarga compartida antes de pedir la capa:
    // map.js la aprovecha y chargers.json se baja una sola vez.
    fetchChargers().catch(() => {});
    window.loadChargers?.(() => { if (!fuelMode && !favoritesOnly && selected.has(CARGADORES_CATEGORIA)) window.setChargersVisible?.(true); });
  }
  function chargingDetails(poi, popup) {
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    card.append(el('p', 'Cargador eléctrico · ' + (poi.fuente === 'ocm' ? 'Open Charge Map' : 'MITERD · DGT'), 'sv-kind'), el('h3', poi.nombre));
    const distance = distanciaServicio(reference(), poi);
    if (distance !== null) card.append(el('p', (distance < 1 ? Math.round(distance * 1000) + ' m' : distance.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' km') + ' ' + originLabel + ' · en línea recta', 'sv-meta'));
    if (poi.operador) card.append(el('p', 'Operador: ' + poi.operador));
    const rasgos = [];
    if (poi.potenciaKw > 0) rasgos.push('Hasta ' + poi.potenciaKw.toLocaleString('es-ES') + ' kW');
    if (poi.conectores?.length) rasgos.push('Conector: ' + poi.conectores.join(', '));
    if (poi.puntos > 0) rasgos.push(poi.puntos + (poi.puntos === 1 ? ' punto' : ' puntos'));
    if (rasgos.length) card.append(el('p', rasgos.join(' · '), 'sv-badge'));
    else card.append(el('p', 'Potencia y conector sin publicar en el registro.', 'sv-meta'));
    card.append(el('p', 'No indica si está libre o funcionando, ni su precio. Confirma con el operador antes de desplazarte.', 'sv-warning'));
    card.append(el('p', 'Fuente: ' + (poi.fuente === 'ocm' ? 'Open Charge Map (CC BY-SA)' : 'MITERD · DGT (datos oficiales)') + (chargingSource?.consultado ? ' · copia consultada el ' + date(chargingSource.consultado) : ''), 'sv-meta'));
    const actions = el('div', null, 'sv-actions'), directions = enlacesServicio(poi);
    if (directions) actions.append(link('Cómo llegar · Google Maps', directions.google), link('Apple Maps', directions.apple), link('Waze', directions.waze));
    actions.append(link('Consultar REVE', 'https://www.mapareve.es/'));
    if (!popup) actions.append(button('Ver en el mapa', () => focusPoi(poi)));
    card.append(actions); return card;
  }
  function fetchChargers() {
    if (!chargingPromise) {
      chargingPromise = json('/data/chargers.json').then(data => {
        const parsed = cargadoresDesdeSnapshot(data);
        if (!parsed) throw Error('invalid_chargers');
        return parsed;
      }).catch(error => { chargingPromise = null; delete window.EUChargersJson; throw error; });
      // El mapa recibe las mismas fichas ya comprobadas, con su identidad.
      window.EUChargersJson = chargingPromise;
    }
    return chargingPromise;
  }
  function acceptChargers(data) {
    chargingError = false;
    chargingSource = { total: data.total, conDgt: data.conDgt, conOcm: data.conOcm, consultado: data.consultado };
    for (const poi of data.items) records.set(poi.id, poi);
  }
  // Calidad del aire: ICA horario provisional de MITECO vía /api/calidad-aire.
  // Al caducar la hora del dato, los índices desaparecen de mapa y lista
  // (aireCurrent) en vez de presentarse como actuales.
  function aireDetails(poi, popup) {
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    card.append(el('p', 'Calidad del aire · ICA provisional', 'sv-kind'), el('h3', poi.nombre));
    if (!aireCurrent()) { card.append(el('p', 'El índice ha caducado. Consulta el estado actual en la fuente oficial.', 'sv-warning'), link('Índice oficial · MITECO', 'https://ica.miteco.es')); return card; }
    const distance = distanciaServicio(reference(), poi);
    if (distance !== null) card.append(el('p', (distance < 1 ? Math.round(distance * 1000) + ' m' : distance.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' km') + ' ' + originLabel + ' · en línea recta', 'sv-meta'));
    card.append(el('p', 'Índice: ' + poi.etiqueta + (poi.parcial ? ' · parcial (menos contaminantes medidos)' : ''), 'sv-badge'));
    if (poi.debidoA?.length) card.append(el('p', 'Debido a: ' + poi.debidoA.map(c => AIRE_CONTAMINANTES[c] || c).join(', ') + '.'));
    card.append(el('p', 'Estación' + (poi.tipo ? ' de ' + poi.tipo : '') + ' · medición de las ' + fechaHora(poi.fecha) + ' (hora peninsular). Dato provisional, sin validar.', 'sv-meta'));
    card.append(el('p', 'Es la peor categoría entre los contaminantes que mide esta estación; no incluye polen.', 'sv-warning'));
    const actions = el('div', null, 'sv-actions'), directions = enlacesServicio(poi);
    if (directions) actions.append(link('Cómo llegar · Google Maps', directions.google), link('Apple Maps', directions.apple), link('Waze', directions.waze));
    actions.append(link('Índice oficial · MITECO', 'https://ica.miteco.es'));
    if (!popup) actions.append(button('Ver en el mapa', () => focusPoi(poi)));
    card.append(actions); return card;
  }
  function fetchAire() {
    if (document.hidden || fuelMode) return Promise.reject(new DOMException('Capa no visible', 'AbortError'));
    if (!airePromise) {
      const _inicioWall = Date.now(), _inicioMono = performance.now(), pending = new AbortController(), timeout = setTimeout(() => pending.abort(), 15000);
      airePromise = json('/api/calidad-aire', pending.signal)
        .then(data => {
          const parsed = validaParteAire(data);
          if (!parsed) throw Error('invalid_aire');
          return { ...parsed, evaluadoEn: data.evaluadoEn, _inicioWall, _inicioMono };
        })
        .catch(error => { if (error.name === 'AbortError') throw Error('timeout_aire'); throw error; })
        .finally(() => { clearTimeout(timeout); airePromise = null; aireCheckedAt = performance.now(); });
    }
    return airePromise;
  }
  function acceptAire(data) {
    aireSource = { ...data, _plazo: plazoServicio(data.caduca, data.evaluadoEn, data._inicioWall, data._inicioMono) };
    aireError = false;
    for (const [id, poi] of records) if (poi.proveedor === 'calidad-aire-oficial') records.delete(id);
    for (const item of data.items) records.set(item.id, item);
    clearTimeout(aireExpiryTimer);
    const remaining = restanteServicio(aireSource._plazo);
    if (remaining > 0) aireExpiryTimer = setTimeout(() => { if (selected.has(AIRE_CATEGORIA) && !favoritesOnly) { render(); sourceText(); } }, remaining + 5);
  }
  async function refreshAire() {
    if (document.hidden || fuelMode || !selected.has(AIRE_CATEGORIA) || favoritesOnly || performance.now() - aireCheckedAt < 10 * 60000) return;
    const serial = revision;
    try {
      const data = await fetchAire();
      if (serial !== revision || document.hidden || fuelMode || !selected.has(AIRE_CATEGORIA) || favoritesOnly) return;
      acceptAire(data); render(); sourceText();
    } catch { if (serial === revision && selected.has(AIRE_CATEGORIA)) { aireError = true; render(); sourceText(); } }
  }
  // Radares: inventario DGT de la red estatal (excepto Cataluña y País
  // Vasco) normalizado en el servidor. No caduca como un parte: se muestra
  // con la fecha de publicación del inventario.
  function radarDetails(poi, popup) {
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    card.append(el('p', poi.tipo === 'tramo' ? 'Radar de tramo · velocidad media · DGT' : 'Radar fijo · cabina inventariada · DGT', 'sv-kind'), el('h3', poi.nombre));
    const distance = distanciaServicio(reference(), poi);
    if (distance !== null) card.append(el('p', (distance < 1 ? Math.round(distance * 1000) + ' m' : distance.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' km') + ' ' + originLabel + ' · en línea recta', 'sv-meta'));
    const km = poi.kmInicio === undefined ? '' : poi.tipo === 'tramo' && poi.kmFin !== undefined
      ? 'km ' + poi.kmInicio.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' a ' + poi.kmFin.toLocaleString('es-ES', { maximumFractionDigits: 1 })
      : 'km ' + poi.kmInicio.toLocaleString('es-ES', { maximumFractionDigits: 1 });
    const donde = [poi.carretera, km, poi.sentido, poi.municipio, poi.provincia].filter(Boolean).join(' · ');
    if (donde) card.append(el('p', donde, 'sv-meta'));
    if (poi.tipo === 'tramo') card.append(el('p', 'Control de velocidad media entre los kilómetros publicados. El pin marca el punto medio del tramo, no la posición de una cámara.', 'sv-warning'));
    card.append(el('p', 'Inventario DGT' + (radarSource?.fechaDatos ? ' publicado el ' + date(radarSource.fechaDatos) : '') + '. La fuente no confirma que esté activo ni publica el límite de velocidad.', 'sv-meta'));
    const actions = el('div', null, 'sv-actions');
    actions.append(link('Fuente oficial · DGT en el NAP', 'https://nap.dgt.es/dataset/radares-fijos-dgt'));
    if (!popup) actions.append(button('Ver en el mapa', () => focusPoi(poi)));
    card.append(actions); return card;
  }
  function fetchRadares() {
    if (!radarPromise) radarPromise = json('/api/radares').then(data => {
      const parsed = validaInventarioRadares(data);
      if (!parsed) throw Error('invalid_radares');
      return parsed;
    }).finally(() => { radarPromise = null; });
    return radarPromise;
  }
  function acceptRadares(data) {
    radarSource = data; radarError = false;
    for (const [id, poi] of records) if (poi.proveedor === 'radares-dgt') records.delete(id);
    for (const item of data.items) records.set(item.id, item);
  }
  async function refreshRadares() {
    if (document.hidden || fuelMode || !selected.has(RADAR_CATEGORIA) || favoritesOnly || !radarError) return;
    const serial = revision;
    try {
      const data = await fetchRadares();
      if (serial !== revision || !selected.has(RADAR_CATEGORIA) || favoritesOnly) return;
      acceptRadares(data); render(); sourceText();
    } catch { if (serial === revision && selected.has(RADAR_CATEGORIA)) { radarError = true; render(); sourceText(); } }
  }
  // Zonas de bajas emisiones: municipios publicados por la DGT en el NAP,
  // normalizados en el servidor. Cobertura parcial y pin aproximado: nunca
  // se decide aquí si un vehículo puede entrar.
  function zbeDetails(poi, popup) {
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    card.append(el('p', 'Zona de bajas emisiones · DGT', 'sv-kind'), el('h3', poi.nombre));
    const distance = distanciaServicio(reference(), poi);
    if (distance !== null) card.append(el('p', (distance < 1 ? Math.round(distance * 1000) + ' m' : distance.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' km') + ' ' + originLabel + ' · en línea recta', 'sv-meta'));
    card.append(el('p', poi.estado === 'activa' ? 'Marcada como activa en la fuente publicada.' : poi.estado === 'inactiva' ? 'Marcada como inactiva en la fuente publicada.' : 'Actividad sin confirmar.', 'sv-meta'));
    if (poi.descripcion) card.append(el('p', 'Descripción publicada: ' + poi.descripcion));
    if (poi.distintivosCitados?.length) card.append(el('p', 'La fuente cita condiciones por distintivo (' + poi.distintivosCitados.join(', ') + '). Quién puede entrar lo fija la ordenanza municipal, no este mapa.'));
    card.append(el('p', 'El pin marca el centro aproximado del perímetro publicado; no delimita la zona.', 'sv-warning'));
    card.append(el('p', 'Zona publicada por la DGT' + (poi.fechaPublicacion ? ' el ' + date(poi.fechaPublicacion) : '') + '. Comprueba la ordenanza antes de entrar: las condiciones cambian por municipio y fase.', 'sv-meta'));
    const actions = el('div', null, 'sv-actions');
    const ordenanza = safeWeb(poi.urlInfo);
    if (ordenanza) actions.append(link('Información municipal', ordenanza));
    actions.append(link('Fuente oficial · DGT en el NAP', 'https://nap.dgt.es/dataset/zonas-de-bajas-emisiones'));
    if (!popup) actions.append(button('Ver en el mapa', () => focusPoi(poi)));
    card.append(actions); return card;
  }
  function fetchZbe() {
    if (!zbePromise) zbePromise = json('/api/zbe').then(data => {
      const parsed = validaInventarioZbe(data);
      if (!parsed) throw Error('invalid_zbe');
      return parsed;
    }).finally(() => { zbePromise = null; });
    return zbePromise;
  }
  function acceptZbe(data) {
    zbeSource = data; zbeError = false;
    for (const [id, poi] of records) if (poi.proveedor === 'zbe-dgt') records.delete(id);
    for (const item of data.items) records.set(item.id, item);
  }
  async function refreshZbe() {
    if (document.hidden || fuelMode || !selected.has(ZBE_CATEGORIA) || favoritesOnly || !zbeError) return;
    const serial = revision;
    try {
      const data = await fetchZbe();
      if (serial !== revision || !selected.has(ZBE_CATEGORIA) || favoritesOnly) return;
      acceptZbe(data); render(); sourceText();
    } catch { if (serial === revision && selected.has(ZBE_CATEGORIA)) { zbeError = true; render(); sourceText(); } }
  }
  function fetchMetro() {
    if (document.hidden || fuelMode) return Promise.reject(new DOMException('Capa no visible', 'AbortError'));
    if (!metroPromise) {
      const _inicioMono = performance.now(), pending = new AbortController(), timeout = setTimeout(() => pending.abort(), 15000);
      metroPromise = json('/api/transporte/metro-bilbao', pending.signal).then(data => ({ ...data, _inicioMono })).catch(error => { if (error.name === 'AbortError') throw Error('timeout_metro'); throw error; }).finally(() => { clearTimeout(timeout); metroPromise = null; metroCheckedAt = performance.now(); });
    }
    return metroPromise;
  }
  function acceptMetro(data) {
    if (!Number.isFinite(metroNow(data)) || !validaParteMetro(data, metroNow(data))) throw Error('invalid_metro');
    metroSource = data; metroError = false;
    for (const [id, poi] of records) if (poi.proveedor === 'metro-bilbao') records.delete(id);
    for (const item of data.items) records.set(item.id, { ...item, proveedor: 'metro-bilbao', categorias: [METRO_CATEGORY.id], guardable: false });
    scheduleMetroExpiry();
  }
  function scheduleMetroExpiry() {
    clearTimeout(metroExpiryTimer);
    if (!selected.has(METRO_CATEGORY.id) || favoritesOnly || !metroCurrent()) return;
    const now = metroNow(), times = [Date.parse(metroSource.caduca)];
    for (const poi of records.values()) if (poi.proveedor === 'metro-bilbao') for (const a of metroLlegadasActuales(poi, metroSource, now)) times.push(Date.parse(a.llegada));
    metroExpiryTimer = setTimeout(() => {
      // Recalcula también el popup abierto, sin esperar una respuesta nueva.
      if (selected.has(METRO_CATEGORY.id) && !favoritesOnly) { render(); sourceText(); }
      scheduleMetroExpiry();
    }, Math.max(1, Math.min(...times) - metroNow() + 1));
  }
  async function refreshMetro(force = false) {
    if (document.hidden || fuelMode || !selected.has(METRO_CATEGORY.id) || favoritesOnly || !force && performance.now() - metroCheckedAt < 29000) return;
    const serial = revision;
    try {
      const data = await fetchMetro();
      if (serial !== revision || document.hidden || fuelMode || !selected.has(METRO_CATEGORY.id) || favoritesOnly) return;
      acceptMetro(data); render(); sourceText();
    } catch { if (serial === revision && selected.has(METRO_CATEGORY.id)) { metroError = true; render(); sourceText(); } }
  }
  function trafficDetails(poi, popup) {
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    const fuente = { sct: 'Tráfico en Cataluña · SCT', dgt: 'Tráfico en la red estatal · DGT', 'dt-gv': 'Tráfico en el País Vasco · Gobierno Vasco' }[poi.proveedor];
    card.append(el('p', fuente, 'sv-kind'), el('h3', poi.nombre));
    if (!trafficCurrent(poi.proveedor)) { card.append(el('p', 'El parte ha caducado. Consulta el estado actual en la fuente.', 'sv-warning'), link('Consultar tráfico', poi.proveedor === 'sct' ? '/trafico/cataluna' : '/trafico/')); return card; }
    if (poi.descripcion) card.append(el('p', poi.descripcion));
    if (poi.efecto) card.append(el('p', poi.efecto + '.', 'sv-badge'));
    const km = poi.kmInicio === undefined ? '' : 'km ' + poi.kmInicio.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + (poi.kmFin === undefined ? '' : ' a ' + poi.kmFin.toLocaleString('es-ES', { maximumFractionDigits: 1 }));
    const donde = [poi.carretera, km, poi.sentido, poi.municipio, poi.provincia].filter(Boolean).join(' · ');
    if (donde) card.append(el('p', donde, 'sv-meta'));
    if (poi.inicio) card.append(el('p', 'Desde el ' + fechaHora(poi.inicio) + (poi.fin ? ' hasta el ' + fechaHora(poi.fin) : '') + ' (hora peninsular).', 'sv-meta'));
    else if (poi.fechaIncidencia) card.append(el('p', 'Fecha original de la incidencia: ' + date(poi.fechaIncidencia) + '. Sigue incluida en el parte publicado por la fuente.', 'sv-meta'));
    card.append(el('p', 'Punto de referencia publicado por la fuente; no representa todo el tramo afectado.', 'sv-meta'));
    card.append(link('Parte completo y fuente oficial', poi.proveedor === 'sct' ? '/trafico/cataluna' : '/trafico/'));
    if (!popup) card.append(button('Ver el punto publicado', () => focusPoi(poi)));
    return card;
  }
  function cameraDetails(poi, popup) {
    const card = el(popup ? 'div' : 'article', null, popup ? 'sv-popup' : 'sv-card'); card.dataset.servicio = poi.id;
    card.append(el('p', 'Cámara de tráfico · ' + poi.fuenteImagen, 'sv-kind'), el('h3', poi.nombre));
    card.append(el('p', 'Hora de imagen sin publicar. Al abrirla, comprueba la fecha que muestre la fuente. No se confirma vídeo ni imagen en directo.'));
    card.append(el('p', 'Ubicación publicada en el directorio del ' + date(cameraSource?.fechaDirectorio) + '.', 'sv-meta'));
    if (cameraError || cameraSource?.estado !== 'actual' || Date.parse(cameraSource?.caduca) <= Date.now()) card.append(el('p', 'Directorio pendiente de actualizar. Confirma la ubicación en la fuente.', 'sv-warning'));
    if (safeWeb(poi.urlCamara)) card.append(link('Ver cámara oficial', poi.urlCamara));
    card.append(favoriteButton(poi));
    if (!popup) card.append(button('Ver el punto publicado', () => focusPoi(poi)));
    return card;
  }
  function fetchCameras() {
    if (!cameraPromise) cameraPromise = json('/api/camaras/cataluna').finally(() => { cameraPromise = null; });
    return cameraPromise;
  }
  function acceptCameras(data) {
    cameraSource = data; cameraError = false;
    for (const [id, poi] of records) if (poi.proveedor === 'camara-sct') records.delete(id);
    for (const item of data.items.filter(coords)) records.set(item.id, { ...item, proveedor: 'camara-sct', categorias: ['camaras-cataluna'] });
  }
  async function refreshCameras() {
    if (document.hidden || !selected.has('camaras-cataluna') || favoritesOnly || !cameraError && Date.now() - Date.parse(cameraSource?.consultado) < 3600000) return;
    const serial = revision;
    try {
      const data = await fetchCameras();
      if (serial !== revision || !selected.has('camaras-cataluna') || favoritesOnly) return;
      acceptCameras(data); render(); sourceText();
    } catch { if (serial === revision && selected.has('camaras-cataluna')) { cameraError = true; render(); sourceText(); } }
  }
  // Tráfico: tres partes oficiales (DGT red estatal, DT-GV País Vasco y SCT
  // Cataluña) normalizados en el servidor. Cada fuente caduca por su hora;
  // si una falla, las demás siguen y la que falta se avisa, sin presentar su
  // cobertura como despejada.
  function fetchTraffic() {
    if (!trafficPromise) {
      const _inicioWall = Date.now(), _inicioMono = performance.now();
      const parte = (proveedor, promesa, valida) => promesa.then(data => {
        const parsed = valida(data);
        if (!parsed) throw Error('invalid_trafico');
        return [proveedor, { ...parsed, evaluadoEn: data.evaluadoEn, _inicioWall, _inicioMono }];
      });
      trafficPromise = Promise.allSettled([
        parte('dgt', json('/api/trafico/dgt'), data => validaParteTrafico(data, 'dgt')),
        parte('dt-gv', json('/api/trafico/pais-vasco'), data => validaParteTrafico(data, 'dt-gv')),
        parte('sct', json('/api/trafico/cataluna'), data => Array.isArray(data?.items) && ['actual', 'sin_actualizar'].includes(data.estado)
          ? { ...data, items: data.items.filter(coords).map(item => ({ ...item, proveedor: 'sct', categorias: [TRAFICO_CATEGORIA], guardable: false })) } : null),
      ]).then(results => {
        const partes = {}, errores = new Set(), items = [];
        for (const [index, proveedor] of ['dgt', 'dt-gv', 'sct'].entries()) {
          const result = results[index];
          if (result.status === 'fulfilled') { partes[proveedor] = result.value[1]; items.push(...result.value[1].items); }
          else errores.add(proveedor);
        }
        if (errores.size === 3) throw Error('trafico_unavailable');
        return { partes, errores, items };
      }).finally(() => { trafficPromise = null; });
    }
    return trafficPromise;
  }
  function acceptTraffic(data) {
    trafficSources = {}; trafficErrors = data.errores;
    for (const [proveedor, parte] of Object.entries(data.partes)) {
      trafficSources[proveedor] = { ...parte, _plazo: plazoServicio(parte.caduca, parte.evaluadoEn, parte._inicioWall, parte._inicioMono) };
    }
    for (const [id, poi] of records) if (['sct', 'dgt', 'dt-gv'].includes(poi.proveedor)) records.delete(id);
    for (const item of data.items) records.set(item.id, item);
    clearTimeout(trafficExpiryTimer);
    const remaining = Math.min(...Object.values(trafficSources).map(parte => restanteServicio(parte._plazo)).filter(Number.isFinite), Infinity);
    if (Number.isFinite(remaining) && remaining > 0) trafficExpiryTimer = setTimeout(() => { if (selected.has(TRAFICO_CATEGORIA) && !favoritesOnly) { render(); sourceText(); } }, remaining + 5);
  }
  async function refreshTraffic() {
    if (document.hidden || !selected.has(TRAFICO_CATEGORIA) || favoritesOnly) return;
    const serial = revision;
    try {
      const data = await fetchTraffic();
      if (serial !== revision || !selected.has(TRAFICO_CATEGORIA) || favoritesOnly) return;
      acceptTraffic(data); render(); sourceText();
    } catch { if (serial === revision && selected.has(TRAFICO_CATEGORIA)) { trafficErrors = new Set(['dgt', 'dt-gv', 'sct']); render(); sourceText(); } }
  }
  function fetchBicis() {
    if (!biciPromise) {
      const _inicioWall = Date.now(), _inicioMono = performance.now();
      biciPromise = json('/api/bicis/zaragoza').then(data => ({ ...data, _inicioWall, _inicioMono })).finally(() => { biciPromise = null; });
    }
    return biciPromise;
  }
  function acceptBicis(data) {
    biciSource = data; biciError = false;
    for (const [id, poi] of records) if (poi.proveedor === 'gbfs-zaragoza') records.delete(id);
    for (const item of data.items.filter(coords)) records.set(item.id, { ...item, proveedor: 'gbfs-zaragoza', categorias: ['bicis-zaragoza'], gratis: null, accesible: 'desconocido', acceso: 'desconocido', ubicacion: 'punto', _estadoComprobado: biciServicioActual(item, Date.parse(data.evaluadoEn)), _plazo: plazoServicio(item.caduca, data.evaluadoEn, data._inicioWall, data._inicioMono) });
    scheduleBiciExpiry();
  }
  function scheduleBiciExpiry() {
    clearTimeout(biciExpiryTimer);
    const nextExpiry = [...records.values()].filter(p => p.proveedor === 'gbfs-zaragoza').map(p => restanteServicio(p._plazo)).filter(t => Number.isFinite(t) && t > 0).sort((a, b) => a - b)[0];
    if (nextExpiry) biciExpiryTimer = setTimeout(() => {
      // La cifra caducada desaparece incluso si el siguiente refresco falla.
      if (selected.has('bicis-zaragoza') && !favoritesOnly) { render(); sourceText(); }
      scheduleBiciExpiry();
    }, Math.max(1, nextExpiry + 5));
  }
  async function refreshBicis() {
    if (document.hidden || !selected.has('bicis-zaragoza') || favoritesOnly) return;
    const serial = revision;
    try {
      const data = await fetchBicis();
      if (serial !== revision || !selected.has('bicis-zaragoza') || favoritesOnly) return;
      acceptBicis(data); render(); sourceText();
    } catch {
      if (serial !== revision || !selected.has('bicis-zaragoza')) return;
      biciError = true; render(); sourceText();
    }
  }
  async function refreshParking() {
    if (document.hidden || fuelMode || favoritesOnly) return;
    const serial = revision;
    await Promise.all(APARCAMIENTOS_MAPA.filter(f => selected.has(f.id)).map(async source => {
      try {
        const data = await parking.fetch(source.ciudad);
        if (serial !== revision || document.hidden || fuelMode || favoritesOnly || !selected.has(source.id)) return;
        parking.accept(data, records);
      } catch {
        if (serial !== revision || !selected.has(source.id)) return;
        parking.fail(source.ciudad);
      }
      render(); sourceText();
    }));
  }
  async function refreshCatalogs() {
    if (catalogPromise) return catalogPromise;
    catalogPromise = (async () => {
      const results = await Promise.allSettled([json('/api/servicios/categorias'), json('/api/servicios/itv?zona=' + servicioTileId(40.4168, -3.7038))]);
      let ok = false;
      if (results[0].status === 'fulfilled') {
        source = results[0].value; categories = [...(source.categorias || [])]; availableZones = source.zonas || []; ok = true;
      }
      categories = categories.filter(c => ![BICI_CATEGORY.id, TRAFFIC_CATEGORY.id, CAMERA_CATEGORY.id, GUARDIA_CATEGORY.id, METRO_CATEGORY.id, CHARGING_CATEGORY.id, AIRE_CATEGORY.id, RADAR_CATEGORY.id, ZBE_CATEGORY.id, 'playas'].includes(c.id) && !PUBLIC_IDS.has(c.id) && !fuenteAparcamiento(c.id));
      categories.push(BICI_CATEGORY, TRAFFIC_CATEGORY, CAMERA_CATEGORY, GUARDIA_CATEGORY, METRO_CATEGORY, CHARGING_CATEGORY, AIRE_CATEGORY, RADAR_CATEGORY, ZBE_CATEGORY, ...PUBLIC_CATEGORIES, ...PARKING_CATEGORIES);
      if (results[1].status === 'fulfilled') {
        itvSource = results[1].value; ok = true;
        categories = categories.filter(c => c.id !== 'itv');
        if (itvSource.totalConCoordenadas > 0) categories.push({ id: 'itv', nombre: 'Estaciones ITV · fuentes oficiales', grupo: 'movilidad', grupoNombre: 'Movilidad', total: itvSource.totalConCoordenadas });
      }
      lastCatalogCheck = Date.now();
      return ok && categories.length > 0;
    })().finally(() => { catalogPromise = null; });
    return catalogPromise;
  }
  async function refreshVisible() {
    if (document.hidden || fuelMode) return;
    // Los temporizadores pueden suspenderse en una pestaña oculta. Retirar
    // primero las cifras caducadas, sin esperar a ninguna respuesta de red.
    render(); sourceText();
    const guardias = refreshGuardias();
    if (Date.now() - lastCatalogCheck >= 5 * 60000) {
      if (await refreshCatalogs()) { renderCategories(); sourceText(); if (!favoritesOnly) load(true); }
    }
    render(); sourceText();
    await Promise.all([refreshBicis(), refreshTraffic(), refreshCameras(), refreshMetro(true), refreshParking(), refreshAire(), refreshRadares(), refreshZbe(), guardias]);
  }
  async function init() {
    if (!$('sv-results')) return;
    window.EUServiciosMap = { locate };
    await Promise.resolve(window.EUCuenta?.ready).catch(() => {}); services = window.EUCuenta?.servicios;
    const requested = (url.searchParams.get('categorias') || '').split(',').filter(Boolean).map(id => id === 'trafico-cataluna' ? TRAFICO_CATEGORIA : id === 'playas' ? 'playas-oficial' : id);
    selected = new Set(requested.length ? requested : services?.preferencias().categorias.length ? services.preferencias().categorias.map(id => id === 'trafico-cataluna' ? TRAFICO_CATEGORIA : id === 'playas' ? 'playas-oficial' : id) : ['banos', 'agua-potable']);
    $('sv-near').addEventListener('click', locate);
    $('sv-search').addEventListener('submit', event => { event.preventDefault(); clearTimeout(searchTimer); search(); });
    $('sv-address-form').addEventListener('submit', findAddress);
    $('sv-query').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(search, 300); });
    $('sv-favorites').addEventListener('click', () => { navigation++; favoritesOnly = !favoritesOnly; focusedId = ''; syncControls(); updateUrl(); load(true); });
    ['sv-open', 'sv-free', 'sv-accessible', 'sv-parking-free', 'sv-parking-pmr'].forEach(id => $(id).addEventListener('change', () => { shown = 60; render(); }));
    $('sv-guardias-turno').addEventListener('change', () => { navigation++; focusedId = ''; load(true); });
    $('sv-view-fuel').addEventListener('click', () => showFuel(true)); $('sv-view-services').addEventListener('click', () => showFuel(false));
    const verLista = lista => { document.getElementById('sidebar')?.classList.toggle('open', lista); $('sv-show-list').setAttribute('aria-pressed', String(lista)); $('sv-show-map').setAttribute('aria-pressed', String(!lista)); if (lista) $('sv-results').scrollIntoView({ block: 'start' }); };
    $('sv-show-list').addEventListener('click', () => verLista(true)); $('sv-show-map').addEventListener('click', () => verLista(false));
    $('sv-category-search')?.addEventListener('input', event => {
      const q = event.target.value.normalize('NFD').replace(/\u0300-\u036f/g, '').toLowerCase().trim();
      document.querySelectorAll('#sv-categories > details[data-grupo]').forEach(group => {
        let visible = 0;
        group.querySelectorAll('.sv-category').forEach(label => {
          const hit = !q || label.textContent.normalize('NFD').replace(/\u0300-\u036f/g, '').toLowerCase().includes(q);
          label.hidden = !hit; if (hit) visible++;
        });
        group.hidden = !!q && !visible;
        if (q && visible) group.open = true;
      });
    });
    if (url.searchParams.get('gasolina') === '1') showFuel(true);
    $('sv-more').addEventListener('click', () => {
      shown += 60;
      if (shown > filteredRecords().length && nextPages.size && !loading) { loading = true; $('sv-results').setAttribute('aria-busy', 'true'); fetchPages([...nextPages], controller.signal, revision); }
      render();
    });
    $('sv-history-enabled').addEventListener('change', async () => {
      try { await services?.activarHistorial($('sv-history-enabled').checked); }
      catch { notice('El navegador no permite guardar el historial.'); }
      renderHistory();
    });
    $('sv-history-clear').addEventListener('click', async () => {
      try { await services?.borrarHistorial(); } catch { notice('No se pudo borrar el historial.'); }
      renderHistory();
    });
    window.addEventListener('eu:cuenta', () => { renderSaved(); render(); });
    window.addEventListener('eu:servicios-historial', renderHistory);
    document.addEventListener('visibilitychange', refreshVisible);
    setInterval(refreshVisible, 60000);
    setInterval(refreshMetro, 30000);
    const m = mapInstance();
    if (m) {
      m.on('moveend', () => { clearTimeout(mapTimer); mapTimer = setTimeout(() => load(), 400); });
      m.on('layeradd', event => { if (!fuelMode && event.layer === window.clusterGroup) m.removeLayer(event.layer); });
      if (window.clusterGroup) m.removeLayer(window.clusterGroup);
      window.setChargersVisible?.(false);
    }
    try {
      if (!await refreshCatalogs()) throw Error('unavailable');
      selected = new Set([...selected].filter(id => categories.some(c => c.id === id)));
      renderCategories(); sourceText();
    } catch { $('sv-categories').replaceChildren(el('p', 'No se ha podido cargar el directorio. Vuelve a intentarlo más tarde.')); notice('El directorio de servicios está temporalmente sin comprobar. El mapa de gasolineras sigue disponible.'); }
    renderSaved(); renderHistory(); syncControls();
    if (favoritesOnly) render();
    else if (/^\d{5}$/.test(url.searchParams.get('municipio') || '')) await chooseTown(url.searchParams.get('municipio'));
    else {
      const near = window.readNearLocation?.(location.hash);
      const target = { lat: Number(url.searchParams.get('lat')), lon: Number(url.searchParams.get('lon')) };
      if (focusedId && coords(target)) await focusPoi({ id: focusedId, ...target, categoria: chosen()[0] });
      else if (near) setCenter({ lat: near.lat, lon: near.lng }, 'desde tu ubicación guardada en este enlace');
      else if (selected.size === 1 && selected.has('bicis-zaragoza')) await chooseTown('50297');
      else if (selected.size === 1 && selected.has(METRO_CATEGORY.id)) await chooseTown('48020');
      else if (selected.size === 1 && fuenteAparcamiento(chosen()[0])) await chooseTown(fuenteAparcamiento(chosen()[0]).municipio);
      else if (selected.size === 1 && chosen().some(id => PUBLIC_IDS.has(id) && !PUBLIC_NACIONALES.has(id))) await chooseTown(selected.has('refugios-cataluna') ? '08019' : '28079');
      else if (selected.size && chosen().every(id => id === 'camaras-cataluna')) showCataluna();
      else load();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
