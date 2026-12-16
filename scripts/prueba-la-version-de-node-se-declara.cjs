#!/usr/bin/env node
// LA VERSIÓN DE NODE SE DECLARA, Y LA QUE CORRE SE COMPARA CONTRA ELLA
//
// ── DE DÓNDE SALE ───────────────────────────────────────────────────────────
// El (c) del #70, el barrido de lo que los bancos heredan del ambiente:
// «no hay `.nvmrc` ni `engines` y 47 bancos ejecutan lo que parsean».
//
// Medido el 2026-12-16: `functions/package.json` declara **node 22**, que es
// lo que Cloud Functions corre de verdad. La raíz **no declaraba nada**, y la
// suite corría en **26**. O sea que los bancos que extraen y EJECUTAN código
// de `functions/index.js` lo estaban midiendo en un Node distinto del que lo
// va a correr en producción, y eso no constaba en ningún lado.
//
// ── QUÉ AFIRMA, Y QUÉ NO PUEDE AFIRMAR ──────────────────────────────────────
// Afirma que la versión está **declarada** y que la que corre la cumple. No
// afirma —no puede— que el código se comporte igual en las dos: para eso
// habría que correr la suite dos veces, en dos Nodes. Lo que hace es que esa
// distancia deje de ser invisible: se mide, se nombra y se imprime.
//
// Un banco que midiera «la suite pasa» sin decir en qué Node pasó está
// afirmando sobre un ambiente que nadie declaró. La diferencia entre 22 y 26
// no es teórica para este repo: 47 bancos hacen `new Function` sobre fuente
// del producto, así que el parser y el motor SON el instrumento.
//
// Uso:
//   node scripts/prueba-la-version-de-node-se-declara.cjs
//   node scripts/prueba-la-version-de-node-se-declara.cjs --contraprueba

'use strict';

require('./reloj.cjs');

const path = require('path');
const fs = require('fs');

const raiz = path.resolve(__dirname, '..');
const noArranco = require('./no-arranco.cjs');
noArranco.vigilarExcepciones('package.json');

const PKG = process.env.ARCHIVO_PKG || path.join(raiz, 'package.json');
const PKG_FN = path.join(raiz, 'functions/package.json');
const NVMRC = path.join(raiz, '.nvmrc');
const CP = require('./contraprueba.cjs');

const MUTANTES = [
  { nombre: 'la raíz deja de declarar con qué Node se corre',
    de: `  "engines": {\n    "node": ">=22"\n  },`,
    a:  `` },
  { nombre: 'la raíz declara un rango que EXCLUYE al Node de producción',
    de: `    "node": ">=22"`,
    a:  `    "node": ">=26"` },
];

if (!process.env.SIN_CONTRAPRUEBA) {
  CP.exigirAnclajes(MUTANTES, fs.readFileSync(PKG, 'utf8'),
    { archivo: PKG, callado: !!process.env.CALLADO });
}

if (process.argv.includes('--contraprueba') && !process.env.SIN_CONTRAPRUEBA) {
  const s = CP.correr({ mutaciones: MUTANTES, src: fs.readFileSync(PKG, 'utf8'),
    archivo: PKG, extension: '.json',
    comoCorrer: (ruta) => ({ args: [], env: { ARCHIVO_PKG: ruta, CALLADO: '1' } }) });
  process.exit(CP.veredicto(s, MUTANTES.length));
}

let fallas = 0;
const check = (ok, titulo, detalle = '') => {
  console.log(`${ok ? ' ok ' : 'FALLA'}  ${titulo}${detalle ? '  ·  ' + detalle : ''}`);
  if (!ok) fallas++;
};

// `>=22` → 22. Es el único operador que este repo usa, y se niega ante
// cualquier otro en vez de adivinar: una comparación de versiones a medias
// diría «cumple» sobre un rango que no entendió.
const minimoDe = (rango) => {
  const m = /^\s*>=\s*(\d+)/.exec(String(rango || ''));
  if (!m) return null;
  return Number(m[1]);
};
const mayorDe = (v) => Number(String(v || '').replace(/^v/, '').split('.')[0]) || null;

const leer = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

console.log('\n── LA VERSIÓN DE NODE SE DECLARA ──\n');

const pkg = leer(PKG);
const pkgFn = leer(PKG_FN);
if (!pkg) noArranco(['no se pudo leer package.json'], 'package.json');
if (!pkgFn) noArranco(['no se pudo leer functions/package.json'], 'functions/package.json');

console.log('§1 · está declarada');
const rango = pkg.engines && pkg.engines.node;
check(!!rango, 'la raíz declara `engines.node`: con qué Node se corre esto no se hereda',
  rango || 'NO LO DECLARA');
const minimo = minimoDe(rango);
check(minimo !== null,
  'y lo declara en la forma que este banco sabe comparar (`>=N`), no en una que adivinaría',
  rango ? `«${rango}»` : '');

console.log('\n§2 · la que corre la cumple');
const corriendo = mayorDe(process.version);
check(corriendo !== null, 'se pudo leer la versión que corre', process.version);
check(minimo === null || corriendo === null || corriendo >= minimo,
  `el Node que corre la suite cumple lo declarado`,
  `corre ${process.version} · declarado ${rango}`);

console.log('\n§3 · y no excluye al Node de producción');
// Lo que de verdad importa: los bancos extraen y EJECUTAN código de
// `functions/index.js`, que en producción corre en el Node que declara
// `functions/package.json`. Si el rango de la raíz lo excluyera, estaríamos
// declarando que medimos en un ambiente donde ese código no puede correr.
const deProd = mayorDe(pkgFn.engines && pkgFn.engines.node);
check(deProd !== null, 'functions declara su Node, que es el que corre en producción',
  (pkgFn.engines && pkgFn.engines.node) || 'NO LO DECLARA');
check(minimo === null || deProd === null || deProd >= minimo,
  'y el rango de la raíz lo INCLUYE: se puede medir en el mismo Node que produce',
  `producción ${deProd} · mínimo declarado ${minimo}`);

console.log('\n§4 · y el `.nvmrc` no contradice lo declarado');
const nvmrc = fs.existsSync(NVMRC) ? mayorDe(fs.readFileSync(NVMRC, 'utf8').trim()) : null;
check(nvmrc !== null, 'hay `.nvmrc`: con qué versión se desarrolla tampoco se hereda',
  nvmrc === null ? 'NO HAY' : String(nvmrc));
check(nvmrc === null || minimo === null || nvmrc >= minimo,
  'y la que pide cumple el rango de la raíz: dos declaraciones que no se contradicen',
  `.nvmrc ${nvmrc} · mínimo ${minimo}`);

console.log('\n§5 · la distancia que queda, dicha en voz alta');
// Esto NO es una falla: es el límite de lo que la suite mide, y lo que no se
// puede medir se dice. 47 bancos hacen `new Function` sobre fuente del
// producto, así que el motor de JavaScript ES el instrumento; medir el código
// de las funciones en un Node y correrlo en otro es una diferencia real que
// esta suite no cubre.
if (corriendo !== null && deProd !== null && corriendo !== deProd) {
  console.log(`      la suite mide en Node ${corriendo} y las funciones corren en Node ${deProd}:`);
  console.log(`      una conducta que difiera entre los dos NO la caza esta suite.`);
  console.log(`      Para cubrirlo habría que correrla dos veces, una por versión.`);
} else {
  console.log('      la suite corre en el mismo Node que producción: no hay distancia que decir');
}
check(true, 'la distancia entre el Node que mide y el que produce queda impresa, no supuesta',
  corriendo === deProd ? 'son el mismo' : `mide en ${corriendo}, produce en ${deProd}`);

console.log(`\n${fallas === 0 ? 'VERDE' : `ROJO · ${fallas} en rojo`} — ${fallas === 0
  ? 'con qué Node se mide está escrito, y lo que no se cubre está dicho.'
  : 'la versión de Node vuelve a heredarse del que corra la suite.'}\n`);
process.exit(fallas === 0 ? 0 : 1);
