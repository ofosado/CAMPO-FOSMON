// ── UNA FECHA SE IMPRIME SI SE PUEDE LEER, NO SI EL CAMPO ESTÁ ─────────────
//
// Cinco sitios imprimían una fecha guardada preguntando si el campo EXISTE, y
// ninguno preguntaba si se puede LEER. Son dos preguntas distintas y la
// diferencia sale impresa, de dos maneras:
//
//   «Invalid Date» — `new Date(x).toLocaleDateString()` sobre algo que no es
//       una fecha devuelve esa cadena, y la cadena se imprime. El lector ve
//       dos palabras en inglés donde esperaba un día.
//
//   Diez letras cualesquiera — `String(x).slice(0, 10)` era el respaldo de
//       los otros tres. Es peor que «Invalid Date» justamente porque NO se
//       ve roto: `"1762387200"` son diez dígitos, y un instante guardado por
//       error ya formateado —`"5/11/2026, 8:01:04 a.m."`— recorta a
//       `"5/11/2026,"`, que se lee como una fecha. Mal tipografiada, pero
//       fecha. Nadie va a reportar eso.
//
// Lo que cambia no es el formato de cada sitio —cada uno imprime el suyo y así
// se queda— sino QUIÉN decide si hay algo que imprimir. Esa decisión se
// escribe aquí una vez. Y cuando la respuesta es que no, la pantalla lo DICE:
// no se calla y no rellena.
//
// Ausente y «ilegible» no son el mismo estado y no se imprimen igual. Un campo
// que no está es que nunca se escribió; un campo que no se puede leer es que
// alguien escribió algo mal, y eso tiene a quién preguntarle.
//
// ── POR QUÉ ESTÁ EN SU PROPIO MÓDULO, Y POR QUÉ TARDÓ ──────────────────────
//
// Vivía en `App.jsx`, y por eso los dos sitios de `src/ot.jsx` que tienen el
// mismo defecto se quedaron sin arreglar: `App.jsx` importa `ot.jsx` (su
// renglón 13), así que `ot.jsx` no puede importar de vuelta. Copiar la
// decisión allá habría sido su sexta copia, en la rama que existía para
// unificarla.
//
// Se intentó el 2026-11-17 y se revirtió: la suite cayó de 134 en verde a 119.
// Se volvió a intentar el 2026-12-03 y también: 162 → 110, con 8 en rojo y 44
// sin arrancar. Las dos veces la causa fue la misma y no era el módulo — era
// que la extracción de los bancos no sabía seguir un `import`, así que todo
// banco cuyo cierre llegaba hasta `fechaLocalDeISO` se quedaba sin resolver.
// Arreglada la capa (2026-12-03) quedaron 13, y los 13 tenían su propio
// extractor. Cerrar ESO es lo que permitió esto.
export const fechaLocalDeISO = (txt) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(txt || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (isNaN(d.getTime()) || d.getMonth() !== Number(m[2]) - 1) return null;
  return d;
};

export const instanteGuardado = (v) => {
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v : null;
  if (!v) return null;
  // Una fecha SIN hora es un día del calendario, no un instante.
  // `Date.parse('2026-11-05')` da la medianoche UTC, que en México es el 4 a
  // las 18:00: imprimirla así adelanta el día entero. `fechaCierre` se guarda
  // en esa forma y el código viejo de ese sitio ya pasaba por aquí, así que
  // esto no es una precaución nueva — es no perder la que había.
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return fechaLocalDeISO(v);
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t) : null;
};
