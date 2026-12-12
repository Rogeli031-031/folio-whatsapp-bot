"use strict";

const jwt = require("jsonwebtoken");

const LEGACY_DEFAULT = "folio-dashboard-secret-change-in-production";
const LIFETIME_SECONDS = Object.freeze({ dashboard: 20 * 60 * 60, igfExcel: 15 * 60 });
const MAX_LIFETIME = Math.max(...Object.values(LIFETIME_SECONDS));

function lifetime(purpose) {
  if (!Object.hasOwn(LIFETIME_SECONDS, purpose)) throw new TypeError("Uso de firma no reconocido.");
  return LIFETIME_SECONDS[purpose];
}

function utcTimestamp(raw) {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(raw)) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms) || ms <= 0 || new Date(ms).toISOString().replace(".000Z", "Z") !== raw) return null;
  return ms / 1000;
}

function readConfig(env) {
  const configuredCurrent = env.DASHBOARD_JWT_SECRET || env.JWT_SECRET;
  const primary = configuredCurrent || LEGACY_DEFAULT;
  const next = env.DASHBOARD_JWT_NEXT_SECRET;
  const rawCutover = env.DASHBOARD_JWT_ROTATE_AT_UTC;
  const targetRequested = next !== undefined && next !== "";
  const cutoverRequested = rawCutover !== undefined && rawCutover !== "";
  if (!targetRequested && !cutoverRequested) return { primary, stage: "single" };

  const validNext = typeof next === "string" && next === next.trim() &&
    Buffer.byteLength(next) >= 32 && next !== primary && next !== LEGACY_DEFAULT;
  const validCurrent = typeof configuredCurrent === "string" && Boolean(configuredCurrent.trim()) &&
    configuredCurrent !== LEGACY_DEFAULT;
  const cutover = utcTimestamp(rawCutover);
  if (!validNext || !validCurrent || (cutoverRequested && cutover === null)) {
    // Una preparación incompleta no conmuta ni habilita la clave nueva. Si
    // alguien ya configuró un corte, no volver silenciosamente a emitir con
    // la clave que ese corte debía retirar.
    return { primary, stage: cutoverRequested ? "blocked" : "invalid-standby" };
  }
  return { primary, next, cutover, stage: cutoverRequested ? "scheduled" : "standby" };
}

function verifySigned(raw, secret, now, strict) {
  try {
    const value = jwt.verify(raw, secret, {
      clockTimestamp: now,
      ...(strict ? { algorithms: ["HS256"] } : {}),
    });
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function validLifetime(claims, ttl) {
  return Boolean(claims && Number.isSafeInteger(claims.iat) && claims.iat > 0 &&
    Number.isSafeInteger(claims.exp) && claims.exp > claims.iat && claims.exp - claims.iat <= ttl);
}

/** Las llaves quedan en este cierre local. El estado de diagnóstico no incluye sus valores. */
function createDashboardSigning(env = process.env, clock = () => Math.floor(Date.now() / 1000)) {
  const config = readConfig(env);

  const hasCutover = config.stage === "scheduled";
  const hasTwoKeys = config.stage === "standby" || hasCutover;

  function sign(payload, purpose) {
    const ttl = lifetime(purpose);
    const now = clock();
    if (config.stage === "blocked") throw new Error("La configuración de firma del Dashboard no permite emitir enlaces.");
    const key = hasCutover && now >= config.cutover ? config.next : config.primary;
    return jwt.sign({ ...payload, iat: now }, key, { expiresIn: ttl, algorithm: "HS256" });
  }

  function verify(raw, purpose) {
    const ttl = lifetime(purpose);
    const now = clock();
    if (!raw || config.stage === "blocked") return null;
    if (!hasTwoKeys) return verifySigned(raw, config.primary, now, false);

    // Los dos candidatos proceden exclusivamente de la configuración. Un
    // encabezado del enlace no selecciona la clave ni el algoritmo.
    const nextClaims = verifySigned(raw, config.next, now, true);
    if (validLifetime(nextClaims, ttl)) return nextClaims;

    if (hasCutover && now >= config.cutover + ttl) return null;
    const oldClaims = verifySigned(raw, config.primary, now, true);
    if (!validLifetime(oldClaims, ttl)) return null;
    if (hasCutover && oldClaims.iat >= config.cutover) return null;
    return oldClaims; // jwt.verify ya comprobó el vencimiento original, sin tolerancia adicional.
  }

  function status() {
    const now = clock();
    const phase = !hasCutover ? config.stage :
      now < config.cutover ? "scheduled" :
      now < config.cutover + MAX_LIFETIME ? "overlap" : "retired";
    return {
      phase, emits: phase === "blocked" ? null :
        (phase === "overlap" || phase === "retired") ? "next" : "primary",
      cutoverUtc: hasCutover ? new Date(config.cutover * 1000).toISOString() : null,
      legacyUntilUtc: hasCutover ? new Date((config.cutover + MAX_LIFETIME) * 1000).toISOString() : null,
    };
  }

  return Object.freeze({ sign, verify, status });
}

module.exports = { createDashboardSigning };
