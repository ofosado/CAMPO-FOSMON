#!/usr/bin/env node
// UN DATO VIEJO DICE POR QUÉ ESTÁ VIEJO
//
// ── DE DÓNDE SALE ───────────────────────────────────────────────────────────
// El 2026-12-11 el origen de GP llevaba **seis días caído** —siete corridas
// diarias fallidas seguidas, todas `502` sin autenticar, o sea el servidor
// abajo— y el tablero decía «Gasto GP · hace 6 días». Cierto, y engañoso: la
// única forma de enterarse del motivo fue abrir la lista de trabajos.
//
// «Hace 6 días» y «la fuente no responde» mandan a hacer COSAS DISTINTAS. Lo
// primero manda a apretar Refrescar, que con el origen abajo tarda 21 s por
// obra y falla igual. Lo segundo manda a llamar a quien opera la fuente. Una
// pantalla que publica la edad y se calla la causa elige por el lector, mal.
//
// El motivo ya se registraba, en `global/health`. Pero esa ruta sólo la lee
// `admin_sistema`, así que para el director que mira el tablero era un dato
// que no existe. Ahora el trabajo diario lo deja JUNTO AL DATO, en el mismo
// documento que la pantalla ya lee: mismo permiso, ninguna regla nueva.
//
// ── QUÉ AFIRMA ──────────────────────────────────────────────────────────────
// Las dos mitades se EXTRAEN y se EJECUTAN, y además se corren JUNTAS: lo que
// el servidor escribe se mete tal cual en la cuenta que la pantalla usa para
// decidir qué decir. Un acuerdo entre dos piezas que nadie ejecuta junto es un
// acuerdo de palabra, y aquí ya nos costó una vez —el `undefined` que el
// transporte de una callable convierte en `null`—.
//
// Uso:
//   node scripts/prueba-el-dato-viejo-dice-por-que.cjs
//   node scripts/prueba-el-dato-viejo-dice-por-que.cjs --contraprueba

'use strict';

require('./reloj.cjs');

const path = require('path');
const fs = require('fs');

const raiz = path.resolve(__dirname, '..');
const noArranco = require('./no-arranco.cjs');
noArranco.vigilarExcepciones('src/App.jsx');

const ARCHIVO_APP = process.env.ARCHIVO_APP || path.join(raiz, 'src/App.jsx');
const ARCHIVO_FN = process.env.ARCHIVO_FUNCIONES || path.join(raiz, 'functions/index.js');
const CP = require('./contraprueba.cjs');

const MUTANTES_APP = [
  { nombre: 'la pantalla se vuelve a callar la causa y sólo publica la edad',
    de: `            const causa = porQueNoSeActualiza(gpUltimoIntento);`,
    a:  `            const causa = null;` },
  { nombre: 'un intento que SÍ entró se reporta como fuente caída',
    de: `  if (intento.ok) return null;`,
    a:  `  if (false) return null;` },
  { nombre: 'un documento viejo sin el campo se lee como fuente caída',
    de: `  if (!intento || typeof intento !== 'object') return null;`,
    a:  `  if (false) return null;` },
  { nombre: 'la fuente caída deja de salir en rojo si el dato todavía se ve fresco',
    de: `const nivelDeGP = (nivelPorEdad, causa) => (causa ? 'viejo' : nivelPorEdad);`,
    a:  `const nivelDeGP = (nivelPorEdad) => nivelPorEdad;` },
];

const MUTANTES_FN = [
  { nombre: 'una corrida fallida deja de anotar el motivo junto al dato',
    de: `    await anotarIntentoDeGP(false, e && e.message);`,
    a:  `    await Promise.resolve();` },
  { nombre: 'una corrida buena no limpia el contador, y la pantalla miente al revés',
    de: `    fallosSeguidos: ok ? 0 : previos + 1,`,
    a:  `    fallosSeguidos: previos + 1,` },
  { nombre: 'la anotación pisa el documento entero y se lleva el dato con ella',
    de: `    await ref.set({ ultimoIntento: intento }, { mergeFields: ["ultimoIntento"] });`,
    a:  `    await ref.set({ ultimoIntento: intento });` },
  { nombre: 'una corrida parcial se reporta como buena, y el consolidado mezcla dos fechas',
    de: `    await anotarIntentoDeGP(sinError, sinError ? "" :`,
    a:  `    await anotarIntentoDeGP(true, sinError ? "" :` },
];

if (!process.env.SIN_CONTRAPRUEBA) {
  CP.exigirAnclajes(MUTANTES_APP, fs.readFileSync(ARCHIVO_APP, 'utf8'),
    { archivo: ARCHIVO_APP, callado: !!process.env.CALLADO });
  CP.exigirAnclajes(MUTANTES_FN, fs.readFileSync(ARCHIVO_FN, 'utf8'),
    { archivo: ARCHIVO_FN, callado: !!process.env.CALLADO });
}

if (process.argv.includes('--contraprueba') && !process.env.SIN_CONTRAPRUEBA) {
  const sApp = CP.correr({ mutaciones: MUTANTES_APP, src: fs.readFileSync(ARCHIVO_APP, 'utf8'),
    archivo: ARCHIVO_APP, extension: '.jsx',
    comoCorrer: (ruta) => ({ args: [], env: { ARCHIVO_APP: ruta, CALLADO: '1' } }) });
  const sFn = CP.correr({ mutaciones: MUTANTES_FN, src: fs.readFileSync(ARCHIVO_FN, 'utf8'),
    archivo: ARCHIVO_FN, extension: '.js',
    comoCorrer: (ruta) => ({ args: [], env: { ARCHIVO_FUNCIONES: ruta, CALLADO: '1' } }) });
  process.exit(CP.veredicto(sApp + sFn, MUTANTES_APP.length + MUTANTES_FN.length));
}

const { deArchivo } = require('./extraer-de-app.cjs');
const { baseFalsa, montar } = require('./montar-trabajo-de-funciones.cjs');

let porQueNoSeActualiza, frescuraDeGP, nivelDeGP;
try {
  ({ porQueNoSeActualiza, frescuraDeGP, nivelDeGP } =
    deArchivo(ARCHIVO_APP, 'porQueNoSeActualiza', 'frescuraDeGP', 'nivelDeGP'));
} catch (e) {
  noArranco([`no se pudo extraer la decisión de la pantalla: ${e.message}`], 'src/App.jsx');
}

let fallas = 0;
const check = (ok, titulo, detalle = '') => {
  console.log(`${ok ? ' ok ' : 'FALLA'}  ${titulo}${detalle ? '  ·  ' + detalle : ''}`);
  if (!ok) fallas++;
};
const seccion = (t) => console.log(`\n${t}`);

console.log('\n── UN DATO VIEJO DICE POR QUÉ ──');

// ══════════════════════════════════════════════════════════════════════════
seccion('§1 · la pantalla calla cuando no hay nada que afirmar');
// ══════════════════════════════════════════════════════════════════════════
// Son los dos casos en que inventar sería peor que callar: un documento viejo
// que no trae el campo, y un intento que sí entró.
// `sinReventar` y no la llamada pelada: quitarle la guardia a la cuenta la
// hace tirar sobre un documento sin el campo, y eso tiene que salir en ROJO
// —es el defecto: el tablero entero se cae por un campo que no está— y no
// tumbar el banco, que sería no haber medido.
const sinReventar = (valor) => {
  try { return { v: porQueNoSeActualiza(valor) }; }
  catch (e) { return { reventó: e.message }; }
};
for (const [que, valor] of [
  ['un documento anterior a este cambio', undefined],
  ['el campo ausente', null],
  ['el campo con basura', 'hace rato'],
  ['el campo con un número', 7],
]) {
  const r = sinReventar(valor);
  check(r.v === null, `${que} → la pantalla no dice nada, y no revienta`,
    r.reventó ? `REVENTÓ: ${r.reventó}` : JSON.stringify(r.v));
}
check(sinReventar({ ok: true, ts: '2026-12-11T14:00:00.000Z', fallosSeguidos: 0 }).v === null,
  'un intento que SÍ entró tampoco: el dato está viejo porque el cron es diario, no por un fallo');

// ══════════════════════════════════════════════════════════════════════════
seccion('§2 · y cuando la fuente no responde, lo dice');
// ══════════════════════════════════════════════════════════════════════════
const uno = porQueNoSeActualiza({ ok: false, motivo: 'login en GP: HTTP 502', fallosSeguidos: 1 });
check(uno && /no responde/.test(uno.corto) && !/intentos/.test(uno.corto),
  'con un solo fallo dice que la fuente no responde, sin conteo',
  uno ? uno.corto : 'NO DIJO NADA');
check(uno && uno.largo.includes('login en GP: HTTP 502'),
  'y el motivo tal cual va en el detalle, no una paráfrasis mía', uno ? uno.largo : '');

const siete = porQueNoSeActualiza({ ok: false, motivo: 'login en GP: HTTP 502', fallosSeguidos: 7 });
check(siete && /7 intentos/.test(siete.corto),
  'con siete fallos seguidos lo dice: eso ya no es un tropiezo', siete ? siete.corto : '');

const sinMotivo = porQueNoSeActualiza({ ok: false, fallosSeguidos: 2 });
check(sinMotivo && /no dejó motivo/.test(sinMotivo.largo),
  'y un fallo sin motivo escrito lo DICE, en vez de dejar el detalle vacío',
  sinMotivo ? sinMotivo.largo : '');

// La edad sigue siendo cosa de `frescuraDeGP`: dos preguntas, dos cuentas, y
// ninguna contesta por la otra.
const f = frescuraDeGP('2026-12-04T14:00:00.000Z', Date.parse('2026-12-11T14:00:00.000Z'));
check(f.nivel === 'viejo' && /7 d/.test(f.texto),
  'la edad la sigue contestando su propia cuenta, sin saber del motivo',
  `${f.nivel} · ${f.texto}`);

seccion('§2bis · y el color lo decide la causa, no sólo la edad');
const CAIDA = { corto: 'la fuente no responde', largo: 'x' };
check(nivelDeGP('fresco', CAIDA) === 'viejo',
  'con la fuente caída, rojo aunque el dato de ayer se vea fresco',
  nivelDeGP('fresco', CAIDA));
check(nivelDeGP('tibio', CAIDA) === 'viejo', 'y también desde tibio');
for (const n of ['fresco', 'tibio', 'viejo', 'sinMedir'])
  check(nivelDeGP(n, null) === n,
    `sin causa, el color lo sigue decidiendo la edad: ${n} se queda en ${n}`,
    nivelDeGP(n, null));

// ══════════════════════════════════════════════════════════════════════════
seccion('§3 · el servidor escribe el motivo sin tocar el dato');
// ══════════════════════════════════════════════════════════════════════════
const DATO_BUENO = {
  obras: { '0112': { total: 1 }, '0114': { total: 2 } }, parserVersion: 6,
  ultimaActualizacion: '2026-12-04T14:00:58.306Z', ultimaSemana: 'S2026-49',
};

const conBase = async (previo, ok, motivo) => {
  const semilla = { 'global/gp_construct': { ...DATO_BUENO } };
  if (previo !== undefined) semilla['global/gp_construct'].ultimoIntento = previo;
  const base = baseFalsa(semilla);
  const fn = (() => {
    const { fuenteDe } = require('./extraer-de-app.cjs');
    const { cuerpo } = fuenteDe(ARCHIVO_FN, ['anotarIntentoDeGP']);
    // Se inyecta `require`, no `admin`: el cierre extraído YA declara
    // `const admin = require("firebase-admin")`, y pasarlo además como
    // parámetro lo declara dos veces. Es el mismo trato que da `montar`.
    return new Function('require', 'console',
      `"use strict";\n${cuerpo}\nreturn anotarIntentoDeGP;`)(
        (m) => m === 'firebase-admin' ? base.admin : require(m),
        { error() {}, log() {} });
  })();
  const r = await fn(ok, motivo);
  return { base, r, doc: base.docs.get('global/gp_construct') };
};

(async () => {
  const falla = await conBase(undefined, false, 'login en GP: HTTP 502');
  check(falla.doc.ultimoIntento && falla.doc.ultimoIntento.ok === false,
    'una corrida fallida deja anotado que falló', JSON.stringify(falla.doc.ultimoIntento || null));
  check(falla.doc.ultimoIntento.motivo === 'login en GP: HTTP 502',
    'con el motivo tal cual', String(falla.doc.ultimoIntento.motivo));
  check(falla.doc.ultimoIntento.fallosSeguidos === 1,
    'y el contador empieza en uno', String(falla.doc.ultimoIntento.fallosSeguidos));

  // La mitad que de verdad importa: el dato viejo NO se toca. Lo que falló fue
  // traer uno nuevo, no el que ya había.
  for (const k of ['obras', 'parserVersion', 'ultimaActualizacion', 'ultimaSemana']) {
    const igual = JSON.stringify(falla.doc[k]) === JSON.stringify(DATO_BUENO[k]);
    check(igual, `y \`${k}\` queda intacto: lo que falló fue traer uno nuevo`,
      igual ? '' : `cambió a ${JSON.stringify(falla.doc[k])}`);
  }

  const septima = await conBase({ ok: false, motivo: 'x', fallosSeguidos: 6 },
    false, 'login en GP: HTTP 502');
  check(septima.doc.ultimoIntento.fallosSeguidos === 7,
    'el séptimo fallo seguido cuenta siete, no uno',
    String(septima.doc.ultimoIntento.fallosSeguidos));

  const buena = await conBase({ ok: false, motivo: 'x', fallosSeguidos: 6 }, true, '');
  check(buena.doc.ultimoIntento.ok === true && buena.doc.ultimoIntento.fallosSeguidos === 0,
    'y una corrida buena limpia el contador: si no, la pantalla acusaría para siempre',
    JSON.stringify(buena.doc.ultimoIntento));
  check(buena.doc.ultimoIntento.motivo === '',
    'sin arrastrar el motivo viejo, que ya no es cierto', JSON.stringify(buena.doc.ultimoIntento.motivo));

  // ══════════════════════════════════════════════════════════════════════════
  seccion('§4 · y las dos mitades, juntas');
  // ══════════════════════════════════════════════════════════════════════════
  // Lo que el servidor escribió, metido tal cual en la cuenta de la pantalla.
  // El acuerdo se ejecuta, no se declara: el 2026-11-26 un acuerdo declarado
  // entre estas dos capas costó un botón que no servía.
  const comoEnProduccion = await conBase({ ok: false, motivo: 'login en GP: HTTP 502', fallosSeguidos: 6 },
    false, 'ninguna de las 7 obras respondió: 0112 login en GP: HTTP 502');
  const dice = porQueNoSeActualiza(comoEnProduccion.doc.ultimoIntento);
  check(dice && /7 intentos/.test(dice.corto),
    'lo que el servidor escribió al séptimo fallo, la pantalla lo lee como siete intentos',
    dice ? dice.corto : 'NO DIJO NADA');
  check(dice && dice.largo.includes('ninguna de las 7 obras respondió'),
    'y el motivo llega entero hasta el detalle que ve el usuario',
    dice ? dice.largo.slice(0, 80) : '');

  const traslaBuena = await conBase(comoEnProduccion.doc.ultimoIntento, true, '');
  check(porQueNoSeActualiza(traslaBuena.doc.ultimoIntento) === null,
    'y en cuanto la fuente vuelve, la pantalla se calla sola',
    JSON.stringify(traslaBuena.doc.ultimoIntento));

  // ══════════════════════════════════════════════════════════════════════════
  seccion('§5 · la pantalla llama a esa cuenta, no a una copia suya');
  // ══════════════════════════════════════════════════════════════════════════
  const app = fs.readFileSync(ARCHIVO_APP, 'utf8');
  check(/const causa = porQueNoSeActualiza\(gpUltimoIntento\);/.test(app),
    'el chip pregunta por la cuenta extraída');
  check(/gpUltimoIntento: \(gpData && gpData\.ultimoIntento\) \|\| null,/.test(app),
    'y el motivo se DERIVA del documento, no se guarda en un estado aparte');

  // ══════════════════════════════════════════════════════════════════════════
  seccion('§6 · y el trabajo diario la llama por sus dos caminos');
  // ══════════════════════════════════════════════════════════════════════════
  // Una función correcta que nadie llama no arregla nada, y aquí son DOS
  // caminos con dos argumentos distintos: el `catch` siempre anota fallo, y el
  // camino bueno anota lo que de verdad pasó —una corrida parcial no es buena,
  // porque el consolidado ya mezcla dos fechas—.
  const fn = fs.readFileSync(ARCHIVO_FN, 'utf8');
  check(/await anotarIntentoDeGP\(false, e && e\.message\);/.test(fn),
    'el camino de fallo anota el motivo del error',
    /anotarIntentoDeGP\(false/.test(fn) ? '' : 'NO LA LLAMA');
  check(/await anotarIntentoDeGP\(sinError, sinError \? "" :/.test(fn),
    'y el camino bueno anota `sinError`, no un `true` tecleado',
    /anotarIntentoDeGP\(true/.test(fn) ? 'anota un `true` fijo' : '');
  check((fn.match(/anotarIntentoDeGP\(/g) || []).length === 3,
    'y son exactamente esos dos sitios más la declaración: ni uno nuevo sin mirar',
    `${(fn.match(/anotarIntentoDeGP\(/g) || []).length} apariciones`);

  console.log(`\n${fallas === 0 ? 'VERDE' : `ROJO · ${fallas} en rojo`} — ${fallas === 0
    ? 'un dato viejo manda a llamar a quien opera la fuente, no a apretar un botón.'
    : 'el tablero vuelve a publicar la edad y a callarse la causa.'}\n`);
  process.exit(fallas === 0 ? 0 : 1);
})().catch(e => {
  noArranco([`el banco reventó: ${e && e.stack ? e.stack : e}`], 'functions/index.js');
});
