"use strict";

const { isDirectorZPForDashboard } = require("./dashboard-es-zp");

const ENDPOINT = "/api/dashboard/historico-cierres";
const MONTHS = ["2026-09", "2026-10", "2026-11"];
const INCLUDED = ["E7", "E8", "E12"];
const COVERAGE_BASE = 7; // Entidades, no número de plantas físicas.

const OWNER_SQL = `
  SELECT r.clave, r.nombre
  FROM public.usuarios u
  JOIN public.roles r ON r.id = u.rol_id
  WHERE u.id = $1 AND u.activo IS TRUE
`;

// El grano y los ocho pares de la carga 1 son parte del alcance,
// no un filtro configurable por el cliente. No proyectar datos de origen.
const READ_SQL = `
  WITH lote(empresa, periodo) AS (
    VALUES ('E7', DATE '2026-09-01'), ('E7', DATE '2026-10-01'), ('E7', DATE '2026-11-01'),
           ('E8', DATE '2026-09-01'), ('E8', DATE '2026-11-01'),
           ('E12', DATE '2026-09-01'), ('E12', DATE '2026-10-01'), ('E12', DATE '2026-11-01')
  )
  SELECT h.empresa_codigo AS empresa, to_char(h.periodo, 'YYYY-MM') AS periodo,
         to_char(h.vigente_desde, 'YYYY-MM-DD') AS vigencia,
         h.monto_centavos::text AS "montoCentavos"
  FROM public.gpr_historico_cierres h
  JOIN lote l ON l.empresa = h.empresa_codigo AND l.periodo = h.periodo
  WHERE h.serie = 'GASTO_REAL_REPORTADO_EN_CIERRE' AND h.rubro = 'TOTAL_REPORTADO'
    AND h.nivel = 'PLANTA' AND h.codigo_detalle = '' AND h.revision = 1
    AND h.estado = 'COTEJADO' AND h.monto_centavos IS NOT NULL
    AND h.vigente_desde <= $1::date
    AND h.registrado_en < (($1::date + 1)::timestamp AT TIME ZONE 'America/Mexico_City')
    AND h.registrado_en <= CURRENT_TIMESTAMP
  ORDER BY h.periodo, h.empresa_codigo
`;

function diaMexico(now) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return [part("year"), part("month"), part("day")].join("-");
}

function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01") return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value;
}

function validActorId(id) {
  return (typeof id === "string" || Number.isSafeInteger(id)) && /^[1-9]\d{0,17}$/.test(String(id));
}

function explicitSigningKey(env) {
  const key = env.DASHBOARD_JWT_SECRET || env.JWT_SECRET || "";
  // Usar el selector del verificador actual, sin confiar en su respaldo compartido.
  return Buffer.byteLength(key) >= 32 && key === key.trim() &&
    key !== "folio-dashboard-secret-change-in-production";
}

function jsonSnapshot(corte, rows) {
  const entries = new Map(rows.map((row) => [row.periodo + ":" + row.empresa, row]));
  return {
    corte,
    periodos: MONTHS.map((periodo) => {
      const empresas = INCLUDED.map((empresa) => {
        const row = entries.get(periodo + ":" + empresa);
        return { empresa, montoCentavos: row ? row.montoCentavos : null, vigencia: row ? row.vigencia : null };
      });
      return {
        periodo, entidadesCotejadas: empresas.filter((r) => r.montoCentavos !== null).length,
        entidadesEnZona: COVERAGE_BASE, empresas,
      };
    }),
  };
}

function registerRoutes(app, { pool, auth, env = process.env, clock = () => new Date() }) {
  const refuse = (res) => res.status(403).json({ error: "Vista privada no disponible para esta sesión." });

  const privateBearer = (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Authorization");
    if (!/^Bearer\s+\S+$/i.test(req.get("Authorization") || "")) {
      return res.status(401).json({ error: "Se requiere una sesión del Dashboard." });
    }
    return auth(req, res, next);
  };

  const ownerRead = (handler) => async (req, res) => {
    const owner = env.GPR_HISTORICO_TITULAR_ACTOR_ID;
    const session = req.dashboardAuth;
    if (!explicitSigningKey(env) || !validActorId(owner) || !validActorId(session?.actor_id) ||
        String(session.actor_id) !== String(owner) || session.role !== "ZP" ||
        session.scope != null || session.seh_only === true || !Number.isSafeInteger(session.exp)) {
      return refuse(res);
    }

    try {
      const identity = await pool.query(OWNER_SQL, [String(owner)]);
      if (identity.rows.length !== 1 || !isDirectorZPForDashboard(identity.rows[0].clave, identity.rows[0].nombre)) {
        return refuse(res);
      }
      return await handler(req, res);
    } catch {
      return res.status(503).json({ error: "La consulta del histórico no está disponible en este momento." });
    }
  };

  app.get(ENDPOINT + "/acceso", privateBearer, ownerRead((req, res) => res.json({ disponible: true })));
  app.get(ENDPOINT, privateBearer, ownerRead(async (req, res) => {
    const today = diaMexico(clock());
    const corte = req.query.corte ?? today;
    if (!isDate(corte) || corte > today) {
      return res.status(400).json({ error: "Selecciona una fecha de consulta válida, no posterior a hoy." });
    }
    const result = await pool.query(READ_SQL, [corte]);
    return res.json(jsonSnapshot(corte, result.rows));
  }));
}

module.exports = { ENDPOINT, registerRoutes };
