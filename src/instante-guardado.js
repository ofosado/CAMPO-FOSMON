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
// ── POR QUÉ SIGUE EN SU PROPIO MÓDULO ─────────────────────────────────────
//
// Salió de `App.jsx` para que `src/ot.jsx` pudiera usarla sin importar de
// vuelta —`App.jsx` importa `ot.jsx`, así que la vuelta no se puede—, y las
// Órdenes de Trabajo se retiraron el 2026-12-11. **Ese motivo ya no existe, y
// el módulo se queda igual**, por lo que el viaje dejó: la decisión tiene UNA
// casa, y moverla de vuelta sería churn con su propio riesgo sobre 162 bancos
// en verde.
//
// Lo que de verdad valió del #107 no fue el módulo: fue que para moverlo hubo
// que enseñarle a la extracción de los bancos a seguir un `import`, y eso sigue
// en pie. Dos intentos se revirtieron —2026-11-17 y 2026-12-03— midiendo cada
// vez cuántos bancos caían, hasta que el número bajó de 52 a 12 y de 12 a cero.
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
