import { escapeHtml as esc } from './html'
import { mastheadHtml, MASTHEAD_CSS } from './masthead'
import { PORTAL_BASE_CSS } from './ui-theme'
import { validaUrlDeportiva } from '../../scripts/lib/deportes.mjs'
import type { TablaDeportiva, ResultadoSesionDeportiva } from '../../scripts/lib/deportes.mjs'
import { NOMBRES_DEPORTES, horaDeporte, fechaConsultaDeporte, etiquetaEstadoDeporte, bloqueAtrasado, diaDeporte, normalizaDeporte,
  type CompeticionDeportiva, type ResumenCompeticion, type EventoDeportivo, type EventoAgenda, type IndiceDeportes, type Deporte, type BloqueDeportivo } from '../lib/deportes'

const CSS = PORTAL_BASE_CSS + `
:root{color-scheme:light;--ink:var(--eu-ink);--muted:var(--eu-muted);--green:var(--eu-accent);--line:var(--eu-line);--soft:var(--eu-soft)}
a{color:var(--green);text-underline-offset:.2em}button,input,select{font:inherit}button,a,input,select{touch-action:manipulation}
[hidden]{display:none!important}:focus-visible{outline:3px solid #946000;outline-offset:3px}main{max-width:1120px;margin:auto;padding:30px 24px 48px}
h1,h2,h3{line-height:1.2}h1{font-size:clamp(28px,4vw,40px);letter-spacing:-.025em;margin:8px 0 12px}h2{font-size:28px;margin:0 0 16px}h3{font-size:18px;margin:0 0 8px}
p{margin:8px 0 14px}.kicker{font-size:12px;letter-spacing:.12em;text-transform:uppercase;font-weight:750;color:var(--green)}.intro{max-width:68ch;color:var(--muted)}
.sports-nav,.subnav{display:flex;flex-wrap:wrap;gap:8px;margin:22px 0}.sports-nav a,.subnav a{border:1px solid var(--line);border-radius:6px;padding:10px 16px;min-height:44px;text-decoration:none;font-weight:650;background:#fff}
.sports-nav a[aria-current],.subnav a[aria-current]{background:var(--green);color:white;border-color:var(--green)}
.section{margin-top:32px;padding-top:26px;border-top:1px solid var(--line)}.section-head{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px;margin-bottom:14px}.section-head h2{margin:0}
.muted,.meta{color:var(--muted)}.meta{font-size:13px}.note{background:var(--soft);border-left:3px solid #80947e;padding:14px 16px;margin:16px 0}.warning{background:#fff5df;border-color:#a06a13;color:#62440f}.empty{padding:24px;border:1px dashed #8e9e8c;border-radius:10px;color:var(--muted)}
.filters{display:flex;align-items:flex-end;flex-wrap:wrap;gap:12px;margin:18px 0}.filters label{display:grid;gap:5px;font-size:14px;flex:1 1 170px;min-width:0}.filters .search{flex:2 1 240px}.filters input,.filters select{width:100%;min-width:0;background:white;color:var(--ink);border:1px solid #8a9b8e;border-radius:6px;padding:10px;min-height:44px}
.button,.filters button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:9px 16px;border:1px solid var(--green);background:var(--green);color:white;border-radius:6px;text-decoration:none;font-weight:650;cursor:pointer}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}.card{min-width:0;border:1px solid var(--line);border-radius:6px;background:#fff;padding:24px;overflow-wrap:anywhere}.card h3 a{text-decoration:none}.card h3 a:hover{text-decoration:underline}
.table-hint{display:none}.grid>.card:has(.race-results[open]){grid-column:1/-1}.event-top{display:flex;gap:8px;justify-content:space-between;align-items:baseline;margin-bottom:10px}.event-time{font-size:18px;font-weight:750}.state{font-size:12px;font-weight:650;text-align:right;color:var(--muted)}.state.finalizado{color:var(--green)}.state.aplazado,.state.cancelado{color:#874b0a}
.teams{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 14px;align-items:center;font-weight:650}.teams .score{font-variant-numeric:tabular-nums;font-size:24px;line-height:1.2}.event-name{font-size:19px;margin:10px 0}
.event-source{border-top:1px solid var(--line);padding-top:9px;margin-top:14px}.watch summary{cursor:pointer;padding:8px 0;color:var(--green);font-size:14px;font-weight:650}.watch ul{padding-left:18px;margin:0}.watch p{font-size:14px}
.fav{border:1px solid var(--line);border-radius:6px;background:var(--soft);color:var(--green);padding:5px 9px;min-height:36px;cursor:pointer;font-size:13px;margin:7px 0}.fav[aria-pressed=true]{background:var(--green);color:white}.team-fav{margin:0 0 0 5px;min-width:36px}.favorite-links{display:flex;flex-wrap:wrap;gap:8px 16px;list-style:none;padding:0}.favorite-links a{display:block;padding:6px 0}.favorites{padding:12px 16px;background:var(--soft);border-radius:6px}.favorites summary{cursor:pointer;font-weight:650;padding:4px 0}
.filters-panel{margin:20px 0;border:1px solid var(--line);border-radius:6px;padding:22px;background:#fff}.filters-panel h2{font-size:23px;margin:0}.filters-panel .filters{margin-bottom:0}
.quick-links,.table-index ul{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:0;padding:0}.quick-links a,.table-index a,.card-links a{display:flex;align-items:center;min-height:44px;padding:8px 12px;border:1px solid var(--line);border-radius:6px;background:#fff;text-decoration:none;overflow-wrap:anywhere}.quick-links li,.table-index li{min-width:0;max-width:100%}.quick-links a:hover,.table-index a:hover,.card-links a:hover{text-decoration:underline;background:var(--soft)}
.featured{margin:28px 0;padding:24px;border:1px solid var(--line);border-radius:6px;background:var(--soft)}.featured h2{font-size:24px}.featured-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:20px}.featured-group{min-width:0}.featured-group h3{font-size:18px}.featured-group p{margin:10px 0 0}.card-links{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0}.card-links a{font-size:14px}.table-index{margin:18px 0}.table-index p{font-weight:650}.classification-table{scroll-margin-top:18px}.jump-links a{font-size:14px}
.coverage{font-size:14px;display:flex;gap:7px 14px;flex-wrap:wrap;margin:12px 0}.coverage span{background:var(--soft);border-radius:4px;padding:2px 6px}.pager{display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;margin:22px 0}.pager a{padding:9px 12px;min-height:44px;border:1px solid var(--line);border-radius:6px}.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:white;margin:16px 0;max-width:100%}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:14px}caption{text-align:left;padding:16px;font-weight:700;font-size:18px}th,td{text-align:right;padding:11px 14px;border-bottom:1px solid var(--line);white-space:nowrap}th:first-child,td:first-child{text-align:left}th:nth-child(2),td:nth-child(2){text-align:left;white-space:normal;min-width:170px}thead{background:var(--soft)}tbody th{font-weight:600}.issues{padding-left:20px}.issues li{margin:14px 0}.breadcrumb{font-size:14px}footer{border-top:1px solid var(--line);text-align:center;padding:22px;font-size:14px;color:var(--muted)}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
@media(max-width:600px){.table-hint{display:block;font-size:12px;color:var(--muted)}main{padding:22px 16px 36px}h2{font-size:25px}.grid{grid-template-columns:1fr}.card{padding:16px}.sports-nav{gap:6px}.sports-nav a{padding:9px 12px;font-size:14px}.filters{gap:9px}.filters label{flex-basis:140px}.filters .search{flex-basis:100%}.filters button{width:100%}.section{margin-top:26px}.meta{font-size:12px}}
`
const SCRIPT = `(() => {
async function init(){
try{await window.EUCuenta?.ready}catch{}
const key='eu-deportes-favoritos-v1', boxes=[...document.querySelectorAll('[data-fav]')], list=document.getElementById('favoritos-lista'), region=document.getElementById('favoritos'), status=document.getElementById('favoritos-estado'), note=document.getElementById('favoritos-nota');
let saved=[];
function read(){saved=[];try{const v=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(v))saved=v.filter(x=>x&&typeof x.id==='string'&&typeof x.nombre==='string'&&typeof x.url==='string'&&/^\\/deportes\\/(?:competicion\\/|futbol\\?|baloncesto\\?|motor\\?)/.test(x.url)).slice(0,50)}catch{}if(note)note.textContent=window.EUCuenta?.user?'Tus favoritos aparecen también en Inicio. La cuenta te indica si hay cambios pendientes de guardar.':'Se guardan en este navegador. Entra con Google para conservarlos en tu cuenta y verlos en Inicio.'}
function draw(){for(const b of boxes){b.hidden=false;const on=saved.some(x=>x.id===b.dataset.fav);b.setAttribute('aria-pressed',String(on));b.textContent=b.dataset.short?(on?'★':'☆'):(on?'★ Guardado':'☆ Seguir');b.setAttribute('aria-label',(on?'Dejar de seguir ':'Seguir ')+b.dataset.name)}if(region)region.hidden=false;if(!list)return;list.replaceChildren();for(const x of saved){const li=document.createElement('li'),a=document.createElement('a');a.textContent=x.nombre;a.href=x.url;li.append(a);list.append(li)}if(!saved.length){const li=document.createElement('li');li.textContent='Pulsa ☆ en una competición, equipo o piloto para guardarlo aquí.';list.append(li)}}
for(const b of boxes)b.addEventListener('click',()=>{const before=saved;const on=saved.some(x=>x.id===b.dataset.fav);if(!on&&saved.length>=50){status.textContent='Puedes guardar hasta 50 favoritos. Quita uno antes de añadir otro.';return}saved=on?saved.filter(x=>x.id!==b.dataset.fav):[...saved,{id:b.dataset.fav,nombre:b.dataset.name,url:b.dataset.url}];try{localStorage.setItem(key,JSON.stringify(saved));window.EUCuenta?.changed(key);status.textContent=on?'Favorito eliminado.':window.EUCuenta?.user?'Favorito guardado. Puedes verlo también en Inicio.':'Favorito guardado en este navegador. Entra con Google para conservarlo en tu cuenta.'}catch{saved=before;status.textContent='El navegador no permite guardar favoritos.'}draw()});
function refresh(){read();draw()}
window.addEventListener('eu:cuenta',refresh);
window.addEventListener('storage',event=>{if(!event.key||event.key===key)refresh()});
refresh();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();`
function enlace(url: string | undefined, nombre: string): string {
  return validaUrlDeportiva(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(nombre)} ↗</a>` : esc(nombre)
}
function favorito(id: string, nombre: string, url: string, corto = false): string {
  return `<button type="button" hidden class="fav${corto ? ' team-fav' : ''}" data-fav="${esc(id)}" data-name="${esc(nombre)}" data-url="${esc(url)}"${corto ? ' data-short="1"' : ''} aria-pressed="false">☆ Seguir</button>`
}
function favoritoParticipante(nombre: string, deporte: Deporte, nombreBusqueda = nombre): string {
  return favorito(deporte + ':' + normalizaDeporte(nombreBusqueda), nombre, '/deportes/' + deporte + '?q=' + encodeURIComponent(nombreBusqueda) + '#competiciones', true)
}
function favoritos(): string {
  return '<details class="favorites" id="favoritos" hidden><summary>Mis favoritos</summary><p class="meta" id="favoritos-nota">Entra con Google para guardar tus favoritos en tu cuenta y verlos en Inicio.</p><ul class="favorite-links" id="favoritos-lista"></ul></details><p class="sr-only" id="favoritos-estado" role="status" aria-live="polite"></p>'
}
function envoltorio(titulo: string, contenido: string, nonce: string, canonical: string, deporte?: Deporte, noindex = false): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(titulo)} · España Útil</title><meta name="description" content="Calendarios, resultados y clasificaciones de fútbol, baloncesto y motor. Fuentes y fechas de consulta visibles."><link rel="canonical" href="${esc(canonical)}">${noindex ? '<meta name="robots" content="noindex,follow">' : ''}<link rel="icon" href="/static/favicon.svg"><style nonce="${esc(nonce)}">${MASTHEAD_CSS}${CSS}</style></head><body>${mastheadHtml('deportes', { compact: true, hideMunicipioSearch: true })}<main id="contenido"><p class="kicker">Deportes · España Útil</p><h1>${esc(titulo)}</h1><nav class="sports-nav" aria-label="Deportes"><a href="/deportes/"${!deporte ? ' aria-current="page"' : ''}>Todos</a>${Object.entries(NOMBRES_DEPORTES).map(([id, n]) => `<a href="/deportes/${id}"${id === deporte ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>${contenido}</main><footer><a href="/">España Útil</a> · <a href="/privacidad">Privacidad</a> · <a href="/status">Estado de los datos</a></footer><script nonce="${esc(nonce)}">${SCRIPT}</script></body></html>`
}
function opciones(values: string[], actual: string, todos: string): string {
  return `<option value="">${todos}</option>` + values.map(v => `<option value="${esc(v)}"${v === actual ? ' selected' : ''}>${esc(v)}</option>`).join('')
}
function linkPagina(url: URL, clave: string, numero: number, anchor: string): string {
  const u = new URL(url); u.searchParams.set(clave, String(numero)); u.searchParams.delete('evento'); u.hash = anchor; return u.pathname + u.search + u.hash
}
export function paginacion(total: number, pagina: number, limite: number, url: URL, clave: string, anchor: string): string {
  const paginas = Math.max(1, Math.ceil(total / limite))
  return paginas <= 1 ? '' : `<nav class="pager" aria-label="Páginas de ${esc(anchor)}">${pagina > 1 ? `<a href="${esc(linkPagina(url, clave, pagina - 1, anchor))}">← Anterior</a>` : ''}<span>Página ${pagina} de ${paginas}</span>${pagina < paginas ? `<a href="${esc(linkPagina(url, clave, pagina + 1, anchor))}">Siguiente →</a>` : ''}</nav>`
}
function comprobacion(b: BloqueDeportivo, zona = 'madrid'): string {
  const aviso = b.estado === 'no_disponible' ? `<p class="note">${esc(b.aviso || 'La fuente no ofrece datos que podamos mostrar aquí de forma fiable.')}</p>`
    : bloqueAtrasado(b) ? `<p class="note warning">${esc(b.estado === 'conservado' ? b.aviso || 'Mostramos la última copia comprobada.' : 'Estos datos llevan más de 24 horas sin comprobarse. Consulta la fuente para confirmar cambios.')}</p>` : ''
  return `<p class="meta">${b.verificadoEn ? 'Comprobado: ' + esc(fechaConsultaDeporte(b.verificadoEn, zona)) : 'Sin datos comprobados en este apartado'}. ${enlace(b.fuenteUrl, 'Fuente')}</p>` +
    aviso + (b.estado === 'actualizado' && b.aviso ? `<p class="note">${esc(b.aviso)}</p>` : '')
}
function fechaVisible(e: EventoDeportivo, zona: string): string {
  const dia = e.inicio ? diaDeporte(e.inicio, zona) : e.fecha
  if (!dia) return 'Fecha por confirmar'
  const texto = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(dia + 'T12:00:00Z'))
  return texto + (e.finFecha && e.finFecha !== dia ? ' al ' + new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(e.finFecha + 'T12:00:00Z')) : '')
}
function tablaDeportes(t: TablaDeportiva | ResultadoSesionDeportiva, deporte: Deporte): string {
  return `<p class="table-hint">Desliza la tabla para ver todos los datos →</p><div class="table-wrap" tabindex="0" role="region" aria-label="${esc(t.nombre)}"><table><caption>${esc(t.nombre)}</caption><thead><tr><th scope="col">Pos.</th><th scope="col">${deporte === 'motor' ? 'Participante' : 'Equipo'}</th>${t.columnas.map(col => `<th scope="col">${esc(col.nombre)}</th>`).join('')}</tr></thead><tbody>${t.filas.map(f => `<tr><td>${f.posicion ?? '—'}</td><th scope="row">${esc(f.nombre)}${favoritoParticipante(f.nombre, deporte, f.nombreBusqueda)}</th>${t.columnas.map(col => `<td>${esc(f.valores[col.clave])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}
function resultadosEvento(e: EventoAgenda, zona: string, mostrar: boolean, abrir: boolean): string {
  if (mostrar && e.resultados?.length) return `<details class="watch race-results"${abrir ? ' open' : ''}><summary>Ver resultados de la sesión</summary>${e.resultados.map(t => `${t.conservado ? '<p class="note warning">No hemos podido actualizar este resultado. Mostramos la última copia comprobada.</p>' : ''}<p class="meta">Resultado comprobado: ${esc(fechaConsultaDeporte(t.verificadoEn, zona))} · ${enlace(t.fuenteUrl, 'Fuente del resultado')}</p>${tablaDeportes(t, e.deporte)}`).join('')}</details>`
  return e.resultadosDisponibles ? `<p><a href="/deportes/competicion/${esc(e.competicionId)}?evento=${esc(e.id)}&amp;horario=${esc(zona)}#evento-${esc(e.id)}">Ver resultados de la sesión →</a></p>` : ''
}
export function tarjetaEvento(e: EventoAgenda, zona: string, mostrarFecha = false, mostrarResultados = false, abrirResultado = false): string {
  const score = e.resultado && (e.estado === 'finalizado' || e.estado === 'en_juego') ? e.resultado : null
  return `<article class="card"${mostrarResultados ? ` id="evento-${esc(e.id)}"` : ''}><div class="event-top"><span class="event-time">${e.inicio ? esc(horaDeporte(e.inicio, zona)) : 'Hora por confirmar'}</span><span class="state ${esc(e.estado)}">${esc(etiquetaEstadoDeporte(e, e.verificadoEn, zona))}</span></div>${mostrarFecha ? `<p class="meta">${esc(fechaVisible(e, zona))}</p>` : ''}<p class="meta"><a href="/deportes/competicion/${esc(e.competicionId)}">${esc(e.competicion)}</a>${e.grupo ? ' · ' + esc(e.grupo) : ''}${e.jornada ? ' · ' + esc(e.jornada) : ''}</p>${e.local && e.visitante ? `<div class="teams"><span>${esc(e.local)}${favoritoParticipante(e.local, e.deporte)}</span><span class="score">${score ? score.local : '—'}</span><span>${esc(e.visitante)}${favoritoParticipante(e.visitante, e.deporte)}</span><span class="score">${score ? score.visitante : '—'}</span></div>` : `<h3 class="event-name">${esc(e.nombre)}</h3>`}${e.lugar ? `<p class="meta">${esc(e.lugar)}</p>` : ''}${e.detalle ? `<p>${esc(e.detalle)}</p>` : ''}${resultadosEvento(e, zona, mostrarResultados, abrirResultado)}<details class="watch"><summary>${e.estado === 'finalizado' ? 'Televisión y plataformas' : 'Dónde verlo'}</summary>${e.emisiones?.length ? `<ul>${e.emisiones.map(em => `<li>${enlace(em.url, em.nombre)} <span class="meta">· España · ${enlace(em.fuenteUrl, 'Confirmación')}</span></li>`).join('')}</ul>` : '<p>Sin retransmisión confirmada para España.</p>'}</details><div class="event-source meta">${e.conservado || bloqueAtrasado({ verificadoEn: e.verificadoEn }) ? '<strong>Datos pendientes de actualizar.</strong> ' : ''}Consulta: ${esc(fechaConsultaDeporte(e.verificadoEn, zona))} · ${enlace(e.fuenteUrl, 'Fuente')}</div></article>`
}
function tarjetaCompeticion(c: ResumenCompeticion): string {
  const ficha = '/deportes/competicion/' + c.id
  const estadoTabla = c.clasificacion.total ? 'Clasificación disponible' : /eliminatorias/i.test(c.clasificacion.aviso || '') ? 'Por eliminatorias' : 'Clasificación pendiente'
  return `<article class="card"><p class="kicker">${esc(NOMBRES_DEPORTES[c.deporte])} · ${esc(c.zona)}</p><h3><a href="${esc(ficha)}">${esc(c.nombre)}</a></h3><p class="meta">${esc(c.temporada)}${c.grupo ? ' · ' + esc(c.grupo) : ''} · ${esc(c.categoria)}</p><div class="coverage"><span>${c.agenda.estado !== 'no_disponible' ? 'Calendario publicado' : 'Calendario no disponible'}</span><span>${esc(estadoTabla)}</span></div><nav class="card-links" aria-label="Apartados de ${esc(c.nombre + (c.grupo ? ' · ' + c.grupo : ''))}"><a href="${esc(ficha)}?vista=calendario#calendario">Calendario</a><a href="${esc(ficha)}?vista=resultados#calendario">Resultados</a><a href="${esc(ficha)}?vista=clasificacion#clasificacion">Clasificación</a></nav>${c.agenda.estado === 'conservado' || c.clasificacion.estado === 'conservado' ? '<p class="meta">Hay datos pendientes de actualizar.</p>' : ''}${favorito('competicion:' + c.id, c.nombre + (c.grupo ? ' · ' + c.grupo : ''), ficha)}<p class="meta">${enlace(c.fuente.url, c.fuente.nombre)}</p></article>`
}

type Destacada = { id?: string; prefijo?: string; nombre?: string }
const PRINCIPALES: Record<Deporte, Destacada[]> = {
  futbol: [
    { id: 'laliga-easports' }, { id: 'laliga-hypermotion' }, { id: 'futbol-femenino', nombre: 'Liga F · Primera femenina' }, { id: 'rfef-copa-rey-general', nombre: 'Copa del Rey' },
    { id: 'primera-federacion-group-1', nombre: 'Primera Federación · Grupo 1' }, { id: 'primera-federacion-group-2', nombre: 'Primera Federación · Grupo 2' },
    { id: 'rfef-futsal-liga-prime-futsal-1', nombre: 'Fútbol sala · Primera masculina' }, { id: 'rfef-futsal-primera-femenina-1', nombre: 'Fútbol sala · Primera femenina' },
  ],
  baloncesto: [
    { id: 'acb-liga-endesa', nombre: 'Liga Endesa (ACB)' }, { id: 'nba' }, { id: 'euroliga' },
    { prefijo: 'feb-lf-endesa-', nombre: 'Liga Femenina Endesa' }, { prefijo: 'feb-primera-feb-', nombre: 'Primera FEB' },
    { id: 'eurocup' }, { id: 'wnba' },
  ],
  motor: [{ id: 'formula-1' }, { id: 'formula-2' }, { id: 'formula-3' }, { id: 'f1-academy' }, { id: 'formula-4-espana' }, { id: 'eurocup-3' }],
}
function principales(competiciones: ResumenCompeticion[], deporte?: Deporte): string {
  const deportes: Deporte[] = deporte ? [deporte] : ['futbol', 'baloncesto', 'motor']
  const grupos = deportes.flatMap(d => {
    const accesos = PRINCIPALES[d].flatMap(p => {
      const candidatas = competiciones.filter(c => c.deporte === d && (p.id ? c.id === p.id : c.id.startsWith(p.prefijo!)) &&
        (c.agenda.estado !== 'no_disponible' && c.agenda.verificadoEn || c.clasificacion.estado !== 'no_disponible' && c.clasificacion.verificadoEn))
      if (!candidatas.length) return []
      const nombre = p.nombre || candidatas[0].nombre
      const url = candidatas.length > 1 ? '/deportes/' + d + '?q=' + encodeURIComponent(nombre) + '#competiciones' : '/deportes/competicion/' + candidatas[0].id
      return [{ nombre, url }]
    }).slice(0, deporte ? PRINCIPALES[d].length : 3)
    if (!accesos.length) return []
    return [`<div class="featured-group">${deporte ? '' : `<h3>${esc(NOMBRES_DEPORTES[d])}</h3>`}<ul class="quick-links">${accesos.map(a => `<li><a href="${esc(a.url)}">${esc(a.nombre)}</a></li>`).join('')}</ul><p><a href="${deporte ? '#competiciones' : '/deportes/' + d + '#competiciones'}">Ver todas las competiciones${deporte ? '' : ' de ' + esc(NOMBRES_DEPORTES[d].toLowerCase())} →</a></p></div>`]
  })
  return grupos.length ? `<section class="featured" aria-labelledby="principales-titulo"><h2 id="principales-titulo">Competiciones principales</h2><div class="featured-grid">${grupos.join('')}</div></section>` : ''
}
export interface PortadaDeportesData { indice: IndiceDeportes | null; competiciones: ResumenCompeticion[]; eventos: EventoAgenda[]; agendaDisponible?: boolean; deporte?: Deporte; url: URL; zonaHoraria: string; dia: string; pagina: number; paginaAgenda: number; q: string; zona: string; categoria: string; genero?: string }
export function buildDeportesPage(d: PortadaDeportesData, nonce: string, canonical: string): string {
  const titulo = d.deporte ? NOMBRES_DEPORTES[d.deporte] : 'Deportes'
  if (!d.indice) return envoltorio(titulo, '<p class="note">Estamos preparando los datos de las competiciones. Vuelve a consultar esta página en unos minutos.</p>', nonce, canonical, d.deporte, true)
  const base = d.deporte ? '/deportes/' + d.deporte : '/deportes/'
  const todo = d.indice.competiciones.filter(c => !d.deporte || c.deporte === d.deporte)
  const zonas = [...new Set(todo.map(c => c.zona))].sort((a,b) => a.localeCompare(b,'es'))
  const categorias = [...new Set(todo.map(c => c.categoria))].sort((a,b) => a.localeCompare(b,'es'))
  const genero = `<label for="deportes-genero">Modalidad<select id="deportes-genero" name="genero"><option value="">Todas las modalidades</option>${[['masculino','Masculina'],['femenino','Femenina'],['mixto','Mixta']].filter(([id]) => todo.some(c => c.genero === id)).map(([id,nombre]) => `<option value="${id}"${id === d.genero ? ' selected' : ''}>${nombre}</option>`).join('')}</select></label>`
  const agenda = d.indice.dias.includes(d.dia) ? (d.agendaDisponible === false ? '<p class="note warning">No se ha podido cargar la agenda. Vuelve a intentarlo o consulta el calendario de cada competición.</p>' : d.eventos.length ? `<div class="grid">${d.eventos.slice((d.paginaAgenda - 1) * 24, d.paginaAgenda * 24).map(e => tarjetaEvento(e, d.zonaHoraria)).join('')}</div>${paginacion(d.eventos.length, d.paginaAgenda, 24, d.url, 'a', 'agenda')}` : '<p class="empty">No tenemos eventos con fecha confirmada para este día y estos filtros. Puedes consultar el calendario de cada competición.</p>') : '<p class="note warning">No tenemos una agenda comprobada para esta fecha. Consulta el calendario de cada competición y su fuente.</p>'
  const incidencias = d.indice.incidencias.filter(i => !d.deporte || i.deporte === d.deporte)
  const limiteAvisos = 40
  const solicitadaAvisos = d.url.searchParams.get('avisos')
  const paginaAvisos = Math.min(Math.max(1, Math.trunc(Number(solicitadaAvisos)) || 1), Math.max(1, Math.ceil(incidencias.length / limiteAvisos)))
  const avisosDePagina = incidencias.slice((paginaAvisos - 1) * limiteAvisos, paginaAvisos * limiteAvisos)
  const hoy = diaDeporte(Date.now(), d.zonaHoraria)
  const diasRapidos = [-1,0,1].map(n => {
    const fecha = new Date(hoy + 'T12:00:00Z'); fecha.setUTCDate(fecha.getUTCDate() + n)
    const dia = fecha.toISOString().slice(0,10), u = new URL(d.url); u.searchParams.set('fecha', dia); u.searchParams.delete('a'); u.hash = 'agenda'
    return `<a href="${esc(u.pathname + u.search + u.hash)}"${dia === d.dia ? ' aria-current="date"' : ''}>${n === -1 ? 'Ayer' : n === 0 ? 'Hoy' : 'Mañana'}</a>`
  }).join('')
  const filtrando = Boolean(d.q || d.zona || d.categoria || d.genero || d.url.searchParams.has('fecha') || d.pagina > 1 || d.paginaAgenda > 1)
  const destacados = filtrando ? '' : principales(todo, d.deporte)
  const buscador = `<section class="filters-panel" id="buscar" aria-labelledby="buscar-titulo"><h2 id="buscar-titulo">Buscar una competición o equipo</h2><form class="filters" method="get" action="${base}" role="search"><label class="search" for="deportes-q">Equipo, piloto o competición<input id="deportes-q" name="q" type="search" maxlength="80" value="${esc(d.q)}" placeholder="Busca tu equipo o competición"></label><label for="deportes-zona">Territorio<select id="deportes-zona" name="zona">${opciones(zonas, d.zona, 'Todos los territorios')}</select></label><label for="deportes-categoria">Categoría<select id="deportes-categoria" name="categoria">${opciones(categorias, d.categoria, 'Todas las categorías')}</select></label>${genero}<label for="deportes-fecha">Día de la agenda<input id="deportes-fecha" type="date" name="fecha" value="${esc(d.dia)}" min="${esc(d.indice.dias[0])}" max="${esc(d.indice.dias.at(-1))}"></label><label for="deportes-horario">Hora local<select id="deportes-horario" name="horario"><option value="madrid"${d.zonaHoraria === 'madrid' ? ' selected' : ''}>Península y Baleares</option><option value="canarias"${d.zonaHoraria === 'canarias' ? ' selected' : ''}>Canarias</option></select></label><button>Aplicar filtros</button><a href="${base}">Quitar filtros</a></form></section>`
  const catalogo = `<section class="section" id="competiciones"><div class="section-head"><h2>Competiciones</h2><span class="meta">${d.competiciones.length.toLocaleString('es-ES')} competiciones y grupos</span></div>${d.competiciones.length ? `<div class="grid">${d.competiciones.slice((d.pagina - 1) * 24, d.pagina * 24).map(tarjetaCompeticion).join('')}</div>${paginacion(d.competiciones.length, d.pagina, 24, d.url, 'p', 'competiciones')}` : '<p class="empty">No encontramos una competición con esos filtros. Prueba a quitar la categoría o escribir solo parte del nombre.</p>'}</section>`
  const agendaDiaria = `<section class="section" id="agenda"><div class="section-head"><h2>Agenda del ${esc(fechaVisible({ fecha: d.dia } as EventoDeportivo, d.zonaHoraria))}</h2><span class="meta">${d.agendaDisponible === false ? 'Agenda no disponible' : d.eventos.length + ' eventos'} · Hora de ${d.zonaHoraria === 'canarias' ? 'Canarias' : 'la Península y Baleares'}</span></div><nav class="subnav" aria-label="Día de la agenda">${diasRapidos}</nav>${agenda}</section>`
  const cobertura = `<section class="section" id="cobertura"><h2>Qué estamos cubriendo</h2><p>Mostramos las competiciones y grupos que hemos podido comprobar. La cobertura de categorías regionales, provinciales y de base depende de lo que publique cada federación. Un apartado vacío no significa que no exista esa competición.</p><p class="meta">Buscamos novedades automáticamente todos los días. Cada calendario y clasificación muestra cuándo se pudo comprobar. Si una fuente falla, conservamos la última copia y lo indicamos. Los eventos sin hora oficial aparecen con «Hora por confirmar».</p>${incidencias.length ? `<details${solicitadaAvisos !== null ? ' open' : ''}><summary>Fuentes pendientes o con limitaciones (${incidencias.length})</summary><ul class="issues">${avisosDePagina.map(i => `<li><strong>${esc(i.nombre)}</strong>: ${esc(i.motivo)} ${enlace(i.fuenteUrl, 'Consultar fuente')}</li>`).join('')}</ul>${paginacion(incidencias.length, paginaAvisos, limiteAvisos, d.url, 'avisos', 'cobertura')}</details>` : ''}</section>`
  return envoltorio(titulo, `<p class="intro">Horarios, resultados y clasificaciones, con enlace a su fuente. Actualización periódica: no es un marcador en directo.</p><nav class="subnav jump-links" aria-label="Ir a un apartado"><a href="#buscar">Buscar</a><a href="#competiciones">Competiciones</a><a href="#agenda">Agenda del día</a></nav>${destacados}${favoritos()}${buscador}${catalogo}${agendaDiaria}${cobertura}`, nonce, canonical, d.deporte, d.url.search.length > 0)
}
export function buildCompeticionDeportesPage(c: CompeticionDeportiva, nonce: string, canonical: string, url: URL, zona: string): string {
  const solicitada = url.searchParams.get('vista')
  const elegido = solicitada === 'clasificacion' ? undefined : c.agenda.eventos.find(e => e.id === url.searchParams.get('evento'))
  const tieneResultado = (e: EventoDeportivo) => e.estado === 'finalizado' || Boolean(e.resultados?.length)
  const vista = elegido ? (tieneResultado(elegido) ? 'resultados' : 'calendario') : solicitada === 'clasificacion' ? 'clasificacion' : solicitada === 'resultados' ? 'resultados' : 'calendario'
  const todos = vista === 'clasificacion' ? [] : c.agenda.eventos.filter(e => vista === 'resultados' ? tieneResultado(e) : !tieneResultado(e))
    .sort((a,b) => vista === 'resultados' ? (b.inicio || b.fecha || '').localeCompare(a.inicio || a.fecha || '') : (a.inicio || a.fecha || '9999').localeCompare(b.inicio || b.fecha || '9999'))
  const pagina = elegido ? Math.floor(todos.findIndex(e => e.id === elegido.id) / 24) + 1 : Math.min(Math.max(1, Math.trunc(Number(url.searchParams.get('p'))) || 1), Math.max(1, Math.ceil(todos.length / 24)))
  const urlPaginacion = new URL(url); urlPaginacion.searchParams.set('vista', vista)
  const cambio = (v: string) => '/deportes/competicion/' + c.id + '?vista=' + v + '&horario=' + zona + (v === 'clasificacion' ? '#clasificacion' : '#calendario')
  const entradas = c.clasificacion.tablas.map((t, i) => ({ t, ancla: 'tabla-clasificacion-' + (i + 1) + '-' + t.id }))
  const indiceTablas = entradas.length > 1 ? `<nav class="table-index" aria-label="Grupos y tablas de clasificación"><p>Ir a una clasificación</p><ul>${entradas.map(({ t, ancla }) => `<li><a href="#${esc(ancla)}">${esc(t.nombre)}</a></li>`).join('')}</ul></nav>` : ''
  const tablas = entradas.map(({ t, ancla }) => `<div class="classification-table" id="${esc(ancla)}">${t.conservado ? '<p class="note warning">Esta clasificación está pendiente de actualizar. Conserva su fecha original.</p>' : ''}${t.verificadoEn ? `<p class="meta">${esc(t.nombre)} · Comprobado: ${esc(fechaConsultaDeporte(t.verificadoEn, zona))} · ${enlace(t.fuenteUrl, 'Fuente')}</p>` : ''}${tablaDeportes(t, c.deporte)}</div>`).join('')
  const clasificacion = `<section class="section" id="clasificacion"><h2>Clasificación</h2>${tablas ? comprobacion(c.clasificacion, zona) + indiceTablas + tablas : `<p class="meta">Última consulta: ${esc(fechaConsultaDeporte(c.clasificacion.consultado, zona))}.</p><p class="empty">${esc(c.clasificacion.aviso || 'Todavía no tenemos una clasificación comprobada para esta competición.')} ${enlace(c.clasificacion.fuenteUrl, 'Consultar la fuente oficial')}</p>`}</section>`
  const calendario = vista === 'clasificacion' ? '' : `<section class="section" id="calendario"><h2>${vista === 'resultados' ? 'Resultados' : 'Calendario'}</h2>${comprobacion(c.agenda, zona)}<form class="filters" method="get"><input type="hidden" name="vista" value="${vista}">${elegido ? `<input type="hidden" name="evento" value="${esc(elegido.id)}">` : ''}<label for="ficha-horario">Hora local<select id="ficha-horario" name="horario"><option value="madrid"${zona === 'madrid' ? ' selected' : ''}>Península y Baleares</option><option value="canarias"${zona === 'canarias' ? ' selected' : ''}>Canarias</option></select></label><button>Cambiar horario</button></form>${todos.length ? `<div class="grid">${todos.slice((pagina - 1) * 24, pagina * 24).map(e => tarjetaEvento({ ...e, competicionId: c.id, competicion: c.nombre, deporte: c.deporte, temporada: c.temporada, grupo: c.grupo, verificadoEn: c.agenda.verificadoEn, conservado: c.agenda.estado === 'conservado', fuenteUrl: e.fuenteUrl || c.agenda.fuenteUrl }, zona, true, true, elegido?.id === e.id)).join('')}</div>${paginacion(todos.length, pagina, 24, urlPaginacion, 'p', 'calendario')}` : `<p class="empty">${vista === 'resultados' ? 'No tenemos resultados comprobados para esta competición.' : 'No tenemos más eventos programados con datos comprobados.'} ${enlace(c.agenda.fuenteUrl, 'Consultar fuente')}</p>`}</section>`
  return envoltorio(c.nombre, `<p class="breadcrumb"><a href="/deportes/${c.deporte}">← ${NOMBRES_DEPORTES[c.deporte]}</a></p><p class="intro">${esc(c.temporada)} · ${esc(c.zona)} · ${esc(c.categoria)}${c.grupo ? ' · ' + esc(c.grupo) : ''}</p>${favorito('competicion:' + c.id, c.nombre + (c.grupo ? ' · ' + c.grupo : ''), '/deportes/competicion/' + c.id)}${favoritos()}<p class="meta">Actualización periódica. No es un marcador en directo. ${enlace(c.fuente.url, c.fuente.nombre)}</p><nav class="subnav" aria-label="Apartados de la competición">${[['calendario', 'Calendario'], ['resultados', 'Resultados'], ['clasificacion', 'Clasificación']].map(([v, nombre]) => `<a href="${esc(cambio(v))}"${vista === v ? ' aria-current="page"' : ''}>${nombre}</a>`).join('')}</nav>${vista === 'clasificacion' ? clasificacion : calendario + clasificacion}`, nonce, canonical, c.deporte, url.search.length > 0)
}
