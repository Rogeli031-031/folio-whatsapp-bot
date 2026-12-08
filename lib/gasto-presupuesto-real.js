"use strict";

const { createHash } = require("node:crypto");

function invalid(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

function date(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid("Fecha inválida.");
  const instant = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(+instant) || instant.toISOString().slice(0, 10) !== value) throw invalid("Fecha inválida.");
  return value;
}

function month(value) {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw invalid("Mes inválido.");
  return value;
}

function anchor(value, required = true) {
  if ((value == null || value === "") && !required) return null;
  if (typeof value !== "string" || !value.trim() || value.trim().length > 200) throw invalid("Campo de texto vacío o inválido.");
  return value.trim().normalize("NFC");
}

function amount(value, allowNegative = true) {
  if (typeof value !== "string" || !/^-?\d{1,11}(?:\.\d{1,2})?$/.test(value) || (!allowNegative && value.startsWith("-"))) {
    throw invalid("Importe inválido: use un número decimal con hasta dos decimales.");
  }
  const [units, fraction = ""] = value.replace(/^-/, "").split(".");
  const cents = (BigInt(units) * 100n + BigInt(fraction.padEnd(2, "0"))) * (value.startsWith("-") ? -1n : 1n);
  return cents.toString();
}

const buckets = new Set(["GASTOS_PLANTA", "CORPORATIVO_ZC_ZP", "STAFF_CD_JUAREZ", "CANAL", "PUNTO_DE_VENTA", "SIN_ASIGNAR"]);
const seriesValues = new Set(["SOLICITADO", "AUTORIZADO", "REFERENCIA_AJUSTADA"]);
const coverageValues = new Set(["ORDINARIO", "COMPLETO"]);
const states = new Set(["ABIERTO", "DOCUMENTADO"]);
// Seven categories are documented by the ordinary historical source. This does
// not certify complete (COMPLETO) budgets or depend on the amount being nonzero.
const ordinaryCategories = Object.freeze(["Nómina", "Rentas", "Servicios", "Taller", "Mantenimiento", "Gastos generales", "Impuestos planta"]);
const categoryKey = (value) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ");
const ordinaryLabels = new Map(ordinaryCategories.map((label) => [categoryKey(label), label]));
function missingOrdinary(lines) {
  const present = new Set(lines.map((line) => line.category));
  return ordinaryCategories.filter((label) => !present.has(label));
}
function choice(value, options, label) {
  if (!options.has(value)) throw invalid(label + " inválido.");
  return value;
}
function previousMonth(period) {
  const y = Number(period.slice(0, 4));
  const m = Number(period.slice(5));
  return m === 1 ? String(y - 1).padStart(4, "0") + "-12" : period.slice(0, 5) + String(m - 1).padStart(2, "0");
}
function categoryTotals(lines) {
  const totals = new Map();
  for (const row of lines) {
    let total = totals.get(row.category);
    if (!total) totals.set(row.category, total = { cents: 0n, parts: new Set() });
    total.cents += BigInt(row.amountCents);
    total.parts.add(row.company ?? null);
  }
  return totals;
}
function monthComparison(current, prior, period) {
  if (!prior) return null;
  const a = categoryTotals(current.lines), b = categoryTotals(prior.lines);
  const percent = (change, before) => before > 0n ? Number(change * 10000n / before) / 100 : null;
  const sameContributors = (left, right) => left.size === right.size && [...left].every((key) => right.has(key));
  const comparable = current.totalCents != null && prior.totalCents != null && a.size === b.size &&
    [...a].every(([category, entry]) => b.has(category) && sameContributors(entry.parts, b.get(category).parts));
  const delta = comparable ? BigInt(current.totalCents) - BigInt(prior.totalCents) : null;
  // A category present in only one company of a consolidation is a valid row
  // if the same companies report it on both sides. Never subtract different sets.
  const empty = new Set();
  const categories = [...new Set([...a.keys(), ...b.keys()])].sort().map((category) => {
    const aParts = a.get(category)?.parts ?? empty, bParts = b.get(category)?.parts ?? empty;
    const sameParts = sameContributors(aParts, bParts);
    const before = b.get(category)?.cents, after = a.get(category)?.cents;
    const change = sameParts && before != null && after != null ? after - before : null;
    // With different scopes, publishing both sums for a partly-covered
    // consolidated category invites subtracting them by hand.
    const disclose = (value, parts, other) => value != null && (sameParts || [...other].every((key) => parts.has(key)));
    return { category, before: disclose(before, bParts, aParts) ? String(before) : null,
      after: disclose(after, aParts, bParts) ? String(after) : null,
      deltaCents: change == null ? null : String(change), deltaPct: change == null ? null : percent(change, before) };
  });
  return { month: period, baseline: prior.totalCents, comparable, deltaCents: delta == null ? null : String(delta),
    deltaPct: delta == null ? null : percent(delta, BigInt(prior.totalCents)), revision: prior.revision, categories };
}
function measuredTotals(lines, predicate = () => true) {
  const matching = lines.filter(predicate);
  return matching.length ? String(matching.reduce((sum, l) => sum + BigInt(l.amountCents), 0n)) : null;
}

// Draft normalization only. Does not create users, infer attribution or publish a revision.
function normalizeRevision(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw invalid("Revisión inválida.");
  const period = month(input.month);
  const effective = date(input.effective);
  const company = anchor(input.company);
  const series = choice(input.series, seriesValues, "Serie");
  const coverage = choice(input.coverage, coverageValues, "Alcance");
  const state = choice(input.state, states, "Estado");
  if (effective.slice(0, 7) < period) throw invalid("La vigencia no puede comenzar antes del mes del reporte.");
  if (!Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 10000) throw invalid("La revisión debe contener entre 1 y 10,000 partidas.");
  const keys = new Set();
  const lines = input.lines.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw invalid("Partida inválida.");
    const bucket = anchor(item.bucket);
    if (!buckets.has(bucket)) throw invalid("Grupo de gasto inválido.");
    const channel = anchor(item.channel, bucket === "CANAL" || bucket === "PUNTO_DE_VENTA");
    const point = anchor(item.point, bucket === "PUNTO_DE_VENTA");
    if ((bucket !== "CANAL" && bucket !== "PUNTO_DE_VENTA" && channel) || (bucket !== "PUNTO_DE_VENTA" && point)) throw invalid("El grupo no admite esa atribución.");
    const key = anchor(item.key);
    if (keys.has(key)) throw invalid("Clave de partida duplicada.");
    keys.add(key);
    const rawCategory = anchor(item.category);
    return { key, bucket, channel, point, category: coverage === "ORDINARIO" ? ordinaryLabels.get(categoryKey(rawCategory)) ?? rawCategory : rawCategory,
      concept: anchor(item.concept), amountCents: amount(item.amount), source: anchor(item.source), reason: anchor(item.reason, false) };
  }).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  if (coverage === "ORDINARIO") {
    const missing = missingOrdinary(lines);
    if (missing.length) throw invalid("Presupuesto ordinario incompleto. Faltan rubros: " + missing.join(", ") + ". Indica cero solo si la fuente lo documenta.");
  }
  const budgetKg = input.budgetKg == null || input.budgetKg === "" ? null : amount(String(input.budgetKg), false);
  if (budgetKg != null && BigInt(budgetKg) <= 0n) throw invalid("Los kilos presupuestados deben ser positivos.");
  const payload = { company, month: period, series, coverage, state, effective, budgetKg, lines };
  return { ...payload, contentHash: createHash("sha256").update(JSON.stringify(payload)).digest("hex") };
}

function selectAtCut(revisions, cutoff) {
  const asOf = date(cutoff);
  return revisions.filter((x) => x.effective <= asOf)
    .reduce((best, x) => !best || x.effective > best.effective || (x.effective === best.effective && x.version > best.version) ? x : best, null);
}

function operatingTotal(lines) {
  return lines.reduce((total, line) => total + BigInt(line.amountCents), 0n).toString();
}

// Call with the current user directory record and server-owned module policy,
// never with a web form or a stale token's effective plant.
function moduleAccess(user, policy, grants = []) {
  const userId = String(user?.id ?? "");
  const denied = { manage: false, upload: false, companies: [] };
  if (user?.active !== true || !/^[1-9]\d*$/.test(userId) || !(policy?.companyPlantIds instanceof Map)) return denied;

  const catalog = policy.companyPlantIds;
  const gg = String(user.role || "").trim().toUpperCase() === "GG";
  const admin = !gg && !!policy.admins?.has(userId);
  const regional = !gg && (admin || !!policy.regionalReaders?.has(userId));
  const eligible = new Set(grants.map((key) => String(key)));
  const companies = [...catalog].filter(([key, plantId]) => {
    if (gg) return user.plantId != null && Number(user.plantId) > 0 && Number(user.plantId) === Number(plantId);
    return regional || eligible.has(key);
  }).map(([key]) => key);

  return { manage: admin, upload: !gg && companies.length > 0 && !!policy.uploaders?.has(userId), companies };
}

module.exports = { normalizeRevision, selectAtCut, operatingTotal, moduleAccess };

const REPORTING_COMPANIES = new Map([
  ["E7", "Puebla"], ["E8", "Tehuacán"], ["E9", "Acapulco · Gas Uribe"], ["E10", "Acapulco · Hidrogás"],
  ["E12", "Querétaro"], ["E13", "San Luis Potosí"], ["E15", "Morelos"],
]);

function readPolicy(value) {
  const config = JSON.parse(value || "null");
  if (!config || typeof config !== "object") throw new Error("Module policy not configured.");
  const companyPlantIds = new Map();
  for (const key of REPORTING_COMPANIES.keys()) {
    const id = config.companyPlantIds?.[key];
    if (!Number.isSafeInteger(id) || id < 1) throw new Error("Module company catalog not configured.");
    companyPlantIds.set(key, id);
  }
  const list = (xs) => {
    if (!Array.isArray(xs) || xs.some((x) => !/^[1-9]\d*$/.test(String(x)))) throw new Error("Module identities not configured.");
    return new Set(xs.map(String));
  };
  return { companyPlantIds, admins: list(config.admins), regionalReaders: list(config.regionalReaders), uploaders: list(config.uploaders || []) };
}

const denied = () => Object.assign(new Error("No tienes acceso a este módulo o empresa."), { statusCode: 403 });
const disabled = () => Object.assign(new Error("El módulo no está disponible."), { statusCode: 503 });

async function lookupUser(db, userId) {
  const { rows: [row] } = await db.query(`
    SELECT u.id, COALESCE(u.activo, false) AS active, u.planta_id AS "plantId",
           COALESCE(r.clave,'') AS role
    FROM public.usuarios u LEFT JOIN public.roles r ON r.id = u.rol_id WHERE u.id = $1
  `, [userId]);
  return row;
}

async function loadAccess(db, user, policy) {
  if (!user?.active) throw denied();
  const { rows } = await db.query("SELECT company_key FROM public.gpr_reader_grant WHERE user_key = $1", [String(user.id)]);
  return moduleAccess(user, policy, rows.map((r) => r.company_key));
}

function registerRoutes(app, { pool, auth, allowSession, xlsx, config }) {
  let policy;
  try { policy = readPolicy(config); } catch { policy = null; }
  const route = (handler) => async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    try {
      if (!policy) throw disabled();
      const userId = String(req.dashboardAuth?.actor_id ?? "");
      if (!allowSession(req.dashboardAuth) || !/^[1-9]\d*$/.test(userId)) throw denied();
      const client = await pool.connect();
      try {
        const user = await lookupUser(client, userId);
        if (!user?.active) throw denied();
        const access = await loadAccess(client, user, policy);
        await handler(req, res, client, user, access);
      } finally { client.release(); }
    } catch (error) {
      if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
      console.error("[gasto-presupuesto-real]", error.code || error.name);
      return res.status(500).json({ error: "No se pudo completar la consulta." });
    }
  };

  const prefix = "/api/dashboard/gasto-presupuesto-real";
  const companies = (keys) => keys.map((key) => ({ key, label: REPORTING_COMPANIES.get(key), plantId: policy.companyPlantIds.get(key) }));
  const scope = (access, company) => { if (!access.companies.includes(company)) throw denied(); };
  const acapulco = ["E9", "E10"];
  const bothAcapulco = (access) => acapulco.every((key) => access.companies.includes(key));
  const seriesFor = (q) => choice(q.series ?? "SOLICITADO", seriesValues, "Serie");
  const coverageFor = (q) => choice(q.coverage ?? "ORDINARIO", coverageValues, "Alcance");
  async function liability(client, company, period, cut) {
    const { rows: [snapshot] } = await client.query(`
      SELECT id,cut_date::text AS cut,version,source_ref AS source,certified_zero AS zero
      FROM public.gpr_liability_cut WHERE company_key=$1 AND cut_date<($2::date + interval '1 month') AND cut_date<=$3::date
      ORDER BY cut_date DESC,version DESC LIMIT 1
    `, [company, period + "-01", cut]);
    if (!snapshot) return null;
    const { rows: lines } = await client.query(`
      SELECT line_key AS key, concept, amount_cents::text AS "amountCents", payable,source_ref AS source,
             to_char(origin_period,'YYYY-MM') AS "originMonth"
      FROM public.gpr_liability_line WHERE cut_id=$1 ORDER BY line_key
    `, [snapshot.id]);
    if ((!snapshot.zero && !lines.length) || (snapshot.zero && lines.length)) return null;
    const { id: _id, ...meta } = snapshot;
    return { ...meta, lines, totalCents: meta.zero ? "0" : measuredTotals(lines),
      payableCents: meta.zero ? "0" : measuredTotals(lines, (l) => l.payable === "PAGABLE"),
      nonpayableCents: meta.zero ? "0" : measuredTotals(lines, (l) => l.payable === "NO_PAGABLE") };
  }
  async function companyBudget(client, company, period, cut, series, coverage, requested) {
    const { rows: revisions } = await client.query(`
      SELECT id, version, effective_date::text AS effective, created_at AS "createdAt", source_filename AS source, budget_kg::text AS "budgetKg", report_state AS state
      FROM public.gpr_revision WHERE company_key=$1 AND period=$2::date AND effective_date<=$3::date AND series=$4 AND coverage=$5
      ORDER BY effective_date DESC, version DESC
    `, [company, period + "-01", cut, series, coverage]);
    const revision = requested == null ? revisions[0] : revisions.find((x) => x.version === requested);
    if (requested != null && !revision) throw Object.assign(new Error("No hay una revisión disponible para ese corte."), { statusCode: 404 });
    if (!revision) return { revision: null, revisions, lines: [], totalCents: null, varianceCents: null };
    const linesOf = async (id) => (await client.query(`
      SELECT line_key AS key, bucket, channel_key AS channel, point_key AS point,
             category, concept, amount_cents::text AS "amountCents", source_ref AS source, reason
      FROM public.gpr_revision_line WHERE revision_id=$1 ORDER BY bucket,line_key
    `, [id])).rows;
    const lines = await linesOf(revision.id);
    const prior = revisions[revisions.indexOf(revision) + 1] || null;
    const previous = prior ? await linesOf(prior.id) : [];
    const previousByKey = new Map(previous.map((line) => [line.key, line.amountCents]));
    const coverageIssues = coverage === "ORDINARIO" ? missingOrdinary(lines).map((label) => company + " · " + label)
      : lines.length ? [] : [company + " · sin partidas"];
    const totalCents = coverageIssues.length ? null : operatingTotal(lines);
    const varianceCents = prior && totalCents != null && previous.length && (coverage !== "ORDINARIO" || !missingOrdinary(previous).length)
      ? (BigInt(totalCents) - BigInt(operatingTotal(previous))).toString() : null;
    return { revision, revisions, totalCents, varianceCents, coverageIssues, lines: lines.map((l) => ({
      ...l, priorCents: previousByKey.get(l.key) ?? null,
      deltaCents: prior && previousByKey.has(l.key) ? String(BigInt(l.amountCents) - BigInt(previousByKey.get(l.key))) : null,
    })), removed: previous.filter((l) => !lines.some((current) => current.key === l.key)) };
  }

  const combineCents = (parts, field) => parts.every((p) => p[field] != null)
    ? String(parts.reduce((a, p) => a + BigInt(p[field]), 0n)) : null;
  const identify = (lines, i) => lines.map((l) => ({ ...l, company: acapulco[i], key: acapulco[i] + ":" + l.key, concept: acapulco[i] + " · " + l.concept }));
  async function report(client, query, access) {
    const company = anchor(query.company);
    const consolidated = company === "ACAPULCO";
    if (consolidated) { if (!bothAcapulco(access)) throw denied(); } else scope(access, company);
    const period = month(query.month), cut = date(query.cut);
    const series = seriesFor(query), coverage = coverageFor(query);
    const requested = query.version == null || query.version === "" ? null : Number(query.version);
    if (consolidated && requested != null) throw invalid("Consulta cada empresa para escoger una revisión histórica.");
    if (requested != null && (!Number.isSafeInteger(requested) || requested < 1 || requested > 2147483647)) throw invalid("Versión inválida.");
    const companies = consolidated ? acapulco : [company];
    const getBudget = async (monthKey, version) => {
      const parts = await Promise.all(companies.map((part) => companyBudget(client, part, monthKey, cut, series, coverage, version)));
      if (!consolidated) return parts[0];
      if (parts.some((r) => !r.revision)) return { revision: null, revisions: [], lines: [], totalCents: null, varianceCents: null, incomplete: true };
      const revisions = parts.map((part) => part.revision);
      const label = revisions.map((r, i) => `${acapulco[i]} v${r.version}`).join(" + ");
      const budgetKg = revisions.every((r) => Number(r.budgetKg) > 0)
        ? String(revisions.reduce((a, r) => a + Number(r.budgetKg), 0)) : null;
      return { revision: { label, budgetKg, source: revisions.map((r, i) => acapulco[i] + ": " + r.source).join(" | "),
          state: revisions.every((r) => r.state === "DOCUMENTADO") ? "DOCUMENTADO" : "ABIERTO" },
        parts: acapulco, revisions: [], coverageIssues: parts.flatMap((p) => p.coverageIssues),
        totalCents: combineCents(parts, "totalCents"), varianceCents: combineCents(parts, "varianceCents"),
        lines: parts.flatMap((r,i) => identify(r.lines,i)), removed: parts.flatMap((r,i) => identify(r.removed || [],i)) };
    };
    const current = await getBudget(period, requested);
    const priorMonth = previousMonth(period);
    const prior = current.revision ? await getBudget(priorMonth, null) : null;
    const cuts = await Promise.all(companies.map((key) => liability(client,key,period,cut)));
    let liabilities = cuts[0];
    if (consolidated) liabilities = cuts.every((l) => l && l.cut === cuts[0].cut) ? {
      cut: cuts[0].cut, source: cuts.map((l,i) => acapulco[i] + ": " + l.source).join(" | "),
      zero: cuts.every((l) => l.zero), totalCents: combineCents(cuts,"totalCents"), payableCents: combineCents(cuts,"payableCents"),
      nonpayableCents: combineCents(cuts,"nonpayableCents"), lines: cuts.flatMap((l,i) => identify(l.lines,i)),
    } : null;
    return { ...current, series, coverage, liabilities, monthly: monthComparison(current, prior?.revision ? prior : null, priorMonth) };
  }

  app.get(prefix + "/access", auth, route(async (_req, res, _client, _user, access) => {
    res.json({ companies: companies(access.companies), manage: access.manage, upload: access.upload, acapulco: bothAcapulco(access) });
  }));
  app.get(prefix + "/report", auth, route(async (req, res, client, _user, access) => res.json(await report(client, req.query, access))));
  app.get(prefix + "/trend", auth, route(async (req, res, client, _user, access) => {
    const company = anchor(req.query.company);
    const consolidated = company === "ACAPULCO";
    if (consolidated) { if (!bothAcapulco(access)) throw denied(); }
    else scope(access, company);
    const period = month(req.query.month);
    const cut = date(req.query.cut);
    const { rows } = await client.query(`
      WITH selected AS (
        SELECT DISTINCT ON (company_key, period) id, company_key, period, budget_kg FROM public.gpr_revision
        WHERE company_key=ANY($1::text[]) AND period <= $2::date AND period > ($2::date - interval '12 months')
          AND effective_date <= $3::date AND series=$5 AND coverage=$6
        ORDER BY company_key, period, effective_date DESC, version DESC
      ), totals AS (
        SELECT revision_id, SUM(amount_cents) AS cents,
          count(DISTINCT category) FILTER (WHERE category=ANY($7::text[])) AS ordinary_rubros
        FROM public.gpr_revision_line WHERE revision_id IN (SELECT id FROM selected) GROUP BY revision_id
      ), monthly AS (
        SELECT s.period,
          count(t.revision_id)=$4 AND ($6 <> 'ORDINARIO' OR bool_and(t.ordinary_rubros=$8)) AS covered,
          SUM(t.cents) AS cents,
          CASE WHEN count(s.budget_kg)=count(*) THEN SUM(s.budget_kg)::text END AS kilos
        FROM selected s LEFT JOIN totals t ON t.revision_id=s.id GROUP BY s.period
      )
      SELECT to_char(period,'YYYY-MM') AS month,
             CASE WHEN covered THEN cents::text END AS "totalCents",
             CASE WHEN covered THEN kilos END AS "budgetKg"
      FROM monthly ORDER BY period
    `, [consolidated ? acapulco : [company], period + "-01", cut, consolidated ? 2 : 1, seriesFor(req.query), coverageFor(req.query), ordinaryCategories, ordinaryCategories.length]);
    res.json(rows);
  }));
  app.get(prefix + "/export", auth, route(async (req, res, client, _user, access) => {
    const result = await report(client, req.query, access);
    if (!result.revision && !result.liabilities) return res.status(404).json({ error: "Sin revisión ni pasivos en ese corte." });
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
      ["Empresa", String(req.query.company)], ["Mes", String(req.query.month)], ["Corte", String(req.query.cut)],
      ["Serie", result.series], ["Alcance", result.coverage], ["Estado", result.revision?.state ?? "Sin revisión"],
      ["Kilos presupuestados", result.totalCents == null || result.revision?.budgetKg == null ? "Sin dato" : Number(result.revision.budgetKg)],
      ["Revisión", result.revision?.label || result.revision?.version], ["Fuente", result.revision?.source], ["Tipo", "Presupuesto. No es gasto ejercido."],
      ["Mes anterior comparado", result.monthly?.month ?? "Sin revisión comparable"],
      ["Cambio mensual (MXN)", result.monthly?.deltaCents == null ? null : Number(result.monthly.deltaCents) / 100],
      ["Cambio mensual (%)", result.monthly?.deltaPct ?? null],
      ["Presupuesto al corte (MXN)", result.totalCents == null ? null : Number(result.totalCents) / 100],
      ["Cobertura de la revisión", result.coverageIssues?.length ? "Incompleta: " + result.coverageIssues.join("; ") : result.revision ? (result.coverage === "ORDINARIO" ? "Siete rubros ordinarios presentes" : "Alcance completo declarado por la fuente") : "Sin revisión"],
      ["Comparabilidad mensual", result.monthly?.comparable ? "Comparable" : result.monthly ? "No comparable: faltan rubros o cambió la cobertura" : "Sin revisión comparable"],
    ]), "Corte");
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
      ["Grupo", "Concepto", "Canal", "Punto", "Pesos", "Categoría", "Fuente", "Motivo"],
      ...result.lines.map((r) => [r.bucket, r.concept, r.channel, r.point, Number(r.amountCents) / 100, r.category, r.source, r.reason]),
    ]), "Presupuesto");
    const debt = result.liabilities;
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
      ["Corte de pasivos", debt?.cut ?? "Sin corte validado"], ["Fuente", debt?.source],
      ["Total MXN", debt ? Number(debt.totalCents) / 100 : null],
      ["Concepto", "Clasificación", "Mes de origen", "Fuente", "Pesos"],
      ...(debt?.lines ?? []).map((r) => [r.concept, r.payable, r.originMonth, r.source, Number(r.amountCents) / 100]),
    ]), "Pasivos");
    if (result.monthly) xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
      ["Rubro", "Mes anterior (MXN)", "Mes seleccionado (MXN)", "Cambio (MXN)", "Cambio (%)"],
      ...result.monthly.categories.map((r) => [r.category, ...[r.before,r.after,r.deltaCents].map((v) => v == null ? null : Number(v) / 100), r.deltaPct]),
    ]), "Variacion mensual");
    const revTag = result.revision ? (result.revision.label ? "consolidado" : "v" + result.revision.version) : "pasivos";
    const filename = `gasto-presupuesto-${req.query.company}-${req.query.month}-${result.series.toLowerCase()}-${result.coverage.toLowerCase()}-${revTag}.xlsx`;
    return res.json({ filename, base64: xlsx.write(book, { type: "base64", bookType: "xlsx" }) });
  }));

  async function uploadRevision(req, res, client, actor, access, apply) {
    if (!access.upload) throw denied();
    const body = req.body || {};
    scope(access, anchor(body.company));
    const period = month(body.month);
    const effective = date(body.effective);
    const series = choice(body.series, seriesValues, "Serie");
    const coverage = choice(body.coverage, coverageValues, "Alcance");
    const state = choice(body.state, states, "Estado");
    const filename = anchor(body.filename);
    if (!/^[^/\\]+\.xlsx$/i.test(filename)) throw invalid("Selecciona un archivo .xlsx.");
    if (typeof body.base64 !== "string" || body.base64.length > 7_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.base64)) {
      throw invalid("El archivo es inválido o excede 5 MB.");
    }
    let sheet, records;
    try {
      const book = xlsx.read(body.base64, { type: "base64", sheetRows: 10002 });
      sheet = book.Sheets.REGISTRO_GPR;
      if (!sheet) throw new Error("sheet");
      records = xlsx.utils.sheet_to_json(sheet, { defval: null, raw: true });
    } catch { throw invalid("No se encontró una hoja REGISTRO_GPR válida."); }
    if (records.length > 10000) throw invalid("El archivo excede 10,000 partidas.");
    if (Object.values(sheet).some((c) => c && typeof c === "object" && c.f)) throw invalid("Carga valores fijos, no fórmulas.");
    const kgEntries = [...new Set(records.map((r) => r.KILOS_PRESUPUESTADOS).filter((v) => v != null && v !== "").map(String))];
    if (kgEntries.length > 1) throw invalid("El archivo contiene más de una cifra de kilos presupuestados para el mismo mes.");
    const data = normalizeRevision({ company: body.company, month: period, series, coverage, state, effective, budgetKg: kgEntries[0], lines: records.map((r) => {
      if (String(r.EMPRESA || "").trim() !== body.company || String(r.MES || "").trim() !== period) throw invalid("Empresa o mes del archivo no coincide con los filtros.");
      if (r.SERIE !== series || r.COBERTURA !== coverage || r.ESTADO !== state) throw invalid("Serie, cobertura o estado del archivo no coinciden con los filtros.");
      return { key: r.CLAVE, bucket: r.RUBRO, category: r.CATEGORIA, concept: r.CONCEPTO,
        channel: r.CANAL, point: r.PUNTO, amount: r.PESOS == null ? null : String(r.PESOS),
        source: r.FUENTE, reason: r.MOTIVO };
    }) });
    const q = [data.company, period + "-01", series, coverage];
    if (apply) await client.query("BEGIN");
    try {
      if (apply) await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`gpr-revision:${data.company}:${period}:${series}:${coverage}`]);
      const { rows: prior } = await client.query(`
        SELECT id, version, content_hash, effective_date::text AS effective FROM public.gpr_revision
        WHERE company_key=$1 AND period=$2::date AND series=$3 AND coverage=$4 ORDER BY version DESC
      `, q);
      const matched = prior.find((r) => r.content_hash === data.contentHash);
      const next = (prior[0]?.version || 0) + 1;
      const head = prior[0]?.content_hash || null;
      const previous = selectAtCut(prior, effective);
      const baseline = previous ? (await client.query(`
        SELECT line_key AS key, bucket, amount_cents AS "amountCents" FROM public.gpr_revision_line WHERE revision_id=$1
      `, [previous.id])).rows : [];
      const old = new Map(baseline.map((r) => [r.key, r.amountCents]));
      const newKeys = new Set(data.lines.map((r) => r.key));
      const changes = data.lines.flatMap((l) => old.get(l.key) !== l.amountCents ? [{
        key: l.key, concept: l.concept, before: old.get(l.key) ?? null, after: l.amountCents,
      }] : []).concat(baseline.filter((r) => !newKeys.has(r.key)).map((r) => ({ key: r.key, concept: r.key, before: r.amountCents, after: null })));
      const result = { company: data.company, month: period, effective, series, coverage, state, priorVersion: previous?.version ?? null, count: data.lines.length, head, hash: data.contentHash,
        version: matched?.version || next, duplicate: !!matched, totalCents: operatingTotal(data.lines), changes };
      if (!apply) return res.json(result);
      if (body.hash !== data.contentHash || (!matched && body.head !== head)) {
        throw Object.assign(new Error("La vista previa ya no coincide. Revísala de nuevo antes de guardar."), { statusCode: 409 });
      }
      if (!matched) {
        const { rows: [saved] } = await client.query(`
          INSERT INTO public.gpr_revision(company_key,period,series,coverage,effective_date,version,created_by,source_filename,content_hash,budget_kg,report_state)
          VALUES ($1,$2::date,$3,$4,$5::date,$6,$7,$8,$9,$10::numeric / 100,$11) RETURNING id
        `, [...q, effective, next, String(actor.id), filename, data.contentHash, data.budgetKg, state]);
        await client.query(`
          INSERT INTO public.gpr_revision_line(revision_id,line_key,bucket,channel_key,point_key,category,concept,amount_cents,source_ref,reason)
          SELECT $1,x.key,x.bucket,x.channel,x.point,x.category,x.concept,x."amountCents"::bigint,x.source,x.reason
          FROM jsonb_to_recordset($2::jsonb) AS x(key text,bucket text,channel text,point text,category text,concept text,
                 "amountCents" text,source text,reason text)
        `, [saved.id, JSON.stringify(data.lines)]);
      }
      await client.query("COMMIT");
      res.json({ version: result.version, duplicate: result.duplicate });
    } catch (e) { if (apply) await client.query("ROLLBACK"); throw e; }
  }
  app.post(prefix + "/preview", auth, route((req, res, client, actor, access) => uploadRevision(req, res, client, actor, access, false)));
  app.post(prefix + "/save", auth, route((req, res, client, actor, access) => uploadRevision(req, res, client, actor, access, true)));

  app.get(prefix + "/users", auth, route(async (req, res, client, _user, access) => {
    if (!access.manage) throw denied();
    const filter = typeof req.query.filter === "string" ? req.query.filter.trim().slice(0, 80) : "";
    const { rows } = await client.query(`
      SELECT u.id, COALESCE(NULLIF(TRIM(u.nombre_persona),''),u.nombre) AS name,
           u.planta_id AS "plantId", COALESCE(r.clave,'') AS role,
           COALESCE((SELECT array_agg(g.company_key ORDER BY g.company_key)
                     FROM public.gpr_reader_grant g WHERE g.user_key=u.id::text), ARRAY[]::text[]) AS grants
      FROM public.usuarios u LEFT JOIN public.roles r ON r.id = u.rol_id
      WHERE u.activo = true AND ($1 = '' OR position(lower($1) IN lower(COALESCE(u.nombre_persona,'') || ' ' || COALESCE(u.nombre,''))) > 0)
      ORDER BY name, u.id LIMIT 100
    `, [filter]);
    res.json({ users: rows.map((u) => ({ ...u, fixed: String(u.role).trim().toUpperCase() === "GG" || policy.admins.has(String(u.id)) || policy.regionalReaders.has(String(u.id)) })), companies: companies(access.companies) });
  }));

  app.put(prefix + "/users/:id", auth, route(async (req, res, client, actor, access) => {
    if (!access.manage) throw denied();
    const id = String(req.params.id);
    if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647 || !Array.isArray(req.body?.companies) ||
        req.body.companies.length > REPORTING_COMPANIES.size) throw invalid("Usuario o empresas inválidos.");
    const next = [...new Set(req.body.companies)];
    if (next.some((key) => typeof key !== "string" || !access.companies.includes(key))) throw denied();
    await client.query("BEGIN");
    try {
      const target = await lookupUser(client, id);
      if (!target?.active || String(target.role).trim().toUpperCase() === "GG" || policy.admins.has(id) || policy.regionalReaders.has(id)) throw denied();
      await client.query("SELECT pg_advisory_xact_lock($1, $2)", [38260, Number(id)]);
      const { rows } = await client.query("SELECT company_key FROM public.gpr_reader_grant WHERE user_key=$1", [id]);
      const existing = rows.map((r) => r.company_key);
      const changes = [...existing.filter((key) => !next.includes(key)).map((key) => ({ key, action: "REVOKE" })),
        ...next.filter((key) => !existing.includes(key)).map((key) => ({ key, action: "GRANT" }))];
      for (const { key, action } of changes) {
        if (action === "GRANT") await client.query("INSERT INTO public.gpr_reader_grant(user_key,company_key,granted_by) VALUES ($1,$2,$3)", [id, key, String(actor.id)]);
        else await client.query("DELETE FROM public.gpr_reader_grant WHERE user_key=$1 AND company_key=$2", [id, key]);
        await client.query("INSERT INTO public.gpr_access_event(user_key,company_key,action,actor_key) VALUES ($1,$2,$3,$4)", [id, key, action, String(actor.id)]);
      }
      await client.query("COMMIT");
      res.json({ companies: next });
    } catch (e) { await client.query("ROLLBACK"); throw e; }
  }));
}
module.exports.registerRoutes = registerRoutes;
module.exports.monthComparison = monthComparison;
