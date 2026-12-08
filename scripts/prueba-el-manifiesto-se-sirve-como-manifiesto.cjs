#!/usr/bin/env node
// CADA MANIFIESTO QUE SE SIRVE TIENE SU TIPO DECLARADO
//
// ── DE DÓNDE SALE ───────────────────────────────────────────────────────────
// El #64: «los dos manifiestos se sirven como `application/octet-stream`».
// Medido contra producción el 2026-11-26 con `curl`: 200 y
// `application/octet-stream`. Netlify no conoce `.webmanifest`, así que el
// tipo lo decidía su tabla y no el producto.
//
// ── QUÉ AFIRMA, Y POR QUÉ ASÍ ───────────────────────────────────────────────
// No afirma que `_headers` contenga un texto. Afirma el acoplamiento que de
// verdad importa: **cada `.webmanifest` que el build entrega tiene un renglón
// que le declara el tipo**. Los manifiestos se DESCUBREN —no se teclean aquí—
// recorriendo `public/` y sumando el que `vite-plugin-pwa` emite en la raíz.
// El día que alguien añada un tercero, este banco sale en rojo en vez de
// dejarlo salir como un montón de bytes.
//
// La vuelta también se mide: un renglón de `_headers` que apunte a un
// manifiesto que ya no existe es basura que nadie va a borrar, y hace creer
// que algo está cubierto.
//
// Uso:
//   node scripts/prueba-el-manifiesto-se-sirve-como-manifiesto.cjs
//   node scripts/prueba-el-manifiesto-se-sirve-como-manifiesto.cjs --contraprueba

'use strict';

require('./reloj.cjs');

const path = require('path');
const fs = require('fs');

const raiz = path.resolve(__dirname, '..');
const noArranco = require('./no-arranco.cjs');
noArranco.vigilarExcepciones('public/_headers');

const ARCHIVO = process.env.ARCHIVO_HEADERS || path.join(raiz, 'public/_headers');
const CP = require('./contraprueba.cjs');

const TIPO = 'application/manifest+json';

const MUTANTES = [
  { nombre: 'el manifiesto de la app se queda sin tipo declarado',
    de: `\n/manifest.webmanifest\n  Content-Type: application/manifest+json`,
    a:  `\n/manifest.webmanifest\n  X-Nada: nada` },
  { nombre: 'el de la sonda se queda sin tipo declarado',
    de: `/api/sonda/manifest.webmanifest\n  Content-Type: application/manifest+json`,
    a:  `/api/sonda/manifest.webmanifest\n  X-Nada: nada` },
  { nombre: 'se le declara el tipo de un JSON cualquiera, que no es el de un manifiesto',
    de: `\n/manifest.webmanifest\n  Content-Type: application/manifest+json`,
    a:  `\n/manifest.webmanifest\n  Content-Type: application/json` },
  { nombre: 'un renglón apunta a un manifiesto que no existe',
    de: `/api/sonda/manifest.webmanifest\n  Content-Type: application/manifest+json`,
    a:  `/api/sonda/manifest.webmanifest\n  Content-Type: application/manifest+json\n\n`
      + `/api/fantasma/manifest.webmanifest\n  Content-Type: application/manifest+json` },
];

if (!process.env.SIN_CONTRAPRUEBA) {
  CP.exigirAnclajes(MUTANTES, fs.readFileSync(ARCHIVO, 'utf8'),
    { archivo: ARCHIVO, callado: !!process.env.CALLADO });
}

if (process.argv.includes('--contraprueba') && !process.env.SIN_CONTRAPRUEBA) {
  const s = CP.correr({ mutaciones: MUTANTES, src: fs.readFileSync(ARCHIVO, 'utf8'),
    archivo: ARCHIVO, extension: '',
    comoCorrer: (ruta) => ({ args: [], env: { ARCHIVO_HEADERS: ruta, CALLADO: '1' } }) });
  process.exit(CP.veredicto(s, MUTANTES.length));
}

// ── `_headers` DE NETLIFY, LEÍDO ────────────────────────────────────────────
// El formato: una ruta en la columna 0, y debajo sus cabeceras sangradas.
// `#` es comentario. No se implementa más de lo que el archivo del repositorio
// usa, y lo que no se entienda sale como ruta malformada en vez de ignorarse.
const cabecerasDe = (texto) => {
  const porRuta = new Map();
  const malformadas = [];
  let actual = null;
  String(texto || '').split('\n').forEach((cruda, i) => {
    const linea = cruda.replace(/\s+$/, '');
    if (!linea.trim() || linea.trim().startsWith('#')) return;
    if (/^\S/.test(linea)) { actual = linea.trim(); porRuta.set(actual, new Map()); return; }
    const m = /^\s+([A-Za-z0-9-]+):\s*(.*)$/.exec(linea);
    if (!m || !actual) { malformadas.push({ renglon: i + 1, linea }); return; }
    porRuta.get(actual).set(m[1].toLowerCase(), m[2].trim());
  });
  return { porRuta, malformadas };
};

// ── LOS MANIFIESTOS QUE DE VERDAD SE ENTREGAN ───────────────────────────────
// `public/` se copia tal cual al build, así que lo que haya ahí se sirve. Y
// `vite-plugin-pwa` emite además el suyo en la raíz: su nombre se LEE de
// `vite.config.js` —`manifestFilename`— y por omisión es
// `manifest.webmanifest`. Tecleado aquí sería una tercera copia del nombre.
const bajo = (dir, prefijo = '') => {
  let salida = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) salida = salida.concat(bajo(path.join(dir, e.name), `${prefijo}/${e.name}`));
    else if (e.name.endsWith('.webmanifest')) salida.push(`${prefijo}/${e.name}`);
  }
  return salida;
};

const vite = fs.readFileSync(path.join(raiz, 'vite.config.js'), 'utf8');
const declarado = /manifestFilename\s*:\s*['"]([^'"]+)['"]/.exec(vite);
const DEL_PLUGIN = `/${declarado ? declarado[1] : 'manifest.webmanifest'}`;

let ENTREGADOS;
try {
  ENTREGADOS = [...new Set([...bajo(path.join(raiz, 'public')), DEL_PLUGIN])].sort();
} catch (e) {
  noArranco([`no se pudo recorrer \`public/\`: ${e.message}`], 'public');
}

let fallas = 0;
const check = (ok, titulo, detalle = '') => {
  console.log(`${ok ? ' ok ' : 'FALLA'}  ${titulo}${detalle ? '  ·  ' + detalle : ''}`);
  if (!ok) fallas++;
};

console.log('\n── CADA MANIFIESTO CON SU TIPO DECLARADO ──\n');

const { porRuta, malformadas } = cabecerasDe(fs.readFileSync(ARCHIVO, 'utf8'));

console.log('§1 · el archivo se entiende entero');
check(malformadas.length === 0,
  'no hay renglones que Netlify fuera a ignorar en silencio',
  malformadas.length ? malformadas.map(m => `r${m.renglon}: «${m.linea.trim()}»`).join(' · ') : '');
check(porRuta.size > 0, 'declara al menos una ruta', `${porRuta.size} ruta(s)`);

console.log('\n§2 · los manifiestos que el build entrega, cada uno con su tipo');
check(ENTREGADOS.length >= 2,
  'se encontraron los manifiestos del producto, no cero',
  ENTREGADOS.join(', '));
for (const ruta of ENTREGADOS) {
  const h = porRuta.get(ruta);
  const tipo = h && h.get('content-type');
  check(tipo === TIPO, `${ruta}`,
    tipo ? (tipo === TIPO ? tipo : `dice «${tipo}»`) : 'SIN renglón en _headers');
}

console.log('\n§3 · y ningún renglón habla de un manifiesto que no existe');
const fantasmas = [...porRuta.keys()]
  .filter(r => r.endsWith('.webmanifest') && !ENTREGADOS.includes(r));
check(fantasmas.length === 0,
  'todo renglón de `.webmanifest` apunta a un archivo que se sirve',
  fantasmas.length ? `sobran: ${fantasmas.join(', ')}` : '');

console.log(`\n${fallas === 0 ? 'VERDE' : `ROJO · ${fallas} en rojo`} — ${fallas === 0
  ? 'el producto dice de qué tipo es lo que sirve, en vez de dejárselo al proveedor.'
  : 'un manifiesto vuelve a salir como un montón de bytes sin nombre.'}\n`);
process.exit(fallas === 0 ? 0 : 1);
