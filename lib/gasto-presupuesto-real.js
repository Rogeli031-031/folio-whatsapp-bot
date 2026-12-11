"use strict";

const PREFIX = "/api/dashboard/gasto-presupuesto-real";
const COMPANIES = Object.freeze({
  ACAPULCO: "Acapulco consolidado",
  E9: "Gas Uribe · E9",
  E10: "Hidrogás · E10",
});
const RUBROS = Object.freeze([
  ["nomina", "Nómina agregada"],
  ["rentas", "Rentas"],
  ["servicios", "Servicios"],
  ["taller", "Taller"],
  ["mantenimiento", "Mantenimiento"],
  ["generales", "Gastos generales"],
  ["impuestos", "Impuestos planta"],
]);
const err = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const denied = () => err(403, "No tienes acceso a Gasto Presupuesto Real.");

function validDate(value) {
  if (typeof value !== "string" || !/^[2-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value;
}

function reportFilters(query) {
  const { company, month, cut } = query;
  if (typeof company !== "string" || !Object.hasOwn(COMPANIES, company)) throw denied();
  if (typeof month !== "string" || !/^(20\d{2})-(0[1-9]|1[0-2])$/.test(month) || !validDate(cut)) {
    throw err(400, "Mes o fecha de corte inválidos.");
  }
  return { company, month, cut, keys: company === "ACAPULCO" ? ["E9", "E10"] : [company] };
}

function priorMonth(month) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}

function readSnapshot(rows, keys, period) {
  const found = keys.map((company) => rows.find((r) => r.company === company && r.month === period));
  if (found.some((row) => !row)) return null;
  return {
    versions: found.map(({ company, effective, version, sourceHash }) => ({ company, effective, version, sourceHash })),
    amounts: RUBROS.map(([key]) => found.reduce((sum, row) => sum + BigInt(row[key]), 0n)),
  };
}

async function makeReport(pool, filters) {
  const { company, month, cut, keys } = filters;
  const previousMonth = priorMonth(month);
  const { rows } = await pool.query(`
    SELECT DISTINCT ON (company_key, period)
      company_key AS company, to_char(period, 'YYYY-MM') AS month, to_char(effective_date, 'YYYY-MM-DD') AS effective,
      version, source_sha256 AS "sourceHash", nomina::text, rentas::text, servicios::text,
      taller::text, mantenimiento::text, generales::text, impuestos::text
    FROM public.gpr_acapulco_ordinary_review
    WHERE company_key = ANY($1::text[]) AND period = ANY($2::date[]) AND effective_date <= $3::date
    ORDER BY company_key, period, effective_date DESC, version DESC
  `, [keys, [month + "-01", previousMonth + "-01"], cut]);
  const current = readSnapshot(rows, keys, month);
  const previous = readSnapshot(rows, keys, previousMonth);
  const total = (snapshot) => snapshot?.amounts.reduce((sum, n) => sum + n, 0n) ?? null;
  const totalCents = total(current), priorCents = total(previous);
  const diff = (a, b) => a != null && b != null ? String(a - b) : null;
  return {
    company, label: COMPANIES[company], month, cut, previousMonth, series: "SOLICITADO", coverage: "ORDINARIO",
    versions: current?.versions ?? [], priorVersions: previous?.versions ?? [],
    missingCompanies: keys.filter((key) => !rows.some((r) => r.company === key && r.month === month)),
    totalCents: totalCents == null ? null : String(totalCents),
    priorCents: priorCents == null ? null : String(priorCents),
    deltaCents: diff(totalCents, priorCents),
    rows: RUBROS.map(([, label], i) => ({
      label, amountCents: current ? String(current.amounts[i]) : null, previousCents: previous ? String(previous.amounts[i]) : null,
      deltaCents: diff(current?.amounts[i], previous?.amounts[i]),
    })),
  };
}

function workbook(xlsx, r) {
  const w = xlsx.utils.book_new();
  const mxn = (value) => value == null ? null : Number(value) / 100;
  const sheet = xlsx.utils.aoa_to_sheet([
    ["Gasto Presupuesto Real", r.label],
    ["Serie", "Solicitado ordinario (no es gasto ejercido)"],
    ["Mes", r.month], ["Fecha de corte", r.cut], ["Mes anterior", r.previousMonth],
    ["Cobertura", r.missingCompanies.length ? "Sin consolidar: falta " + r.missingCompanies.join(", ") : "Completa"],
    ["Rubros", "Mes (MXN)", "Mes anterior (MXN)", "Variación (MXN)"],
    ...r.rows.map((line) => [line.label, mxn(line.amountCents), mxn(line.previousCents), mxn(line.deltaCents)]),
    ["Total ordinario", mxn(r.totalCents), mxn(r.priorCents), mxn(r.deltaCents)],
  ]);
  sheet["!cols"] = [{ wch: 30 }, { wch: 48 }, { wch: 24 }, { wch: 24 }];
  const rev = xlsx.utils.aoa_to_sheet([["Mes", "Empresa", "Revisión", "Vigente desde", "Huella del respaldo agregado"],
    ...r.versions.map((v) => [r.month, v.company, v.version, v.effective, v.sourceHash]),
    ...r.priorVersions.map((v) => [r.previousMonth, v.company, v.version, v.effective, v.sourceHash]),
  ]);
  rev["!cols"] = [{ wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 68 }];
  xlsx.utils.book_append_sheet(w, sheet, "Resumen");
  xlsx.utils.book_append_sheet(w, rev, "Revisiones");
  return xlsx.write(w, { type: "buffer", bookType: "xlsx" });
}

function registerRoutes(app, { pool, auth, allowSession, xlsx, ownerId, serverAuthConfigured }) {
  const configured = serverAuthConfigured === true && typeof ownerId === "string" && /^[1-9]\d{0,9}$/.test(ownerId) &&
    Number(ownerId) <= 2147483647;
  const noCache = (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); };
  const bearerOnly = (req, res, next) => {
    if (!/^Bearer [^\s]+$/i.test(req.get("authorization") || "")) return res.status(401).json({ error: "Inicia sesión en el Dashboard." });
    next();
  };
  const route = (handler) => async (req, res) => {
    try {
      if (!configured) throw err(503, "Gasto Presupuesto Real no está habilitado.");
      const subject = req.dashboardAuth;
      if (!allowSession(subject) || subject.role !== "ZP" || String(subject.actor_id) !== ownerId) throw denied();
      const { rows: [account] } = await pool.query(`
        SELECT EXISTS (SELECT 1 FROM public.usuarios u JOIN public.roles r ON r.id=u.rol_id
          WHERE u.id=$1 AND u.activo IS TRUE AND UPPER(TRIM(r.clave))='ZP') AS allowed
      `, [ownerId]);
      if (account?.allowed !== true) throw denied();
      await handler(req, res);
    } catch (e) {
      if (e.statusCode) return res.status(e.statusCode).json({ error: e.message });
      // Log the error class only, never headers, identities, or budget contents.
      console.error("[gpr-review]", e.code || e.name);
      const missingSchema = e.code === "42P01";
      return res.status(missingSchema ? 503 : 500).json({ error: missingSchema ?
        "El registro de presupuesto todavía no está disponible." : "No se pudo completar la consulta." });
    }
  };
  app.get(PREFIX + "/access", noCache, bearerOnly, auth, route(async (_req, res) => {
    res.json({ companies: Object.entries(COMPANIES).map(([key, label]) => ({ key, label })) });
  }));
  app.get(PREFIX + "/report", noCache, bearerOnly, auth, route(async (req, res) => {
    res.json(await makeReport(pool, reportFilters(req.query)));
  }));
  app.get(PREFIX + "/export", noCache, bearerOnly, auth, route(async (req, res) => {
    const result = await makeReport(pool, reportFilters(req.query));
    if (result.totalCents == null) throw err(409, "No hay presupuesto completo para este corte.");
    res.attachment(`gpr-${result.company}-${result.month}-${result.cut}.xlsx`).send(workbook(xlsx, result));
  }));
}

module.exports = { registerRoutes, makeReport, reportFilters };
