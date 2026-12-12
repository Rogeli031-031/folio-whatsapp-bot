"use strict";

const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const { createDashboardSigning } = require("../lib/dashboard-signing-rotation");

// Solo claves y sesiones ficticias en todos los ensayos.
const current = randomBytes(9).toString("hex");
const next = randomBytes(32).toString("hex");
const cutIso = "2031-01-17T22:15:00Z";
const cut = Date.parse(cutIso) / 1000;
const ttl = 72000;
const primary = { DASHBOARD_JWT_SECRET: current };
const standby = { ...primary, DASHBOARD_JWT_NEXT_SECRET: next };
const scheduled = { ...standby, DASHBOARD_JWT_ROTATE_AT_UTC: cutIso };
const claims = { role: "GG", actor_id: 101, plantas_permitidas: [71] };
const excel = { igfExcel: true, planta: "E7", yearA: 2030, monthA: 11, versionA: 1, yearB: 2030, monthB: 12, versionB: 2 };
const at = (env, now) => createDashboardSigning(env, () => now);
const signedBy = (token, key, clockTimestamp) => { try { return Boolean(jwt.verify(token, key, { clockTimestamp, algorithms: ["HS256"] })); } catch { return false; } };

test("sin parámetros de rotación conserva firma y plazos de emisión existentes", () => {
  const s = at(primary, cut - 20);
  const regular = s.sign(claims, "dashboard");
  const download = s.sign(excel, "igfExcel");
  assert.equal(s.status().phase, "single");
  assert.equal(signedBy(regular, current, cut), true);
  assert.equal(s.verify(regular, "dashboard").exp, cut - 20 + ttl);
  assert.equal(s.verify(download, "igfExcel").exp, cut - 20 + 900);
  assert.deepEqual(s.verify(regular, "dashboard").plantas_permitidas, [71]);
});

test("preparar una instancia permite validar la nueva sin empezar a emitirla", () => {
  const a = at(standby, cut - 30);
  const existing = at(primary, cut - 60).sign(claims, "dashboard");
  const sampleNext = at({ DASHBOARD_JWT_SECRET: next }, cut - 25).sign(claims, "dashboard");
  assert.equal(a.status().phase, "standby");
  assert.equal(a.status().emits, "primary");
  assert.equal(signedBy(a.sign(claims, "dashboard"), current, cut - 30), true);
  assert.ok(a.verify(existing, "dashboard"));
  assert.ok(a.verify(sampleNext, "dashboard"));
});

test("corte exacto, interoperabilidad entre instancias preparadas y clave principal posterior", () => {
  const previous = at(scheduled, cut - 1).sign(claims, "dashboard");
  const currentA = at(scheduled, cut);
  const currentB = at(scheduled, cut + 1);
  const issued = currentA.sign(claims, "dashboard");
  assert.equal(at(scheduled, cut - 1).status().phase, "scheduled");
  assert.equal(currentA.status().phase, "overlap");
  assert.equal(signedBy(issued, current, cut), false);
  assert.equal(signedBy(issued, next, cut), true);
  assert.ok(currentB.verify(previous, "dashboard"));
  assert.ok(currentB.verify(issued, "dashboard"));
  assert.ok(at(standby, cut + 1).verify(issued, "dashboard"));

  const beforeRetire = at(scheduled, cut + ttl - 10).sign(claims, "dashboard");
  const after = at({ DASHBOARD_JWT_SECRET: next }, cut + ttl + 1);
  assert.ok(after.verify(beforeRetire, "dashboard"));
  assert.equal(after.verify(previous, "dashboard"), null);
  assert.equal(at(scheduled, cut + ttl).status().phase, "retired");
  assert.equal(signedBy(at(scheduled, cut + ttl).sign(claims, "dashboard"), next, cut + ttl), true);
});

test("la clave anterior no amplía el vencimiento original de Dashboard ni de descarga", () => {
  const signer = at(primary, cut - 40);
  const dashboard = signer.sign(claims, "dashboard");
  const download = signer.sign(excel, "igfExcel");
  assert.ok(at(scheduled, cut - 40 + ttl - 1).verify(dashboard, "dashboard"));
  assert.equal(at(scheduled, cut - 40 + ttl).verify(dashboard, "dashboard"), null);
  assert.ok(at(scheduled, cut - 40 + 899).verify(download, "igfExcel"));
  assert.equal(at(scheduled, cut - 40 + 900).verify(download, "igfExcel"), null);
  const nextDownload = at(scheduled, cut + 1).sign(excel, "igfExcel");
  assert.equal(at(scheduled, cut + 2).verify(nextDownload, "igfExcel").exp, cut + 901);
});

test("un emisor desactualizado no vuelve a emitir válidamente con la clave retirada", () => {
  const emittedLate = at(primary, cut+2).sign(claims, "dashboard");
  assert.equal(at(scheduled, cut+3).verify(emittedLate, "dashboard"), null);
  assert.equal(at(scheduled, cut+ttl).verify(emittedLate, "dashboard"), null);
});

test("rechaza una firma alterada, una clave ajena y datos fuera del plazo esperado", () => {
  const legitimate = at(primary, cut - 7).sign(claims, "dashboard");
  const parts = legitimate.split(".");
  parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
  const receiving = at(scheduled, cut + 2);
  assert.equal(receiving.verify(parts.join("."), "dashboard"), null);
  const unrelated = at({ DASHBOARD_JWT_SECRET: randomBytes(32).toString("hex") }, cut - 7).sign(claims, "dashboard");
  assert.equal(receiving.verify(unrelated, "dashboard"), null);
  assert.equal(receiving.verify(legitimate, "igfExcel"), null);
});

test("una precarga inválida no conmute ni amplía el acceso", () => {
  const bad = at({ ...primary, DASHBOARD_JWT_NEXT_SECRET: randomBytes(8).toString("hex") }, cut - 5);
  const legitimate = at(primary, cut - 8).sign(claims, "dashboard");
  assert.equal(bad.status().phase, "invalid-standby");
  assert.ok(bad.verify(legitimate, "dashboard"));
  assert.equal(signedBy(bad.sign(claims, "dashboard"), current, cut - 5), true);
  assert.equal(at({ DASHBOARD_JWT_NEXT_SECRET: next }, cut).status().phase, "invalid-standby");
  assert.equal(at({ ...primary, DASHBOARD_JWT_NEXT_SECRET: current }, cut).status().phase, "invalid-standby");
});

test("corte incompleto o inválido falla cerrado en lugar de reactivar la firma anterior", () => {
  const old = at(primary, cut - 12).sign(claims, "dashboard");
  for (const env of [{ ...primary, DASHBOARD_JWT_ROTATE_AT_UTC: cutIso },
    { ...standby, DASHBOARD_JWT_ROTATE_AT_UTC: "2031-02-30T22:15:00Z" },
    { ...standby, DASHBOARD_JWT_ROTATE_AT_UTC: "2031-01-17T22:15:00" },
    { ...primary, DASHBOARD_JWT_NEXT_SECRET: current, DASHBOARD_JWT_ROTATE_AT_UTC: cutIso }]) {
    const s = at(env, cut + 3);
    assert.equal(s.status().phase, "blocked");
    assert.equal(s.status().emits, null);
    assert.equal(s.verify(old, "dashboard"), null);
    assert.throws(() => s.sign(claims, "dashboard"), /no permite emitir enlaces/);
  }
});

test("el diagnóstico no contiene claves ni tokens", () => {
  const status = JSON.stringify(at(scheduled, cut).status());
  assert.ok(!status.includes(current));
  assert.ok(!status.includes(next));
});

test("HTTP: enlaces viejos mantienen perfil, compras y SEH, enlaces nuevos se sirven, descarga IGF conserva uso propio", async () => {
  const keys = ["DASHBOARD_JWT_SECRET", "JWT_SECRET", "DASHBOARD_JWT_NEXT_SECRET", "DASHBOARD_JWT_ROTATE_AT_UTC"];
  const before = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const now = Math.floor(Date.now() / 1000);
  process.env.DASHBOARD_JWT_SECRET = current;
  process.env.DASHBOARD_JWT_NEXT_SECRET = next;
  process.env.DASHBOARD_JWT_ROTATE_AT_UTC = new Date((now - 15) * 1000).toISOString().replace(".000Z", "Z");
  delete process.env.JWT_SECRET;
  const path = require.resolve("../lib/dashboard-auth");
  delete require.cache[path];
  const auth = require(path);
  const oldSigner = at(primary, now - 30);
  const existingGG = oldSigner.sign(claims, "dashboard");
  const existingSeh = oldSigner.sign({ ...claims, scope: "seh" }, "dashboard");
  const existingExcel = oldSigner.sign(excel, "igfExcel");
  const newGG = auth.createDashboardToken(claims);
  const newExcel = auth.createIgfComoCambioToken(excel);
  assert.ok(signedBy(newGG, next, now + 1));
  assert.ok(signedBy(newExcel, next, now + 1));
  const app = express();
  const readSession = (req, res) => res.json({
    role: req.dashboardAuth.role, planta: req.dashboardAuth.plantas_permitidas[0],
  });
  app.get("/api/dashboard/igf-forecast", auth.dashboardAuthMiddleware, readSession);
  app.get("/api/compras", auth.dashboardAuthMiddleware, readSession);
  app.get("/api/seh", auth.dashboardAuthMiddleware, readSession);
  app.get("/fixture/como-cambio", (req, res) => {
    const data = auth.verifyIgfComoCambioToken(req.query.t);
    return data ? res.json({ planta: data.planta }) : res.sendStatus(401);
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
    const get = (route, text) => fetch(`http://127.0.0.1:${server.address().port}${route}?t=${auth.encodeDashboardTokenForWhatsAppUrl(text)}`);
    for (const t of [existingGG, newGG]) {
      for (const route of ["/api/dashboard/igf-forecast", "/api/compras"]) {
        const r = await get(route, t);
        assert.equal(r.status, 200);
        assert.deepEqual(await r.json(), { role: "GG", planta: 71 });
      }
    }
    assert.equal((await get("/api/seh", existingSeh)).status, 200);
    assert.equal((await get("/api/compras", existingSeh)).status, 403);
    for (const t of [existingExcel, newExcel]) {
      assert.equal((await get("/fixture/como-cambio", t)).status, 200);
      assert.equal((await get("/api/dashboard/igf-forecast", t)).status, 401);
    }
    assert.equal((await get("/fixture/como-cambio", newGG)).status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    delete require.cache[path];
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
