// Se carga con --import: el Ministerio no responde y el puente da un día con
// las provincias y los carburantes que se le pidan por el entorno.
const PRECIOS = ['Precio Gasoleo A','Precio Gasolina 95 E5','Precio Gasolina 98 E5','Precio Gasoleo Premium']
const provincias = Number(process.env.SIMULA_PROVINCIAS), carburantes = Number(process.env.SIMULA_CARBURANTES)
globalThis.fetch = async url => {
  const dia = /\/fuel-history\/(\d{4})-(\d{2})-(\d{2})$/.exec(String(url))
  if (!dia) return new Response('', {status:503})
  const precios = Object.fromEntries(PRECIOS.slice(0,carburantes).map(k => [k,'1,459']))
  return Response.json({
    Fecha: `${dia[3]}/${dia[2]}/${dia[1]} 0:00:00`,
    ListaEESSPrecio: Array.from({length:21000}, (_,i) => ({IDEESS:String(i+1), IDProvincia:String(i===0 && process.env.SIMULA_CODIGO || i%provincias+1).padStart(2,'0'), ...precios})),
  })
}
