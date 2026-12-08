"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { normalizeRevision, selectAtCut, operatingTotal, monthComparison } = require("../lib/gasto-presupuesto-real");

const line = { key: "demo-01", bucket: "GASTOS_PLANTA", category: "Nómina", concept: "Concepto de prueba", amount: "100.00", source: "Fuente de prueba" };
const remaining = ["Rentas", "Servicios", "Taller", "Mantenimiento", "Gastos generales", "Impuestos planta"].map((category, i) =>
  ({ ...line, key: "extra-" + i, category, amount: "0.00" }));
const revision = { company: "EJEMPLO", month: "2026-12", effective: "2026-12-01", series: "SOLICITADO", coverage: "ORDINARIO", state: "ABIERTO", lines: [line, ...remaining] };

test("only the version effective at the cutoff is selected", () => {
  const versions = [{ version: 2, effective: "2026-12-15" }, { version: 1, effective: "2026-12-01" }];
  assert.equal(selectAtCut(versions, "2026-12-10").version, 1);
  assert.equal(selectAtCut(versions, "2026-12-15").version, 2);
  assert.equal(selectAtCut(versions, "2026-11-30"), null);
});

test("identical revisions have stable hashes independent of line order", () => {
  const second = { ...line, key: "demo-02", amount: "100" };
  const first = normalizeRevision({ ...revision, lines: [line, second, ...remaining] });
  const reordered = normalizeRevision({ ...revision, lines: [...remaining, second, line] });
  assert.equal(first.contentHash, reordered.contentHash);
  assert.equal(first.lines[0].amountCents, "10000");
  assert.notEqual(first.contentHash, normalizeRevision(revision).contentHash);
});

test("duplicate keys, invalid dates, unknown classifications and unsupported point attribution fail closed", () => {
  assert.throws(() => normalizeRevision({ ...revision, lines: [line, line] }), /duplicada/);
  assert.throws(() => normalizeRevision({ ...revision, effective: "2026-12-32" }), /Fecha inválida/);
  assert.throws(() => normalizeRevision({ ...revision, lines: [{ ...line, bucket: "NO_EXISTE" }] }), /Grupo/);
  assert.throws(() => normalizeRevision({ ...revision, lines: [{ ...line, bucket: "PUNTO_DE_VENTA", channel: "CASA" }] }), /Campo/);
});

test("budgets reject liability rows and preserve documented zero", () => {
  assert.throws(() => normalizeRevision({ ...revision, lines: [{ ...line, bucket: "PASIVO" }] }), /Grupo/);
  const { lines } = normalizeRevision({ ...revision, lines: [line, { ...line, bucket: "SIN_ASIGNAR", key: "demo-02", amount: "0.00" }, ...remaining] });
  assert.equal(operatingTotal(lines), "10000");
  assert.equal(lines[1].amountCents, "0");
});

test("explicit series, scope and state distinguish otherwise identical snapshots", () => {
  assert.throws(() => normalizeRevision({ ...revision, series: undefined }), /Serie/);
  assert.throws(() => normalizeRevision({ ...revision, coverage: undefined }), /Alcance/);
  assert.throws(() => normalizeRevision({ ...revision, state: "EJERCIDO" }), /Estado/);
  assert.notEqual(normalizeRevision(revision).contentHash, normalizeRevision({ ...revision, series: "REFERENCIA_AJUSTADA" }).contentHash);
});

test("month change shows missing categories as unknown, and never forges percentage from zero", () => {
  const a = { totalCents: "250", lines: [{ category: "Nómina", amountCents: "200" }, { category: "Taller", amountCents: "50" }] };
  const b = { totalCents: "100", lines: [{ category: "Nómina", amountCents: "100" }, { category: "Rentas", amountCents: "0" }] };
  const m = monthComparison(a,b,"2026-11");
  assert.equal(m.comparable, false);
  assert.equal(m.deltaCents, null);
  assert.equal(m.deltaPct, null);
  assert.deepEqual(m.categories,[
    {category:"Nómina", before:"100",after:"200",deltaCents:"100",deltaPct:100},
    {category:"Rentas", before:"0",after:null,deltaCents:null,deltaPct:null},
    {category:"Taller", before:null,after:"50",deltaCents:null,deltaPct:null},
  ]);
  assert.equal(monthComparison(a,null,"2026-11"),null);
});
const { moduleAccess } = require("../lib/gasto-presupuesto-real");
const policy = {
  companyPlantIds: new Map([["DEMO_A", 45], ["DEMO_B", 46], ["DEMO_A_2", 45]]),
  admins: new Set(["101", "102"]),
  regionalReaders: new Set(["103", "104"]),
  uploaders: new Set(["101"]),
};

test("regional read, access administration and revision upload are independent", () => {
  const a = moduleAccess({ id: 101, active: true, role: "ZP" }, policy);
  const b = moduleAccess({ id: 102, active: true, role: "GA" }, policy);
  const regional = moduleAccess({ id: 103, active: true, role: "ZP" }, policy);
  assert.deepEqual(a, { manage: true, upload: true, companies: ["DEMO_A", "DEMO_B", "DEMO_A_2"] });
  assert.deepEqual(b, { ...a, upload: false });
  assert.deepEqual(regional, { ...a, manage: false, upload: false });
});

test("existing global roles and missing plant do not grant module access", () => {
  assert.deepEqual(moduleAccess({ id: 505, active: true, role: "ZP" }, policy), { manage: false, upload: false, companies: [] });
  assert.deepEqual(moduleAccess({ id: 101, active: false }, policy), { manage: false, upload: false, companies: [] });
});

test("a GG cannot receive another plant even with an erroneous grant", () => {
  const gg = { id: 505, active: true, role: "GG", plantId: 45 };
  assert.deepEqual(moduleAccess(gg, policy, ["DEMO_B"]), { manage: false, upload: false, companies: ["DEMO_A", "DEMO_A_2"] });
  assert.equal(moduleAccess({ ...gg, plantId: null }, policy, ["DEMO_B"]).companies.length, 0);
});

test("a direct grant is limited to the official catalog and does not confer admin or upload", () => {
  assert.deepEqual(moduleAccess({ id: 502, active: true, role: "GA" }, policy, ["DEMO_B", "UNKNOWN"]), { manage: false, upload: false, companies: ["DEMO_B"] });
});

const { registerRoutes } = require("../lib/gasto-presupuesto-real");
function appHarness(companyScope, debt = "balance", omitCurrentCategory = null) {
  const routes = new Map();
  const app = Object.fromEntries(["get", "put", "post"].map((method) => [method, (url, _auth, handler) => routes.set(method + " " + url, handler)]));
  const policy = { companyPlantIds: { E7: 1, E8: 2, E9: 3, E10: 4, E12: 5, E13: 6, E15: 7 }, admins: [], regionalReaders: [] };
  const history = [];
  const client = { release() {}, async query(sql, bind) {
    history.push({ sql, bind });
    if (sql.includes("FROM public.usuarios")) return { rows: [{ id: 500, active: true, plantId: companyScope, role: "GG" }] };
    if (sql.includes("FROM public.gpr_reader_grant")) return { rows: [] };
    if (sql.includes("FROM public.gpr_revision WHERE")) {
      if (bind[1] === "2026-11-01") {
        return { rows: [{ id: bind[3] === "SOLICITADO" ? "32" : "34", version: 1, effective: "2026-11-01" }] };
      }
      return { rows: [{ id: "33", version: 1, effective: "2026-12-01", source: "prueba.xlsx", state: "ABIERTO" }] };
    }
    if (sql.includes("FROM public.gpr_revision_line")) return { rows: [
      { key: "p", category: "Nómina", bucket: "GASTOS_PLANTA", amountCents: {32:"40", 33:"50", 34:"75"}[bind[0]] },
      ...remaining.map((l) => ({ ...l, amountCents: "0" })),
    ].filter((line) => bind[0] !== "33" || line.category !== omitCurrentCategory) };
    if (sql.includes("FROM public.gpr_liability_cut")) return { rows: debt === "missing" ? [] : [
      { id: "55", cut:"2026-11-30", version:1, source:"Acta de prueba", zero:debt === "zero" },
    ] };
    if (sql.includes("FROM public.gpr_liability_line")) return { rows: debt === "zero" ? [] : [
      { key:"l", originMonth:null, payable:"PAGABLE", amountCents:"20" },
    ] };
    throw new Error("Unexpected database access");
  } };
  const sheets = [];
  const xlsx = {utils: {
    book_new() { return {}; }, aoa_to_sheet(rows) { return rows; }, book_append_sheet(_book, rows, name) { sheets.push([name, rows]); },
  }, write() { return "fixture"; } };
  registerRoutes(app, { pool: { connect: async () => client }, auth() {}, allowSession: (auth) => !!auth, config: JSON.stringify(policy), xlsx });
  async function call(method, path, query = {}) {
    const res = { statusCode: 200, value: null, set() {}, status(code) { this.statusCode = code; return this; }, json(value) { this.value = value; return this; } };
    await routes.get(method + " /api/dashboard/gasto-presupuesto-real" + path)({ dashboardAuth: { actor_id: 500 }, query }, res);
    return res;
  }
  return { call, history, sheets };
}

test("report and Excel use the same server scope and reject a foreign company before reading revisions", async () => {
  const { call, history } = appHarness(2);
  const query = { company: "E7", month: "2026-12", cut: "2026-12-12" };
  assert.equal((await call("get", "/report", query)).statusCode, 403);
  assert.equal((await call("get", "/export", query)).statusCode, 403);
  assert.ok(history.every((item) => !item.sql.includes("FROM public.gpr_revision")));
});

test("an approved single-company report exports separate budget and liability sheets", async () => {
  const { call, sheets } = appHarness(2);
  const query = { company: "E8", month: "2026-12", cut: "2026-12-12" };
  assert.equal((await call("get", "/report", query)).value.totalCents, "50");
  assert.equal((await call("get", "/export", query)).value.filename, "gasto-presupuesto-E8-2026-12-solicitado-ordinario-v1.xlsx");
  assert.deepEqual(sheets.map(([name]) => name), ["Corte", "Presupuesto", "Pasivos", "Variacion mensual"]);
  assert.equal(sheets[1][1][1][4], 0.5);
  assert.equal(sheets[2][1][4][4], 0.2);
});


test("month comparison uses the same series and scope, and never substitutes the prior same-month revision", async () => {
  const { call, history } = appHarness(2);
  const args = { company:"E8", month:"2026-12", cut:"2026-12-12", series:"SOLICITADO", coverage:"ORDINARIO" };
  const { value } = await call("get","/report",args);
  assert.equal(value.monthly.deltaCents, "10");
  assert.equal(value.varianceCents, null);
  assert.equal(value.liabilities.cut, "2026-11-30");
  assert.equal(value.liabilities.lines[0].originMonth, null);
  assert.deepEqual(history.filter((h) => h.sql.includes("FROM public.gpr_revision WHERE")).map((h) => h.bind.slice(3)),
    [["SOLICITADO","ORDINARIO"],["SOLICITADO","ORDINARIO"]]);
  assert.equal((await call("get","/report",{...args,series:"REFERENCIA_AJUSTADA"})).value.monthly.deltaCents,"-25");
});

test("certified zero liabilities are not missing, and do not depend on the budget series", async () => {
  const q = { company:"E8", month:"2026-12", cut:"2026-12-12", series:"AUTORIZADO" };
  assert.equal((await appHarness(2,"zero").call("get","/report",q)).value.liabilities.totalCents,"0");
  assert.equal((await appHarness(2,"missing").call("get","/report",q)).value.liabilities,null);
});


test("ordinary imports require source rows for all seven rubros and accept an explicit zero", () => {
  assert.throws(() => normalizeRevision({ ...revision, lines: [line] }), /ordinario incompleto/);
  assert.throws(() => normalizeRevision({ ...revision, lines: revision.lines.filter((l) => l.category !== "Gastos generales") }), /Faltan rubros: Gastos generales/);
  const regular = normalizeRevision({ ...revision, lines: [{...line, category:"NOMINA"}, ...remaining] });
  assert.equal(regular.lines.find((l) => l.key === line.key).category, "Nómina");
  assert.equal(regular.lines.find((l) => l.category === "Mantenimiento").amountCents, "0");
  // Full-coverage source catalogs are not inferred from the ordinary template.
  assert.doesNotThrow(() => normalizeRevision({ ...revision, coverage:"COMPLETO", lines:[line] }));
});

test("a pre-existing incomplete revision shows detail but no false total or Excel variation", async () => {
  const { call, sheets } = appHarness(2,"balance","Gastos generales");
  const q = { company:"E8", month:"2026-12", cut:"2026-12-12" };
  const {value} = await call("get","/report",q);
  assert.equal(value.totalCents,null);
  assert.equal(value.monthly.comparable,false);
  assert.equal(value.monthly.deltaCents,null);
  assert.equal(value.monthly.categories.find((i) => i.category === "Nómina").deltaCents,"10");
  assert.deepEqual(value.coverageIssues,["E8 · Gastos generales"]);
  assert.equal((await call("get","/export",q)).statusCode,200);
  const meta = new Map(sheets.find(([name]) => name === "Corte")[1]);
  assert.equal(meta.get("Cambio mensual (MXN)"),null);
  assert.equal(meta.get("Presupuesto al corte (MXN)"),null);
  assert.match(meta.get("Cobertura de la revisión"),/Incompleta/);
});

test("a missing company contribution in a consolidated category is not a saving", () => {
  const a = { totalCents:"800", parts:["A","B"], lines:[
    {company:"A",category:"Nómina",amountCents:"100"}, {company:"B",category:"Nómina",amountCents:"200"},
    {company:"A",category:"Gastos generales",amountCents:"500"},
  ]};
  const b = { totalCents:"900", parts:["A","B"], lines:[
    {company:"A",category:"Nómina",amountCents:"100"}, {company:"B",category:"Nómina",amountCents:"200"},
    {company:"A",category:"Gastos generales",amountCents:"500"}, {company:"B",category:"Gastos generales",amountCents:"100"},
  ]};
  const m=monthComparison(a,b,"2026-11");
  assert.equal(m.comparable,false);
  assert.equal(m.deltaCents,null);
  assert.deepEqual(m.categories.map(({after,deltaCents})=>[after,deltaCents]), [[null,null],["300","0"]]);
});
