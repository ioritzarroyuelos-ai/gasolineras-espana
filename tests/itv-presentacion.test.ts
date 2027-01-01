import { describe, it, expect, vi, afterEach } from 'vitest'
import { parse } from 'node-html-parser'
import directorio from '../public/data/itv.json?raw'
import muestra from './fixtures/itv-sedes-diciembre.json?raw'
import { parseItv, provinciasConItv, estacionesDeProvincia, municipiosConItv,
  telefonosItv, mapsHref, enlaceOficialItv, type EstacionITV, type ItvFile } from '../src/lib/itv'
import { buildItvIndexPage, buildItvProvinciaPage, tarjetaItv, avisoDirectorio,
  buildItvMunicipioPage, buildItvPreciosPage, bloquePrecioProvincia, itvHeaders } from '../src/html/itv'
import { TARIFAS, desglosa } from '../src/lib/itv-tarifas'
import type { EstadoTarifasItv } from '../src/lib/itv-tarifas-estado'

function estadoTarifas(): EstadoTarifasItv {
  const checkedAt = new Date().toISOString()
  const ids = [...TARIFAS.filter(t => t.estado === 'verificada').map(t => t.slug), 'tasa-dgt']
  return { v:1, estado:'verificada', checkedAt,
    fuentes:ids.map(id=>({id,url:'https://example.com/',checkedAt,estado:'verificada'})),
    tarifas:ids.filter(id=>id!=='tasa-dgt').map(slug=>({slug,estado:'verificada',fuentes:[slug,'tasa-dgt']})),
  }
}

const estacion: EstacionITV = {
  id: 'test', prov: '50', mun: 'UTEBO', dir: 'C/ de la prueba, 1', cp: '50180',
  tel: '976 78 54 74 // 976 78 56 67', op: 'Operador', lat: 41.7, lng: -0.98,
  lineas: 2, horario: '', fuente: 'dgt',
}
afterEach(() => vi.useRealTimers())

describe('fichas ITV con datos fiables', () => {
  const todas = parseItv(JSON.parse(directorio))
  // Copia fija: estos errores ya se corrigieron y las fuentes pueden cambiar.
  const fijas = parseItv({estaciones:JSON.parse(muestra).directorio} as ItvFile)
  const ficha = (codigo: string) => {
    const e = fijas.find(e => e.codigo === codigo)!
    return parse(tarjetaItv(e,e.mun))
  }

  it('sólo atribuye la ubicación a una fuente si el mapa puede usar el punto', () => {
    // Los datos se renuevan a diario: el reloj va con ellos, no con una fecha fija.
    vi.useFakeTimers().setSystemTime(new Date(JSON.parse(directorio).generatedAt))
    for (const e of todas.filter(e => mapsHref(e).includes('/search/'))) {
      const html = tarjetaItv(e,e.mun)
      expect(html,e.id).not.toContain('Teléfono y ubicación')
      expect(html,e.id).not.toContain('Ubicación de la copia')
      if (e.contactoVerificadoEn && telefonosItv(e.tel).length) expect(html,e.id).toContain('Teléfono de la copia')
    }
    vi.setSystemTime(new Date('2026-12-29T10:00:00Z'))
    const separadas = tarjetaItv({...estacion,contactoVerificadoEn:'2026-12-28',ubicacionVerificadoEn:'2026-08-01'},'Utebo')
    expect(separadas).toContain('Teléfono de la copia del 28 de diciembre')
    expect(separadas).toContain('Ubicación de la copia del 1 de agosto')
    expect(tarjetaItv({...estacion,tel:'',contactoVerificadoEn:'2026-08-01'},'Utebo')).not.toContain('Teléfono de la copia')
  })

  it('los botones de llamada y mapa corresponden al domicilio corregido', () => {
    for (const [codigo,numero,calle] of [
      ['0615','924525905','Jerónimo de Valencia, 32'], ['1013','927212904','Labradores, 108, nave 21'],
      ['2857','918898985','Louis Pasteur'], ['3049','699477323','Artero Guirao'], ['0101','945292772','LERMANDABIDE, 13'],
    ]) {
      const tarjeta = ficha(codigo)
      expect(tarjeta.querySelector('a[href="tel:'+numero+'"]')).not.toBeNull()
      const mapa = tarjeta.querySelector('a[href^="https://www.google.com/maps/"]')!.getAttribute('href')!
      expect(decodeURIComponent(mapa)).toContain(calle)
    }
    expect(ficha('2858').querySelector('a[href="tel:915083361"]')).not.toBeNull()
    expect(ficha('2858').querySelector('a[href="tel:916527177"]')).toBeNull()
    expect(ficha('4704').querySelector('a[href*="maps/search"]')?.getAttribute('href')).toContain('47800')
  })

  it('respeta las excepciones incluso al mostrar horarios de una copia anterior', () => {
    const vara = ficha('4610').text
    expect(vara).toContain('09:00 - 14:00')
    expect(vara).toContain('8:00-21:00')
    expect(vara).toContain('Sábados de verano: confirma el horario con la estación')
    expect(ficha('4804').text).toContain('13:30 Agosto')
    const trapaga = ficha('4802').text
    expect(trapaga.match(/20:30/g)).toHaveLength(1)
    expect(trapaga).toContain('Sábados cerrado')
    expect(trapaga).toContain('10:00 a 13:00')
  })

  it('distingue provincias y ciudades autónomas y usa el singular donde corresponde', () => {
    const provincias = provinciasConItv(todas)
    expect(buildItvIndexPage('n',provincias,todas.length,'https://example.com/itv/')).toContain('50 provincias, Ceuta y Melilla')
    for (const [id,recuento] of [['01','1 estación'],['51','1 estación'],['52','2 estaciones']]) {
      const p = provincias.find(p => p.id === id)!
      const estaciones = estacionesDeProvincia(todas,id)
      const html = buildItvProvinciaPage('n',{ provinciaSlug:p.slug, provinciaName:p.name, estaciones,
        municipios:municipiosConItv(estaciones), tarifa:null, canonical:'https://example.com/itv/'+p.slug })
      expect(html).toContain(recuento + ' en 1 municipio</p>')
    }
  })

  it('separa los teléfonos de Utebo y conserva sólo números completos', () => {
    expect(telefonosItv(estacion.tel).map(x => x.href)).toEqual(['tel:976785474', 'tel:976785667'])
    expect(telefonosItv('924 00 98 00/ 01/ 02').map(x => x.href)).toEqual(['tel:924009800'])
    expect(telefonosItv('+34 945 29 27 72;0034 945292772')).toHaveLength(1)
    expect(telefonosItv('976785474976785667')).toEqual([])
    const root = parse(tarjetaItv(estacion, 'Utebo'))
    expect(root.querySelectorAll('a[href^="tel:"]')).toHaveLength(2)
    expect(root.textContent).toContain('confírmalo con la estación')
    expect(root.textContent).not.toContain('Abierta')
  })
  it('distingue el respaldo de ITVASA del acceso directo y mantiene el teléfono', () => {
    const url = 'https://www.itvasa.es/citas/'
    const instante = '2026-11-07T10:00:00Z'
    const asturias = { ...estacion, prov: '33', citaUrl: url, citaVerificadoEn: instante }
    const estado = { url, ultimoExito: instante }
    const respaldo = parse(tarjetaItv(asturias, 'Avilés', undefined, { ...estado, via: 'respaldo' }))
    expect(respaldo.textContent).toContain('Formulario consultado por una vía de respaldo')
    expect(respaldo.textContent).toContain('No está confirmado el acceso directo')
    expect(respaldo.textContent).not.toContain('Enlace comprobado')
    expect(respaldo.querySelectorAll('a[href^="tel:"]')).toHaveLength(2)
    expect(parse(tarjetaItv(asturias, 'Avilés', undefined, { ...estado, via: 'directa' })).textContent).toContain('Enlace comprobado')
    expect(parse(tarjetaItv(asturias, 'Avilés', undefined, { ...estado, ultimoExito: '2026-11-06T10:00:00Z', via: 'directa' })).textContent).toContain('No está confirmado el acceso directo')
  })
  it('las coordenadas imposibles no generan un destino equivocado', () => {
    for (const coords of [{ lat: NaN, lng: -1 }, { lat: 40, lng: Infinity }, { lat: 0, lng: 0 }, { lat: 55, lng: 1 }]) {
      expect(mapsHref({ ...estacion, ...coords })).toContain('/maps/search/')
    }
  })
  it('solo enlaza citas y fuentes https y escapa los datos externos', () => {
    expect(enlaceOficialItv('javascript:alert(1)')).toBe('')
    expect(enlaceOficialItv('https://user:pass@example.com')).toBe('')
    const html = tarjetaItv({ ...estacion, nombre: '<img onerror=alert(1)>', citaUrl: 'javascript:alert(1)', fuenteUrl: 'data:text/html,test', verificadoEn: '2026-08-01' }, 'Utebo')
    expect(html).not.toContain('href="javascript:')
    expect(html).not.toContain('<img')
    const cita = parse(tarjetaItv({ ...estacion, citaUrl: 'https://example.com/reserva' }, 'Utebo')).querySelector('a[href="https://example.com/reserva"]')
    expect(cita?.textContent).toBe('Pedir cita')
  })
  it('muestra la antigüedad de los contactos aunque el registro se consulte hoy', () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-11-07T12:00:00Z'))
    const html = tarjetaItv({ ...estacion, publicadoEn: '2026-07', verificadoEn: '2026-11-07', contactoVerificadoEn: '2026-08-01' }, 'Utebo')
    expect(html).toContain('Documento de julio de 2026')
    expect(html).toContain('Consultado el 7 de noviembre')
    expect(html).toContain('Teléfono y ubicación de la copia del 1 de agosto')
  })
  it('un fallo de fuente conserva la fecha y no lo presenta como actualización completa', () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-11-07T12:00:00Z'))
    const html = avisoDirectorio('2026-11-07', Date.now(), [
      { id: 'dgt', nombre: 'DGT', url: 'https://www.dgt.es/', estado: 'conservada', consultado: '2026-11-07', ultimoExito: '2026-08-01' },
      { id: 'gva', nombre: 'Generalitat', url: 'https://gva.es/', estado: 'actualizada', consultado: '2026-11-07', publicado: '2026-10-31' },
    ])
    expect(html).toContain('Parte del directorio sigue pendiente')
    expect(parse(html).textContent).toContain('copia anterior del 1 de agosto')
    expect(parse(html).textContent).toContain('Documento de 31 de octubre')
  })
  it('separa la localidad buscada de las estaciones cercanas', () => {
    const html = buildItvMunicipioPage('n', {
      provinciaSlug: 'bizkaia', provinciaName: 'Bizkaia', municipioName: 'Durango', estaciones: [], otrosMunicipios: [],
      canonical: 'https://example.com/itv/bizkaia/durango',
      cercanas: [{ estacion: { ...estacion, mun: 'ABADIÑO' }, distanciaKm: 4.2 }],
      origenCercanas: { nombre: 'Durango', lat: 43.17, lng: -2.63 },
    })
    expect(html).toContain('ITV cerca de Durango')
    expect(html).toContain('ITV de Abadiño')
    expect(html).toContain('4,2 km en línea recta')
    expect(html).not.toContain('application/ld+json">{"@context":"https://schema.org","@type":"ItemList"')
  })
  it('un directorio caído no se convierte en ausencia de estaciones', () => {
    const html = buildItvMunicipioPage('n', {
      directorioDisponible: false, provinciaSlug: 'madrid', provinciaName: 'Madrid', municipioName: 'Madrid',
      estaciones: [], otrosMunicipios: [], canonical: 'https://example.com/itv/madrid/madrid',
    })
    expect(html).toContain('Ahora no podemos cargar')
    expect(html).not.toContain('No tenemos una estación')
  })
})

describe('comparación de precios', () => {
  it('sin confirmación diaria permite consultar fuentes sin presentar importes', () => {
    for (const combustible of ['gasolina','diesel'] as const) {
      const root = parse(buildItvPreciosPage('n','https://example.com/itv/precios',combustible,null))
      expect(root.querySelectorAll('.precio-linea b, .precio-desg')).toHaveLength(0)
      expect(root.querySelectorAll('.precio-linea .pendiente')).toHaveLength(TARIFAS.length)
      expect(root.querySelector('.precio-fuente a')).not.toBeNull()
    }
  })

  it('ofrece Barbastro sólo como consulta sin trasladar sus precios a Aragón', () => {
    vi.useFakeTimers().setSystemTime(new Date('2027-01-20T12:00:00Z'))
    const estado=estadoTarifas(),aragon=TARIFAS.find(t=>t.slug==='aragon')!
    estado.tarifas.find(t=>t.slug==='aragon')!.estado='pendiente'
    estado.fuentes.find(f=>f.id==='aragon')!.estado='no_disponible'
    for (const combustible of ['gasolina','diesel'] as const) {
      const root=parse(buildItvPreciosPage('n','https://example.com/itv/precios',combustible,estado))
      const card=root.querySelectorAll('.precio-box').find(c=>c.querySelector('h3')?.text==='Aragón')!
      expect(card.text).toContain('Pendiente de confirmar')
      expect(card.querySelector('.precio-linea b')).toBeNull()
      expect(card.querySelector('a[href="'+aragon.consultaAlternativa!.url+'"]')?.text).toBe('Consultar precios de ITV Barbastro')
      expect(card.text).toContain('Sólo para la estación de Barbastro (Huesca)')
      expect(card.querySelector('details a')?.getAttribute('href')).toBe(aragon.fuenteUrl)
      const cifras=root.querySelectorAll('.precio-linea b').map(el=>Number(el.text.replace(' €','').replace(',','.')))
      expect(cifras).toEqual([...cifras].sort((a,b)=>a-b))
      expect(cifras).not.toContain(51.78);expect(cifras).not.toContain(63.53)
    }
    for (const provincia of ['Huesca','Teruel','Zaragoza']) {
      const html=bloquePrecioProvincia(aragon,provincia,estado)
      expect(html).toContain('No confirma las tarifas de otras estaciones de Aragón')
      expect(html).not.toContain('51,78');expect(html).not.toContain('63,53')
    }
    expect(buildItvPreciosPage('n','https://example.com/itv/precios','gasolina',estadoTarifas())).not.toContain('Consultar precios de ITV Barbastro')
  })
  it('la caché no conserva un precio al cambiar el día, también con horario de verano', () => {
    for (const ahora of ['2026-12-31T22:59:30Z', '2026-07-01T21:59:30Z']) {
      expect(itvHeaders('n', Date.parse(ahora))['Cache-Control']).toBe('public, max-age=30, s-maxage=30')
    }
  })
  it.each(['gasolina', 'diesel'] as const)('ordena por %s y deja pendientes sin inventar importes', combustible => {
    vi.useFakeTimers().setSystemTime(new Date('2027-01-07T12:00:00Z'))
    const root = parse(buildItvPreciosPage('nonce', 'https://example.com/itv/precios', combustible, estadoTarifas()))
    expect(root.querySelector('option[selected]')?.getAttribute('value')).toBe(combustible)
    const cifras = root.querySelectorAll('.precios .precio-linea b').map(el => Number(el.textContent.replace(' €', '').replace(',', '.')))
    expect(cifras.length).toBeGreaterThan(0)
    expect(cifras).toEqual([...cifras].sort((a, b) => a - b))
    expect(root.querySelectorAll('table')).toHaveLength(0)
    for (const t of TARIFAS.filter(t => t.estado === 'verificada' && t[combustible] != null)) {
      expect(cifras).toContain(desglosa(t, t[combustible]!).total)
    }
  })
  it('deja de anunciar tarifas caducadas aunque aún estén en el fichero', () => {
    vi.useFakeTimers().setSystemTime(new Date('2031-01-01T12:00:00Z'))
    const root = parse(buildItvPreciosPage('nonce', 'https://example.com/itv/precios'))
    for (const t of TARIFAS.filter(t => t.vigenteHasta && t.vigenteHasta < '2031-01-01')) {
      const card = root.querySelectorAll('.precio-box').find(el => el.querySelector('h3')?.textContent === t.nombre)
      expect(card?.querySelector('.precio-linea b')).toBeNull()
      expect(card?.textContent).toContain('El precio necesita una nueva revisión')
      expect(card?.textContent).not.toContain(t.condiciones || 'importe antiguo')
    }
  })
})

