"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const Excel = require("exceljs");
const g = require("../lib/igf-diario-grafica");
const f = require("../lib/dashboard-arr-forecast");
const finance = require("../lib/igf-diario-monthly-financials");

test("Compras abre el periodo CDMX, no el mes guardado; solo restaura la planta", () => {
  const src = fs.readFileSync("frontend-dashboard/components/ComprasClient.tsx", "utf8");
  const fn = src.slice(src.indexOf("function comprasCurrentPeriod"), src.indexOf("export function ComprasClient"))
    .replace("(date: Date)", "(date)").replace("(): number | null", "()")
    .replace(" as { plantaId?: unknown }", "");
  const ctx = { localStorage: { getItem: () => '{"plantaId":7,"year":2026,"month":10}' }, COMPRAS_SHEET_KEY: "test" };
  vm.runInNewContext(fn, ctx);
  assert.equal(ctx.readSavedPlanta(), 7);
  assert.equal(ctx.comprasCurrentPeriod(new Date("2026-12-01T05:59:59Z")).month, 11);
  assert.equal(ctx.comprasCurrentPeriod(new Date("2026-12-01T06:00:00Z")).month, 12);
  assert.equal(ctx.comprasCurrentPeriod(new Date("2027-01-01T06:00:00Z")).year, 2027);
  assert.match(src, /setMonth\(Number\(e.target.value\)\)/);
});

test("HG de referencia usa fechas emparejadas, admite cero capturado y excluye ausencia", () => {
  const sales = [{ fecha: "2026-11-29", kg: 100 }, { fecha: "2026-11-30", kg: 50 },
    { fecha: "2026-11-28", kg: 100 }, { fecha: "2026-11-15", kg: 50 }];
  const compras = new Map([["2026-11-29", { hgKilos: 20, costoKg: 12, fleteKg: 2 }],
    ["2026-11-28", { hgKilos: 0 }], ["2026-11-30", { hgKilos: null }],
    ["2026-11-15", { hgKilos: 900 }]]);
  const ref = g.matchedHgReference(sales, compras, "2026-11-30");
  assert.equal(ref.dias, 2);
  assert.equal(ref.ratio, .1);
  const input = [{ fecha: "2026-11-30", ventaKg: 100 }, { fecha: "2026-12-01", ventaKg: 200 },
    { fecha: "2026-12-02", ventaKg: 200, hgKilos: 0, hgImporte: 0 },
    { fecha: "2026-12-03", ventaKg: 0 }];
  const got = g.projectMissingMonthHg(input, "2026-12-01", ref);
  assert.equal(got.used, 1);
  assert.equal(got.rows[1].hgImporte, -280);
  assert.equal(got.rows[1].hgEstimado, true);
  assert.equal(got.rows[0], input[0]);
  assert.equal(got.rows[2], input[2]);
  assert.equal(got.rows[3], input[3]);
  assert.equal(g.matchedHgReference([], compras, "2026-11-30"), null);
});

test("01/12 arranca proyectado y no consume venta del día sin cerrar", () => {
  const seven = n => new Array(7).fill(n);
  const p = g.materializePlantMonth({
    year: 2026, month: 12, plant: "Acapulco", project: true, corteYmd: "2026-12-01", ignoreCutoffSales: true,
    casaTon: new Map([["2026-12-01", 1]]), comTon: new Map([["2026-12-01", 1]]),
    projection: { byPlant: new Map([["Acapulco", { promVentaCasa: seven(26), promVentaComisionista: seven(34), promDescTotal: seven(-.08) }]]) },
  });
  assert.equal(p.points[0].venta_kg, 60000);
  assert.equal(p.points[0].estado, "proyectado");
  assert.equal(p.points.length, 31);
});

test("Excel de noviembre incluye 8 t reales del 30, su C&D, y conserva un día sin captura en blanco", async () => {
  const name = "Acapulco", plants = [name];
  const dates = ["2026-11-28", "2026-11-29", "2026-11-30"];
  const mk = (items) => dates.map((fecha, i) => ({ fecha, day: 28 + i, byPlant: items[i] == null ? {} : { [name]: items[i] } }));
  const canal = { plants, cutoffDay: 31, byDate: mk([null, { CASA: 70, COMISIONISTA: 50 }, { CASA: 3.25, COMISIONISTA: 4.75 }]) };
  const v = f.actualExportTons({ plants, cutoffDay: 31, forecastByPlant: new Map(), byDate: mk([null, 120, 8]) }, canal);
  const rate = -1600 / 8000;
  const d = { plants, cutoffDay: 31, byDate: mk([null, -0.23, rate]) };
  const c = { plants, cutoffDay: 31, byDate: mk([null, null, {
    CASA: { kg:3250, monto:300, montoCaptured:true },
    COMISIONISTA: { kg:4750, monto:-1900, montoCaptured:true },
  }]) };
  const wb = new Excel.Workbook();
  const opts = { closedExport: true, omitTotProvincia: true, ventaCanal: canal, pronosticoProjection: { corteYmdStr: "2026-11-30" } };
  f.hojaA(wb, v, 2026, 11, null, "2026-11-30", "2026-12-01", opts);
  f.hojaB(wb, d, v, 2026, 11, "2026-11-30", "2026-12-01", c, opts);
  const reloaded = new Excel.Workbook();
  await reloaded.xlsx.load(await wb.xlsx.writeBuffer());
  const venta = reloaded.getWorksheet("Provincia Venta Diaria");
  const com = reloaded.getWorksheet("Provincia Comisiones");
  assert.notEqual(typeof venta.getCell("B2").value, "number");
  assert.notEqual(typeof com.getCell("B2").value, "number");
  assert.ok(Math.abs(venta.getCell("B4").value - 8) < 1e-8);
  assert.ok(Math.abs(venta.getCell("J4").value + venta.getCell("K4").value - 8) < 1e-8);
  assert.ok(Math.abs(venta.getCell("B6").value - 128) < 1e-8);
  assert.ok(Math.abs(com.getCell("B4").value * 8000 + 1600) < 1e-8);
  assert.ok(Number.isFinite(com.getCell("B6").value));
});

test("IGF Diario del mes exporta los 31 días y las referencias; no pone cero en una ausencia", async () => {
  const wb = new Excel.Workbook();
  const financeRow = { operativosImporte: 250, corporativosImporte: 100, impuestosFederalesImporte: 50 };
  const days = Array.from({ length: 31 }, (_, i) => ({
    fecha: "2026-12-" + String(i + 1).padStart(2, "0"), ventaKg: 100, precio: 20, costoKg: 10,
    fleteKg: 2, cdKg: -1, hgKilos: i === 3 ? null : 10, hgImporte: i === 3 ? null : -120, hgEstimado: i !== 3, inhabil: false,
  }));
  f.appendIgfMonthProjection(wb, { corte_ymd: "2026-12-01", rows: [{ empresa: "Acapulco", habiles: 31, financials: financeRow,
    financial_days: days, hg_reference: { desde: "2026-11-17", hasta:"2026-11-30" }, expense_reference: "2026-11" }] });
  const reloaded = new Excel.Workbook();
  await reloaded.xlsx.load(await wb.xlsx.writeBuffer());
  const ws = reloaded.getWorksheet("IGF Diario Proyección");
  assert.equal(ws.getCell("A5").value, "2026-12-01");
  assert.equal(ws.getCell("A35").value, "2026-12-31");
  assert.equal(ws.getCell("B5").value, "PROYECTADO");
  assert.match(ws.getCell("P5").value, /HG estimado.*Gasto de referencia: 2026-11/);
  assert.ok(Math.abs(ws.getCell("O5").value - (820 - 400/31)) < 1e-8);
  assert.equal(ws.getCell("O8").value, null);
  assert.equal(ws.getCell("A36").value, "TOTAL MES");
  assert.equal(ws.getCell("C36").value, 3100);
  assert.equal(ws.getCell("O36").value, null);
});

test("la fuente de gastos se limita al mes abierto, respeta el presupuesto y no guarda datos", async () => {
  const src = fs.readFileSync("server.js", "utf8");
  const fn = src.slice(src.indexOf("async function loadIgfMonthWithExpenseSources"), src.indexOf('app.get("/api/dashboard/igf-diario-acumulado"'));
  let calls = [];
  let corte = "2026-12-01";
  const c = {
    require: () => finance,
    dashboardArrForecast: { plantsEquivalent: (a,b) => a === b },
    igfDiarioGrafica: { loadIgfDiarioAcumulado: async () => ({ corte_ymd: corte, rows: ["A","B","C"].map(empresa => ({ empresa, financials: { ventaKg: 1000 } })) }) },
    igfDiarioGastosDesglose: { listMonth: async (_,y,m) => { calls.push([y,m]); return m === 12
      ? [{ plant_code:"A", componentes: { impuestos_federales: 0 } }]
      : [{ plant_code:"A", componentes: { impuestos_federales:50 } },{ plant_code:"B", componentes: { impuestos_federales:100 } }];
    }, publicRow: x => x },
  };
  vm.runInNewContext(fn, c);
  const p = await c.loadIgfMonthWithExpenseSources({}, { year:2026, month:12 });
  assert.deepEqual(calls, [[2026,12],[2026,11]]);
  assert.equal(p.rows[0].financials.impuestosFederalesImporte, 0);
  assert.equal(p.rows[0].expense_reference, undefined);
  assert.equal(p.rows[1].expense_reference, "2026-11");
  assert.equal(p.rows[1].financials.impuestosFederalesImporte, 100);
  assert.equal(p.rows[2].financials.impuestosFederalesImporte, null);
  corte = "2027-01-01"; calls = [];
  const prior = await c.loadIgfMonthWithExpenseSources({}, { year:2026, month:12 });
  assert.deepEqual(calls, [[2026,12]]);
  assert.equal(prior.rows[1].expense_reference, undefined);
});
