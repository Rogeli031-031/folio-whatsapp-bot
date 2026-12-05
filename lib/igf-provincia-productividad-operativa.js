"use strict";

/*
 * Operational movement, not the ARR sales-only measure. No web/database access.
 * Adapter inputs must be reconciled for a single official plant/company/unit at
 * YYYY-MM-DD grain; never pass raw spreadsheet rows or infer zeros from missing rows.
 */
const VOLUME_KEYS = ["casaL", "comisionistaL", "internoL", "fisicoL"];
const STATES = new Set(["COMPLETO_FUERA", "NO_COMPLETO", "SIN_EVIDENCIA"]);
const MODES = new Set(["SABANA_FISICA", "ARR_MAS_INTERNOS"]);

function day(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s;
}

function volume(v) {
  if (v == null) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw Error("Litros inválidos");
  return v;
}

function movementFor(row, mode) {
  const { casaL, comisionistaL, internoL, fisicoL } = row;
  const components = [casaL, comisionistaL, internoL];
  const reconciled = components.every(Number.isFinite)
    ? components[0] + components[1] + components[2] : null;
  // For a physical Sábana, transfers are already included in measured output.
  // For a disjoint reconciliation, sale is taken once from ARR; only true
  // internal transfers enter internoL (not Sábana's "venta comisionista").
  const moved = mode === "SABANA_FISICA" ? fisicoL : reconciled;
  return { moved, residual: mode === "SABANA_FISICA" && Number.isFinite(fisicoL) && reconciled != null
    ? fisicoL - reconciled : null };
}

function aggregate(rows, mode) {
  const sums = Object.fromEntries(VOLUME_KEYS.map(k => [k, 0]));
  const holes = Object.fromEntries(VOLUME_KEYS.map(k => [k, 0]));
  let moved = 0, residual = 0, movementMissing = 0, residualMissing = 0;
  for (const row of rows) {
    for (const k of VOLUME_KEYS) {
      if (row[k] == null) holes[k]++;
      else sums[k] += row[k];
    }
    const q = movementFor(row, mode);
    if (q.moved == null) movementMissing++; else moved += q.moved;
    if (q.residual == null) residualMissing++; else residual += q.residual;
  }
  return {
    casa_l: holes.casaL ? null : sums.casaL,
    comisionista_l: holes.comisionistaL ? null : sums.comisionistaL,
    traspasos_internos_l: holes.internoL ? null : sums.internoL,
    movimiento_l: movementMissing ? null : moved,
    diferencia_conciliacion_l: mode === "SABANA_FISICA" && !residualMissing ? residual : null,
    dias_con_movimiento_sin_dato: movementMissing,
    dias_sin_dato_por_componente: {
      casa: holes.casaL, comisionista: holes.comisionistaL, traspasos_internos: holes.internoL,
    },
  };
}

function buildProductividadUnidad({ unidad, desde, corte, modo, calendario, dias, capacidadNominalL = null }) {
  if (typeof unidad !== "string" || !unidad.trim() || !day(desde) || !day(corte)
      || corte < desde || !MODES.has(modo) || !Array.isArray(dias) || !Array.isArray(calendario)
      || (+new Date(corte) - +new Date(desde)) / 86400000 > 61) throw Error("Alcance de productividad inválido");
  const calendar = new Set();
  for (const d of calendario) {
    if (!day(d) || d < desde || d > corte || calendar.has(d)) throw Error("Calendario inválido");
    calendar.add(d);
  }
  const found = new Map();
  for (const input of dias) {
    const d = input && input.fecha;
    if (!day(d) || d < desde || d > corte || found.has(d)) throw Error("Fecha diaria inválida o duplicada");
    const state = input.taller ?? "SIN_EVIDENCIA";
    if (!STATES.has(state)) throw Error("Evidencia de taller inválida");
    const row = { fecha: d, taller: state };
    for (const k of VOLUME_KEYS) row[k] = volume(input[k]);
    found.set(d, row);
  }
  const sequence = [];
  for (let d = +new Date(desde), end = +new Date(corte); d <= end; d += 86400000) {
    const fecha = new Date(d).toISOString().slice(0, 10);
    sequence.push(found.get(fecha) || { fecha, taller: "SIN_EVIDENCIA", casaL: null,
      comisionistaL: null, internoL: null, fisicoL: null });
  }
  const business = sequence.filter(row => calendar.has(row.fecha));
  const totals = aggregate(business, modo), fullPeriod = aggregate(sequence, modo);
  const discounted = [], conflict = [], noProof = [];
  for (const row of business) {
    const measured = movementFor(row, modo).moved;
    if (row.taller === "COMPLETO_FUERA") {
      if (measured === 0) discounted.push(row.fecha);
      else if (measured == null) noProof.push(row.fecha);
      else conflict.push(row.fecha);
    } else if (row.taller === "SIN_EVIDENCIA") noProof.push(row.fecha);
  }
  const base = business.length, adjusted = base - discounted.length;
  const avg = base > 0 && totals.movimiento_l != null ? totals.movimiento_l / base : null;
  // Never present a complete adjusted KPI unless workday availability is known.
  const adjustedAvg = adjusted > 0 && totals.movimiento_l != null && !noProof.length && !conflict.length
    ? totals.movimiento_l / adjusted : null;
  const capacity = volume(capacidadNominalL);
  return {
    unidad, desde, corte, fuente_total: modo,
    habiles: {
      ...totals, dias: base, litros_por_dia: avg,
      jornadas_completas_taller_descontadas: discounted,
      jornadas_sin_evidencia_suficiente: noProof,
      jornadas_con_conflicto_taller_movimiento: conflict,
      dias_tras_descuentos_acreditados: adjusted,
      litros_por_dia_ajustado_taller: adjustedAvg,
      equivalentes_de_carga_por_dia: capacity > 0 && avg != null ? avg / capacity : null,
    },
    calendario_completo: { ...fullPeriod, dias: sequence.length },
  };
}

module.exports = { buildProductividadUnidad };
