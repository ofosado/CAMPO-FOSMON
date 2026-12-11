// ── SACAR CÓDIGO VIVO DE `src/App.jsx`, Y DECIRLO EN VOZ ALTA ──────────────
//
// Los bancos y los guiones de medición no reimplementan lo que mide la app: lo
// sacan del archivo y lo EJECUTAN. Una medición que copia la cuenta se está
// comprobando contra sí misma.
//
// Sacar por nombre tiene una consecuencia conocida: el día que alguien renombra
// el símbolo, la herramienta deja de encontrar lo que iba a ejercitar. Para los
// BANCOS eso ya estaba resuelto —salen con 2 y la suite grita—, pero los
// GUIONES DE MEDICIÓN no están en la suite, así que nadie los ve morir.
//
// Y sí murieron: `medir-evidencia-para-migrar.cjs` buscaba `fotosDeSub` y
// `medir-fotos.cjs` buscaba `conFotos` dentro de `FotosCliente`; las dos cosas
// cambiaron de nombre y de sitio en la unificación de evidencia, y los dos
// guiones llevaban semanas sin arrancar. Importa porque son la herramienta con
// la que se decide una escritura a producción: el día que alguien quiera medir
// antes de migrar se encuentra el guion muerto, y la tentación va a ser migrar
// sin medir.
//
// Este módulo es el sitio único por donde se pide. Dos cosas a cambio:
//
//   1. Resuelve las dependencias. Pedir `evidenciaDeObra` trae consigo los
//      helpers de nivel superior que usa, sin que el guion los enumere. Una
//      lista de dependencias tecleada a mano es una copia más que mantener.
//   2. La petición queda ESCRITA en una llamada reconocible, y por eso
//      `prueba-herramientas-de-medicion-viven.cjs` puede recorrer los guiones,
//      leer qué pide cada uno y exigirlo de verdad — sin repetir la lista.
//
// Cuando algo no está, se lanza `SimboloPerdido` con los nombres. Quien lo
// atrape decide si eso es un 2 (un banco) o un mensaje y un 2 (un guion); lo
// que no puede pasar es seguir con un hueco.

'use strict';

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const ARCHIVO = path.join(RAIZ, 'src/App.jsx');
const ARCHIVO_FUNCIONES = path.join(RAIZ, 'functions/index.js');

class SimboloPerdido extends Error {
  constructor(faltantes, donde) {
    super(`No se pudo extraer de ${donde}: ` + faltantes.map(n => `\`${n}\``).join(', '));
    this.name = 'SimboloPerdido';
    this.faltantes = faltantes;
    this.archivo = donde;
  }
}

// Lo que no hay que buscar en el archivo porque lo pone el motor. Se toma del
// propio `globalThis` más lo del navegador, que en Node no existe pero el
// código de la app nombra. No se repite la lista de `verificar-ambito.cjs`:
// aquí sobra ser generoso —un falso global sólo provoca un `is not defined` al
// ejecutar, que es ruidoso— mientras que allá un falso global ESCONDE un
// defecto, y por eso aquella es la estricta.
const DEL_MOTOR = new Set(Object.getOwnPropertyNames(globalThis).concat([
  'window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'fetch',
  'alert', 'confirm', 'prompt', 'console', 'setTimeout', 'clearTimeout',
  'setInterval', 'clearInterval', 'requestAnimationFrame', 'FileReader', 'Blob',
  'File', 'FormData', 'Image', 'URL', 'URLSearchParams', 'XMLHttpRequest',
  'Event', 'CustomEvent', 'AbortController', 'crypto', 'btoa', 'atob',
  'structuredClone', 'performance', 'location', 'history', 'matchMedia',
  'undefined', 'arguments',
]));

const _cache = new Map();

function indexar(archivo) {
  if (_cache.has(archivo)) return _cache.get(archivo);
  const { parse } = require(path.join(RAIZ, 'node_modules/@babel/parser'));
  const traverse = require(path.join(RAIZ, 'node_modules/@babel/traverse')).default;
  const src = fs.readFileSync(archivo, 'utf8');
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });

  // Sólo nivel superior del módulo. Un `const` dentro de un componente no es
  // un símbolo del que se pueda depender: hoy está y mañana se mueve, que es
  // exactamente lo que le pasó a `conFotos`.
  const decl = new Map();
  traverse(ast, {
    VariableDeclarator(p) {
      if (p.node.id.type !== 'Identifier' || !p.node.init) return;
      if (p.scope.parent) return;
      if (decl.has(p.node.id.name)) return;
      decl.set(p.node.id.name, {
        nombre: p.node.id.name, inicio: p.node.start,
        fuente: `const ${p.node.id.name} = ${src.slice(p.node.init.start, p.node.init.end)};`,
      });
    },
    FunctionDeclaration(p) {
      if (!p.node.id || p.scope.parent?.parent) return;
      if (decl.has(p.node.id.name)) return;
      decl.set(p.node.id.name, {
        nombre: p.node.id.name, inicio: p.node.start,
        fuente: src.slice(p.node.start, p.node.end),
      });
    },
    // Las clases faltaban, y el hueco se notaba al revés de como se esperaría:
    // no al pedir una —eso daba `SimboloPerdido`, que es ruidoso— sino al pedir
    // la función que la USA. `mensajeFalloSnapshot` lee los campos de un
    // `ErrorSnapshot`; sin esto, el cierre transitivo dejaba el nombre fuera y
    // el banco reventaba con un `is not defined` a media corrida.
    ClassDeclaration(p) {
      if (!p.node.id || p.scope.parent?.parent) return;
      if (decl.has(p.node.id.name)) return;
      decl.set(p.node.id.name, {
        nombre: p.node.id.name, inicio: p.node.start,
        fuente: src.slice(p.node.start, p.node.end),
      });
    },
  });

  // Los identificadores libres de un trozo: los que usa y no declara. Se
  // calcula parseando el trozo, no leyéndolo con una expresión regular — una
  // regular contaría nombres de propiedad y cadenas.
  const memo = new Map();
  const libresDe = (fuente) => {
    if (memo.has(fuente)) return memo.get(fuente);
    const sub = parse(fuente, { sourceType: 'module', plugins: ['jsx'] });
    const libres = new Set();
    traverse(sub, {
      ReferencedIdentifier(p) {
        const n = p.node.name;
        if (DEL_MOTOR.has(n)) return;
        if (p.scope.hasBinding(n, true)) return;
        libres.add(n);
      },
    });
    memo.set(fuente, libres);
    return libres;
  };

  // ── DE DÓNDE VIENE LO QUE ESTE ARCHIVO IMPORTA ──────────────────────────
  // Sólo módulos del repo (`./…`, `../…`), y sólo el nombre local: con eso el
  // cierre transitivo de `fuenteDe` puede seguir la pista cuando un símbolo
  // que hace falta no se declara aquí. Un paquete de `node_modules` no entra:
  // ésos son del motor y no se extraen.
  const importado = new Map();
  traverse(ast, {
    ImportDeclaration(p) {
      const de = p.node.source.value;
      if (!de.startsWith('.')) return;
      const destino = resolverModulo(path.dirname(archivo), de);
      if (!destino) return;
      for (const e of p.node.specifiers) {
        if (e.type === 'ImportSpecifier') importado.set(e.local.name, destino);
      }
    },
  });

  // ── EL PELIGRO QUE HAY QUE VIGILAR ANTES DE SEGUIR UN IMPORT ────────────
  // Un módulo con estado mutable de nivel superior NO se puede re-emitir como
  // un puñado de declaraciones: `let PREFIJO = null` de `src/rutas-org.js` es
  // una variable que alguien reasigna en tiempo de ejecución, y extraerla
  // suelta da una copia que nadie reasigna. Por esto se abandonó el intento
  // del 2026-11-17 de seguir imports. Ahora no se abandona: se MIDE, y el
  // módulo que tenga estado mutable se niega en voz alta.
  let mutable = null;
  traverse(ast, {
    VariableDeclaration(p) {
      if (p.scope.parent) return;
      if (p.node.kind === 'const') return;
      mutable ||= `${p.node.kind} ${p.node.declarations.map(d => d.id.name || '?').join(', ')}`;
    },
  });

  const idx = { decl, libresDe, importado, mutable, archivo };
  _cache.set(archivo, idx);
  return idx;
}

// `./instante-guardado` → la ruta real. El repositorio escribe los imports sin
// extensión, así que se prueban las que usa.
function resolverModulo(dir, especificador) {
  const base = path.resolve(dir, especificador);
  for (const f of [base, `${base}.js`, `${base}.jsx`, path.join(base, 'index.js')]) {
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return null;
}

// El CÓDIGO de los símbolos pedidos y de todo lo que necesitan, en el orden
// del archivo, listo para pegar dentro de un `new Function`.
//
// Existe aparte de `deArchivo` porque hay bancos que no pueden conformarse con
// los símbolos ya ejecutables: tienen que pegar este cuerpo JUNTO a un trozo
// que vive DENTRO de un componente —`Captura.addFoto`, `App.evid`— y que por
// eso `deArchivo` no puede devolver. Hasta hoy esos bancos armaban el cuerpo
// con una lista tecleada a mano, y la lista era la segunda copia: el
// 2026-10-26 `fechaDeTimestamp` pasó a apoyarse en `fechaEnZonaObra` y TRES
// bancos —`reglas-evidencia`, `anular-no-borra`, `plazo-multianual`—
// reventaron con un `is not defined` a media corrida, después de que su propia
// comprobación de completitud diera la cosecha por buena. Nombrar lo que se
// quiere está bien; nombrar lo que eso necesita es mantener una copia del
// grafo de dependencias, y las copias se desincronizan.
//
// `tolerante` es para el banco cuya contraprueba QUITA un símbolo a propósito
// y quiere que la aserción salga ROJA en lugar de que el banco no arranque.
// Por omisión un símbolo raíz ausente es `SimboloPerdido`.
//
// `excluir` son los nombres que el banco va a INYECTAR como parámetro en vez de
// dejar que vengan del archivo: la paleta cambiada por un proxy, o el símbolo
// que una contraprueba sustituye para preguntar de dónde sale un número. Tienen
// que quedar FUERA del cuerpo —si se declaran dentro, la declaración gana sobre
// el parámetro y la sustitución no se nota—, y además no deben arrastrar sus
// propias dependencias, que sólo existían para ellos.
function fuenteDe(archivo, nombres, { tolerante = false, excluir = [] } = {}) {
  const pedidos = [].concat(nombres).flat();
  const fuera = new Set([].concat(excluir).flat());
  const donde = path.relative(RAIZ, archivo);
  const raizIdx = indexar(archivo);
  const { libresDe } = raizIdx;

  // ── EL ÍNDICE SIGUE LOS IMPORTS DEL REPO ────────────────────────────────
  //
  // Hasta el 2026-12-01 el índice era de UN archivo, así que una cuenta que
  // se mudara a su propio módulo se llevaba consigo a todos los bancos cuyo
  // cierre llegaba hasta ella: al mover `fechaLocalDeISO` e `instanteGuardado`
  // a `src/instante-guardado.js`, la suite pasó de 162 en verde a **110 en
  // verde, 8 en rojo y 44 sin arrancar**. Y el módulo compartido es la única
  // forma de que un segundo archivo use una decisión de `App.jsx` cuando no
  // puede importar de vuelta — el caso que lo provocó fue `ot.jsx`, que se
  // retiró el 2026-12-11; la capa se queda porque el problema no era suyo.
  //
  // El parche era declarar el módulo banco por banco (`modulos: [...]`), y eso
  // es una segunda copia del grafo de dependencias: 52 sitios que hay que
  // acordarse de actualizar. Esto lo resuelve en la capa: cuando el cierre
  // necesita un nombre que el archivo no declara pero SÍ importa de un módulo
  // del repo, se indexa ese módulo y se sigue.
  //
  // `rango` mantiene el orden: lo del módulo se declara ANTES de lo del
  // archivo que lo importa, porque de ahí cuelga. Dentro de un mismo archivo
  // manda el orden del archivo, como siempre.
  const decl = new Map();
  for (const [n, d] of raizIdx.decl) decl.set(n, { ...d, rango: 0 });
  const negados = [];
  const dichos = new Set();
  // ── QUÉ GANA CUANDO EL BANCO DOBLA ALGO QUE ESTO PUEDE RESOLVER ─────────
  // Gana el doble, siempre. Un banco que pasa un nombre por `excluir` está
  // diciendo «de éste me encargo yo», y traerlo además del módulo lo declara
  // dos veces: el 2026-12-03 eso dejó sin arrancar a
  // `prueba-partidas-extraordinarias`, que dobla `CASO` a propósito, con
  // «Identifier 'CASO' has already been declared». La decisión no es de
  // comodidad: el doble existe para acotar lo que el banco mide, y la
  // extracción no tiene por qué saber qué está midiendo.
  const seguir = (nombre, idx, rango) => {
    if (fuera.has(nombre)) return null;
    // Primero, declarado en ESE mismo módulo. Es el caso de `fechaLocalDeISO`,
    // que vive al lado de `instanteGuardado` y de la que ésta cuelga: sin este
    // renglón el cierre se paraba en el primer salto y salía un
    // `is not defined` a media corrida, que es peor que un símbolo perdido
    // porque no dice qué falta.
    if (idx !== raizIdx) {
      const propio = idx.decl.get(nombre);
      if (propio) { decl.set(nombre, { ...propio, rango, idx }); return idx; }
    }
    const destino = idx.importado.get(nombre);
    if (!destino) return null;
    const mod = indexar(destino);
    if (mod.mutable) {
      // Sin el corte, el mismo nombre se niega una vez por cada rama del
      // cierre que pasa por él, y el aviso se vuelve ilegible.
      const yaDicho = `${nombre}@${destino}`;
      if (dichos.has(yaDicho)) return null;
      dichos.add(yaDicho);
      negados.push(`\`${nombre}\` viene de ${path.relative(RAIZ, destino)}, que tiene `
        + `estado mutable de nivel superior (\`${mod.mutable}\`): re-emitirlo daría `
        + `una copia que nadie reasigna, así que no se sigue`);
      return null;
    }
    const d = mod.decl.get(nombre);
    if (!d) return null;
    decl.set(nombre, { ...d, rango, idx: mod });
    return mod;
  };
  for (const n of pedidos) if (!decl.has(n)) seguir(n, raizIdx, -1);

  const faltan = pedidos.filter(n => !decl.has(n));
  if (faltan.length && !tolerante) throw new SimboloPerdido(faltan, donde);

  // Cierre transitivo. Lo que no esté declarado arriba y no sea del motor se
  // deja pasar: si de verdad hacía falta, al ejecutar sale un `is not
  // defined`, que es ruidoso y señala el renglón. Pararse aquí sería negarse a
  // extraer un helper por un identificador que ninguna de sus ramas usa.
  const necesarios = new Map();
  const pendientes = pedidos.filter(n => !fuera.has(n));
  while (pendientes.length) {
    const n = pendientes.pop();
    if (necesarios.has(n)) continue;
    // El nombre puede estar declarado aquí, o venir de un módulo del repo que
    // este archivo importa. En el segundo caso se indexa y se sigue; y si lo
    // que hace falta está más adentro, se sigue otra vez desde allá.
    let d = decl.get(n);
    if (!d) { seguir(n, raizIdx, -1); d = decl.get(n); }
    if (!d) continue;
    necesarios.set(n, d);
    const suIdx = d.idx || raizIdx;
    const suRango = (d.rango || 0) - 1;
    for (const libre of libresDe(d.fuente)) {
      if (fuera.has(libre)) continue;
      if (!decl.has(libre)) seguir(libre, suIdx, suRango);
      if (decl.has(libre)) pendientes.push(libre);
    }
  }

  // En el orden en que están en el archivo: ahí se declaran antes de usarse, y
  // reordenar por el grafo rompería las referencias mutuas que sí funcionan por
  // izado. `rango` va antes: lo que viene de un módulo importado se declara
  // antes que lo del archivo que lo importa, porque de ahí cuelga.
  const piezas = [...necesarios.values()]
    .sort((a, b) => ((a.rango || 0) - (b.rango || 0)) || (a.inicio - b.inicio));
  const cuerpo = piezas.map(d => d.fuente).join('\n\n');

  return {
    cuerpo, piezas, faltan, negados,
    presentes: pedidos.filter(n => decl.has(n) && !fuera.has(n)),
  };
}

// El cuerpo que un trozo EXTRAÍDO POR SITIO necesita para ejecutarse, sin que
// el banco enumere nada.
//
// `fuenteDe` sirve cuando el banco sabe qué pedir. Esto es para el otro caso, y
// es el que se desincroniza: un trozo que vive DENTRO de un componente —el
// argumento de un `useEffect`, un `logout`— no se puede pedir por nombre, así
// que se saca por dónde vive, y entonces hay que darle de comer. Hasta hoy esos
// bancos tecleaban a mano los símbolos de módulo que el trozo usa, que es la
// misma segunda copia del grafo contra la que existe este módulo. Y falló igual:
// el 2026-11-12 el efecto de cargar obras adoptó `veTodasLasObras` —para dejar
// de contar las obras de tres maneras— y `prueba-alta-de-organizacion` salió NO
// ARRANCÓ con un `is not defined`, sin medir nada y por una causa ajena a todo
// lo que mide.
//
// Es tolerante a propósito: lo que el trozo nombra y no está declarado arriba
// son sus propias variables locales. Lo que de verdad falte sale como `is not
// defined` al ejecutar, ruidoso y con renglón.
//
// `excluir` son los nombres que el banco INYECTA con un doble: tienen que
// quedar fuera del cuerpo —si se declaran dentro, la declaración de verdad pisa
// al doble y el banco mide la app en lugar de medir con su doble— y tampoco
// arrastran sus dependencias.
//
// Un trozo extraído por sitio viene en una de dos formas: una EXPRESIÓN —la
// flecha de un `useEffect`, un `logout`— o una LISTA DE SENTENCIAS —el `try`
// que resuelve la organización dentro de `handleLogin`—. Las dos se envuelven
// en una flecha asíncrona, por dos razones: para que el parser las acepte tal
// como salieron del archivo, y para que lo que el trozo DECLARA quede atado. Lo
// que declara es suyo; pedirlo al archivo sería inventarle una carencia.
function cierreDe(fuente, { archivo = ARCHIVO, excluir = [] } = {}) {
  const { libresDe } = indexar(archivo);
  let libres;
  try { libres = libresDe(`(async () => (${fuente}))`); }
  catch { libres = libresDe(`(async () => { ${fuente} })`); }
  return fuenteDe(archivo, [...libres], { tolerante: true, excluir }).cuerpo;
}

// El fuente de un módulo ESM del proyecto, listo para pegar dentro de la caja
// de un banco: sin los `export`, que es lo único que estorba.
//
// Existe desde el 2026-11-25, cuando `archivoEnCotea` salió a su propio módulo
// para que dos archivos compartieran UNA copia. El extractor no sigue
// imports —se intentó, y traer de más cambió la caja de bancos que no habían
// pedido nada—, así que el banco que necesita lo importado lo pide aquí, a la
// vista, en vez de que el andamiaje lo decida por él.
//

// Pide símbolos de un archivo del repo y devuelve un objeto con ellos, ya
// ejecutables, con sus dependencias de nivel superior resueltas.
// El último argumento puede ser `{ modulos: ['src/archivo-en-cotea.js'] }`:
// módulos ESM del repo que el fuente extraído IMPORTA y que hay que pegar
// delante. Se pide a la vista y no se deduce, porque seguir imports solo no
// se puede hacer bien —hay módulos con estado mutable de nivel superior— y un
// índice que trae de más cambia la caja de quien no pidió nada.
// ── EL PRELUDIO QUE LE FALTA A UN BANCO CON EXTRACTOR PROPIO ───────────────
//
// Doce bancos indexan `App.jsx` por su cuenta: sacan un trozo por DÓNDE vive
// —el prólogo de un componente, el cuerpo de un `useEffect`— y le arman el
// preludio con las declaraciones de módulo que ese trozo usa. Ninguno pasa por
// `fuenteDe`, así que ninguno hereda el seguimiento de imports, y el día que
// una cuenta se mudó a su propio módulo los doce se quedaron sin resolverla.
//
// Reescribirles el extractor es otra rama. Lo que necesitan es UN renglón: el
// fuente de las declaraciones que su trozo necesita y que **no están en su
// archivo** porque viven en un módulo del repo que ese archivo importa.
//
// Se construye con `fuenteDe` y se queda sólo con lo que vino de fuera
// (`rango < 0`): así el seguimiento de imports, la negativa ante un módulo con
// estado mutable y la decisión de que gana el doble del banco valen aquí
// también, sin una segunda implementación que se desincronice.
//
// `libres` son los identificadores que el trozo usa y no declara. No hace
// falta que estén completos: `fuenteDe` cierra transitivamente.
function preludioDeModulos(archivo, libres, { excluir = [] } = {}) {
  const pedidos = [...new Set([].concat(libres).flat())];
  if (!pedidos.length) return '';
  const { piezas } = fuenteDe(archivo, pedidos, { tolerante: true, excluir });
  return piezas.filter(p => (p.rango || 0) < 0).map(p => p.fuente).join('\n\n');
}


function deArchivo(archivo, ...nombres) {
  // La opción `modulos` ya no existe: hasta el 2026-12-01 había que declararle
  // a mano qué módulos del repo importaba el fuente extraído, y eso es una
  // segunda copia del grafo de dependencias. `fuenteDe` los sigue sola, y se
  // niega en voz alta ante un módulo con estado mutable de nivel superior, que
  // era el único caso por el que no se podía seguir.
  const ultimo = nombres[nombres.length - 1];
  if (ultimo && !Array.isArray(ultimo) && typeof ultimo === 'object') nombres.pop();
  const pedidos = nombres.flat();
  const { cuerpo } = fuenteDe(archivo, pedidos);
  const devuelve = `return { ${pedidos.join(', ')} };`;
  return new Function(`"use strict";\n${cuerpo}\n${devuelve}`)();
}

// De `src/App.jsx`. Es la llamada que `prueba-herramientas-de-medicion-viven`
// reconoce y ejercita, así que los guiones de medición piden por aquí.
const deApp = (...nombres) => deArchivo(ARCHIVO, ...nombres);

// De `functions/index.js`. Existe porque hay cuentas escritas DOS veces —una
// por despliegue, sin build compartido— y la única forma de exigir que
// coincidan es correr las dos. Ver el preámbulo de `diasSinCapturaDe` allá.
const deFunciones = (...nombres) => deArchivo(ARCHIVO_FUNCIONES, ...nombres);

// El cuerpo en texto, de `src/App.jsx`, para los bancos que además tienen que
// pegar un trozo de dentro de un componente.
const fuenteDeApp = (nombres, opciones) => fuenteDe(ARCHIVO, nombres, opciones);

module.exports = {
  deApp, deFunciones, deArchivo, fuenteDe, fuenteDeApp, cierreDe, preludioDeModulos,
  SimboloPerdido, ARCHIVO, ARCHIVO_FUNCIONES,
};
