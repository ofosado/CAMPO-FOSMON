#!/usr/bin/env node
// EL SERVICE WORKER NO SE QUEDA CON LAS PETICIONES DE FIRESTORE
//
// ── DE DÓNDE SALE ───────────────────────────────────────────────────────────
// El #23 decía: «`networkTimeoutSeconds: 5` del service worker afecta toda
// lectura de Firestore, no sólo la que se pensó». Medido el 2026-11-26 con el
// inspector de red, resultó peor y distinto: la regla **no afectaba ninguna
// lectura**, porque las lecturas del SDK son POST y `registerRoute` sin método
// se registra sólo para GET. Lo único que interceptaba eran los dos
// *backchannel* de WebChannel:
//
//   POST .../Firestore/Listen/channel?…&RID=14446              ← datos
//   GET  .../Firestore/Listen/channel?…&RID=rpc&TYPE=xmlhttp   ← backchannel
//   POST .../Firestore/Write/channel?…&RID=29293               ← datos
//   GET  .../Firestore/Write/channel?…&RID=rpc&TYPE=xmlhttp    ← backchannel
//
// Un *backchannel* existe para quedarse abierto esperando que el servidor
// empuje algo. Ponerle un plazo de 5 segundos es abortarlo cada 5 segundos y
// mandarlo a una caché que no tiene el dato.
//
// ── QUÉ AFIRMA ──────────────────────────────────────────────────────────────
// Nada de que un símbolo exista, y nada sobre el texto del archivo. Las reglas
// se EXTRAEN de `vite.config.js` y se EJECUTAN contra las cuatro URLs
// MEDIDAS: se comprueba que ninguna regla se quede con ellas.
//
// Y la mitad que impide el atajo: las URLs de los dos CDN **sí** tienen que
// casar. Sin eso, vaciar `runtimeCaching` dejaría este banco en verde — y
// borrar todas las reglas es otro defecto, no el arreglo de éste.
//
// Uso:
//   node scripts/prueba-el-service-worker-no-se-queda-con-firestore.cjs
//   node scripts/prueba-el-service-worker-no-se-queda-con-firestore.cjs --contraprueba

'use strict';

require('./reloj.cjs');

const path = require('path');
const fs = require('fs');

const raiz = path.resolve(__dirname, '..');
const noArranco = require('./no-arranco.cjs');
noArranco.vigilarExcepciones('vite.config.js');

const ARCHIVO = process.env.ARCHIVO_VITE || path.join(raiz, 'vite.config.js');
const CP = require('./contraprueba.cjs');

const MUTANTES = [
  { nombre: 'vuelve la regla que aborta el canal en vivo de Firestore cada 5 s',
    de: `        ]\n      }\n    })`,
    a:  `          {\n` +
        `            urlPattern: /^https:\\/\\/firestore\\.googleapis\\.com\\/.*/i,\n` +
        `            handler: 'NetworkFirst',\n` +
        `            options: { cacheName: 'firestore-cache', networkTimeoutSeconds: 5 }\n` +
        `          }\n        ]\n      }\n    })` },
  { nombre: 'la regla vuelve con otro nombre de host pero el mismo efecto',
    de: `        ]\n      }\n    })`,
    a:  `          {\n` +
        `            urlPattern: ({ url }) => url.host.endsWith('googleapis.com'),\n` +
        `            handler: 'NetworkFirst',\n` +
        `            options: { cacheName: 'todo-google' }\n` +
        `          }\n        ]\n      }\n    })` },
  // Esta mutación deja el archivo VÁLIDO a propósito: una que rompiera la
  // sintaxis haría que el banco no arrancara —salida 2— y eso no es «vi el
  // defecto». Lo que rompe es la semántica: la regla de cdnjs deja de casar,
  // así que SheetJS y jsPDF vuelven a no tener caché y el botón «Cargar
  // nómina» se queda pegado en una PWA instalada.
  { nombre: 'la regla de cdnjs deja de casar, y con ella se va el motivo de que exista',
    de: `            urlPattern: /^https:\\/\\/cdnjs\\.cloudflare\\.com\\/.*/i,`,
    a:  `            urlPattern: /^https:\\/\\/nadie\\.example\\/.*/i,` },
];

if (!process.env.SIN_CONTRAPRUEBA) {
  CP.exigirAnclajes(MUTANTES, fs.readFileSync(ARCHIVO, 'utf8'),
    { archivo: ARCHIVO, callado: !!process.env.CALLADO });
}

if (process.argv.includes('--contraprueba') && !process.env.SIN_CONTRAPRUEBA) {
  const s = CP.correr({ mutaciones: MUTANTES, src: fs.readFileSync(ARCHIVO, 'utf8'),
    archivo: ARCHIVO, extension: '.js',
    comoCorrer: (ruta) => ({ args: [], env: { ARCHIVO_VITE: ruta, CALLADO: '1' } }) });
  process.exit(CP.veredicto(s, MUTANTES.length));
}

// ── LAS REGLAS, EXTRAÍDAS Y EJECUTABLES ─────────────────────────────────────
// `vite.config.js` es un módulo ESM con `import`, así que no se puede
// `require`. Se corta por AST el valor de `runtimeCaching` y se evalúa: ahí
// dentro sólo hay literales —expresiones regulares, cadenas y aritmética—, que
// es justamente lo que hay que ejecutar para poder preguntarle a una regla si
// se queda con una URL.
const { parse } = require(path.join(raiz, 'node_modules/@babel/parser'));
const traverse = require(path.join(raiz, 'node_modules/@babel/traverse')).default;

const src = fs.readFileSync(ARCHIVO, 'utf8');
let fuenteDeLasReglas = null;
try {
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
  traverse(ast, {
    ObjectProperty(p) {
      if (p.node.key && (p.node.key.name || p.node.key.value) === 'runtimeCaching')
        fuenteDeLasReglas ||= src.slice(p.node.value.start, p.node.value.end);
    },
  });
} catch (e) {
  noArranco([`no se pudo leer \`vite.config.js\`: ${e.message}`], 'vite.config.js');
}
if (!fuenteDeLasReglas) noArranco(
  ['no se halló `runtimeCaching` en vite.config.js: sin esa lista no se sabe ' +
   'qué peticiones se queda el service worker, y afirmar que no se queda con ' +
   'Firestore sería afirmar sobre nada'], 'vite.config.js');

let REGLAS;
try {
  REGLAS = new Function(`"use strict"; return (${fuenteDeLasReglas});`)();
} catch (e) {
  noArranco([`\`runtimeCaching\` no se pudo evaluar: ${e.message}`], 'vite.config.js');
}
if (!Array.isArray(REGLAS)) noArranco(
  [`\`runtimeCaching\` no es una lista, es ${typeof REGLAS}`], 'vite.config.js');

// Workbox acepta una expresión regular o una función `({url, request}) => bool`.
// Las dos se interrogan igual: ¿esta regla se queda con esta petición?
const seQueda = (regla, url) => {
  const p = regla && regla.urlPattern;
  if (!p) return false;
  if (p instanceof RegExp) return p.test(url);
  if (typeof p === 'function') {
    try { return !!p({ url: new URL(url), request: { url } }); } catch { return false; }
  }
  if (typeof p === 'string') return url === p || url.startsWith(p);
  return false;
};
const quienSeQueda = (url) => REGLAS.filter(r => seQueda(r, url))
  .map(r => (r.options && r.options.cacheName) || r.handler || '(sin nombre)');

let fallas = 0;
const check = (ok, titulo, detalle = '') => {
  console.log(`${ok ? ' ok ' : 'FALLA'}  ${titulo}${detalle ? '  ·  ' + detalle : ''}`);
  if (!ok) fallas++;
};

console.log('\n── EL SERVICE WORKER NO SE QUEDA CON FIRESTORE ──\n');

// Las cuatro, copiadas del inspector de red del 2026-11-26. Los identificadores
// de sesión se acortaron; lo que importa es el host, la ruta y el `TYPE`.
const MEDIDAS = [
  { que: 'la lectura de documentos (POST, el canal de ida)',
    url: 'https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel'
       + '?VER=8&database=projects%2Fcampo-fosmon%2Fdatabases%2F(default)&RID=14446&CVER=22&zx=yxtropcgc6lb&t=1' },
  { que: 'el backchannel de lectura (GET, el que debe quedarse abierto)',
    url: 'https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel'
       + '?VER=8&database=projects%2Fcampo-fosmon%2Fdatabases%2F(default)&RID=rpc&AID=0&CI=0&TYPE=xmlhttp&zx=bzyd09fh6os2&t=1' },
  { que: 'la escritura (POST)',
    url: 'https://firestore.googleapis.com/google.firestore.v1.Firestore/Write/channel'
       + '?VER=8&database=projects%2Fcampo-fosmon%2Fdatabases%2F(default)&RID=29293&CVER=22&zx=1d04rvogojwv&t=1' },
  { que: 'el backchannel de escritura (GET)',
    url: 'https://firestore.googleapis.com/google.firestore.v1.Firestore/Write/channel'
       + '?VER=8&database=projects%2Fcampo-fosmon%2Fdatabases%2F(default)&RID=rpc&AID=0&CI=0&TYPE=xmlhttp&zx=p83jstnas0ut&t=1' },
];

console.log('§1 · ninguna regla se queda con las cuatro peticiones medidas');
for (const { que, url } of MEDIDAS) {
  const quienes = quienSeQueda(url);
  check(quienes.length === 0, que,
    quienes.length ? `se la queda: ${quienes.join(', ')}` : 'pasa a la red');
}

console.log('\n§2 · y tampoco el dominio, por si alguien lo escribe más ancho');
for (const url of [
  'https://firestore.googleapis.com/',
  'https://firestore.googleapis.com/v1/projects/campo-fosmon/databases/(default)/documents/obras/0112',
  'https://firestore.googleapis.com/google.firestore.v1.Firestore/BatchGetDocuments',
]) {
  const quienes = quienSeQueda(url);
  check(quienes.length === 0, url.replace('https://firestore.googleapis.com', '…').slice(0, 64),
    quienes.length ? `se la queda: ${quienes.join(', ')}` : 'pasa a la red');
}

console.log('\n§3 · lo que SÍ se cachea sigue cacheándose');
// Sin esta sección, vaciar la lista entera dejaría el banco en verde. Los dos
// CDN traen SheetJS y jsPDF: sin su regla, en PWA instalada el botón «Cargar
// nómina» se queda pegado en spinner — que es por lo que esas reglas existen.
for (const [que, url] of [
  ['cdnjs (SheetJS y jsPDF)', 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'],
  ['jsdelivr', 'https://cdn.jsdelivr.net/npm/algo@1.0.0/dist/algo.min.js'],
]) {
  const quienes = quienSeQueda(url);
  check(quienes.length > 0, `${que} sí tiene regla`,
    quienes.length ? quienes.join(', ') : 'NINGUNA REGLA LA TOMA');
}

console.log('\n§4 · y ninguna regla le pone plazo a un canal que debe durar');
// El plazo en sí no es el defecto —`networkTimeoutSeconds` está bien para un
// recurso que se baja—; el defecto es ponérselo a una conexión cuya razón de
// ser es esperar. Se mide donde se puede medir: que ninguna regla con plazo
// alcance a las cuatro peticiones de arriba.
const conPlazo = REGLAS.filter(r => r.options && r.options.networkTimeoutSeconds);
const plazoQueAlcanza = conPlazo.filter(r => MEDIDAS.some(m => seQueda(r, m.url)));
check(plazoQueAlcanza.length === 0,
  `las ${conPlazo.length} regla(s) con plazo no alcanzan a ningún canal de Firestore`,
  plazoQueAlcanza.length
    ? plazoQueAlcanza.map(r => `${(r.options || {}).cacheName}: ${r.options.networkTimeoutSeconds}s`).join(', ')
    : conPlazo.length ? conPlazo.map(r => (r.options || {}).cacheName).join(', ') : 'ninguna tiene plazo');

console.log(`\n${fallas === 0 ? 'VERDE' : `ROJO · ${fallas} en rojo`} — ${fallas === 0
  ? 'el canal en vivo de Firestore llega al servidor sin que nadie lo corte.'
  : 'el service worker vuelve a cortar la conexión por la que llegan los datos.'}\n`);
process.exit(fallas === 0 ? 0 : 1);
