const assert = require("node:assert/strict");
const fs = require("node:fs");
const { stripTypeScriptTypes } = require("node:module");
const path = require("node:path");
const test = require("node:test");

const component = fs.readFileSync(path.join(__dirname, "../frontend-dashboard/components/IgfForecastClient.tsx"), "utf8");

function section(start, end) {
  const i = component.indexOf(start);
  const j = component.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i);
  return component.slice(i, j);
}

// Execute the actual request handler and selectors in Node with a controlled API/state.
function harness(fetch, year = 2026, month = 12) {
  let state = null;
  const set = (value) => { state = typeof value === "function" ? value(state) : value; };
  const open = new Function("fetchIgfDiarioMargenDiario", "setMargenModal", "igfForecast",
    "token", "uploadDay", "versionAsOfCorte", "margenRequestRef", "margenDraft",
    stripTypeScriptTypes(
      section("function margenHistorialPeriodo", "function margenDraft")
      + section("  const openMargenDiario = ", "  const saveMargenDiario = ")
    ) + "\nreturn openMargenDiario;"
  )(fetch, set, { year, month }, "test-token", "2026-12-01", true, { current: 0 }, (day) => ({ ...day }));
  return { open, state: () => state, close: () => set(null) };
}

function pending() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const plant = { plant_code: "Puebla", empresa: "GT Puebla" };
const day = (fecha, data = {}) => ({ fecha, precio: 20, costo_kg: 12, flete_kg: 1, margen_bruto: 7, editable: true, ...data });

test("diciembre muestra cuatro fechas de noviembre, incluido domingo, usando la misma planta y corte", async () => {
  const calls = [];
  const h = harness(async (request) => {
    calls.push(request);
    return request.month === 11
      ? { days: [day("2026-11-30"), day("2026-11-26"), day("2026-11-29", { precio: 0, margen_bruto: 0 }), day("2026-11-27", { costo_kg: null, margen_bruto: null })] }
      : { corte: "2026-12-01", days: [day("2026-12-01")] };
  });
  await h.open(plant);
  await tick();
  assert.deepEqual(calls.map((r) => [r.year, r.month, r.plant_code, r.upload_day, r.version_as_of_corte]),
    [[2026, 11, "Puebla", "2026-12-01", true], [2026, 12, "Puebla", "2026-12-01", true]]);
  const { history, days, historyStatus } = h.state();
  assert.equal(historyStatus, "loaded");
  assert.deepEqual(history.map((item) => item.fecha), ["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"]);
  assert.deepEqual(history[1], { fecha: "2026-11-28", precio: null, costo: null, flete: null, margen: null });
  assert.equal(history[0].margen, null);
  assert.equal(history[2].precio, 0);
  assert.equal(history[2].margen, 0);
  assert.equal(history[3].editable, undefined);
  assert.deepEqual(days.map((d) => [d.fecha, d.editable]), [["2026-12-01", true]]);
});

test("enero solicita diciembre del año anterior y conserva los cuatro días aunque no haya datos", async () => {
  const calls = [];
  const h = harness(async (r) => { calls.push(r); return { corte: "2027-01-01", days: [] }; }, 2027, 1);
  await h.open(plant);
  await tick();
  assert.deepEqual(calls.map((x) => [x.year, x.month]), [[2026, 12], [2027, 1]]);
  assert.deepEqual(h.state().history.map((x) => x.fecha), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]);
  assert.ok(h.state().history.every((x) => x.margen === null));
});

test("el mes abierto no espera al histórico y sigue editable si esa consulta falla", async () => {
  const p = pending();
  const h = harness((r) => r.month === 11 ? p.promise : Promise.resolve({ days: [day("2026-12-01")] }));
  await h.open(plant);
  assert.equal(h.state().historyStatus, "loading");
  assert.equal(h.state().days[0].editable, true);
  p.reject(new Error("sin respuesta"));
  await tick();
  assert.equal(h.state().historyStatus, "error");
  assert.equal(h.state().error, null);
  assert.equal(h.state().days[0].editable, true);
});

test("una respuesta tardía no reabre la ventana ni mezcla plantas", async () => {
  const p = pending();
  const h = harness((r) => r.month === 11 && r.plant_code === "Puebla"
    ? p.promise
    : Promise.resolve({ days: r.month === 11 ? [day("2026-11-30", { precio: 19 })] : [] }));
  await h.open(plant);
  h.close();
  await h.open({ plant_code: "Morelos" });
  p.resolve({ days: [day("2026-11-30", { precio: 99 })] });
  await tick();
  assert.equal(h.state().plant, "Morelos");
  assert.equal(h.state().history[3].precio, 19);
});

test("el historial no tiene controles y las acciones de edición sólo usan borradores del mes", () => {
  const markup = section("Referen" + "cia del mes anterior · Solo lectura", "{margenModal.days.map((day) =>");
  assert.match(markup, /margenModal\.history\.map/);
  assert.doesNotMatch(markup, /<input|<button|onChange|onClick/);
  const save = section("  const saveMargenDiario = ", "  const applyMargenRange = ");
  assert.match(save, /for \(const day of margenModal\.days\)/);
  assert.match(save, /if \(!day\.editable\) continue/);
  assert.doesNotMatch(save, /margenModal\.history/);
  const range = component.slice(component.indexOf("  const applyMargenRange = "));
  assert.match(range.slice(0, 1700), /applyDraftField\(prev\.days,/);
});
