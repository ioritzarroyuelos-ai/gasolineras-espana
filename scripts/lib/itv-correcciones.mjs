// Se aplica también al leer una copia anterior a la revisión. No depende de
// las descargas ni cambia sus fechas de éxito.
const FECHA = '2026-12-28' // Revisión del directorio, independiente de cada descarga.
const DGT = 'https://www.dgt.es/conoce-la-dgt/con-quien-trabajamos/itv/'
const JUNTA = 'https://www.juntaex.es/documents/77055/1011196/01%2BEstaciones%2BITV%2B-%2BRev05.pdf/09379563-fc2f-ccfb-b079-e3db0058075c#page=1'
const MADRID = 'https://www.comunidad.madrid/industria/inspeccion-tecnica-vehiculos-itv?language=es'
const SGS = 'https://www.serviciositv.es/telefonos-itv'
const DEKRA = 'https://www.dekra.es/es/nuestras-ubicaciones/'
const MURCIA = 'https://mui.carm.es/documents/4106806/24559243/Listado%2BITVs%2B20261103'
const LA_HITA = 'https://itvlahita.com/'
const BASER = 'https://itvbaser.es/contacto/'
const CANARIAS = 'https://www.gobiernodecanarias.org/industria/temas/itv/Estaciones_ITV/index.html'
const ITEVELESA = 'https://www.itevelesa.com/es/nuestras-estaciones/'
const NOROESTE = 'https://itvnoroeste.com/'

// La clave es provincia/código. Se exige además la sede del registro antes de
// aplicar los campos contrastados. Un código puede reutilizarse tras un traslado.
const SEDES = {
  '01/0101': { mun:'VITORIA', cp:'01015', dir:'P.I. JUNDIZ - C/ LERMANDABIDE, 13', op:'ITA ASUA, S.L. (0101)',
    dato:{mun:'VITORIA-GASTEIZ', tel:'945292772'}, url:'https://itasua.com/es/situacion-itv-jundiz-vitoria-gasteiz/' },
  '05/0503': { mun:'ARENAS S P', cp:'05400', dir:'Ctra. Cuevas del Aguila, Km. 0,50', op:'GRUPO ITEVELESA, S.L.',
    dato:{mun:'ARENAS DE SAN PEDRO'}, url:DGT },
  '06/0602': { mun:'BADAJOZ', cp:'06006', dir:'P.I. EL NEVERO, Avda. Miguel de Fabra, s/n', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{tel:'924013706/924013707'}, url:JUNTA, anterior:'924 01 37 07' },
  '06/0603': { mun:'MÉRIDA', cp:'06800', dir:'Centro Transportes Ctra. Mérida-Montijo Km 0,5', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{dir:'Centro Regional de Transportes, carretera Mérida-Montijo (EX-209), km 60', tel:'924009800/924009801/924009802'}, url:JUNTA, anterior:'924 00 98 00/ 01/ 02' },
  '06/0605': { mun:'ZAFRA', cp:'06300', dir:'P.I. LOS CAÑOS. C/ Río Bodión, 12', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{tel:'924029976/924487630/924487632'}, url:JUNTA, anterior:'924 02 99 76 / 77' },
  '06/0606': { mun:'VILLANUEVA DE LA SERENA', cp:'06700', dir:'P.I. LA BARCA', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{tel:'924021937/924487560/924487561'}, url:JUNTA, anterior:'924 02 19 38 / 37' },
  '06/0608': { mun:'OLIVENZA', cp:'06100', dir:'CTRA EXT107 BADAJOZ-VVA FRESNO', op:'ITV VEGA BAJA, S.A.',
    dato:{dir:'Carretera de Villanueva del Fresno, s/n', tel:'924492972'}, url:JUNTA },
  '06/0610': { mun:'DON BENITO', cp:'06400', dir:'PI C/ ARQUITECTOS, 1', op:'ITV VEGA BAJA, S.A.',
    dato:{dir:'Polígono industrial Ampliación San Isidro, C/ Arquitectos, 1', tel:'924808235'}, url:JUNTA },
  '06/0612': { mun:'JEREZ DE LOS CABALLEROS', cp:'00612', dir:'PI EL PABELLON P 3,1', op:'ITV VEGA BAJA, S.A.',
    dato:{dir:'Polígono industrial El Pabellón, parcela 3.1', cp:'06380', tel:'924751868'}, url:JUNTA },
  '06/0614': { mun:'MONTIJO', cp:'06480', dir:'CARRETERA TORREMAYOR, 1', op:'ITV VEGA BAJA, S.A.',
    dato:{dir:'Carretera Torre Mayor, 1, esquina de Labradores con Albardoneros', tel:'824906659'}, url:JUNTA },
  '06/0615': { mun:'BADAJOZ', cp:'', dir:'ESTACIÓN ITV EN CONSTRUCCIÓN', op:'DEKRA ITV ESPAÑA S.L.U.',
    dato:{dir:'Polígono industrial El Nevero, C/ Jerónimo de Valencia, 32', cp:'06006', tel:'924525905'}, url:JUNTA },
  '07/0703': { mun:'STA. GERTRUDIS', cp:'07814', dir:'Ctra. Sant Miquel Km 2,7', op:'Consell d\'Eivissa',
    dato:{mun:'SANTA EULÀRIA DES RIU'}, url:'https://santaeulariadesriu.com/es/parroquias' },
  '07/0707': { mun:'CIUTADELLA', cp:'07760', dir:'Ctra. General Me-1, Km 42,5', op:'TÜV Rheinland Certio, SL',
    dato:{mun:'CIUTADELLA DE MENORCA'}, url:DGT },
  '08/0820': { mun:'STA PERPETUA MOGODA', cp:'08130', dir:'P.I. LES MINETES C/5 S/N', op:'TÜV RHEINLAND CERTIO, S.L.',
    dato:{mun:'SANTA PERPÈTUA DE MOGODA'}, url:DGT },
  '08/0825': { mun:'S. FRUITÓS DEL BAGES', cp:'08272', dir:'C/ Malloles s/n', op:'GRUPO ITEVELESA, S.L.',
    dato:{mun:'SANT FRUITÓS DE BAGES'}, url:DGT },
  '09/0905': { mun:'VILLASANTE DE MONTIJA', cp:'09569', dir:'El Crucero de Montija, Ctra. Nacional 629 Km 38,5', op:'ATISAE-CAL',
    dato:{mun:'MERINDAD DE MONTIJA'}, url:DGT },
  '09/0907': { mun:'SALAS DE LOS I.', cp:'09600', dir:'Polígono Industrial “San Isidro”, Fase II, C/B, Parcela B-31', op:'GRUPO ITEVELESA, S.L.',
    dato:{mun:'SALAS DE LOS INFANTES'}, url:DGT },
  '10/1001': { mun:'CÁCERES', cp:'10195', dir:'Centro de Transportes. CTRA NAL 630, KM 558', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{tel:'927006792/927006793/927233525'}, url:JUNTA, anterior:'927 00 67 92' },
  '10/1004': { mun:'PLASENCIA', cp:'10600', dir:'P.I. DE PLASENCIA. C/ GOICOCHEA', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{dir:'Polígono industrial, C/ Goicoechea, 1', tel:'927017882/927274500/927274502'}, url:JUNTA, anterior:'927 01 78 82' },
  '10/1005': { mun:'TRUJILLO', cp:'10200', dir:'P.I. LAS DEHESILLAS', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{dir:'Polígono industrial La Dehesilla, s/n', tel:'927027617/927274528/927274529'}, url:JUNTA, anterior:'927 02 76 16 / 17' },
  '10/1006': { mun:'NAVALMORAL', cp:'10300', dir:'CTRA NAL 5, KM 180, ZONA DEL GOCHE.', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{mun:'NAVALMORAL DE LA MATA', tel:'927016644/927274532'}, url:JUNTA, anterior:'927 01 66 44 / 45' },
  '10/1007': { mun:'CORIA', cp:'10800', dir:'Centro Transportes. Ctra Coria-Navalmoral, KM 1,5', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{dir:'Centro de Transportes, carretera Coria-Navalmoral (EX-108), km 1,5', tel:'927013092/927274521/927274522'}, url:JUNTA, anterior:'927 01 30 92' },
  '10/1008': { mun:'MORALEJA', cp:'10840', dir:'P.I. LA CAÑADA c/ CHORREÓN', op:'OFICIAL - JUNTA DE EXTREMADURA',
    dato:{dir:'Polígono industrial La Cañada, C/ Molino del Chorreón', tel:'927013706/927515722/927516140'}, url:JUNTA, anterior:'927 01 37 06' },
  '10/1009': { mun:'VALENCIA DE A', cp:'10500', dir:'PI CERRO SAN FRANCISO Calle 12, nº 1', op:'ITV VEGA BAJA, S.A.',
    dato:{mun:'VALENCIA DE ALCÁNTARA', dir:'Polígono industrial Cerro de San Francisco, calle 12, 1', tel:'927668265'}, url:JUNTA },
  '10/1011': { mun:'LOGROSAN', cp:'10195', dir:'PI EL PALOMAR C/ CAÑAMERO, 14', op:'ITV VEGA BAJA, S.A.',
    dato:{cp:'10120', tel:'927159823'}, url:JUNTA },
  '10/1012': { mun:'MONTEHERMOSO', cp:'10810', dir:'P.I. MONTEHERMOSO C/ COBALTO,301 BIS', op:'ITV VEGA BAJA, S.A.',
    dato:{tel:'927122162'}, url:JUNTA },
  '10/1013': { mun:'CÁCERES', cp:'', dir:'ESTACIÓN ITV EN CONSTRUCCIÓN', op:'DEKRA ITV ESPAÑA S.L.U.',
    dato:{dir:'Polígono industrial Las Capellanías, C/ Labradores, 108, nave 21', cp:'10005', tel:'927212904'}, url:JUNTA },
  '21/2141': { mun:'MINAS DE THARSIS', cp:'21530', dir:'Pol. Ind. Santa Bárbara, s/n.', op:'VEIASA',
    dato:{mun:'ALOSNO'}, url:DGT },
  '22/2209': { mun:'AINSA', cp:'22339', dir:'BANASTÓN, CARRETERA N-260, km 423,5', op:'ITV BARBASTRO, S.A.U.',
    dato:{mun:'AÍNSA-SOBRARBE'}, url:DGT },
  '23/2331': { mun:'BEAS DEL SEGURA', cp:'23280', dir:'Pol. Ind. Cornicabral, S/N CALLE D', op:'VEIASA',
    dato:{mun:'BEAS DE SEGURA'}, url:DGT },
  '24/2401': { mun:'CEMBRANOS', cp:'24231', dir:'CTRA ZAMORA, KM 11', op:'GRUPO ITEVELESA, S.L.',
    dato:{mun:'CHOZAS DE ABAJO'}, url:DGT },
  '25/2504': { mun:'MONTFERRER', cp:'25711', dir:'CTRA LLEIDA-PUIGCERDA', op:'TÜV RHEINLAND CERTIO, S.L.',
    dato:{mun:'MONTFERRER I CASTELLBÒ'}, url:'https://www.itv-tuvrheinland.es/ca/itv-la-seu-urgell-montferrer' },
  '25/2508': { mun:'VIELHA', cp:'25530', dir:'CTRA N230, K164', op:'APPLUS ITEUVE TECHNOLOGY, S.L.',
    dato:{mun:'VIELHA E MIJARAN'}, url:DGT },
  '28/2806': { mun:'ALCOBENDAS', cp:'28108', dir:'Av. Valdelaparra, 1', op:'DEKRA ITV ESPAÑA, S.L.U.',
    dato:{tel:'914984400'}, url:DEKRA },
  '28/2808': { mun:'PARACUELLOS DEL JARAMA', cp:'28860', dir:'CAMINO VIEJO DE COBEÑA 36', op:'DEKRA ITV ESPAÑA, S.L.U.',
    dato:{mun:'PARACUELLOS DE JARAMA', tel:'914242754'}, url:DEKRA, municipioUrl:MADRID },
  '28/2812': { mun:'LOZOYUELA', cp:'28752', dir:'CTRA NAL I, KM 66', op:'TÜV SUD ATISAE, S.A.U.',
    dato:{mun:'LOZOYUELA-NAVAS-SIETEIGLESIAS'}, url:DGT },
  '28/2816': { mun:'LAS ROZAS', cp:'28232', dir:'CABO RUFINO LAZARO 14D, P4,1', op:'TÜV SUD ATISAE, S.A.U.',
    dato:{mun:'LAS ROZAS DE MADRID'}, url:DGT },
  '28/2819': { mun:'MEJORADA DEL CAMBO', cp:'28840', dir:'LEVANTE 10', op:'ITV BARBASTRO, S.A.U.',
    dato:{mun:'MEJORADA DEL CAMPO', tel:'917828168'}, url:MADRID },
  '28/2831': { mun:'LAS ROZAS', cp:'28230', dir:'CTRA NAL VI, KM 20,400', op:'GRUPO ITEVELESA, S.L.',
    dato:{mun:'LAS ROZAS DE MADRID', cp:'28232', tel:'916377161'}, url:ITEVELESA+'itv-las-rozas' },
  '28/2838': { mun:'GETAFE', cp:'28906', dir:'CALLE MARIE CURIE 19', op:'DEKRA ITV ESPAÑA, S.L.U.',
    dato:{tel:'914215867'}, url:DEKRA },
  '28/2857': { mun:'ALCALA HENARES', cp:'', dir:'A/ DAGANZO, 19', op:'GENERAL DE SERVICIOS ITV, S.A.',
    dato:{mun:'ALCALÁ DE HENARES', dir:'C/ Louis Pasteur, s/n', cp:'28806', tel:'918898985'}, url:SGS, direccionUrl:MADRID, municipioUrl:MADRID },
  '28/2858': { mun:'MADRID', cp:'28054', dir:'C/ TRESETA, 23', op:'GENERAL DE SERVICIOS ITV, S.A.',
    dato:{tel:'915083361'}, url:SGS, anterior:'916527177' },
  '28/2866': { mun:'CERCEDA', cp:'28412', dir:'CTRA M-607, K 48,200', op:'ITV CERCEDA, SL',
    dato:{mun:'EL BOALO'}, url:DGT },
  '28/2891': { mun:'ALCALA HENARES', cp:'28091', dir:'VIA COMPLUTENSE, 105', op:'ITVERSIA GESTIÓN, S.L.',
    dato:{mun:'ALCALÁ DE HENARES', cp:'28805', tel:'918838021'}, url:'https://www.itvalcalahenares.es/contacto' },
  '28/2896': { mun:'LEGANÉS', cp:'28914', dir:'C/ REY PASTOR, 28', op:'DEKRA ITV ESPAÑA, S.L.U.',
    dato:{tel:'910643915'}, url:DEKRA, anterior:'638 079 933' },
  '28/2897': { mun:'PARLA', cp:'28983', dir:'C/ ROMA, 9', op:'DEKRA ITV ESPAÑA, S.L.U.',
    dato:{tel:'910643903'}, url:DEKRA, anterior:'918 334 192' },
  '28/2898': { mun:'LEGANÉS', cp:'28918', dir:'C/ HERRAMIENTAS, 8', op:'DEKRA ITV ESPAÑA, S.L.U.',
    dato:{tel:'910643930'}, url:DEKRA, anterior:'636 298 420' },
  '30/3005': { mun:'CARAVACA', cp:'30400', dir:'VENTA CAVILA', op:'TÜV RHEINLAND IBÉRICA,S.A.',
    dato:{mun:'CARAVACA DE LA CRUZ'}, url:DGT },
  '30/3006': { mun:'ESPINARDO', cp:'30100', dir:'AVDA. JUAN CARLOS I, SN', op:'INSPECCIONES MURCIA, S.A.',
    dato:{mun:'MURCIA'}, url:MURCIA },
  '30/3007': { mun:'MOLINA SEGURA', cp:'30500', dir:'P.I. LA SERRETA, C/ BUENOA AIRES, 62', op:'ITEVEMUR, S.L.',
    dato:{mun:'MOLINA DE SEGURA'}, url:DGT },
  '30/3008': { mun:'S PEDRO P', cp:'30740', dir:'P.I. LAS BEATAS', op:'TÜV RHEINLAND IBÉRICA,S.A.',
    dato:{mun:'SAN PEDRO DEL PINATAR'}, url:MURCIA },
  '30/3011': { mun:'SAN JAVIER', cp:'30720', dir:'C/SIERRA DE LA MUELA, S/N, P.I. LOS URREAS', op:'VILLAESCUSA ITV MAR MENOR, S.L.',
    dato:{tel:'968193035'}, url:MURCIA },
  '30/3012': { mun:'YECLA', cp:'30510', dir:'AVDA. LA PAZ, 214', op:'SERVICIOS ITV YECLA, S.L.',
    dato:{tel:'868087518'}, url:MURCIA },
  '30/3017': { mun:'LORCA', cp:'30800', dir:'P.I. SAPRELORCA, AVDA. MANUEL MARTÍNEZ BAREA, 17', op:'ITV LA HITA, S.L.',
    dato:{tel:'968470000'}, url:LA_HITA },
  '30/3019': { mun:'MURCIA', cp:'30001', dir:'AVDA. DOCTOR PEDRO GUILLÉN, 8 EN ESPINARDO', op:'ITEVEMUR, S.L.',
    dato:{tel:'868459510'}, url:ITEVELESA+'itv-av-mariano-rojas', anterior:'868459512' },
  '30/3020': { mun:'CARTAGENA', cp:'30201', dir:'CTRA. CARTAGENA-ALMERÍA, KM 7,5 EN MOLINOS MARFAGONES', op:'ANGOSTO GARCÍA, S.L.',
    dato:{tel:'868781578'}, url:MURCIA },
  '30/3021': { mun:'MURCIA', cp:'30001', dir:'AVDA. 1º DE MAYO, 5', op:'BASER INSPECCIONES TÉCNICAS, S.L.',
    dato:{tel:'968799880'}, url:BASER },
  '30/3024': { mun:'MOLINA SEGURA', cp:'30500', dir:'CTRA DE MOLINA A AGUAZAS, KM 0,4', op:'ITV LA HITA, S.L.',
    dato:{mun:'MOLINA DE SEGURA', tel:'968612000'}, url:LA_HITA, municipioUrl:DGT },
  '30/3027': { mun:'MAZARRÓN', cp:'30870', dir:'INTERSECCIÓN RM607 Y RM18', op:'ITV LA HITA, S.L.',
    dato:{tel:'968006083'}, url:LA_HITA },
  '30/3028': { mun:'MULA', cp:'30170', dir:'PARCELA 6 MANZANA 12 P.I. ARREAQUE', op:'ITV EL ARREAQUE, S.L.',
    dato:{tel:'868975491'}, url:MURCIA },
  '30/3030': { mun:'MOLINA SEGURA', cp:'30500', dir:'CTRA FORTUNA A-5', op:'INTEVEGA THADER, S.L.',
    dato:{mun:'MOLINA DE SEGURA', tel:'968122050'}, url:MURCIA, municipioUrl:DGT },
  '30/3031': { mun:'BALSAPINTADA', cp:'30332', dir:'CTRA RM-E12 EN BALSAPINTADA', op:'INSPECCIONES LA HITA S.L.',
    dato:{mun:'FUENTE ÁLAMO DE MURCIA', tel:'868782729'}, url:MURCIA, municipioUrl:DGT },
  '30/3032': { mun:'CIEZA', cp:'30530', dir:'AVDA. ISAAC PERAL, P.I. LOS PRADOS, MANZANA 6, PARCELA 6,3', op:'ITV VEGA BAJA, S.A.',
    dato:{tel:'968762750'}, url:MURCIA },
  '30/3033': { mun:'ALHAMA DE MURCIA', cp:'30840', dir:'P.I. LAS SALINAS, AVDA. EUROPA, 12', op:'ITEVEMUR, S.L.',
    dato:{tel:'868906786'}, url:MURCIA },
  '30/3035': { mun:'MURCIA', cp:'30001', dir:'CTRA SANTA CATALINA', op:'INSPECCIONES DE MURCIA, S.A.',
    dato:{tel:'868454959'}, url:'https://itvrondasur.com/contacto-2/', anterior:'968308396' },
  '30/3036': { mun:'CARAVACA DE LA CRUZ', cp:'30400', dir:'CTRA DE CALASPARRA, KM 0,2', op:'ITV NOROESTE, S.L.',
    dato:{tel:'868784646'}, url:NOROESTE+'itv-noroeste/', anterior:'699477323' },
  '30/3037': { mun:'CARTAGENA', cp:'30201', dir:'CAMINO DE SUBIDA AL CEMENTERIO, NAVE 2', op:'TÜV RHEINLAND IBÉRICA,S.A.',
    dato:{tel:'968234956'}, url:MURCIA },
  '30/3038': { mun:'ÁGUILAS', cp:'30880', dir:'C/ LAS MÁSCARAS. P.I. EL LABRADORCICO', op:'TÜV RHEINLAND IBÉRICA,S.A.',
    dato:{tel:'968244489'}, url:MURCIA },
  '30/3039': { mun:'MURCIA', cp:'30001', dir:'C/FCO SALZILLO, PAR. 30/22, P.I. OESTE, SAN GINÉS (MURCIA)', op:'INSPECCIONES LA HITA, SL.',
    dato:{tel:'968927048'}, url:LA_HITA },
  '30/3040': { mun:'LORCA', cp:'30800', dir:'ALMENARA 17, P.I. LOS PEÑONES', op:'ITV NOROESTE, S.L.',
    dato:{tel:'968111182'}, url:NOROESTE+'itv-lorca/', anterior:'968111142' },
  '30/3042': { mun:'CARAVACA DE LA CRUZ', cp:'30400', dir:'PARAJE SANTA INÉS, 59', op:'ITV NOROESTE, S.L.',
    dato:{tel:'968100025'}, url:NOROESTE+'itv-rotonda-de-la-cruz/' },
  '30/3044': { mun:'SAN PEDRO DEL PINATAR', cp:'30740', dir:'AVDA. DEL PILAR, C/LAGO DE ENOL, C/LAGO DE LA NAVA Y C/ALCALDE JUAN HURTADO', op:'ITV LA HITA, S.L.',
    dato:{tel:'968320531'}, url:LA_HITA },
  '30/3046': { mun:'SANTOMERA', cp:'30140', dir:'P.I. VICENTE ANTOLÍN CTRA ABANILLA 27, MANZANA 2 PARCELA 12', op:'ITV VEGA BAJA, S.A.',
    dato:{tel:'968201259'}, url:'https://itevebasa.com/centros-itv/murcia/santomera/' },
  '30/3047': { mun:'SANTOMERA', cp:'30140', dir:'CTRA ABANILLA RM414 KM2', op:'PISTAS ITEUVE, S.A.',
    dato:{tel:'968105500'}, url:'https://www.itvsantomera.es/preguntas-frecuentes/' },
  '30/3048': { mun:'LORQUÍ', cp:'30564', dir:'C/RIO ARGOS. P.I. EL SALADAR', op:'INSPECCIONES DE MURCIA, S.A.',
    dato:{tel:'968855065'}, url:'https://itvlorqui.com/contacto/' },
  '30/3049': { mun:'SAN PEDRO DEL PINATAR', cp:'30740', dir:'CTRA CALASPARRA, KM 0,2', op:'ITV NOROESTE, S.L.',
    dato:{dir:'Avenida Artero Guirao', tel:'699477323'}, url:NOROESTE+'itv-dos-mares/', anterior:'868784646' },
  '30/3051': { mun:'COBATILLAS', cp:'30163', dir:'CTRA ALICANTE, 52', op:'ITV LA HITA, S.L.',
    dato:{mun:'MURCIA', tel:'868787833'}, url:LA_HITA, municipioUrl:DGT },
  '30/3052': { mun:'LA UNIÓN', cp:'30630', dir:'C/ Mina Buena Suerte Parcela 13.A Polígono Industrial Lo Bolarin', op:'ANGOSTO GARCIA S.L.',
    dato:{tel:'698905131'}, url:DGT },
  '30/3053': { mun:'SANGONERA LA SECA', cp:'30835', dir:'Avda. Rio Seco D2-2', op:'BASER INSPECCIONES TECNICAS S.L.',
    dato:{mun:'MURCIA', tel:'968970020'}, url:BASER, municipioUrl:DGT },
  '30/3054': { mun:'FORTUNA', cp:'30629', dir:'C/ Baco, 14, Polígono Industrial “Fortuna I”', op:'ITV VEGA BAJA, S.A.',
    dato:{tel:'868007245'}, url:'https://itevebasa.com/centros-itv/murcia/fortuna/' },
  '30/3055': { mun:'YECLA', cp:'30510', dir:'C/ Dr. Trueta, P.I. Las Teresas, Parcela A-19(1)', op:'PROYECTOS Y DESARROLLOS JOVERCO, S.L.',
    dato:{tel:'868250537'}, url:'https://itvciudaddemurcia.com/' },
  '30/3056': { mun:'YECLA', cp:'30510', dir:'Avda. Juan Carlos I, 63', op:'ITEVEMUR, S.L.',
    dato:{tel:'868008787'}, url:ITEVELESA+'itv-yecla-las-teresas', anterior:'983089090' },
  '31/3103': { mun:'NOAIN', cp:'31110', dir:'POLÍGONO INDUSTRIAL TALLUNTXE II CALLE C/62', op:'REVISIONES DE NAVARRA, S.A. (ITV NOAIN-PAMPLONA)',
    dato:{mun:'NOÁIN (VALLE DE ELORZ)/NOAIN (ELORTZIBAR)'}, url:DGT },
  '31/3106': { mun:'ESTELLA', cp:'31200', dir:'POLÍGONO INDUSTRIAL MERCATONDOA 36', op:'REVISIONES DE NAVARRA, S.A. (ITV ESTELLA)',
    dato:{mun:'ESTELLA-LIZARRA'}, url:DGT },
  '31/3110': { mun:'CORDOVILLA', cp:'31191', dir:'POLÍGONO INDUSTRIAL CORDOVILLA CALLE A-31', op:'REVISIONES DE NAVARRA, S.A. (IYV CORDOVILLA-PAMPLONA)',
    dato:{mun:'GALAR'}, url:'https://www.pamplona.es/entidades/centro-oficial-de-inspeccion-tecnica-de-vehiculos-itv-cordovilla-cordovilla-galar' },
  '32/3211': { mun:'PEREIRO DE AGUIAR', cp:'32710', dir:'P.E. PEREIRO DE AGUIAR, P 4', op:'SUP Y CONTROL, S.A.',
    dato:{mun:'O PEREIRO DE AGUIAR'}, url:DGT },
  '33/3306': { mun:'EL ENTREGO / L´ENTREGU', cp:'33940', dir:'P. LA CENTRAL, S/N', op:'ITVASA',
    dato:{mun:'SAN MARTÍN DEL REY AURELIO'}, url:DGT },
  '34/3403': { mun:'HERRERA DE P', cp:'34400', dir:'Ctra. P-227, Km. 2, 5-3, Polígono 502, Parcela 2', op:'GRUPO ITEVELESA, S.L.',
    dato:{mun:'HERRERA DE PISUERGA'}, url:'https://economia.jcyl.es/web/jcyl/binarios/22/793/Comunicaci%C3%B3n%2002DGI2024.pdf?blobheader=application%2Fpdf%3Bcharset%3DUTF-8&blobnocache=true#page=9' },
  '35/3504': { mun:'STA.Mª DE G.', cp:'35450', dir:'CTRA NAL DEL NORT, KM 24', op:'GENERAL DE SERVICIOS ITV, S.A',
    dato:{mun:'SANTA MARÍA DE GUÍA DE GRAN CANARIA'}, url:DGT },
  '35/3509': { mun:'LAS PALMAS DE GC', cp:'35008', dir:'AVDA. DE LAS PETROLÍFERAS S/N', op:'ITV PUERTO DE LAS PALMAS, S.L.',
    dato:{mun:'LAS PALMAS DE GRAN CANARIA'}, url:DGT },
  '35/3510': { mun:'TELDE', cp:'35212', dir:'P.I BOCA BARRANCO. C/ ALEGRIA S/N', op:'',
    dato:{op:'ITV La Pardilla, S.L.'}, url:'https://rcm.cem.es/Rcmbusquedas/es/Inscripciones/Details/1537' },
  '35/3517': { mun:'LAS PALMAS DE GC', cp:'35014', dir:'P.I. MILLER BAJO, C/ E. FUENTES CABRERA,4', op:'ITV SANTA CRUZ DE LA PALMA, SL',
    dato:{mun:'LAS PALMAS DE GRAN CANARIA'}, url:CANARIAS },
  '35/3518': { mun:'LAS PALMAS DE GC', cp:'35010', dir:'P.I. DIAZ CASANOVA, C/ MANAGUA', op:'APPLUS ITEUVE TECHNOLOGY, SLU',
    dato:{mun:'LAS PALMAS DE GRAN CANARIA'}, url:CANARIAS },
  '35/3599': { mun:'Isla de La Graciosa (Teguise)', cp:'35540', dir:'Caleta del Sebo', op:'Gobierno de Canarias (3599)',
    dato:{mun:'TEGUISE'}, url:CANARIAS },
  '36/3602': { mun:'PONTEBORA', cp:'36154', dir:'CTRA PONTEVEDRA OURENSE', op:'SUP Y CONTROL, S.A.',
    dato:{mun:'PONTEVEDRA'}, url:'https://www.applusiteuve.com/estaciones-itv/itv-galicia/' },
  '03/3710': { mun:'CALPE', cp:'03710', dir:'DEPÓSIT MUNICIPAL DE VEHÍCLES', op:'SITVAL',
    dato:{mun:'CALP'}, url:'https://www.calp.es/es/directorio' },
  '38/3805': { mun:'S. MIGUEL A.', cp:'38639', dir:'C/ TEN BEL, 50 (P.I. LAS CHAFIRAS)', op:'APPLUS ITEUVE TECHNÓLOGY, S.L.',
    dato:{mun:'SAN MIGUEL DE ABONA'}, url:DGT },
  '38/3816': { mun:'LA LAGUNA', cp:'38297', dir:'CAMINO SAN LÁZARO, 166 (LOS RODEOS)', op:'ITEUVE CANARIAS, SA',
    dato:{mun:'SAN CRISTÓBAL DE LA LAGUNA'}, url:DGT },
  '38/3817': { mun:'S. MIGUEL ABONA', cp:'38639', dir:'C/ FUNDADORES COOPERATIVA', op:'APPLUS ITEUVE TECHNÓLOGY, S.L.',
    dato:{mun:'SAN MIGUEL DE ABONA'}, url:'https://www.applusiteuve.com/estaciones-itv/itv-canarias/itv-tenerife/itv-chafiras/' },
  '38/3818': { mun:'LA LAGUNA', cp:'38108', dir:'P.I. TACO, CALLE LAS INDUSTRIAS, 23', op:'INSPECCION TECNICA DE VEHICULOS PARA LA SEGURIDAD SAU',
    dato:{mun:'SAN CRISTÓBAL DE LA LAGUNA'}, url:CANARIAS },
  '39/3903': { mun:'CORRALES', cp:'39400', dir:'P.I. DE BARROS P-19', op:'GRUPO ITEVELESA, SL',
    dato:{mun:'LOS CORRALES DE BUELNA'}, url:DGT },
  '39/3905': { mun:'OJEDO-CILLORIGO', cp:'39584', dir:'C/ LA PEDREÑA, 19', op:'GRUPO ITEVELESA, SL',
    dato:{mun:'CILLORIGO DE LIÉBANA'}, url:DGT },
  '39/3909': { mun:'CASTRO URDIALES-ONTON', cp:'39708', dir:'CTRA. NAC. 634 P.K.138,9', op:'GRUPO ITEVELESA, SL',
    dato:{mun:'CASTRO-URDIALES'}, url:DGT },
  '42/4202': { mun:'BURGO DE OSMA', cp:'42300', dir:'C/ Universidad, 112', op:'GRUPO ITEVELESA, S.L.',
    dato:{mun:'BURGO DE OSMA-CIUDAD DE OSMA'}, url:'https://www.ine.es/daco/daco42/codmun/codmun_anual.htm' },
  '45/4509': { mun:'SESEÑA NUEVO', cp:'45224', dir:'Camino de Ciempozuelos, s/n', op:'ITV SESEÑA, S.A.',
    dato:{mun:'SESEÑA'}, url:DGT },
  '47/4704': { mun:'MEDINA RIOSECO', cp:'47400', dir:'Polígono Industrial “Ctra. Villalpando II”, Parcelas 58 y 59', op:'GRUPO ITEVELESA, S.L.',
    dato:{mun:'MEDINA DE RIOSECO', cp:'47800', tel:'983720579'}, url:ITEVELESA+'itv-medina-de-rioseco' },
}

const clave = texto => String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'')

// Con { contacto: false } sólo corrige la sede (municipio, domicilio y operador): el
// robot recupera antes el último contacto válido y después corrige el teléfono.
export function corrigeFichaItv(e, ahora = Date.now(), { contacto = true } = {}) {
  const sede = SEDES[e.prov+'/'+e.codigo]
  if (!sede || ahora < Date.parse(FECHA)) return e
  const { dato, url } = sede
  const coincide = campo => clave(e[campo]) === clave(sede[campo])
    || (dato[campo] !== undefined && clave(e[campo]) === clave(dato[campo]))
  if (e.cp !== sede.cp && (!dato.cp || e.cp !== dato.cp)) return e
  if (!['mun','dir','op'].every(coincide)) return e

  const ficha = { ...e }
  if (dato.mun && e.mun !== dato.mun) {
    ficha.mun = dato.mun
    ficha.municipioFuente = e.municipioFuente || e.mun
    ficha.aliasMunicipios = [...new Set([e.mun,...(e.aliasMunicipios || []),dato.mun])]
    ficha.municipioVerificadoEn = FECHA
    ficha.municipioFuenteUrl = sede.municipioUrl || url
  }
  if ((dato.dir && dato.dir !== e.dir) || (dato.cp && dato.cp !== e.cp)) {
    ficha.dir = dato.dir || e.dir
    ficha.cp = dato.cp || e.cp
    ficha.direccionVerificadoEn = FECHA
    ficha.direccionFuenteUrl = sede.direccionUrl || url
    // Estos domicilios eran provisionales o pertenecían a otra sede.
    if (['0615','1013','2857','3049'].includes(e.codigo) && clave(e.dir) === clave(sede.dir)) {
      ficha.lat = null
      ficha.lng = null
    }
  }
  if (dato.op && !e.op) {
    ficha.op = dato.op
    ficha.operadorVerificadoEn = FECHA
    ficha.operadorFuenteUrl = url
  }

  if (!contacto) return ficha
  // Sólo rellenar huecos y sustituir los números concretos que se contrastaron.
  // Una nueva lectura del mismo teléfono erróneo de la DGT no lo rehabilita.
  const superado = sede.anterior && clave(e.tel) === clave(sede.anterior)
  const posterior = e.contactoFuente && e.contactoFuente !== 'dgt' && e.contactoFuenteUrl
    && Date.parse(e.contactoVerificadoEn || '') > Date.parse(FECHA)
  if (dato.tel && (!clave(e.tel) || (superado && !posterior))) {
    if (ficha.lat != null && ficha.lng != null) {
      // El teléfono cambia de fuente; el punto conserva la suya.
      if (e.ubicacionVerificadoEn === undefined) {
        const propia = e.contactoFuente === undefined && e.fuente === 'dgt'
        ficha.ubicacionVerificadoEn = (propia ? e.verificadoEn : e.contactoVerificadoEn) ?? ''
        ficha.ubicacionFuente = propia ? e.fuente : e.contactoFuente
        ficha.ubicacionFuenteUrl = propia ? e.fuenteUrl : e.contactoFuenteUrl
      }
    }
    ficha.tel = dato.tel
    ficha.contactoVerificadoEn = FECHA
    ficha.contactoFuente = url === DGT ? 'dgt' : 'operador o administración'
    ficha.contactoFuenteUrl = url
  }
  return ficha
}

// También se reciben horarios de copias conservadas, ya sin las etiquetas HTML.
export function horarioItv(codigo, texto = '') {
  if (codigo === '4610') {
    return texto.replace(/\bS(?:ÁBADOS?)?\.?\s*09:00\s*[-–]\s*1\s*$/i,
      'Sábados de verano: confirma el horario con la estación.')
  }
  if (!['4802','4804'].includes(codigo)) return texto
  const vistos = new Set()
  // Trápaga publica dos versiones del bloque general. Comparar el bloque
  // entero para conservar la recepción de reformas y los cierres de agosto.
  const general = /(?:de )?lunes a viernes:\s*(?:de )?\d\d?:\d\d\s*[-–a]\s*\d\d?:\d\d\.?\s*sábados:\s*\d\d?:\d\d\s*[-–a]\s*\d\d?:\d\d\.?(?:\s*agosto:\s*\d\d?:\d\d\s*[-–a]\s*\d\d?:\d\d\s*\(sábados cerrado\))?/gi
  return texto.replace(/(\d:\d\d|[.)])(?=[A-ZÁÉÍÓÚ])/g,'$1 ')
    .replace(general, bloque => {
      const horas = bloque.match(/\d\d?:\d\d/g).join('/')
      if (vistos.has(horas)) return ''
      vistos.add(horas)
      return bloque
    }).replace(/\s+/g,' ').trim()
}
