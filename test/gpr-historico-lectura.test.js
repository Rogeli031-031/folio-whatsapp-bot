"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

// Solo identidad y credencial sintéticas, sin conexión externa.
process.env.DASHBOARD_JWT_SECRET = "key-for-offline-historical-reader-tests-only";
const { dashboardAuthMiddleware, createDashboardToken } = require("../lib/dashboard-auth");
const { ENDPOINT, registerRoutes } = require("../lib/gpr-historico-lectura");
const owner = 101;
const config = { GPR_HISTORICO_TITULAR_ACTOR_ID: String(owner), DASHBOARD_JWT_SECRET: process.env.DASHBOARD_JWT_SECRET };
const token = (extra = {}) => createDashboardToken({ actor_id: owner, role: "ZP", ...extra });
const proof = [
  ["2026-09", "E7"], ["2026-09", "E8"], ["2026-09", "E12"],
  ["2026-10", "E7"], ["2026-10", "E12"],
  ["2026-11", "E7"], ["2026-11", "E8"], ["2026-11", "E12"],
].map(([periodo, empresa], idx) => ({
  periodo, empresa, montoCentavos: idx === 0 ? "0" : String(1933 + idx), vigencia: {
    "2026-09": "2026-10-03", "2026-10": "2026-11-03", "2026-11": "2026-12-03",
  }[periodo],
}));

async function check(fn, { env = config, identity = [{ clave: "ZP", nombre: "" }], fail = false } = {}) {
  const statements = [];
  const app = express();
  registerRoutes(app, {
    auth: dashboardAuthMiddleware, env,
    clock: () => new Date("2026-12-12T03:50:00Z"), // Aún 11 de diciembre en CDMX.
    pool: { query: async (sql, params) => {
      statements.push({ sql, params });
      if (sql.includes("public.usuarios")) return { rows: identity };
      if (fail) throw new Error("sensitive synthetic DB error");
      assert.match(sql, /^\s*WITH lote/);
      assert.match(sql, /h\.vigente_desde <= \$1::date/);
      assert.match(sql, /h\.registrado_en < .* AT TIME ZONE 'America\/Mexico_City'\)/);
      assert.match(sql, /h\.registrado_en <= CURRENT_TIMESTAMP/);
      assert.match(sql, /h\.serie = 'GASTO_REAL_REPORTADO_EN_CIERRE'/);
      assert.match(sql, /h\.rubro = 'TOTAL_REPORTADO'/);
      assert.match(sql, /h\.nivel = 'PLANTA' AND h\.codigo_detalle = '' AND h\.revision = 1/);
      assert.match(sql, /h\.estado = 'COTEJADO'/);
      assert.doesNotMatch(sql, /fuente_sha256|hoja_ref|celda_ref|SELECT\s+\*/i);
      return { rows: params[0] >= "2026-12-11" ? proof : [] };
    } },
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
    const request = (suffix = "", credential = token(), method = "GET") => fetch(
      `http://127.0.0.1:${server.address().port}${ENDPOINT}${suffix}`,
      { method, headers: credential ? { Authorization: `Bearer ${credential}` } : {} },
    );
    await fn(request, statements);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("titular vigente: acceso sin consultar importes", () => check(async (request, statements) => {
  const res = await request("/acceso");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.match(res.headers.get("vary"), /Authorization/);
  assert.deepEqual(await res.json(), { disponible: true });
  assert.equal(statements.length, 1);
  assert.match(statements[0].sql, /u\.activo IS TRUE/);
  assert.deepEqual(statements[0].params, ["101"]);
}));

test("el titular recibe 3/7, 2/7, 3/7; el cero no es un dato faltante", () => check(async (request, statements) => {
  const res = await request();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  const snapshot = await res.json();
  assert.equal(snapshot.corte, "2026-12-11");
  assert.deepEqual(snapshot.periodos.map(({ entidadesCotejadas, entidadesEnZona }) => [entidadesCotejadas, entidadesEnZona]), [[3, 7], [2, 7], [3, 7]]);
  assert.deepEqual(snapshot.periodos[0].empresas[0], { empresa: "E7", montoCentavos: "0", vigencia: "2026-10-03" });
  assert.deepEqual(snapshot.periodos[1].empresas[1], { empresa: "E8", montoCentavos: null, vigencia: null });
  assert.deepEqual(statements[1].params, ["2026-12-11"]);
}));

test("rechaza acceso directo, identificador ajeno, SEH, rol distinto y token vencido", () => check(async (request, statements) => {
  assert.equal((await request("?t=" + token(), null)).status, 401);
  assert.equal((await request("", "invalid.token.value")).status, 401);
  const expired = jwt.sign({ actor_id: owner, role: "ZP", exp: 1 }, config.DASHBOARD_JWT_SECRET);
  assert.equal((await request("", expired)).status, 401);
  for (const other of [token({ actor_id: 102 }), token({ actor_id: [owner] }), token({ role: "GG" }),
    token({ scope: "seh" }), token({ scope: "otro" })]) {
    assert.equal((await request("", other)).status, 403);
    assert.equal((await request("/acceso", other)).status, 403);
  }
  assert.equal((await request("", token(), "POST")).status, 404);
  assert.equal(statements.length, 0);
}));

test("falla cerrado si no hay titular configurado o clave explícita", async () => {
  for (const env of [{ DASHBOARD_JWT_SECRET: config.DASHBOARD_JWT_SECRET },
    { ...config, DASHBOARD_JWT_SECRET: "" },
    { ...config, DASHBOARD_JWT_SECRET: "folio-dashboard-secret-change-in-production" }]) {
    await check(async (request, statements) => {
      assert.equal((await request()).status, 403);
      assert.equal(statements.length, 0);
    }, { env });
  }
});

test("titular desactivado o con rol vigente distinto no consulta montos", async () => {
  for (const identity of [[], [{ clave: "GG", nombre: "Gerente general" }]]) {
    await check(async (request, statements) => {
      assert.equal((await request()).status, 403);
      assert.equal(statements.length, 1);
    }, { identity });
  }
});

test("corte no enseña datos antes del registro; fechas futuras e inválidas no consultan el lote", () => check(async (request, statements) => {
  const res = await request("?corte=2026-12-10");
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).periodos.map((p) => p.entidadesCotejadas), [0, 0, 0]);
  for (const suffix of ["2026-12-12", "2026-02-30", "0000-01-01", "2026-12-10&corte=2026-12-11"]) {
    assert.equal((await request("?corte=" + suffix)).status, 400);
  }
  assert.equal(statements.filter((call) => call.sql.includes("WITH lote")).length, 1);
}));

test("un error técnico no se disfraza de faltante ni filtra detalles", () => check(async (request) => {
  const res = await request();
  assert.equal(res.status, 503);
  const json = await res.json();
  assert.deepEqual(Object.keys(json), ["error"]);
  assert.doesNotMatch(json.error, /synthetic/);
}, { fail: true }));

test("la integración entra por el autenticador existente; navegación nueva junto a Compras sin permisos en cliente", () => {
  const server = readFileSync("server.js", "utf8");
  const igf = readFileSync("frontend-dashboard/components/IgfForecastClient.tsx", "utf8");
  const client = readFileSync("frontend-dashboard/components/HistoricoCierresClient.tsx", "utf8");
  assert.match(server, /require\("\.\/lib\/gpr-historico-lectura"\)\.registerRoutes\(app, \{ pool, auth: dashboardAuthMiddleware \}\)/);
  assert.match(igf, /href=\{comprasPageHref\}[\s\S]*?Compras[\s\S]*?<HistoricoCierresLink token=\{token\} \/>/);
  assert.match(client, /canVerHistorico\(token, ctrl\.signal\)/);
  assert.match(client, /if \(!token \|\| allowedToken !== token\) return null/);
});
