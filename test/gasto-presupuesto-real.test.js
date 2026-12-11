"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const express = require("express");
const xlsx = require("xlsx");
process.env.DASHBOARD_JWT_SECRET = randomBytes(32).toString("hex"); // Isolated test identity only.
const { createDashboardToken, dashboardAuthMiddleware, isSehOnlyAuth } = require("../lib/dashboard-auth");
const { registerRoutes, makeReport, reportFilters } = require("../lib/gasto-presupuesto-real");

const prefix = "/api/dashboard/gasto-presupuesto-real";
const ownerId = "11001";
const filters = reportFilters({ company: "ACAPULCO", month: "2026-12", cut: "2026-12-16" });
const query = new URLSearchParams({ company: filters.company, month: filters.month, cut: filters.cut });
const token = (actor_id = Number(ownerId), role = "ZP", scope) => createDashboardToken({ actor_id, role, scope });
const budget = (company, month, cents, version = 1) => ({
  company, month, version, effective: month + "-01", sourceHash: "1".repeat(64),
  nomina: String(cents), rentas: "0", servicios: "0", taller: "0", mantenimiento: "0", generales: "0", impuestos: "0",
  forbiddenDetail: "SYNTHETIC_PRIVATE_PLACEHOLDER",
});
const mocks = [budget("E9", "2026-12", 1000), budget("E10", "2026-12", 2200),
  budget("E9", "2026-11", 1350), budget("E10", "2026-11", 1250)];

function fakeDb(budgets = mocks) {
  return {
    calls: 0, active: true,
    async query(sql, args) {
      this.calls++;
      if (sql.includes("public.usuarios")) {
        assert.deepEqual(args, [ownerId]);
        return { rows: [{ allowed: this.active }] };
      }
      assert.match(sql, /company_key = ANY\(\$1::text\[\]\)/);
      assert.match(sql, /effective_date <= \$3::date/);
      return { rows: budgets.filter((r) => args[0].includes(r.company) && args[1].includes(r.month + "-01") && r.effective <= args[2]) };
    },
  };
}

async function harness(t, pool = fakeDb(), override = {}) {
  const app = express();
  registerRoutes(app, { pool, auth: dashboardAuthMiddleware, allowSession: (s) => !isSehOnlyAuth(s),
    xlsx, ownerId, serverAuthConfigured: true, ...override });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (route, bearer, method = "GET") => fetch(`http://127.0.0.1:${server.address().port}${prefix}${route}`,
    { method, headers: bearer ? { Authorization: "Bearer " + bearer } : {} });
}

test("canon: fecha real y alcance de empresa por defecto cerrado", () => {
  assert.throws(() => reportFilters({ company: "E8", month: "2026-12", cut: "2026-12-11" }), { statusCode: 403 });
  assert.throws(() => reportFilters({ company: "E9", month: "2026-12", cut: "2026-02-30" }), { statusCode: 400 });
  assert.deepEqual(reportFilters({ company: "E9", month: "2026-12", cut: "2026-12-11" }).keys, ["E9"]);
});

test("consolida ambas empresas sin duplicar y compara el mismo alcance", async () => {
  const r = await makeReport(fakeDb(), filters);
  assert.equal(r.totalCents, "3200");
  assert.equal(r.deltaCents, "600");
  assert.equal(r.rows[1].amountCents, "0");
  assert.deepEqual(r.versions.map((v) => v.company), ["E9", "E10"]);
  assert.equal(JSON.stringify(r).includes("SYNTHETIC_PRIVATE_PLACEHOLDER"), false);
});

test("empresa faltante deja en blanco consolidado y variación, no los convierte en cero", async () => {
  const r = await makeReport(fakeDb(mocks.slice(1)), filters);
  assert.equal(r.totalCents, null);
  assert.equal(r.deltaCents, null);
  assert.deepEqual(r.missingCompanies, ["E9"]);
  assert.ok(r.rows.every((line) => line.amountCents === null && line.deltaCents === null));
});

test("sin configuración segura o identidad válida queda deshabilitado antes de consultar", async (t) => {
  const db = fakeDb();
  const send = await harness(t, db, { serverAuthConfigured: false });
  assert.equal((await send("/access", token())).status, 503);
  assert.equal(db.calls, 0);
});

test("no admite acceso anónimo ni token en la URL y no guarda la respuesta", async (t) => {
  const db = fakeDb();
  const send = await harness(t, db);
  const noAuth = await send("/access");
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.headers.get("cache-control"), "private, no-store");
  assert.equal((await send("/access?t=" + encodeURIComponent(token()))).status, 401);
  assert.equal(db.calls, 0);
});

test("GG, otro ZP, administrador, sesión SEH y cuenta inactiva no pueden leer ni exportar", async (t) => {
  const db = fakeDb();
  const send = await harness(t, db);
  for (const other of [token(11002, "GG"), token(11003), token(11004, "AD"), token(Number(ownerId), "ZP", "seh")]) {
    for (const route of ["/access", "/report?" + query, "/export?" + query]) {
      assert.equal((await send(route, other)).status, 403);
    }
  }
  assert.equal(db.calls, 0);
  db.active = false;
  assert.equal((await send("/report?" + query, token())).status, 403);
  assert.equal((await send("/export?" + query, token())).status, 403);
});

test("Luis en una identidad de prueba puede ver ambos rubros y Excel, sin rutas de escritura", async (t) => {
  const send = await harness(t);
  const access = await send("/access", token());
  assert.equal(access.status, 200);
  assert.deepEqual((await access.json()).companies.map((c) => c.key), ["ACAPULCO", "E9", "E10"]);
  const report = await (await send("/report?" + query, token())).json();
  assert.equal(report.totalCents, "3200");
  const res = await send("/export?" + query, token());
  assert.equal(res.status, 200);
  const w = xlsx.read(Buffer.from(await res.arrayBuffer()), { type: "buffer" });
  const sheet = xlsx.utils.sheet_to_json(w.Sheets.Resumen, { header: 1 });
  assert.deepEqual(sheet.at(-1), ["Total ordinario", 32, 26, 6]);
  assert.deepEqual(w.SheetNames, ["Resumen", "Revisiones"]);
  assert.ok(!JSON.stringify(sheet).includes("SYNTHETIC_PRIVATE_PLACEHOLDER"));
  for (const route of ["/upload", "/report", "/preview", "/access", "/export"]) {
    assert.equal((await send(route, token(), "POST")).status, 404);
  }
  const otherPlant = new URLSearchParams(query);
  otherPlant.set("company", "E8");
  assert.equal((await send("/export?" + otherPlant, token())).status, 403);
});

test("si falta una empresa, el Excel de consolidado no se descarga", async (t) => {
  const send = await harness(t, fakeDb(mocks.slice(1)));
  assert.equal((await send("/export?" + query, token())).status, 409);
});

test("PostgreSQL aislado: migración idempotente, revisiones efectivas, ausencia y nómina agregada", {
  skip: process.env.GPR_TEST_PGLITE !== "1",
}, async (t) => {
  const { PGlite } = require("@electric-sql/pglite");
  const db = new PGlite();
  t.after(() => db.close());
  const sql = await readFile(path.join(__dirname, "../sql/20261208_gasto_presupuesto_real.sql"), "utf8");
  await db.exec("CREATE TABLE public.roles(id int primary key, clave text); CREATE TABLE public.usuarios(id int primary key, activo bool, rol_id int); INSERT INTO public.roles VALUES(3,'ZP'); INSERT INTO public.usuarios VALUES(11001,true,3);");
  await db.exec(sql);
  const put = (params) => db.query(`INSERT INTO public.gpr_acapulco_ordinary_review
    VALUES ($1,$2,$3,$4,$5,$6,0,0,0,0,0,0)`, params);
  await put(["E9","2026-12-01","2026-12-01",1,"1".repeat(64),1000]);
  await put(["E9","2026-12-01","2026-12-15",2,"2".repeat(64),2200]);
  await put(["E10","2026-12-01","2026-12-01",1,"3".repeat(64),4000]);
  await db.exec(sql);
  assert.equal((await db.query("SELECT COUNT(*)::int AS n FROM public.gpr_acapulco_ordinary_review")).rows[0].n, 3);
  const send = await harness(t, db);
  for (const [cut, expected, revisions] of [["2026-12-14", "5000", [1, 1]], ["2026-12-15", "6200", [2, 1]]]) {
    const p = new URLSearchParams(query); p.set("cut", cut);
    const report = await (await send("/report?" + p, token())).json();
    assert.equal(report.totalCents, expected);
    assert.deepEqual(report.versions.map((v) => v.version), revisions);
  }
  const categories = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name='gpr_acapulco_ordinary_review'")).rows.map((x) => x.column_name);
  assert.ok(categories.includes("nomina"));
  assert.ok(!categories.some((x) => /empleado|nombre|sueldo|concepto|detalle/.test(x)));
  await assert.rejects(() => put(["E8","2026-12-01","2026-12-01",1,"4".repeat(64),0]), { code: "23514" });
  await assert.rejects(() => put(["E10","2026-12-01","2026-12-01",2,"4".repeat(64),null]), { code: "23502" });
});
