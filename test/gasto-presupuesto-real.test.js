"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { normalizeRevision, selectAtCut, operatingTotal } = require("../lib/gasto-presupuesto-real");

const line = { key: "demo-01", bucket: "GASTOS_PLANTA", concept: "Concepto de prueba", amount: "100.00", source: "Fuente de prueba" };
const revision = { company: "EJEMPLO", month: "2026-12", effective: "2026-12-01", lines: [line] };

test("only the version effective at the cutoff is selected", () => {
  const versions = [{ version: 2, effective: "2026-12-15" }, { version: 1, effective: "2026-12-01" }];
  assert.equal(selectAtCut(versions, "2026-12-10").version, 1);
  assert.equal(selectAtCut(versions, "2026-12-15").version, 2);
  assert.equal(selectAtCut(versions, "2026-11-30"), null);
});

test("identical revisions have stable hashes independent of line order", () => {
  const second = { ...line, key: "demo-02", amount: "100" };
  const first = normalizeRevision({ ...revision, lines: [line, second] });
  const reordered = normalizeRevision({ ...revision, lines: [second, line] });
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

test("liabilities do not contribute to operating totals", () => {
  const { lines } = normalizeRevision({ ...revision, lines: [line,
    { ...line, key: "demo-02", bucket: "PASIVO", originMonth: "2026-11", amount: "15.15" }] });
  assert.equal(operatingTotal(lines), "10000");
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
function appHarness(companyScope) {
  const routes = new Map();
  const app = Object.fromEntries(["get", "put", "post"].map((method) => [method, (url, _auth, handler) => routes.set(method + " " + url, handler)]));
  const policy = { companyPlantIds: { E7: 1, E8: 2, E9: 3, E10: 4, E12: 5, E13: 6, E15: 7 }, admins: [], regionalReaders: [] };
  const history = [];
  const client = { release() {}, async query(sql, bind) {
    history.push({ sql, bind });
    if (sql.includes("FROM public.usuarios")) return { rows: [{ id: 500, active: true, plantId: companyScope, role: "GG" }] };
    if (sql.includes("FROM public.gpr_reader_grant")) return { rows: [] };
    if (sql.includes("FROM public.gpr_revision WHERE")) return { rows: [{ id: "33", version: 1, effective: "2026-12-01", source: "prueba.xlsx" }] };
    if (sql.includes("FROM public.gpr_revision_line")) return { rows: [
      { key: "p", bucket: "GASTOS_PLANTA", amountCents: "50" }, { key: "l", bucket: "PASIVO", amountCents: "20" },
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
  assert.equal((await call("get", "/export", query)).value.filename, "gasto-presupuesto-E8-2026-12-v1.xlsx");
  assert.deepEqual(sheets.map(([name]) => name), ["Corte", "Presupuesto", "Pasivos"]);
  assert.equal(sheets[1][1][1][4], 0.5);
  assert.equal(sheets[2][1][1][4], 0.2);
});
