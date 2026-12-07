/**
 * Genera Excel con 3 hojas adicionales al Dashboard (sin modificar hojas actuales):
 * A) Provincia Venta diaria (reales + proyectados), ACUM, PROM, PROY, Comp, Dif Comp
 * B) Provincia Comisiones (descuento/kg diario), ACUM = sum(desc)/sum(kg)
 * C) IGF ejecutivo horizontal: V1, vMax, Forecast, deltas $/kg y MXN; Totales Provincia y Centro
 *
 * Lista de plantas Provincia: env ARR_ZONA_PROVINCIA (comma-separated) o todas las que tengan datos.
 */

"use strict";

/**
 * Exportación Dashboard ARR Forecast: ExcelJS (estilos reales en .xlsx).
 * Otras rutas del servidor siguen usando `xlsx` (SheetJS) en server.js — no mezclar aquí.
 */
const ExcelJS = require("exceljs");
const excelTheme = require("./excel-theme");
const ventaProyeccionMes = require("./venta-proyeccion-mes");
const { appendComprasWorksheet } = require("./compras-excel");
const igfDiarioPuebla = require("./igf-diario-puebla");
const datosPlanta = require("./igf-diario-datos-planta");
const monthlyFinancials = require("./igf-diario-monthly-financials");

const IGF_VAR_ORDER = [
  "venta_ton", "margen_kg", "com_desc_kg", "gasto_kg", "impuesto_kg",
  "hg_pct", "hg_kg", "bancos_planta_kg", "provision_planta_kg",
  "util_oper_kg", "util_oper_importe",
  "gtos_apoyos_corp_kg", "bancos_corp_kg", "otros_programas_kg", "inversiones_kg",
  "resultado_final_kg", "resultado_final_importe",
];

function getProvinciaPlantCodes() {
  const env = (process.env.ARR_ZONA_PROVINCIA || "").trim();
  if (env) return env.split(",").map((s) => s.trim()).filter(Boolean);
  return [];
}

/**
 * Obtiene empresas (plantas) de IGF compromiso para el mes y las separa en Provincia vs Centro.
 * Si no hay config de Provincia, todas se consideran Provincia para las hojas diarias.
 */
async function getPlantasZona(client, year, month) {
  const provinciaCodes = getProvinciaPlantCodes();
  const r = await client.query(
    `SELECT DISTINCT c.empresa FROM igf.compromiso_lines c
     JOIN igf.versions v ON v.id = c.version_id
     WHERE v.plant_code = 'GLOBAL' AND v.year = $1 AND v.month = $2`,
    [year, month]
  );
  const empresas = (r.rows || []).map((row) => (row.empresa || "").trim()).filter(Boolean);
  const provincia = provinciaCodes.length
    ? empresas.filter((e) => provinciaCodes.some((p) => e.toUpperCase().includes(p.toUpperCase())))
    : [...empresas];
  const centro = provinciaCodes.length ? empresas.filter((e) => !provincia.includes(e)) : [];
  return { provincia, centro, todas: empresas };
}

/**
 * Genera buffer Excel con las 3 hojas.
 * @param {object} client - pg client
 * @param {number} year
 * @param {number} month
 * @param {string} plantCode - planta para datos ARR (si una DB por planta); si no, se usan todas las de arr.ventas_diarias_cliente
 */
const IGF_FORECAST_COLS = [
  "empresa", "venta_ton", "margen_kg", "com_desc_kg", "presupuesto_kg", "folios_aprob_zp_kg", "folios_carro_kg",
  "impuesto_kg", "hg_pct", "hg_kg", "bancos_planta_kg", "provision_planta_kg", "util_oper_kg", "util_oper_importe",
  "gtos_apoyos_corp_kg", "bancos_corp_kg", "otros_programas_kg", "inversiones_kg", "resultado_final_kg", "resultado_final_importe",
];
const IGF_FORECAST_HEADERS = [
  "Empresa", "Venta (ton)", "Margen ($/kg)", "Com. y Desc. ($/kg)", "Presupuesto ($/kg)", "Folios Aprob. ZP ($/kg)", "Folios carro ($/kg)",
  "Impuesto ($/kg)", "HG (%)", "HG ($/kg)", "Bancos Planta", "Prov. Planta", "Util. Oper. ($/kg)", "Util. Oper. (Importe)",
  "Gtos/Apoyos Corp", "Bancos Corp.", "Otros Programas", "Inversiones", "Resultado ($/kg)", "Resultado (Importe)",
];

/**
 * IGF tal como se guarda al subir la hoja "Compromiso" (modIgfUpload / BuildInsertCompromiso).
 * Mismo orden que INSERT en igf.compromiso_lines — sin forecast ARR, sin presupuesto/folios ni recálculo de utilidad/resultado.
 */
const IGF_COMPROMISO_RAW_COLS = [
  "empresa", "venta_ton", "margen_kg", "com_desc_kg", "gasto_kg", "impuesto_kg", "hg_pct", "hg_kg",
  "bancos_planta_kg", "provision_planta_kg", "util_oper_kg", "util_oper_importe",
  "gtos_apoyos_corp_kg", "bancos_corp_kg", "otros_programas_kg", "inversiones_kg",
  "resultado_final_kg", "resultado_final_importe",
];
/** Subtítulos fila 7 — alineados a plantilla tipo “ABRIL, 2026” (datos desde fila 9). */
const IGF_COMPROMISO_HEADER_ROW7 = [
  "Empresa",
  "Venta",
  "Margen",
  "Com. y Desc.",
  "Gasto",
  "Impuestos",
  "HG - %",
  "HG - $/Kg",
  "Bancos Planta",
  "Provisión Planta",
  "Util. Operación - $/Kg",
  "Util. Operación - Importe",
  "Gtos, Apoyos y Prov",
  "Bancos Corp.",
  "Otros Programas",
  "Inversiones",
  "Resultado Final - $/Kg",
  "Resultado Final - Importe",
];
/** Fila 6 (encabezado superior) — una etiqueta por columna para parsers VBA de dos filas. */
const IGF_COMPROMISO_HEADER_ROW6 = [
  "Empresa",
  "Venta y margen",
  "Venta y margen",
  "Venta y margen",
  "Gasto operativo",
  "Gasto operativo",
  "HG",
  "HG",
  "Planta",
  "Planta",
  "Utilidad operación",
  "Utilidad operación",
  "Corporativo",
  "Corporativo",
  "Corporativo",
  "Corporativo",
  "Resultado",
  "Resultado",
];

/** Alineado a VBA: título fila 1, encabezados 6–7, fila 8 vacía, datos fila 9. */
const MESES_NOMBRE_ES = [
  "",
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function padRowToCols(row, colCount) {
  const out = row.slice(0, colCount);
  while (out.length < colCount) out.push("");
  return out;
}

/** Nombre de hoja semanal provincia (PROY venta col I, PROY desc $/kg al final del bloque desc). */
const SHEET_PRONOSTICO = "Pronostico";

/** Fila 1-based donde empieza el segundo bloque resumen en "IGF Forecast" (títulos). */
const IGF_FORECAST_SECOND_BLOCK_HEADER_ROW = 28;

/** Plantas en orden del cuadro inferior (debe coincidir con filas IGF superiores C18:C23 típicas). */
const IGF_PROVINCIA_RESUMEN_PLANTAS = [
  "GT Puebla",
  "Tehuacan",
  "Acapulco",
  "GTM Queretaro",
  "GTM San Luis",
  "Morelos",
];

/** Mini-resumen provincia: encabezado + filas planta + Zona (encima de la tabla IGF principal, hoja Compromiso 18 col). */
const IGF_MINI_RESUMEN_EXCEL_ROW_COUNT = 1 + IGF_PROVINCIA_RESUMEN_PLANTAS.length + 1;
/** Primera fila Excel de encabezados de la tabla grande (después de título, hueco y mini). */
const IGF_COMPROMISO_MAIN_HEADER_EXCEL_ROW = 6 + IGF_MINI_RESUMEN_EXCEL_ROW_COUNT;
/** Índice 0-based de la primera fila de datos de la tabla IGF superior (Compromiso con mini arriba). */
const IGF_COMPROMISO_DATA_START_ROW0 = 5 + IGF_MINI_RESUMEN_EXCEL_ROW_COUNT + 2 + 1;

/**
 * plant_code en arr.provincia_plants / título Pronostico ("Puebla — venta (ton)")
 * → etiquetas usadas en el bloque resumen IGF (col A filas 29–34).
 */
const PRONOSTICO_PLANT_CODE_TO_IGF_RESUMEN_LABELS = {
  Puebla: ["GT Puebla"],
  Tehuacán: ["Tehuacan"],
  Tehuacan: ["Tehuacan"],
  Acapulco: ["Acapulco"],
  "Querétaro": ["GTM Queretaro"],
  Queretaro: ["GTM Queretaro"],
  "San Luis": ["GTM San Luis"],
  Morelos: ["Morelos"],
};

/** Alias exactos (sin substring). GT Puebla ↔ Puebla, GTM Querétaro ↔ Querétaro, etc. */
const FORECAST_EXPORT_PLANT_ALIASES = [
  { canon: "Puebla", keys: ["puebla", "gt puebla"] },
  { canon: "Tehuacan", keys: ["tehuacan", "tehuacán"] },
  { canon: "Acapulco", keys: ["acapulco"] },
  { canon: "Queretaro", keys: ["queretaro", "querétaro", "gtm queretaro", "gtm querétaro"] },
  { canon: "San Luis", keys: ["san luis", "gtm san luis", "GTM - San Luis P."] },
  { canon: "Morelos", keys: ["morelos"] },
];

const FMT_VENTA_TON_3 = "#,##0.000";

function canonicalForecastPlantKey(raw) {
  const n = normEmpresaKey(raw);
  if (!n) return "";
  for (const group of FORECAST_EXPORT_PLANT_ALIASES) {
    if (group.keys.some((k) => normEmpresaKey(k) === n)) return group.canon;
  }
  return "";
}

// Exact spellings of the same authorized plant in ARR, DICF and IGF exports.
function forecastPlantAliases(raw) {
  const canon = canonicalForecastPlantKey(raw);
  const group = FORECAST_EXPORT_PLANT_ALIASES.find(item => item.canon === canon);
  return [...new Set(group ? [canon,...group.keys] : [String(raw || "").trim()].filter(Boolean))];
}

function plantsEquivalent(a, b) {
  const left = String(a || "").trim();
  const right = String(b || "").trim();
  if (!left || !right) return false;
  if (normEmpresaKey(left) === normEmpresaKey(right)) return true;
  const ca = canonicalForecastPlantKey(left);
  const cb = canonicalForecastPlantKey(right);
  return Boolean(ca && cb && ca === cb);
}

function igfLabelForForecastPlant(raw) {
  const canon = canonicalForecastPlantKey(raw) || normEmpresaKey(raw);
  for (const [code, labels] of Object.entries(PRONOSTICO_PLANT_CODE_TO_IGF_RESUMEN_LABELS)) {
    if (plantsEquivalent(code, raw) || normEmpresaKey(code) === canon) {
      if (labels && labels[0]) return labels[0];
    }
  }
  return String(raw || "").trim();
}

function filterLabelsToPlant(labels, selected) {
  if (!selected) return (labels || []).slice();
  return (labels || []).filter((label) => plantsEquivalent(label, selected));
}

function scopedResumenLabels(selected) {
  if (!selected) return IGF_PROVINCIA_RESUMEN_PLANTAS.slice();
  const filtered = filterLabelsToPlant(IGF_PROVINCIA_RESUMEN_PLANTAS, selected);
  if (filtered.length) return filtered;
  const label = igfLabelForForecastPlant(selected);
  return label ? [label] : [];
}

function scopeProvinciaGrid(grid, selected) {
  if (!selected || !grid) return grid;
  const plants = (grid.plants || []).filter((p) => plantsEquivalent(p, selected));
  const byDate = (grid.byDate || []).map((d) => {
    const byPlant = {};
    const src = d.byPlant || {};
    for (const p of plants) {
      if (Object.prototype.hasOwnProperty.call(src, p)) byPlant[p] = src[p];
      else {
        const key = Object.keys(src).find((k) => plantsEquivalent(k, p));
        if (key) byPlant[p] = src[key];
      }
    }
    let tot = 0;
    for (const p of plants) {
      const v = byPlant[p];
      if (typeof v === "number" && Number.isFinite(v)) tot += v;
    }
    const next = { ...d, byPlant };
    if (d.tot != null) next.tot = tot;
    return next;
  });
  let forecastByPlant = grid.forecastByPlant;
  if (forecastByPlant instanceof Map) {
    forecastByPlant = new Map(
      [...forecastByPlant.entries()].filter(([k]) => plants.some((p) => plantsEquivalent(p, k)))
    );
  }
  return { ...grid, plants, byDate, forecastByPlant };
}

function empresaMatchesForecastPlant(empresa, selected) {
  return plantsEquivalent(empresa, selected);
}

async function resolveForecastExportPlant(client, raw) {
  const label = String(raw || "").trim();
  const canon = canonicalForecastPlantKey(label);
  if (!label || !canon || !client || typeof client.query !== "function") return null;
  const plantas = await client.query(
    `SELECT id, nombre, clave FROM public.plantas ORDER BY id`
  );
  const row = (plantas.rows || []).find((p) => {
    const nombre = String(p.nombre || "").trim();
    const clave = String(p.clave || "").trim();
    return plantsEquivalent(nombre, label) || (clave && plantsEquivalent(clave, label)) || plantsEquivalent(nombre, canon);
  });
  if (!row || !Number.isFinite(Number(row.id))) return null;
  let provinciaPlantCode = canon;
  try {
    const resolved = await resolveArrClientesMesPlantCode(client, String(row.nombre || canon));
    if (resolved) provinciaPlantCode = resolved;
  } catch {
    provinciaPlantCode = canon;
  }
  return {
    plantaId: Number(row.id),
    nombre: String(row.nombre || "").trim(),
    clave: String(row.clave || "").trim(),
    canon,
    provinciaPlantCode,
    igfLabel: igfLabelForForecastPlant(label),
  };
}

function igfSupportNames(index) {
  const prefix = `~${index + 1}`;
  return {
    venta: `${prefix} Venta`,
    comisiones: `${prefix} Comis`,
    precio: `${prefix} Precio`,
    compras: `${prefix} Compras`,
  };
}

function preferHumanPlantRow(rows) {
  return [...rows].sort((a, b) => {
    const accent = (row) => /[^\u0000-\u007f]/.test(String(row && row.nombre || ""));
    if (accent(a) !== accent(b)) return accent(a) ? -1 : 1;
    return Number(a.id) - Number(b.id);
  })[0];
}

async function listIgfDiarioProvinciaPlants(client, year, month) {
  if (!client || typeof client.query !== "function") return [];
  const plantas = await client.query(`SELECT id, nombre, clave FROM public.plantas ORDER BY id`);
  let period = [];
  try {
    const zona = await getPlantasZona(client, year, month);
    period = zona && Array.isArray(zona.provincia) ? zona.provincia : [];
  } catch {
    period = [];
  }
  const rows = (plantas.rows || []).filter((row) => {
    const canon = canonicalForecastPlantKey(row && row.nombre) || canonicalForecastPlantKey(row && row.clave);
    if (!canon) return false;
    if (!period.length) return true;
    return period.some((emp) => plantsEquivalent(emp, row.nombre) || plantsEquivalent(emp, row.clave) || plantsEquivalent(emp, canon));
  });
  const groups = new Map();
  for (const row of rows) {
    const canon = canonicalForecastPlantKey(row.nombre) || canonicalForecastPlantKey(row.clave);
    if (!groups.has(canon)) groups.set(canon, []);
    groups.get(canon).push(row);
  }
  const order = FORECAST_EXPORT_PLANT_ALIASES.map((group) => group.canon);
  const canons = [...groups.keys()].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const out = [];
  for (const canon of canons) {
    const row = preferHumanPlantRow(groups.get(canon));
    const resolved = await resolveForecastExportPlant(client, row.nombre || canon);
    if (!resolved) continue;
    resolved.nombre = String(row.nombre || resolved.nombre || canon).trim();
    out.push(resolved);
  }
  return out;
}

async function appendIgfDiarioTodas(wb, client, year, month, options, grids) {
  const packets = options && options.igfDiarioPlantas;
  if (!Array.isArray(packets) || !packets.length) return;
  const fechaCorte = (options && options.fechaCorte ? String(options.fechaCorte).trim().slice(0, 10) : "") || "";
  const projection = fechaCorte ? await buildPronosticoProjectionContext(client, year, month, fechaCorte) : null;
  const priorPart = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const priorDescuentoGrid = await getDescuentoPorKiloGrid(client, priorPart.year, priorPart.month, "");
  const plantSheetNames = [];
  const seen = new Set();
  for (let i = 0; i < packets.length; i += 1) {
    const packet = packets[i] || {};
    const human = String(packet.humanName || packet.exportPlant || "").trim();
    const exportPlant = String(packet.exportPlant || human || "").trim();
    if (!human || !exportPlant) continue;
    const title = igfDiarioPuebla.sheetTitleFor(human);
    const fold = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    if (seen.has(fold)) continue;
    seen.add(fold);
    const names = igfSupportNames(plantSheetNames.length);
    const scopedVenta = scopeProvinciaGrid(grids.ventaTonGrid, exportPlant);
    hojaA(wb, scopedVenta, year, month, null, "", "", {
      ventaCanal: scopeProvinciaGrid(grids.ventaCanal, exportPlant),
      omitTotProvincia: true,
      pronosticoProjection: projection,
      sheetName: names.venta,
    });
    hojaB(
      wb,
      scopeProvinciaGrid(grids.descuentoGrid, exportPlant),
      scopedVenta,
      year,
      month,
      "",
      "",
      scopeProvinciaGrid(grids.descuentoCanal, exportPlant),
      {
        pronosticoProjection: projection,
        sheetName: names.comisiones,
        priorDescuentoByDate: scopeProvinciaGrid(priorDescuentoGrid, exportPlant).byDate || [],
      }
    );
    appendPrecioWorksheet(wb, year, month, packet.precioDiario || [], names.precio);
    if (packet.comprasPayload) {
      await appendComprasWorksheet(wb, packet.comprasPayload, {
        plantName: human,
        corteYmd: fechaCorte,
        sheetName: names.compras,
      });
    } else {
      wb.addWorksheet(names.compras);
    }
    for (const name of Object.values(names)) {
      const hidden = wb.getWorksheet(name);
      if (hidden) hidden.state = "hidden";
    }
    igfDiarioPuebla.fillIgfDiarioPuebla(wb, {
      year,
      month,
      sheetLabel: human,
      humanName: human,
      supports: names,
      plantEquivalent: (label) => plantsEquivalent(label, exportPlant),
      corporativos: packet.corporativos,
      operativos: packet.operativos,
      desglose: packet.desglose,
      distribucionOverrides: packet.distribucionOverrides,
      marginOverrides: packet.marginOverrides,
      cierresEmpresariales: options && options.cierresEmpresariales,
      corteYmd: fechaCorte,
      dailyInsights: packet.dailyInsights || null,
    });
    plantSheetNames.push(title);
  }
  if (!plantSheetNames.length) return;
  igfDiarioPuebla.fillIgfDiarioProvincia(wb, {
    year,
    month,
    plantSheets: plantSheetNames,
    corteYmd: fechaCorte,
    cierresEmpresariales: options && options.cierresEmpresariales,
    dailyInsights: options && options.igfProvinciaInsights,
  });
  if (options && options.igfWeeklyTodasSummary && !wb.getWorksheet("RESUMEN")) wb.addWorksheet("RESUMEN");
  const resumenLead = options && options.igfWeeklyTodasSummary ? ["RESUMEN"] : [];
  igfDiarioPuebla.orderIgfSheetsFirst(wb, [...resumenLead, "IGF Diario Provincia", ...plantSheetNames]);
}

function normEmpresaKey(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-–—]/g, " ")
    .replace(/\s+/g, " ");
}

function normalizeArrEmpresaAccents(s) {
  if (s == null || s === "") return "";
  return String(s).normalize("NFD").replace(/\p{M}/gu, "").trim().toUpperCase();
}

/**
 * Misma resolución de planta que GET /api/dashboard/arr-clientes-mes:
 * match accent-insensitive contra arr.provincia_plants.plant_code; si hay varios, el más largo.
 */
async function resolveArrClientesMesPlantCode(client, empresa) {
  const emp = String(empresa || "").trim();
  if (!emp || !client || typeof client.query !== "function") return null;
  const provRes = await client.query("SELECT plant_code FROM arr.provincia_plants ORDER BY plant_code");
  const provinciaPlantCodes = (provRes.rows || []).map((r) => String(r.plant_code || "").trim()).filter(Boolean);
  const empNorm = normalizeArrEmpresaAccents(emp);
  const matches = provinciaPlantCodes.filter((p) => {
    const pNorm = normalizeArrEmpresaAccents(p);
    return empNorm === pNorm || empNorm.includes(pNorm) || pNorm.includes(empNorm);
  });
  if (!matches.length) return null;
  return matches.reduce((a, b) => (a.length >= b.length ? a : b));
}

/** Alinea códigos de planta (p. ej. "Tehuacán" vs "Tehuacan") con la lista canónica de `arr.provincia_plants`. */
function resolveCanonicalPlantCode(rawCode, plants) {
  const w = String(rawCode || "").trim();
  if (!w || !Array.isArray(plants) || !plants.length) return null;
  if (plants.includes(w)) return w;
  const nw = normEmpresaKey(w);
  for (const p of plants) {
    if (normEmpresaKey(p) === nw) return p;
  }
  for (const p of plants) {
    const np = normEmpresaKey(p);
    if (np.includes(nw) || nw.includes(np)) return p;
  }
  return null;
}

/**
 * Obtiene PROY snapshot / mapa cuando la clave difiere por tildes o alias (Tehuacán vs Tehuacan).
 * @param {Map<string,{proy_venta_ton:number,proy_desc_kg:number}>} m
 */
function resolveProyFromPlantMap(m, plantCodeWanted) {
  const want = String(plantCodeWanted || "").trim();
  if (!want || !m || typeof m.get !== "function") return null;
  if (m.has(want)) return m.get(want);
  const nw = normEmpresaKey(want);
  for (const [k, v] of m.entries()) {
    if (normEmpresaKey(k) === nw) return v;
  }
  for (const [k, v] of m.entries()) {
    const nk = normEmpresaKey(k);
    if (nk.includes(nw) || nw.includes(nk)) return v;
  }
  return null;
}

/**
 * Puntuación para emparejar etiqueta resumen (ej. "GTM Queretaro") con clave Pronostico/IGF (ej. "Queretaro", "GT Puebla").
 */
function scorePlantMatch(wantNorm, codeNorm) {
  if (!wantNorm || !codeNorm) return -1;
  if (wantNorm === codeNorm) return 10000;
  if (wantNorm.includes(codeNorm) || codeNorm.includes(wantNorm)) {
    return 5000 - Math.abs(wantNorm.length - codeNorm.length);
  }
  const strip = (x) => x.replace(/^(gtm|gt)\s+/i, "").trim();
  const w = strip(wantNorm);
  const c = strip(codeNorm);
  if (w && c && (w === c || w.includes(c) || c.includes(w))) return 4000;
  const tokens = (x) => x.split(/\s+/).filter((t) => t.length > 2);
  const wt = tokens(wantNorm);
  const ct = tokens(codeNorm);
  let hit = 0;
  for (const a of wt) {
    for (const b of ct) {
      if (a === b || a.includes(b) || b.includes(a)) hit += 1;
    }
  }
  if (hit > 0) return 1000 + hit * 150;
  return -1;
}

/** Columnas (0-based) E,I,J,M,N,O,P — regla de tres respecto a fila IGF y columna B. F se enlaza aparte a la fila IGF (Impuestos). */
const IGF_RULE_OF_THREE_COL_INDICES = [4, 8, 9, 12, 13, 14, 15];

/** Índice de columna 0-based → letra Excel (A, B, …, Z, AA). */
function colIndexToA1Letter(col0) {
  let n = col0 + 1;
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Escapa nombre de hoja para fórmulas Excel ('Hoja'! si hace falta).
 */
function sheetRefForFormula(sheetName) {
  const n = String(sheetName || "");
  if (/[^A-Za-z0-9_]/.test(n) || /^\d/.test(n)) return `'${n.replace(/'/g, "''")}'`;
  return n;
}

/**
 * Añade fórmulas al segundo bloque de "IGF Forecast": venta PROY desde Pronostico!I, margen =C(fila IGF), desc PROY $/kg,
 * y regla de tres en E,F,I,J,M,N,O,P: =E$igf*$B$igf/B(fila) (columna B fija en numerador $B$igf; denominador B de la fila actual).
 * row0Header: índice 0-based de la fila de títulos (equivalente Excel fila row0Header+1).
 * worksheet: hoja ExcelJS (no SheetJS).
 */
function applyIgfProvinciaResumenFormulas(worksheet, nCols, row0Header, plantMetaList, pronosticoColI0, pronosticoDescCol0) {
  const sh = sheetRefForFormula(SHEET_PRONOSTICO);
  const colI = colIndexToA1Letter(pronosticoColI0);
  const colDesc = colIndexToA1Letter(pronosticoDescCol0);
  const margenCol = colIndexToA1Letter(2); // C
  const colB = colIndexToA1Letter(1);

  for (let i = 0; i < plantMetaList.length; i++) {
    const meta = plantMetaList[i];
    const r0 = row0Header + 1 + i;
    const excelRow = r0 + 1;
    if (meta.pronosticoVentaRow != null) {
      excelTheme.setCellFormula(worksheet, r0, 1, `${sh}!$${colI}$${meta.pronosticoVentaRow}`);
    }
    if (meta.igfMargenRow != null) {
      excelTheme.setCellFormula(worksheet, r0, 2, `$${margenCol}$${meta.igfMargenRow}`);
    }
    if (meta.pronosticoDescRow != null) {
      excelTheme.setCellFormula(worksheet, r0, 3, `${sh}!$${colDesc}$${meta.pronosticoDescRow}`);
    }
    const igfR = meta.igfMargenRow;
    if (igfR != null) {
      const colF = colIndexToA1Letter(5);
      excelTheme.setCellFormula(worksheet, r0, 5, `$${colF}$${igfR}`);
      for (const c0 of IGF_RULE_OF_THREE_COL_INDICES) {
        if (c0 >= nCols) continue;
        const L = colIndexToA1Letter(c0);
        excelTheme.setCellFormula(
          worksheet,
          r0,
          c0,
          `IF(${colB}${excelRow}=0,0,${L}$${igfR}*$${colB}$${igfR}/${colB}${excelRow})`
        );
      }
    }
  }

  const rZona = row0Header + 1 + plantMetaList.length;
  const firstDataR = row0Header + 1;
  const lastPlantR = row0Header + plantMetaList.length;
  const sumRange = `${colIndexToA1Letter(1)}${firstDataR + 1}:${colIndexToA1Letter(1)}${lastPlantR + 1}`;
  excelTheme.setCellFormula(worksheet, rZona, 1, `SUM(${sumRange})`);
}

/**
 * Resuelve fila Excel (1-based) de la fila PROY de una planta en la hoja Pronostico.
 * Prioridad: clave exacta en el mapa (incl. alias "GT Puebla" registrados al generar Pronostico), luego coincidencia por nombre.
 */
function matchPronosticoProyRow(plantToProyExcelRow, label) {
  const raw = String(label || "").trim();
  if (!raw) return null;
  if (plantToProyExcelRow.has(raw)) return plantToProyExcelRow.get(raw);
  const want = normEmpresaKey(label);
  if (!want) return null;
  for (const [code, excelRow] of plantToProyExcelRow) {
    if (normEmpresaKey(code) === want) return excelRow;
  }
  let bestRow = null;
  let best = -1;
  let bestKeyLen = -1;
  for (const [code, excelRow] of plantToProyExcelRow) {
    const k = normEmpresaKey(code);
    if (!k) continue;
    const sc = scorePlantMatch(want, k);
    if (sc > best || (sc === best && k.length > bestKeyLen)) {
      best = sc;
      bestKeyLen = k.length;
      bestRow = excelRow;
    }
  }
  return best >= 500 ? bestRow : null;
}

/**
 * Resuelve filas PROY en Pronostico para IGF: con mapas venta/desc separados, a veces solo uno tiene la clave.
 * Comportamiento equivalente al mapa único anterior: misma fila Excel cuando venta y desc tienen la misma altura de tabla.
 */
function pronosticoProyRowsForIgfLabel(plantToProyVentaExcelRow, plantToProyDescExcelRow, label) {
  const v = matchPronosticoProyRow(plantToProyVentaExcelRow, label);
  const d = matchPronosticoProyRow(plantToProyDescExcelRow, label);
  return {
    pronosticoVentaRow: v ?? d,
    pronosticoDescRow: d ?? v,
  };
}

/** Registra la misma fila PROY bajo el plant_code de BD y bajo cada etiqueta IGF del resumen (p. ej. GT Puebla). */
function registerPronosticoProyRows(plantToProyExcelRow, plantCodeDb, proyExcelRow) {
  const p = String(plantCodeDb || "").trim();
  if (!p) return;
  plantToProyExcelRow.set(p, proyExcelRow);
  const pn = normEmpresaKey(p);
  for (const [canon, extraLabels] of Object.entries(PRONOSTICO_PLANT_CODE_TO_IGF_RESUMEN_LABELS)) {
    const cn = normEmpresaKey(canon);
    if (pn !== cn && !(pn.includes(cn) && cn.length >= 4) && !(cn.includes(pn) && pn.length >= 4)) continue;
    for (const lbl of extraLabels) plantToProyExcelRow.set(String(lbl).trim(), proyExcelRow);
    return;
  }
}

/**
 * Mapa empresa (celda A) → fila Excel 1-based en la primera tabla IGF (columna margen = C).
 */
function buildIgfEmpresaToExcelRowMap(dataRowsAoa, dataStartRow0) {
  const m = new Map();
  for (let i = 0; i < dataRowsAoa.length; i++) {
    const row = dataRowsAoa[i];
    const emp = row && row[0] != null ? String(row[0]).trim() : "";
    if (!emp) continue;
    const excelRow = dataStartRow0 + i + 1;
    m.set(normEmpresaKey(emp), excelRow);
  }
  return m;
}

function matchIgfMargenRow(empresaToExcelRow, label) {
  const want = normEmpresaKey(label);
  if (!want) return null;
  if (empresaToExcelRow.has(want)) return empresaToExcelRow.get(want);
  let bestRow = null;
  let best = -1;
  let bestKeyLen = -1;
  for (const [k, row] of empresaToExcelRow) {
    const sc = scorePlantMatch(want, k);
    if (sc > best || (sc === best && k.length > bestKeyLen)) {
      best = sc;
      bestKeyLen = k.length;
      bestRow = row;
    }
  }
  return best >= 500 ? bestRow : null;
}

/** Fila IGF Forecast API (dashboard) que corresponde a una etiqueta del resumen (GT Puebla, etc.). */
function matchIgfForecastDataRow(igfRows, label) {
  const want = normEmpresaKey(label);
  if (!want) return null;
  const rows = (igfRows || []).filter((r) => {
    const e = r && r.empresa != null ? String(r.empresa).trim() : "";
    return e && !/^TOTALES?$/i.test(e);
  });
  let best = null;
  let bestScore = -1;
  let bestKeyLen = -1;
  for (const row of rows) {
    const k = normEmpresaKey(row.empresa);
    const sc = scorePlantMatch(want, k);
    if (sc > bestScore || (sc === bestScore && k.length > bestKeyLen)) {
      bestScore = sc;
      bestKeyLen = k.length;
      best = row;
    }
  }
  return bestScore >= 500 ? best : null;
}

/** hg_pct en API/BD es decimal (0.12); mismo número que muestra el dashboard como 12.0. */
function hgPctDbToDashboardPercent(hgPct) {
  const n = Number(hgPct);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100 * 10) / 10;
}

/**
 * HG (%) del IGF Dashboard en el bloque resumen (mismas filas que B/C/D).
 * Plantilla 18 col: columna G (índice 6). Plantilla 20 col: columna I — "HG (%)" (índice 8).
 * Fila Zona Provincia: sin total HG (vacío).
 */
function applyIgfResumenHgPctFromDashboard(worksheet, row0Header, igfRows, nCols, resumenPlantas) {
  const labels = resumenPlantas && resumenPlantas.length ? resumenPlantas : IGF_PROVINCIA_RESUMEN_PLANTAS;
  const hgCol0 = nCols >= 20 ? 8 : 6;
  for (let i = 0; i < labels.length; i++) {
    const dataRow = matchIgfForecastDataRow(igfRows, labels[i]);
    const pct = dataRow && dataRow.hg_pct != null ? hgPctDbToDashboardPercent(dataRow.hg_pct) : null;
    if (pct == null) continue;
    const r0 = row0Header + 1 + i;
    excelTheme.setCellNumber(worksheet, r0, hgCol0, pct, excelTheme.FMT_PCT_DISPLAY);
  }
}

/**
 * Bloque resumen plantilla 18 col: H regla de tres vs tabla superior;
 * K = C+D-E-F-H-I-J; L = K*B*1000; Q = K-M-N-O-P; R = Q*B*1000.
 * Fila Zona Provincia: solo L y R con SUM (K35 sin fórmula).
 */
function applyIgfResumenBlockDerivedFormulas(worksheet, row0Header, plantMetaList, nCols) {
  if (nCols !== IGF_COMPROMISO_HEADER_ROW7.length) return;
  const B = colIndexToA1Letter(1);
  const C = colIndexToA1Letter(2);
  const D = colIndexToA1Letter(3);
  const E = colIndexToA1Letter(4);
  const F = colIndexToA1Letter(5);
  const G = colIndexToA1Letter(6);
  const H = colIndexToA1Letter(7);
  const I = colIndexToA1Letter(8);
  const J = colIndexToA1Letter(9);
  const K = colIndexToA1Letter(10);
  const L = colIndexToA1Letter(11);
  const M = colIndexToA1Letter(12);
  const N = colIndexToA1Letter(13);
  const O = colIndexToA1Letter(14);
  const P = colIndexToA1Letter(15);
  const Q = colIndexToA1Letter(16);
  const R = colIndexToA1Letter(17);

  const setDerivedForPlantRow = (r0, igfR) => {
    const er = r0 + 1;
    if (igfR != null) {
      excelTheme.setCellFormula(
        worksheet,
        r0,
        7,
        `IF($${G}$${igfR}=0,0,${H}$${igfR}*$${G}${er}/$${G}$${igfR})`
      );
    }
    excelTheme.setCellFormula(worksheet, r0, 10, `=${C}${er}+${D}${er}-${E}${er}-${F}${er}-${H}${er}-${I}${er}-${J}${er}`);
    excelTheme.setCellFormula(worksheet, r0, 11, `=${K}${er}*${B}${er}*1000`);
    excelTheme.setCellFormula(worksheet, r0, 16, `=${K}${er}-${M}${er}-${N}${er}-${O}${er}-${P}${er}`);
    excelTheme.setCellFormula(worksheet, r0, 17, `=${Q}${er}*${B}${er}*1000`);
  };

  for (let i = 0; i < plantMetaList.length; i++) {
    setDerivedForPlantRow(row0Header + 1 + i, plantMetaList[i].igfMargenRow);
  }

  const rZona = row0Header + 1 + plantMetaList.length;
  const firstPlantExcel = row0Header + 2;
  const lastPlantExcel = row0Header + 1 + plantMetaList.length;
  excelTheme.setCellFormula(worksheet, rZona, 11, `SUM($${L}$${firstPlantExcel}:$${L}$${lastPlantExcel})`);
  excelTheme.setCellFormula(worksheet, rZona, 17, `SUM($${R}$${firstPlantExcel}:$${R}$${lastPlantExcel})`);
}

/**
 * Tercer bloque (mini-resumen) debajo de "Zona Provincia" (a partir de A36 en la plantilla típica):
 * reacomoda valores (Venta/Margen/Com.Desc/Impuestos/HG $/kg) y calcula:
 * INGRESO, OPERATIVOS, CORPORATIVOS, GASTO, Util Oper (Importe), Resultado Final (Importe).
 *
 * Notas:
 * - Se basa en la tabla superior del bloque resumen (mismas filas por planta).
 * - Mantiene exactamente las fórmulas provistas por el usuario (ajustadas a filas dinámicas).
 */
function applyIgfMiniResumenFormulas(worksheet, row0Header, plantCount, nCols, options = {}) {
  // Solo tiene sentido en la plantilla "Compromiso" (18 cols: A..R) porque usa M:P.
  if (nCols !== IGF_COMPROMISO_HEADER_ROW7.length) return;
  const miniAtTop = options.miniAtTop !== false;
  const provinciaHeaderExcelRow = row0Header + 1; // 1-based: encabezado bloque resumen provincia
  const firstPlantExcelRow = provinciaHeaderExcelRow + 1;
  const zonaExcelRow = firstPlantExcelRow + plantCount;
  let miniHeaderExcelRow;
  let miniFirstDataExcelRow;
  let miniZonaExcelRow;
  if (miniAtTop) {
    miniHeaderExcelRow = 6;
    miniFirstDataExcelRow = 7;
    miniZonaExcelRow = miniFirstDataExcelRow + plantCount;
  } else {
    miniHeaderExcelRow = zonaExcelRow + 1;
    miniFirstDataExcelRow = miniHeaderExcelRow + 1;
    miniZonaExcelRow = miniFirstDataExcelRow + plantCount;
  }

  // Encabezados del mini-resumen (A..L)
  const headers = [
    "Empresa",
    "Venta",
    "Margen",
    "Com. y Desc.",
    "Impuestos",
    "HG - $/Kg",
    "INGRESO",
    "OPERATIVOS",
    "CORPORATIVOS",
    "GASTO",
    "Util. Operación - Importe",
    "Resultado Final - Importe",
  ];

  // Estilo base (sin depender de constantes internas de excel-theme)
  const fillHeader = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
  const fillLabel = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9D9D9" } };
  const borderBlack = { style: "thin", color: { argb: "FF000000" } };
  // Formatos numéricos (Excel guarda formato, no el idioma de la UI):
  // - Verde: 2 decimales
  // - Azul: moneda MXN sin decimales (enteros; negativos en rojo)
  const FMT_2DEC = "#,##0.00";
  const FMT_CURRENCY_MXN_INT = '"$"#,##0;[Red]"$"#,##0';
  const applyCellBorder = (cell) => {
    cell.border = { top: borderBlack, left: borderBlack, bottom: borderBlack, right: borderBlack };
  };

  for (let c0 = 0; c0 < headers.length; c0++) {
    const cell = worksheet.getCell(miniHeaderExcelRow, c0 + 1);
    cell.value = headers[c0];
    cell.fill = fillHeader;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    applyCellBorder(cell);
  }

  for (let i = 0; i < plantCount; i++) {
    const srcExcelRow = firstPlantExcelRow + i; // fila de planta en bloque resumen superior
    const dstExcelRow = miniFirstDataExcelRow + i; // fila mini-resumen

    // A: Empresa (mismo texto que la fila del bloque superior)
    {
      excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 0, `A${srcExcelRow}`);
      const cell = worksheet.getCell(dstExcelRow, 1);
      cell.fill = fillLabel;
      cell.font = { bold: true, color: { argb: "FF000000" }, size: 11 };
      cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
      applyCellBorder(cell);
    }

    // Reacomodo (mismos valores, solo reubicados)
    // B = B(src)  Venta
    // C = C(src)  Margen
    // D = D(src)  Com y Desc
    // E = F(src)  Impuestos
    // F = H(src)  HG - $/Kg
    excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 1, `=B${srcExcelRow}`);
    excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 2, `=C${srcExcelRow}`);
    excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 3, `=D${srcExcelRow}`);
    excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 4, `=F${srcExcelRow}`);
    excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 5, `=H${srcExcelRow}`);

    // INGRESO (G): (Margen − HG $/kg + Com/Desc) × Venta(ton) × 1000 — misma lógica que mini-resumen web.
    excelTheme.setCellFormula(
      worksheet,
      dstExcelRow - 1,
      6,
      `=(C${dstExcelRow}-F${dstExcelRow}+D${dstExcelRow})*B${dstExcelRow}*1000`
    );
    // H (OPERATIVOS) = (Gasto + Bancos Planta + Provisión Planta en tabla superior + Impuestos en mini) * Venta * 1000
    // Equiv. Excel: =(E_src+I_src+J_src+E_dst)*B_dst*1000 (ej. fila 39 vs 29).
    excelTheme.setCellFormula(
      worksheet,
      dstExcelRow - 1,
      7,
      `=(E${srcExcelRow}+I${srcExcelRow}+J${srcExcelRow}+E${dstExcelRow})*B${dstExcelRow}*1000`
    );
    // I = SUM(M:P)*B*1000 (corporativos) tomando la fila fuente
    excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 8, `=SUM(M${srcExcelRow}:P${srcExcelRow})*B${dstExcelRow}*1000`);
    // J = H+I
    excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 9, `=H${dstExcelRow}+I${dstExcelRow}`);
    // K = G-H
    excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 10, `=G${dstExcelRow}-H${dstExcelRow}`);
    // L = K-I
    excelTheme.setCellFormula(worksheet, dstExcelRow - 1, 11, `=K${dstExcelRow}-I${dstExcelRow}`);

    // Bordes para el resto de celdas de la fila (B..L)
    for (let c = 2; c <= 12; c++) {
      const cell = worksheet.getCell(dstExcelRow, c);
      applyCellBorder(cell);
      if (c >= 2) cell.alignment = { vertical: "middle", horizontal: "right" };
    }

    // Formatos:
    // E (Impuestos) y F (HG - $/Kg): 2 decimales (verde)
    worksheet.getCell(dstExcelRow, 5).numFmt = FMT_2DEC;
    worksheet.getCell(dstExcelRow, 6).numFmt = FMT_2DEC;
    // G..L (dinero): moneda sin decimales (azul)
    for (let col = 7; col <= 12; col++) {
      worksheet.getCell(dstExcelRow, col).numFmt = FMT_CURRENCY_MXN_INT;
    }
  }

  // Fila total "Zona Provincia": SUM(G..L) sobre filas de plantas del mini-resumen
  const firstMiniData = miniFirstDataExcelRow;
  const lastMiniData = miniFirstDataExcelRow + plantCount - 1;
  const fillZonaA = { type: "pattern", pattern: "solid", fgColor: { argb: "FF7F7F7F" } };

  for (let c = 1; c <= 12; c++) {
    const cell = worksheet.getCell(miniZonaExcelRow, c);
    applyCellBorder(cell);
    if (c === 1) {
      cell.value = "Zona Provincia";
      cell.fill = fillZonaA;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
      cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    } else if (c >= 7 && c <= 12) {
      const colLetter = colIndexToA1Letter(c - 1);
      excelTheme.setCellFormula(
        worksheet,
        miniZonaExcelRow - 1,
        c - 1,
        `=SUM(${colLetter}${firstMiniData}:${colLetter}${lastMiniData})`
      );
      cell.numFmt = FMT_CURRENCY_MXN_INT;
      cell.fill = fillZonaA;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
      cell.alignment = { vertical: "middle", horizontal: "right" };
    } else {
      cell.fill = fillZonaA;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    }
  }

  // Bordes negros para todo el bloque (encabezado + plantas + zona), A..L
  try {
    excelTheme.applyBordersRangeBlack(worksheet, miniHeaderExcelRow - 1, 0, miniZonaExcelRow - 1, 11);
  } catch {
    /* ignore */
  }
}

/**
 * Variante de `applyIgfProvinciaResumenFormulas` para meses ya cerrados (sin hoja `Pronostico`):
 * - B (Venta) y D (Com. y Desc.) se toman de la fila IGF de la misma hoja en lugar de `Pronostico`.
 * - C (Margen), F (Impuestos) y E,I,J,M,N,O,P se copian directamente de la fila IGF (sin regla de tres,
 *   porque venta resumen = venta IGF cuando se trata del cierre real).
 * Mantiene la misma forma del bloque (encabezado en `row0Header`, plantas debajo y "Zona Provincia" al final con SUM).
 */
function applyIgfProvinciaResumenStaticFromIgf(worksheet, nCols, row0Header, plantMetaList) {
  const colB = colIndexToA1Letter(1);
  const colC = colIndexToA1Letter(2);
  const colD = colIndexToA1Letter(3);
  const colF = colIndexToA1Letter(5);

  for (let i = 0; i < plantMetaList.length; i++) {
    const meta = plantMetaList[i];
    const r0 = row0Header + 1 + i;
    const igfR = meta.igfMargenRow;
    if (igfR == null) continue;
    excelTheme.setCellFormula(worksheet, r0, 1, `$${colB}$${igfR}`);
    excelTheme.setCellFormula(worksheet, r0, 2, `$${colC}$${igfR}`);
    excelTheme.setCellFormula(worksheet, r0, 3, `$${colD}$${igfR}`);
    excelTheme.setCellFormula(worksheet, r0, 5, `$${colF}$${igfR}`);
    for (const c0 of IGF_RULE_OF_THREE_COL_INDICES) {
      if (c0 >= nCols) continue;
      const L = colIndexToA1Letter(c0);
      excelTheme.setCellFormula(worksheet, r0, c0, `$${L}$${igfR}`);
    }
  }

  const rZona = row0Header + 1 + plantMetaList.length;
  const firstDataR = row0Header + 1;
  const lastPlantR = row0Header + plantMetaList.length;
  const sumRange = `${colB}${firstDataR + 1}:${colB}${lastPlantR + 1}`;
  excelTheme.setCellFormula(worksheet, rZona, 1, `SUM(${sumRange})`);
}

/**
 * Añade filas 28+ (con relleno): títulos completos (misma cantidad de columnas que la tabla IGF), plantas provincia, Zona Provincia.
 * @param {string[]} secondBlockHeaders - ej. IGF_COMPROMISO_HEADER_ROW7 o IGF_FORECAST_HEADERS
 */
function appendProvinciaResumenToIgfData(data, nCol, dataRows, secondBlockHeaders, dataStartRow0 = 8, resumenPlantas) {
  const labels = resumenPlantas && resumenPlantas.length ? resumenPlantas : IGF_PROVINCIA_RESUMEN_PLANTAS;
  const nFirst = data.length;
  const pad = Math.max(0, IGF_FORECAST_SECOND_BLOCK_HEADER_ROW - nFirst - 1);
  for (let i = 0; i < pad; i++) data.push(padRowToCols([], nCol));
  const hdr = (secondBlockHeaders && secondBlockHeaders.length ? secondBlockHeaders : []).slice(0, nCol);
  data.push(padRowToCols(hdr, nCol));
  for (const pl of labels) data.push(padRowToCols([pl], nCol));
  data.push(padRowToCols(["Zona Provincia"], nCol));
  const row0Header = nFirst + pad;
  const empMap = buildIgfEmpresaToExcelRowMap(dataRows, dataStartRow0);
  return { row0Header, empMap };
}

/**
 * Hoja estilo plantilla Compromiso: título mes (fila 1), filas 2–5 vacías, encabezados 6–7, fila 8 vacía, datos desde fila 9.
 * Misma cantidad de columnas que IGF_COMPROMISO_RAW_COLS (18).
 */
function buildIgfCompromisoTemplateAoa(year, month, dataRows) {
  const n = IGF_COMPROMISO_HEADER_ROW7.length;
  const title = `${String(MESES_NOMBRE_ES[month] || "").toUpperCase()}, ${year}`;
  const rows = [];
  rows.push(padRowToCols([title], n));
  for (let i = 0; i < 4; i++) rows.push(padRowToCols([], n));
  for (let i = 0; i < IGF_MINI_RESUMEN_EXCEL_ROW_COUNT; i++) rows.push(padRowToCols([], n));
  rows.push(padRowToCols(IGF_COMPROMISO_HEADER_ROW6, n));
  rows.push(padRowToCols(IGF_COMPROMISO_HEADER_ROW7, n));
  rows.push(padRowToCols([], n));
  for (const line of dataRows) rows.push(padRowToCols(line, n));
  return rows;
}

/** Fila 6 para hoja IGF Forecast (20 columnas): presupuesto y folios ARR. */
const IGF_FORECAST_HEADER_ROW6 = [
  "Empresa",
  "Venta y margen",
  "Venta y margen",
  "Venta y margen",
  "Forecast ARR",
  "Forecast ARR",
  "Forecast ARR",
  "Impuestos",
  "HG",
  "HG",
  "Planta",
  "Planta",
  "Utilidad operación",
  "Utilidad operación",
  "Corporativo",
  "Corporativo",
  "Corporativo",
  "Corporativo",
  "Resultado",
  "Resultado",
];

async function fetchIgfCompromisoRawRows(client, year, month) {
  const ver = await client.query(
    `SELECT id FROM igf.versions
     WHERE plant_code = 'GLOBAL' AND year = $1::int AND month = $2::int
     ORDER BY version_number DESC LIMIT 1`,
    [year, month]
  );
  const versionId = ver.rows && ver.rows[0] && ver.rows[0].id != null ? Number(ver.rows[0].id) : null;
  if (versionId == null) return [];
  const r = await client.query(
    `SELECT empresa, venta_ton, margen_kg, com_desc_kg, gasto_kg, impuesto_kg, hg_pct, hg_kg,
            bancos_planta_kg, provision_planta_kg, util_oper_kg, util_oper_importe,
            gtos_apoyos_corp_kg, bancos_corp_kg, otros_programas_kg, inversiones_kg,
            resultado_final_kg, resultado_final_importe
       FROM igf.compromiso_lines
      WHERE version_id = $1::int
      ORDER BY id`,
    [versionId]
  );
  return r.rows || [];
}

/** Solo filas de datos (sin encabezados ni filas de título). Orden = IGF_COMPROMISO_RAW_COLS. */
function buildIgfCompromisoRawDataRows(dbRows) {
  const toNum = (v) => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const out = [];
  for (const row of dbRows) {
    const line = [];
    for (const key of IGF_COMPROMISO_RAW_COLS) {
      if (key === "empresa") {
        line.push(row.empresa != null ? String(row.empresa).trim() : "");
        continue;
      }
      const n = toNum(row[key]);
      if (n == null) {
        line.push("");
        continue;
      }
      // En BD hg_pct es decimal (ej. 0.0816); en Excel Compromiso suele verse como 8.16
      if (key === "hg_pct") {
        line.push(Math.round(n * 100 * 1e6) / 1e6);
      } else {
        line.push(n);
      }
    }
    out.push(line);
  }
  return out;
}

/**
 * Hoja completa lista para VBA modIgfUpload: filas 6–7 encabezados, datos fila 9+.
 * @param {string} sheetTitleRow1 - ej. "ABRIL, 2026"
 */
function buildIgfForecastStyleSheetAoa(sheetTitleRow1, headerRow6, headerRow7, dataRows) {
  const n = headerRow7.length;
  if (headerRow6.length !== n) throw new Error("buildIgfForecastStyleSheetAoa: headerRow6/7 distinto ancho");
  const rows = [];
  rows.push(padRowToCols([sheetTitleRow1], n));
  for (let i = 0; i < 4; i++) rows.push(padRowToCols([], n));
  rows.push(padRowToCols(headerRow6, n));
  rows.push(padRowToCols(headerRow7, n));
  rows.push(padRowToCols([], n));
  for (const line of dataRows) rows.push(padRowToCols(line, n));
  return rows;
}

/**
 * Map Provincia plant_code (canónico) ↔ public.plantas (nombre/clave) ↔ ARR (plant_code puede ser clave o nombre).
 * Igual que en lib/venta-proyeccion-mes.js
 */
const SQL_PM_ONE = `
  SELECT DISTINCT p.nombre AS prov_name,
         UPPER(TRIM(p.nombre)) AS key_nombre,
         UPPER(TRIM(COALESCE(p.clave, ''))) AS key_clave
    FROM public.plantas p
    JOIN arr.provincia_plants ap
      ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
      OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.clave)))
   WHERE UPPER(TRIM(COALESCE(p.nombre, ''))) != 'CORPORATIVO'
     AND UPPER(TRIM(COALESCE(p.clave, ''))) != 'CORPORATIVO'
     AND UPPER(TRIM(ap.plant_code)) = UPPER(TRIM($1::text))
`;

function parseYmdToDate(s) {
  const [y, m, d] = String(s || "").slice(0, 10).split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/** Lunes (ISO) de la semana que contiene la fecha YYYY-MM-DD (para cuadrícula tipo Excel). */
function mondayOfIsoWeekContainingYmd(ymdStr) {
  const d = parseYmdToDate(ymdStr);
  if (!d) return null;
  const isoDow = (dt) => (dt.getDay() === 0 ? 7 : dt.getDay());
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - (isoDow(m) - 1));
  return m;
}

/**
 * Rellena fechas del lookback (p. ej. marzo) cuando `venta_toneladas_diarias_provincia` no trae filas
 * pero sí existen kg en `ventas_diarias_cliente` (misma lógica que el fallback de getVentaToneladasGrid).
 * Solo escribe si la planta aún no tiene valor para esa fecha (no pisa provincial).
 */
async function mergeVentaLookbackGapsFromVentasCliente(client, ventaMapByPlant, plants, fromYmd, toYmd) {
  if (!fromYmd || !toYmd || !ventaMapByPlant || !plants || !plants.length) return;
  const r = await client.query(
    `WITH prov_map AS (
         SELECT DISTINCT p.nombre AS prov_name, UPPER(TRIM(p.nombre)) AS key_nombre, UPPER(TRIM(COALESCE(p.clave, ''))) AS key_clave
         FROM public.plantas p
         JOIN arr.provincia_plants ap ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
           OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.clave)))
         WHERE UPPER(TRIM(COALESCE(p.nombre, ''))) != 'CORPORATIVO' AND UPPER(TRIM(COALESCE(p.clave, ''))) != 'CORPORATIVO'
       )
       SELECT pm.prov_name AS plant_code, v.fecha, ROUND(SUM(v.kg) / 1000.0, 4)::numeric AS venta_ton
         FROM arr.ventas_diarias_cliente v
         JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
            OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
        WHERE v.fecha >= $1::date AND v.fecha <= $2::date
        GROUP BY pm.prov_name, v.fecha
        ORDER BY v.fecha`,
    [fromYmd, toYmd]
  );
  for (const row of r.rows || []) {
    const fecha = row.fecha && (typeof row.fecha === "string" ? row.fecha : row.fecha.toISOString?.().slice(0, 10));
    if (!fecha) continue;
    const rawP = (row.plant_code || "").toString().trim();
    const p = resolveCanonicalPlantCode(rawP, plants) || rawP;
    if (!p || !ventaMapByPlant.has(p)) continue;
    const m = ventaMapByPlant.get(p);
    if (m.has(fecha)) continue;
    const v = Number(row.venta_ton);
    if (!Number.isFinite(v)) continue;
    m.set(fecha, Math.round(v * 10000) / 10000);
  }
}

/**
 * Rellena fechas del lookback para descuento ($/kg) cuando `descuento_por_kilo_diario_provincia` no trae filas
 * pero sí existen descuentos + ventas en tablas diarias ARR.
 * Solo escribe si la planta aún no tiene valor para esa fecha (no pisa provincial).
 */
async function mergeDescLookbackGapsFromDiariosCliente(client, descMapByPlant, plants, fromYmd, toYmd) {
  if (!fromYmd || !toYmd || !descMapByPlant || !plants || !plants.length) return;
  const r = await client.query(
    `WITH prov_map AS (
         SELECT DISTINCT p.nombre AS prov_name, UPPER(TRIM(p.nombre)) AS key_nombre, UPPER(TRIM(COALESCE(p.clave, ''))) AS key_clave
         FROM public.plantas p
         JOIN arr.provincia_plants ap ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
           OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.clave)))
         WHERE UPPER(TRIM(COALESCE(p.nombre, ''))) != 'CORPORATIVO' AND UPPER(TRIM(COALESCE(p.clave, ''))) != 'CORPORATIVO'
       ),
       kg AS (
         SELECT pm.prov_name AS plant_code, v.fecha, SUM(v.kg) AS total_kg
         FROM arr.ventas_diarias_cliente v
         JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
            OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
        WHERE v.fecha >= $1::date AND v.fecha <= $2::date
        GROUP BY pm.prov_name, v.fecha
       ),
       descs AS (
         SELECT pm.prov_name AS plant_code, d.fecha, SUM(d.monto) AS total_monto
         FROM arr.descuentos_diarios_cliente d
         JOIN prov_map pm ON UPPER(TRIM(d.plant_code)) = pm.key_nombre
            OR (pm.key_clave <> '' AND UPPER(TRIM(d.plant_code)) = pm.key_clave)
        WHERE d.fecha >= $1::date AND d.fecha <= $2::date
        GROUP BY pm.prov_name, d.fecha
       )
       SELECT kg.plant_code, kg.fecha,
              ROUND((descs.total_monto / NULLIF(kg.total_kg, 0))::numeric, 2) AS descuento_por_kg
       FROM kg
       JOIN descs ON descs.plant_code = kg.plant_code AND descs.fecha = kg.fecha
       ORDER BY kg.fecha`,
    [fromYmd, toYmd]
  );
  for (const row of r.rows || []) {
    const fecha = row.fecha && (typeof row.fecha === "string" ? row.fecha : row.fecha.toISOString?.().slice(0, 10));
    if (!fecha) continue;
    const rawP = (row.plant_code || "").toString().trim();
    const p = resolveCanonicalPlantCode(rawP, plants) || rawP;
    if (!p || !descMapByPlant.has(p)) continue;
    const m = descMapByPlant.get(p);
    if (m.has(fecha)) continue;
    const v = Number(row.descuento_por_kg);
    if (!Number.isFinite(v)) continue;
    m.set(fecha, Math.round(v * 100) / 100);
  }
}

/**
 * Acumulado real del mes hasta fechaHasta por canal/subcanal (kg y descuento $).
 * Se usa para "Forecast" del mismo mes: regla de tres contra el total objetivo.
 */
async function fetchMtdKgMontoByCatSub(client, plantCode, year, month, fechaHasta) {
  const hasta = String(fechaHasta || "").slice(0, 10);
  const hastaDt = parseYmdToDate(hasta);
  if (!hastaDt) return [];
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const startDt = parseYmdToDate(start);
  if (!startDt || hastaDt < startDt) return [];
  const catYear = hastaDt.getFullYear();
  const catMonth = hastaDt.getMonth() + 1;

  const ventasR = await client.query(
    `WITH pm AS (${SQL_PM_ONE})
     SELECT v.canal AS categoria,
            COALESCE(v.subcanal, '') AS subcategoria,
            SUM(v.kg) AS kg
       FROM arr.ventas_diarias_cliente v
       JOIN pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
              OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
      WHERE v.fecha >= $2::date AND v.fecha <= $3::date
      GROUP BY v.canal, COALESCE(v.subcanal, '')`,
    [plantCode, start, hasta]
  );
  const kgByKey = new Map();
  for (const row of ventasR.rows || []) {
    const k = `${String(row.categoria || "").trim()}|${String(row.subcategoria || "").trim()}`;
    kgByKey.set(k, Number(row.kg || 0));
  }

  const descR = await client.query(
    `WITH pm AS (${SQL_PM_ONE})
     SELECT COALESCE(c.canal, 'Casa') AS categoria,
            COALESCE(c.subcanal, '') AS subcategoria,
            SUM(d.monto) AS monto
       FROM arr.descuentos_diarios_cliente d
       JOIN pm ON UPPER(TRIM(d.plant_code)) = pm.key_nombre
              OR (pm.key_clave <> '' AND UPPER(TRIM(d.plant_code)) = pm.key_clave)
       LEFT JOIN arr.cliente_categoria_mes c
         ON c.cliente_norm = d.cliente_norm AND c.year = $4 AND c.month = $5
        AND (
              c.plant_code = d.plant_code
           OR UPPER(TRIM(c.plant_code)) = UPPER(TRIM(pm.prov_name))
           OR (pm.key_clave <> '' AND UPPER(TRIM(c.plant_code)) = UPPER(TRIM(pm.key_clave)))
            )
      WHERE d.fecha >= $2::date AND d.fecha <= $3::date
      GROUP BY COALESCE(c.canal, 'Casa'), COALESCE(c.subcanal, '')`,
    [plantCode, start, hasta, catYear, catMonth]
  );
  const montoByKey = new Map();
  for (const row of descR.rows || []) {
    const k = `${String(row.categoria || "").trim()}|${String(row.subcategoria || "").trim()}`;
    montoByKey.set(k, Number(row.monto || 0));
  }

  const allKeys = new Set([...kgByKey.keys(), ...montoByKey.keys()]);
  const out = [];
  for (const key of allKeys) {
    const sep = key.indexOf("|");
    const categoria = sep >= 0 ? key.slice(0, sep) : key;
    const subcategoria = sep >= 0 ? key.slice(sep + 1) : "";
    const kg = kgByKey.get(key) || 0;
    const monto = montoByKey.get(key) || 0;
    out.push({ plant_code: plantCode, categoria, subcategoria, kg, monto });
  }
  out.sort((a, b) => {
    const p = String(a.categoria).localeCompare(String(b.categoria), "es");
    if (p !== 0) return p;
    return String(a.subcategoria).localeCompare(String(b.subcategoria), "es");
  });
  return out;
}

/**
 * Crea una hoja con el mismo formato visual de "IGF Forecast" (plantilla Compromiso 18 columnas)
 * pero para un mes ya cerrado del mismo año: usa los valores reales del IGF de cierre
 * (`igf.compromiso_lines` última versión del mes) y NO referencia la hoja `Pronostico`
 * (porque para meses cerrados no se genera).
 *
 * No modifica la hoja "IGF Forecast" original. Si no hay IGF cargado para ese mes, no crea hoja.
 *
 * @returns {Promise<boolean>} true si la hoja se creó, false si no había datos.
 */
async function appendHojaIgfMesHistorico(client, wb, year, month, sheetName, plantCode) {
  let rawIgfRows = await fetchIgfCompromisoRawRows(client, year, month);
  if (plantCode) rawIgfRows = (rawIgfRows || []).filter((r) => empresaMatchesForecastPlant(r && r.empresa, plantCode));
  if (!rawIgfRows || rawIgfRows.length === 0) return false;

  const dataRows = buildIgfCompromisoRawDataRows(rawIgfRows);
  // Convención de signo de "Com. y Desc." en hojas IGF históricas: igual que en IGF Forecast (negativo).
  // En igf.compromiso_lines del cierre suele guardarse positivo; aquí lo invertimos para consistencia visual
  // con la hoja IGF Forecast (que NO se modifica). Índice 3 = com_desc_kg en IGF_COMPROMISO_RAW_COLS.
  const COM_DESC_COL_IDX = IGF_COMPROMISO_RAW_COLS.indexOf("com_desc_kg");
  if (COM_DESC_COL_IDX >= 0) {
    for (const row of dataRows) {
      const v = row[COM_DESC_COL_IDX];
      if (typeof v === "number" && Number.isFinite(v) && v !== 0) {
        row[COM_DESC_COL_IDX] = -v;
      }
    }
  }
  const data = buildIgfCompromisoTemplateAoa(year, month, dataRows);
  const nCol = IGF_COMPROMISO_HEADER_ROW7.length;
  const resumenPlantas = scopedResumenLabels(plantCode);
  const { row0Header, empMap } = appendProvinciaResumenToIgfData(
    data,
    nCol,
    dataRows,
    IGF_COMPROMISO_HEADER_ROW7,
    IGF_COMPROMISO_DATA_START_ROW0,
    resumenPlantas
  );

  const safeName = String(sheetName || `IGF ${MESES_NOMBRE_ES[month] || month}`).slice(0, 31);
  const ws = wb.addWorksheet(safeName, {
    views: [{ state: "frozen", ySplit: IGF_COMPROMISO_MAIN_HEADER_EXCEL_ROW + 1, showGridLines: true }],
  });
  excelTheme.writeAoa(ws, data);

  const plantMetaList = (resumenPlantas.length ? resumenPlantas : IGF_PROVINCIA_RESUMEN_PLANTAS).map((label) => ({
    igfMargenRow: matchIgfMargenRow(empMap, label),
  }));

  applyIgfProvinciaResumenStaticFromIgf(ws, nCol, row0Header, plantMetaList);

  const igfRowsForHg = rawIgfRows.map((r) => ({
    empresa: r.empresa,
    hg_pct: r.hg_pct != null && Number.isFinite(Number(r.hg_pct)) ? Number(r.hg_pct) : null,
  }));
  applyIgfResumenHgPctFromDashboard(ws, row0Header, igfRowsForHg, nCol, resumenPlantas);

  applyIgfResumenBlockDerivedFormulas(ws, row0Header, plantMetaList, nCol);
  applyIgfMiniResumenFormulas(ws, row0Header, plantMetaList.length, nCol, { miniAtTop: true });

  excelTheme.applyIgfForecastSheetLayout(ws, {
    nCol,
    headerRow6: IGF_COMPROMISO_HEADER_ROW6,
    mainHeaderExcelRow1Based: IGF_COMPROMISO_MAIN_HEADER_EXCEL_ROW,
    dataStartRow0: IGF_COMPROMISO_DATA_START_ROW0,
    dataRowCount: dataRows.length,
    row0Header,
    resumenPlantCount: plantMetaList.length,
    lastRow0: data.length - 1,
  });
  excelTheme.setColumnWidths(
    ws,
    Array.from({ length: nCol }, (_, i) => (i === 0 ? 24 : i >= 10 ? 16 : 12))
  );

  return true;
}

function appendIgfMonthProjection(wb, payload) {
  if (!payload || !(payload.rows || []).length) return;
  const finite = value => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
  const divider = (value, n) => finite(value) == null || !(n > 0) ? null : finite(value) / n;
  const headers = ["Fecha", "Estado", "Venta kg", "Precio $/kg", "Ingreso bruto $", "Costo gas $/kg", "Flete $/kg", "Margen $/kg",
    "HG kg", "HG $", "C&D $/kg", "Operativos $", "Corporativos $", "Impuestos $", "Resultado $", "Fuente HG / gastos"];
  for (let j = 0; j < payload.rows.length; j += 1) {
    const plant = payload.rows[j];
    const name = payload.rows.length === 1 ? "IGF Diario Proyección" : `IGF Proy ${j + 1} ${plant.empresa}`.slice(0, 31);
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 4 }] });
    const f = plant.financials || {};
    const dates = plant.financial_days || [];
    const rows = [
      [`IGF Diario · ${plant.empresa}`, `Corte ${payload.corte_ymd}`],
      ["Mes abierto: del corte en adelante, datos proyectados. Gastos de proyección repartidos entre días hábiles."],
      ["Sin dato necesario: se deja en blanco. Esta hoja no reemplaza el cierre real."],
      headers,
    ];
    const daily = dates.map((day) => {
      const projected = day.fecha >= payload.corte_ymd;
      const venta = finite(day.ventaKg), precio = finite(day.precio);
      const costo = finite(day.costoKg), flete = finite(day.fleteKg), cd = finite(day.cdKg), hg = finite(day.hgImporte);
      const margen = [precio, costo, flete].every(v => v != null) ? precio - costo - flete : null;
      // Los gastos de referencia se muestran exclusivamente en filas proyectadas.
      const expensesAllowed = projected || !plant.expense_reference;
      const op = !expensesAllowed ? null : day.inhabil ? 0 : divider(f.operativosImporte, plant.habiles);
      const corp = !expensesAllowed ? null : day.inhabil ? 0 : divider(f.corporativosImporte, plant.habiles);
      const tax = !expensesAllowed ? null : day.inhabil ? 0 : divider(f.impuestosFederalesImporte, plant.habiles);
      const result = [venta, margen, cd, hg, op, corp, tax].every(v => v != null)
        ? (margen + cd) * venta - hg - op - corp - tax : null;
      return [day.fecha, projected ? "PROYECTADO" : "REAL", venta, precio,
        [venta, precio].every(v => v != null) ? venta * precio : null, costo, flete, margen, finite(day.hgKilos),
        hg, cd, op, corp, tax, result, [
          day.hgEstimado && plant.hg_reference ? `HG estimado: ${plant.hg_reference.desde} a ${plant.hg_reference.hasta}` : "",
          projected && plant.expense_reference ? `Gasto de referencia: ${plant.expense_reference}` : "",
        ].filter(Boolean).join(" · ")];
    });
    const sum = (col) => daily.length && daily.every(row => row[col] != null)
      ? daily.reduce((acc, row) => acc + row[col], 0) : null;
    rows.push(...daily, ["TOTAL MES", "", sum(2), null, sum(4), null, null, null,
      sum(8), sum(9), null, sum(11), sum(12), sum(13), sum(14)]);
    excelTheme.writeAoa(ws, rows);
    excelTheme.applyHeaderRow(ws, 4, 0, headers.length - 1);
    excelTheme.applyHeaderRow(ws, rows.length, 0, headers.length - 1);
    excelTheme.setColumnWidths(ws, [17, 17, 15, 15, 17, 16, 15, 16, 14, 16, 17, 16, 17, 15, 17, 57]);
    for (let n = 0; n < daily.length; n += 1) {
      const band = daily[n][1] === "PROYECTADO" ? excelTheme.FILL_BAND_PROY : excelTheme.FILL_BAND_REAL;
      for (let col = 1; col <= headers.length; col += 1) {
        const cell = ws.getCell(5 + n, col);
        cell.fill = band;
        if (col >= 3 && col <= 15) cell.numFmt = '#,##0.00;[Red](#,##0.00);0.00';
      }
    }
    for (let col = 3; col <= 15; col += 1) ws.getCell(rows.length, col).numFmt = '#,##0.00;[Red](#,##0.00);0.00';
  }
}

async function generarDashboardArrForecast(client, year, month, plantCode = null, options = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "folio-whatsapp-bot";
  wb.created = new Date();
  const lastDay = new Date(year, month, 0).getDate();
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const fechaCorte = (options && options.fechaCorte ? String(options.fechaCorte).trim().slice(0, 10) : "") || "";

  const { provincia: provinciaPlantas, centro } = await getPlantasZona(client, year, month);
  const exportPlant = String(plantCode || "").trim();
  const includeIgfDiario = Boolean(exportPlant);
  let datosPlantaWs = null;
  if (includeIgfDiario && options && options.igfWeeklySummary) {
    wb.addWorksheet("RESUMEN");
    datosPlantaWs = datosPlanta.ensureSheet(wb);
  }
  if (includeIgfDiario) igfDiarioPuebla.reserveSheet(wb, exportPlant);
  if (exportPlant && options && options.igfForecast && Array.isArray(options.igfForecast.rows)) {
    options = {
      ...options,
      igfForecast: {
        ...options.igfForecast,
        rows: options.igfForecast.rows.filter((r) => empresaMatchesForecastPlant(r && r.empresa, exportPlant)),
      },
    };
  }
  if (exportPlant && options && options.proyeccionCatSubForecast && options.proyeccionCatSubForecast.forecastKgByPlant) {
    const src = options.proyeccionCatSubForecast.forecastKgByPlant;
    const nextMap = {};
    for (const [k, v] of Object.entries(src)) {
      if (plantsEquivalent(k, exportPlant)) nextMap[k] = v;
    }
    options = {
      ...options,
      proyeccionCatSubForecast: { ...options.proyeccionCatSubForecast, forecastKgByPlant: nextMap },
    };
  }
  const resumenPlantas = scopedResumenLabels(exportPlant);

  const plantsForArr = exportPlant ? [exportPlant] : await getPlantCodesFromArr(client, year, month);
  const plantsForProvinciaSheets = provinciaPlantas.length
    ? plantsForArr.filter((p) => provinciaPlantas.some((emp) => plantsEquivalent(emp, p)))
    : plantsForArr;

  const empresasComp = exportPlant
    ? provinciaPlantas.filter((e) => plantsEquivalent(e, exportPlant))
    : provinciaPlantas;
  const compEmpresas = empresasComp.length ? empresasComp : (exportPlant ? [exportPlant] : provinciaPlantas);
  const compTotalKg = await getCompromisoTotalProvincia(client, year, month, compEmpresas);
  let ventaTonGrid = await getVentaToneladasGrid(client, year, month, fechaCorte);
  let descuentoGrid = await getDescuentoPorKiloGrid(client, year, month, fechaCorte);
  let ventaCanal = await getVentaDiariaPorCanalGrid(
    client,
    year,
    month,
    fechaCorte,
    ventaTonGrid.plants,
    ventaTonGrid.cutoffDay
  );
  let descuentoCanal = await getDescuentoDiarioPorCanalGrid(
    client,
    year,
    month,
    fechaCorte,
    descuentoGrid.plants,
    descuentoGrid.cutoffDay
  );
  if (exportPlant) {
    ventaTonGrid = scopeProvinciaGrid(ventaTonGrid, exportPlant);
    descuentoGrid = scopeProvinciaGrid(descuentoGrid, exportPlant);
    ventaCanal = scopeProvinciaGrid(ventaCanal, exportPlant);
    descuentoCanal = scopeProvinciaGrid(descuentoCanal, exportPlant);
  }

  const pronosticoProjection = exportPlant && fechaCorte
    ? (options && Object.prototype.hasOwnProperty.call(options, "pronosticoProjection")
      ? options.pronosticoProjection
      : await buildPronosticoProjectionContext(client, year, month, fechaCorte))
    : null;

  // Para que PROY coincida con IGF Forecast del dashboard (si viene en options).
  let proyTonByPlantFromIgf = null;
  if (options && options.igfForecast && Array.isArray(options.igfForecast.rows)) {
    try {
      const norm = (s) =>
        String(s || "")
          .trim()
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[-–—]/g, " ")
          .replace(/\s+/g, " ");
      const igfRows = options.igfForecast.rows
        .map((r) => {
          const emp = (r && r.empresa != null ? String(r.empresa) : "").trim();
          const ton = r && r.venta_ton != null && Number.isFinite(Number(r.venta_ton)) ? Number(r.venta_ton) : null;
          return emp && ton != null ? { emp, empNorm: norm(emp), ton } : null;
        })
        .filter(Boolean);
      const m = new Map();
      for (const p of (ventaTonGrid.plants || [])) {
        const pNorm = norm(p);
        let best = null;
        for (const row of igfRows) {
          if (!row.empNorm) continue;
          if (row.empNorm === pNorm || row.empNorm.includes(pNorm) || pNorm.includes(row.empNorm)) {
            if (!best || row.empNorm.length < best.empNorm.length) best = row;
          }
        }
        if (best) m.set(p, best.ton);
      }
      proyTonByPlantFromIgf = m;
    } catch {
      proyTonByPlantFromIgf = null;
    }
  }

  const closedExport = /^\d{4}-\d{2}-\d{2}$/.test(fechaCorte) && fechaCorte > lastDayStr;
  if (closedExport) ventaTonGrid = actualExportTons(ventaTonGrid, ventaCanal);
  hojaA(wb, ventaTonGrid, year, month, compTotalKg, lastDayStr, todayStr, {
    closedExport,
    proyTonByPlant: exportPlant && pronosticoProjection ? null : proyTonByPlantFromIgf,
    ventaCanal,
    omitTotProvincia: Boolean(exportPlant),
    pronosticoProjection: exportPlant ? pronosticoProjection : null,
  });
  const priorPart = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  let priorDescuentoGrid = await getDescuentoPorKiloGrid(client, priorPart.year, priorPart.month, "");
  if (exportPlant) priorDescuentoGrid = scopeProvinciaGrid(priorDescuentoGrid, exportPlant);
  hojaB(wb, descuentoGrid, ventaTonGrid, year, month, lastDayStr, todayStr, descuentoCanal, {
    pronosticoProjection: exportPlant ? pronosticoProjection : null,
    priorDescuentoByDate: priorDescuentoGrid.byDate || [],
    closedExport,
  });
  if (options && Array.isArray(options.precioDiario)) {
    appendPrecioWorksheet(wb, year, month, options.precioDiario);
  }
  if (options && options.comprasPayload) {
    await appendComprasWorksheet(wb, options.comprasPayload, {
      plantName: options.comprasPlantName || exportPlant || "",
      corteYmd: fechaCorte,
    });
  }
  if (datosPlantaWs) {
    const salesRows = await getVentaDiariaClasificadaRows(client, year, month, exportPlant);
    const discount = await getDescuentoImporteClasificado(client, year, month, exportPlant);
    datosPlanta.fillDatosPlanta(datosPlantaWs, {
      year,
      month,
      corteYmd: fechaCorte,
      salesRows,
      comprasPayload: (options && options.comprasPayload) || null,
      discountByFecha: discount.byFecha,
      unclassifiedDiscounts: discount.unclassified,
    });
  }
  if (includeIgfDiario) {
    const gastos = options && options.igfDiarioGastos;
    igfDiarioPuebla.fillIgfDiarioPuebla(wb, {
      year,
      month,
      sheetLabel: exportPlant,
      humanName: (options && options.comprasPlantName) || exportPlant,
      plantEquivalent: (label) => plantsEquivalent(label, exportPlant),
      corporativos: gastos && gastos.corporativos,
      operativos: gastos && gastos.operativos,
      desglose: gastos && gastos.desglose,
      distribucionOverrides: gastos && gastos.distribucionOverrides,
      marginOverrides: gastos && gastos.marginOverrides,
      cierresEmpresariales: options && options.cierresEmpresariales,
      corteYmd: fechaCorte,
      dailyInsights: options && options.igfDailyInsights,
    });
  }
  if (options && options.igfDailyMonthProjection) appendIgfMonthProjection(wb, options.igfDailyMonthProjection);
  const pronosticoMeta = await appendHojaAcapulcoSemanaDow(client, wb, year, month, {
    fechaCorte,
    plantCode: exportPlant || null,
    projection: exportPlant ? pronosticoProjection : null,
  });

  let rawIgfRows = await fetchIgfCompromisoRawRows(client, year, month);
  if (exportPlant) rawIgfRows = (rawIgfRows || []).filter((r) => empresaMatchesForecastPlant(r && r.empresa, exportPlant));
  if (rawIgfRows.length > 0) {
    const dataRows = buildIgfCompromisoRawDataRows(rawIgfRows);
    const data = buildIgfCompromisoTemplateAoa(year, month, dataRows);
    const nCol = IGF_COMPROMISO_HEADER_ROW7.length;
    const { row0Header, empMap } = appendProvinciaResumenToIgfData(
      data,
      nCol,
      dataRows,
      IGF_COMPROMISO_HEADER_ROW7,
      IGF_COMPROMISO_DATA_START_ROW0,
      resumenPlantas
    );
    const ws = wb.addWorksheet("IGF Forecast", {
      views: [{ state: "frozen", ySplit: IGF_COMPROMISO_MAIN_HEADER_EXCEL_ROW + 1, showGridLines: true }],
    });
    excelTheme.writeAoa(ws, data);
    const plantMetaList = resumenPlantas.map((label) => ({
      ...pronosticoProyRowsForIgfLabel(
        pronosticoMeta.plantToProyVentaExcelRow,
        pronosticoMeta.plantToProyDescExcelRow,
        label
      ),
      igfMargenRow: matchIgfMargenRow(empMap, label),
    }));
    applyIgfProvinciaResumenFormulas(
      ws,
      nCol,
      row0Header,
      plantMetaList,
      pronosticoMeta.pronosticoProyVentaCol0,
      pronosticoMeta.pronosticoProyDescKgCol0
    );
    if (options.igfForecast && Array.isArray(options.igfForecast.rows) && options.igfForecast.rows.length > 0) {
      applyIgfResumenHgPctFromDashboard(ws, row0Header, options.igfForecast.rows, nCol, resumenPlantas);
    }
    applyIgfResumenBlockDerivedFormulas(ws, row0Header, plantMetaList, nCol);
    applyIgfMiniResumenFormulas(ws, row0Header, resumenPlantas.length, nCol, { miniAtTop: true });
    excelTheme.applyIgfForecastSheetLayout(ws, {
      nCol,
      headerRow6: IGF_COMPROMISO_HEADER_ROW6,
      mainHeaderExcelRow1Based: IGF_COMPROMISO_MAIN_HEADER_EXCEL_ROW,
      dataStartRow0: IGF_COMPROMISO_DATA_START_ROW0,
      dataRowCount: dataRows.length,
      row0Header,
      resumenPlantCount: resumenPlantas.length,
      lastRow0: data.length - 1,
    });
    excelTheme.setColumnWidths(
      ws,
      Array.from({ length: nCol }, (_, i) => (i === 0 ? 24 : i >= 10 ? 16 : 12))
    );
  } else if (options.igfForecast && options.igfForecast.rows && options.igfForecast.rows.length > 0) {
    const buildIgfForecastDataRows = () => {
      const out = [];
      for (const row of options.igfForecast.rows) {
        const r = [];
        for (let k = 0; k < IGF_FORECAST_COLS.length; k++) {
          const key = IGF_FORECAST_COLS[k];
          let v = row[key];
          if (key === "empresa") {
            r.push(v != null && v !== "" ? String(v) : "");
          } else if (key === "hg_pct" && v != null && Number.isFinite(Number(v))) {
            r.push(Number(v) * 100);
          } else {
            r.push(v != null && v !== "" && (typeof v === "number" || !Number.isNaN(Number(v))) ? (typeof v === "number" ? v : Number(v)) : "");
          }
        }
        out.push(r);
      }
      return out;
    };
    const title = `${String(MESES_NOMBRE_ES[month] || "").toUpperCase()}, ${year}`;
    const forecastDataRows = buildIgfForecastDataRows();
    const data = buildIgfForecastStyleSheetAoa(title, IGF_FORECAST_HEADER_ROW6, IGF_FORECAST_HEADERS, forecastDataRows);
    const nCol = IGF_FORECAST_HEADERS.length;
    const { row0Header, empMap } = appendProvinciaResumenToIgfData(data, nCol, forecastDataRows, IGF_FORECAST_HEADERS, 8, resumenPlantas);
    const ws = wb.addWorksheet("IGF Forecast", {
      views: [{ state: "frozen", ySplit: 7, showGridLines: true }],
    });
    excelTheme.writeAoa(ws, data);
    const plantMetaList = resumenPlantas.map((label) => ({
      ...pronosticoProyRowsForIgfLabel(
        pronosticoMeta.plantToProyVentaExcelRow,
        pronosticoMeta.plantToProyDescExcelRow,
        label
      ),
      igfMargenRow: matchIgfMargenRow(empMap, label),
    }));
    applyIgfProvinciaResumenFormulas(
      ws,
      nCol,
      row0Header,
      plantMetaList,
      pronosticoMeta.pronosticoProyVentaCol0,
      pronosticoMeta.pronosticoProyDescKgCol0
    );
    if (options.igfForecast && Array.isArray(options.igfForecast.rows) && options.igfForecast.rows.length > 0) {
      applyIgfResumenHgPctFromDashboard(ws, row0Header, options.igfForecast.rows, nCol, resumenPlantas);
    }
    applyIgfResumenBlockDerivedFormulas(ws, row0Header, plantMetaList, nCol);
    applyIgfMiniResumenFormulas(ws, row0Header, resumenPlantas.length, nCol);
    excelTheme.applyIgfForecastSheetLayout(ws, {
      nCol,
      headerRow6: IGF_FORECAST_HEADER_ROW6,
      dataStartRow0: 8,
      dataRowCount: forecastDataRows.length,
      row0Header,
      resumenPlantCount: resumenPlantas.length,
      lastRow0: data.length - 1,
    });
    excelTheme.setColumnWidths(
      ws,
      Array.from({ length: nCol }, (_, i) => (i === 0 ? 22 : 11))
    );
  } else {
    const provinciaScoped = exportPlant
      ? provinciaPlantas.filter((e) => plantsEquivalent(e, exportPlant))
      : provinciaPlantas;
    const centroScoped = exportPlant ? (centro || []).filter((e) => plantsEquivalent(e, exportPlant)) : centro;
    await hojaC(client, wb, year, month, provinciaScoped, centroScoped, plantsForProvinciaSheets);
  }

  // Hojas IGF de meses anteriores del mismo año (cierre real). Misma plantilla visual que "IGF Forecast"
  // pero con datos estáticos del IGF de cierre (igf.compromiso_lines última versión del mes), sin fórmulas
  // a `Pronostico` (que solo existe para el mes en curso). No modifica la hoja "IGF Forecast" original.
  for (let m = 1; m < month; m++) {
    try {
      await appendHojaIgfMesHistorico(client, wb, year, m, `IGF ${MESES_NOMBRE_ES[m] || m}`, exportPlant || null);
    } catch (e) {
      console.error(`[dashboard-arr-forecast] hoja IGF ${MESES_NOMBRE_ES[m] || m} falló`, e);
    }
  }

  if (options.proyeccionCatSub && options.proyeccionCatSub.targetYear && options.proyeccionCatSub.targetMonth) {
    await appendHojaProyeccionCatSub(client, wb, options.proyeccionCatSub);
  }

  if (options.proyeccionCatSubForecast && options.proyeccionCatSubForecast.targetYear && options.proyeccionCatSubForecast.targetMonth) {
    await appendHojaProyeccionCatSub(client, wb, {
      ...options.proyeccionCatSubForecast,
      sheetName: options.proyeccionCatSubForecast.sheetName || "Proy cat-sub Forecast",
    });
  }

  // Enero y Febrero del mismo año del libro: solo BD, mes calendario completo (sin proyección).
  {
    const finMes = (yy, mm) => {
      const ld = new Date(yy, mm, 0).getDate();
      return `${yy}-${String(mm).padStart(2, "0")}-${String(ld).padStart(2, "0")}`;
    };
    const baseHist = {
      plantCodeFilter: plantCode || "",
      useMtdAcumulado: true,
      scaleToForecastTotal: false,
      useMtdRuleOfThree: false,
      historicoMesCompleto: true,
    };
    await appendHojaProyeccionCatSub(client, wb, {
      ...baseHist,
      targetYear: year,
      targetMonth: 1,
      fechaHasta: finMes(year, 1),
      sheetName: "Enero",
    });
    await appendHojaProyeccionCatSub(client, wb, {
      ...baseHist,
      targetYear: year,
      targetMonth: 2,
      fechaHasta: finMes(year, 2),
      sheetName: "Febrero",
    });
    await appendHojaProyeccionCatSub(client, wb, {
      ...baseHist,
      targetYear: year,
      targetMonth: 3,
      fechaHasta: finMes(year, 3),
      sheetName: "Marzo",
    });
    await appendHojaProyeccionCatSub(client, wb, {
      ...baseHist,
      targetYear: year,
      targetMonth: 4,
      fechaHasta: finMes(year, 4),
      sheetName: "Abril",
    });
    await appendHojaProyeccionCatSub(client, wb, {
      ...baseHist,
      targetYear: year,
      targetMonth: 5,
      fechaHasta: finMes(year, 5),
      sheetName: "Mayo",
    });
  }

  // Hoja adicional: lista de clientes por planta y su descuento del mes ($/kg).
  // El descuento $/kg se calcula como |SUM(monto)| / SUM(kg) en el mes calendario (ej. marzo).
  await appendHojaClientesDescuentoMes(client, wb, year, month, plantCode, {
    targetYear: options.proyeccionCatSubForecast?.targetYear ?? year,
    targetMonth: options.proyeccionCatSubForecast?.targetMonth ?? month,
    fechaHasta: options.proyeccionCatSubForecast?.fechaHasta,
    forecastKgByPlant: options.proyeccionCatSubForecast?.forecastKgByPlant,
  });

  // Hojas históricas: misma información de "Clientes desc mes" pero para los meses
  // anteriores del mismo año (ya concluidos), usando Kg mes (real) en lugar de proyectado.
  {
    const MESES_ES = [
      "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
      "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
    ];
    for (let m = 1; m < month; m++) {
      try {
        await appendHojaClientesDescuentoMes(client, wb, year, m, plantCode, {
          historico: true,
          sheetName: `Clientes desc ${MESES_ES[m - 1]}`,
        });
      } catch (e) {
        console.error(`[dashboard-arr-forecast] hoja histórica Clientes desc ${MESES_ES[m - 1]} falló`, e);
      }
    }
  }

  if (!exportPlant || plantsEquivalent(exportPlant, "Puebla")) appendHojaPueblaConsolidada(wb);

  if (!exportPlant) {
    await appendIgfDiarioTodas(wb, client, year, month, options, {
      ventaTonGrid,
      descuentoGrid,
      ventaCanal,
      descuentoCanal,
    });
  }

  if (exportPlant && options && options.igfWeeklySummary) {
    const weeklyExcel = require("./igf-diario-weekly-excel");
    await weeklyExcel.fillResumen(wb, options.igfWeeklySummary, options.igfWeeklySummaryMetric);
  }
  if (!exportPlant && options && options.igfWeeklyTodasSummary) {
    const weeklyExcel = require("./igf-diario-weekly-excel");
    await weeklyExcel.fillResumen(wb, options.igfWeeklyTodasSummary, options.igfWeeklySummaryMetric);
  }

  if (exportPlant === "Acapulco" && options.igfWeeklySummary) {
    const { appendAcapulcoIgfProductivity } = require("./igf-acapulco-productividad");
    await appendAcapulcoIgfProductivity(wb, client, {
      plant: exportPlant, year, month, uploadDay: fechaCorte, isIgfDiario: true,
      showWorkshopFolios: options.igfAcapulcoShowFolioCandidates === true,
      readVerifiedWorkshop: ({cutoff}) => require("./igf-acapulco-taller-upload").readReport(client,cutoff.slice(0,7)+"-01",cutoff,{showFolioCandidates:options.igfAcapulcoShowFolioCandidates===true}),
    });
  } else if (exportPlant && options.igfWeeklySummary && options.igfLocalProductivityContext) {
    await require("./igf-diario-taller-excel").appendLocalProductivity(wb, client, {
      salesCode: exportPlant, year, month, uploadDay: fechaCorte, context: options.igfLocalProductivityContext,
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
}

/**
 * Totales kg forecast por planta (provincia_plants.plant_code), igual que Proy cat-sub Forecast.
 */
async function fetchForecastKgByPlantMap(client, targetYear, targetMonth, forecastKgByPlantOpt) {
  if (forecastKgByPlantOpt && typeof forecastKgByPlantOpt === "object") {
    try {
      const m = new Map();
      for (const [k, v] of Object.entries(forecastKgByPlantOpt)) {
        const kk = String(k || "").trim();
        const vv = Number(v);
        if (kk && Number.isFinite(vv) && vv >= 0) m.set(kk, vv);
      }
      return m;
    } catch {
      /* fall through */
    }
  }
  const r = await client.query(
    `SELECT ap.plant_code, COALESCE(SUM(fm.kg_forecast), 0) AS kg_forecast
       FROM arr.forecast_mensual fm
       JOIN public.plantas p
         ON UPPER(TRIM(fm.plant_code)) = UPPER(TRIM(p.nombre))
         OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(fm.plant_code)) = UPPER(TRIM(p.clave)))
       JOIN arr.provincia_plants ap
         ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
         OR (ap.plant_code = p.clave AND TRIM(COALESCE(p.clave,'')) <> '')
      WHERE fm.year = $1 AND fm.month = $2
      GROUP BY ap.plant_code`,
    [targetYear, targetMonth]
  );
  return new Map((r.rows || []).map((row) => [String(row.plant_code || "").trim(), Number(row.kg_forecast || 0)]));
}

function resolveTargetKgForPlantaLabel(plantaLabel, forecastMap) {
  const L = String(plantaLabel || "").trim();
  if (!L || !forecastMap || forecastMap.size === 0) return 0;
  if (forecastMap.has(L)) return Number(forecastMap.get(L)) || 0;
  const want = normEmpresaKey(L);
  let bestKg = 0;
  let bestSc = -1;
  for (const [code, kg] of forecastMap) {
    const sc = scorePlantMatch(want, normEmpresaKey(code));
    if (sc > bestSc) {
      bestSc = sc;
      bestKg = Number(kg) || 0;
    }
  }
  return bestSc >= 0 ? bestKg : 0;
}

/**
 * Cómputo puro (sin Excel) de la lista de clientes por planta con kg, descuento $/kg y estatus
 * vs. mes anterior. Reutilizado por `appendHojaClientesDescuentoMes` (Excel) y por el endpoint
 * `/api/dashboard/arr-clientes-mes` (JSON).
 *
 * @returns {Promise<{
 *   historico: boolean,
 *   ty: number,
 *   tm: number,
 *   fechaHastaNote: string,
 *   rows: Array<{
 *     planta: string,
 *     cliente: string,
 *     categoria: string,
 *     subcategoria: string,
 *     kg: number,
 *     monto: number,
 *     descKg: number | null,
 *     prevKg: number,
 *     factor: number,
 *     kgProy: number,
 *     estatus: string,
 *   }>
 * }>}
 * @param {object} [options]
 * @param {boolean} [options.historico]
 * @param {number} [options.targetKgOverride] — kg objetivo (p. ej. venta_ton IGF × 1000) para prorratear proyección alineada al mini IGF.
 */
async function computeClientesDescuentoMes(client, year, month, plantCode = null, options = {}) {
  const historico = Boolean(options.historico);
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  const plantFilter = (plantCode || "").toString().trim();

  // Reutiliza el mapeo provincia (nombre/clave) para que "Planta" sea consistente.
  const SQL_PROV_MAP = `
    SELECT DISTINCT p.nombre AS prov_name,
           UPPER(TRIM(p.nombre)) AS key_nombre,
           UPPER(TRIM(COALESCE(p.clave, ''))) AS key_clave,
           TRIM(ap.plant_code) AS ap_plant_code
      FROM public.plantas p
      JOIN arr.provincia_plants ap
        ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
        OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.clave)))
     WHERE UPPER(TRIM(COALESCE(p.nombre, ''))) != 'CORPORATIVO'
       AND UPPER(TRIM(COALESCE(p.clave, ''))) != 'CORPORATIVO'
  `;

  /** Filtra por planta provincia usando prov_name (alinea códigos en ventas vs ap.plant_code). */
  const plantWhereV = plantFilter
    ? `AND (
        COALESCE(pm.prov_name, '') IN (
          SELECT pmf.prov_name FROM prov_map pmf
          WHERE UPPER(TRIM(pmf.ap_plant_code)) = UPPER(TRIM($3::text))
        )
        OR UPPER(TRIM(v.plant_code)) = UPPER(TRIM($3::text))
      )`
    : "";
  const plantWhereD = plantFilter
    ? `AND (
        COALESCE(pm.prov_name, '') IN (
          SELECT pmf.prov_name FROM prov_map pmf
          WHERE UPPER(TRIM(pmf.ap_plant_code)) = UPPER(TRIM($3::text))
        )
        OR UPPER(TRIM(d.plant_code)) = UPPER(TRIM($3::text))
      )`
    : "";
  const plantWhereC = plantFilter
    ? `AND (
        COALESCE(pm.prov_name, '') IN (
          SELECT pmf.prov_name FROM prov_map pmf
          WHERE UPPER(TRIM(pmf.ap_plant_code)) = UPPER(TRIM($3::text))
        )
        OR UPPER(TRIM(c.plant_code)) = UPPER(TRIM($3::text))
      )`
    : "";

  const through = options.salesThrough;
  const periodEnd = typeof through === "string" && /^\d{4}-\d{2}-\d{2}$/.test(through) && through < lastDayStr ? through : lastDayStr;
  const params = [firstDay, periodEnd];
  if (plantFilter) params.push(plantFilter);

  // Cat/sub por cliente (del mes)
  const catParams = plantFilter ? [year, month, plantFilter] : [year, month];
  const catQ = await client.query(
    `
    WITH prov_map AS (${SQL_PROV_MAP})
    SELECT
      COALESCE(pm.prov_name, TRIM(c.plant_code)) AS planta,
      c.cliente_norm AS cliente,
      COALESCE(c.canal, 'Casa') AS categoria,
      COALESCE(c.subcanal, '') AS subcategoria
    FROM arr.cliente_categoria_mes c
    LEFT JOIN prov_map pm
      ON UPPER(TRIM(c.plant_code)) = pm.key_nombre
      OR (pm.key_clave <> '' AND UPPER(TRIM(c.plant_code)) = pm.key_clave)
    WHERE c.year = $1 AND c.month = $2
    ${plantFilter ? plantWhereC : ""}
    `,
    catParams
  );
  const catByKey = new Map();
  for (const row of catQ.rows || []) {
    const p = (row.planta || "").toString().trim();
    const c = (row.cliente || "").toString().trim();
    if (!p || !c) continue;
    const key = `${p}|${c}`;
    if (!catByKey.has(key)) {
      catByKey.set(key, {
        categoria: (row.categoria || "").toString().trim(),
        subcategoria: (row.subcategoria || "").toString().trim(),
      });
    }
  }

  const ty = options.targetYear != null ? Number(options.targetYear) : year;
  const tm = options.targetMonth != null ? Number(options.targetMonth) : month;
  let fechaHastaNote = (options.fechaHasta || "").toString().trim().slice(0, 10);
  if (!fechaHastaNote) {
    const today = new Date();
    const endOfTarget = new Date(year, month - 1, lastDay);
    const y = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    y.setDate(y.getDate() - 1);
    const cut = y < endOfTarget ? y : endOfTarget;
    fechaHastaNote = `${cut.getFullYear()}-${String(cut.getMonth() + 1).padStart(2, "0")}-${String(cut.getDate()).padStart(2, "0")}`;
  }
  const forecastKgByPlant = historico
    ? new Map()
    : await fetchForecastKgByPlantMap(client, ty, tm, options.forecastKgByPlant);

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevLastDay = new Date(prevYear, prevMonth, 0).getDate();
  const prevFirst = `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`;
  const prevLastStr = `${prevYear}-${String(prevMonth).padStart(2, "0")}-${String(prevLastDay).padStart(2, "0")}`;
  const prevParams = [prevFirst, prevLastStr];
  if (plantFilter) prevParams.push(plantFilter);
  const prevQ = await client.query(
    `
    WITH prov_map AS (${SQL_PROV_MAP}),
    ventas AS (
      SELECT
        COALESCE(pm.prov_name, TRIM(v.plant_code)) AS planta,
        v.cliente_norm AS cliente,
        SUM(v.kg) AS kg
      FROM arr.ventas_diarias_cliente v
      LEFT JOIN prov_map pm
        ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
        OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
      WHERE v.fecha >= $1::date AND v.fecha <= $2::date
      ${plantFilter ? plantWhereV : ""}
      GROUP BY COALESCE(pm.prov_name, TRIM(v.plant_code)), v.cliente_norm
    )
    SELECT planta, cliente, kg FROM ventas
    `,
    prevParams
  );
  const prevKgByKey = new Map();
  for (const row of prevQ.rows || []) {
    const p = (row.planta || "").toString().trim();
    const c = (row.cliente || "").toString().trim();
    if (p && c) prevKgByKey.set(`${p}|${c}`, Number(row.kg || 0));
  }

  const q = await client.query(
    `
    WITH prov_map AS (${SQL_PROV_MAP}),
    ventas AS (
      SELECT
        COALESCE(pm.prov_name, TRIM(v.plant_code)) AS planta,
        v.cliente_norm AS cliente,
        SUM(v.kg) AS kg
      FROM arr.ventas_diarias_cliente v
      LEFT JOIN prov_map pm
        ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
        OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
      WHERE v.fecha >= $1::date AND v.fecha <= $2::date
      ${plantFilter ? plantWhereV : ""}
      GROUP BY COALESCE(pm.prov_name, TRIM(v.plant_code)), v.cliente_norm
    ),
    descs AS (
      SELECT
        COALESCE(pm.prov_name, TRIM(d.plant_code)) AS planta,
        d.cliente_norm AS cliente,
        SUM(d.monto) AS monto
      FROM arr.descuentos_diarios_cliente d
      LEFT JOIN prov_map pm
        ON UPPER(TRIM(d.plant_code)) = pm.key_nombre
        OR (pm.key_clave <> '' AND UPPER(TRIM(d.plant_code)) = pm.key_clave)
      WHERE d.fecha >= $1::date AND d.fecha <= $2::date
      ${plantFilter ? plantWhereD : ""}
      GROUP BY COALESCE(pm.prov_name, TRIM(d.plant_code)), d.cliente_norm
    )
    SELECT
      COALESCE(v.planta, d.planta) AS planta,
      COALESCE(v.cliente, d.cliente) AS cliente,
      COALESCE(v.kg, 0) AS kg,
      d.monto AS monto,
      (d.cliente IS NOT NULL) AS has_discount_row
    FROM ventas v
    FULL OUTER JOIN descs d
      ON v.planta = d.planta AND v.cliente = d.cliente
    ORDER BY COALESCE(v.planta, d.planta), COALESCE(v.cliente, d.cliente)
    `,
    params
  );

  const rows = (q.rows || [])
    .map((r) => {
      const kg = Number(r.kg || 0);
      const hasDiscountRow = r.has_discount_row === true || r.has_discount_row === "t" || r.has_discount_row === 1;
      const monto = hasDiscountRow && r.monto != null ? Number(r.monto) : null;
      const descKg = hasDiscountRow && kg > 0 && Number.isFinite(Number(monto)) ? Math.abs(Number(monto)) / kg : null;
      const planta = (r.planta || "").toString().trim();
      const cliente = (r.cliente || "").toString().trim();
      const key = `${planta}|${cliente}`;
      const cat = catByKey.get(key) || { categoria: "", subcategoria: "" };
      const prevKg = prevKgByKey.get(key) || 0;
      // Sin fila en cliente_categoria_mes ≡ Casa (misma regla que COALESCE(c.canal,'Casa')).
      const categoria = (cat.categoria || "").toString().trim() || "Casa";
      return {
        planta,
        cliente,
        categoria,
        subcategoria: cat.subcategoria,
        kg,
        monto: hasDiscountRow ? Number(monto) : 0,
        descKg,
        hasDiscountRow,
        prevKg,
        factor: 0,
        kgProy: 0,
        estatus: "",
      };
    })
    .filter((r) => r.planta && r.cliente);

  const byPlant = new Map();
  for (const r of rows) {
    if (!byPlant.has(r.planta)) byPlant.set(r.planta, []);
    byPlant.get(r.planta).push(r);
  }
  if (!historico) {
    const overrideKgRaw = options.targetKgOverride;
    const overrideKg =
      overrideKgRaw != null && Number.isFinite(Number(overrideKgRaw)) && Number(overrideKgRaw) > 0
        ? Number(overrideKgRaw)
        : null;
    for (const [plantaKey, list] of byPlant) {
      let targetKg = resolveTargetKgForPlantaLabel(plantaKey, forecastKgByPlant);
      if (overrideKg != null) targetKg = overrideKg;
      const sumReal = list.reduce((s, rr) => s + (Number(rr.kg) || 0), 0);
      const factor = sumReal > 0 && targetKg > 0 ? targetKg / sumReal : 0;
      for (const rr of list) {
        rr.factor = factor;
        rr.kgProy = Math.round((Number(rr.kg) || 0) * factor * 100) / 100;
      }
      const sumP = list.reduce((s, rr) => s + (Number(rr.kgProy) || 0), 0);
      const diff = Math.round((targetKg - sumP) * 100) / 100;
      if (Math.abs(diff) >= 0.01 && list.length && sumReal > 0) {
        let idx = 0;
        let maxK = -1;
        for (let i = 0; i < list.length; i++) {
          const k = Number(list[i].kgProy) || 0;
          if (k > maxK) {
            maxK = k;
            idx = i;
          }
        }
        const kgOld = Number(list[idx].kgProy) || 0;
        list[idx].kgProy = Math.max(0, Math.round((kgOld + diff) * 100) / 100);
      }
    }
  }

  for (const r of rows) {
    const cur = Number(r.kg) || 0;
    const prev = Number(r.prevKg) || 0;
    if (cur <= 0 && prev > 0) r.estatus = "Dejó de comprar";
    else if (cur > 0 && prev <= 0) r.estatus = "Nuevo";
    else if (cur > 0 && prev > 0) {
      if (cur < prev) r.estatus = "Disminuyó";
      else if (cur > prev) r.estatus = "Aumentó";
      else r.estatus = "Sin cambio";
    } else {
      r.estatus = "";
    }
  }

  // Orden: planta, luego descuento $/kg (desc) y luego kg (desc) para ver primero "más caros".
  rows.sort((a, b) => {
    const p = String(a.planta).localeCompare(String(b.planta), "es");
    if (p !== 0) return p;
    const da = a.descKg == null ? -1 : a.descKg;
    const db = b.descKg == null ? -1 : b.descKg;
    if (db !== da) return db - da;
    return (b.kg || 0) - (a.kg || 0);
  });

  return { historico, ty, tm, fechaHastaNote, rows };
}

/**
 * Hoja: clientes por planta con descuento del mes en $/kg.
 * Fuente: arr.ventas_diarias_cliente + arr.descuentos_diarios_cliente.
 * Planta se normaliza a provincia_plants (prov_name) cuando hay mapeo; si no, usa el plant_code bruto.
 * @param {object} [forecastOpts]
 * @param {number} [forecastOpts.targetYear]
 * @param {number} [forecastOpts.targetMonth]
 * @param {string} [forecastOpts.fechaHasta] — solo informativo en encabezado si aplica
 * @param {object} [forecastOpts.forecastKgByPlant] — override del mapa forecast (misma opción que Proy cat-sub Forecast)
 * @param {boolean} [forecastOpts.historico] — true para meses ya concluidos (omite columna "Kg mes (proyectado)" y la lógica de factor/forecast).
 * @param {number} [forecastOpts.targetKgOverride] — kg objetivo por planta (ej. venta ton IGF × 1000) para alinear Σ kg proyectados con el mini IGF; si se omite se usa arr.forecast_mensual.
 * @param {string} [forecastOpts.sheetName] — nombre de la hoja a crear (por defecto "Clientes desc mes").
 */
async function appendHojaClientesDescuentoMes(client, wb, year, month, plantCode = null, forecastOpts = {}) {
  const sheetName = (forecastOpts.sheetName || "Clientes desc mes").toString().trim().slice(0, 31) || "Clientes desc mes";
  const plantFilter = (plantCode || "").toString().trim();
  const { historico, ty, tm, fechaHastaNote, rows } = await computeClientesDescuentoMes(
    client,
    year,
    month,
    plantCode,
    forecastOpts
  );

  const aoa = [];
  aoa.push([
    historico
      ? "Clientes por planta — descuento del mes ($/kg) — mes histórico (real)"
      : "Clientes por planta — descuento del mes ($/kg)",
    `${year}-${String(month).padStart(2, "0")}`,
    plantFilter ? `Filtro planta: ${plantFilter}` : "Todas las plantas",
  ]);
  aoa.push(["Descuento $/kg = |SUM(descuento MXN)| / SUM(kg) del mes (calendario)."]);
  if (historico) {
    aoa.push([
      `Kg mes (real) = SUM(kg) en arr.ventas_diarias_cliente del mes calendario ${year}-${String(month).padStart(2, "0")} (mes ya concluido, sin proyección).`,
    ]);
  } else {
    aoa.push([
      `Kg mes (proyectado) = kg real × factor por planta. Factor = total forecast mensual (objetivo, mismo que Proy cat-sub Forecast para ${ty}-${String(tm).padStart(2, "0")}) / Σ kg real clientes de esa planta. Referencia corte: ${fechaHastaNote}.`,
    ]);
  }
  aoa.push([
    "Estatus vs mes anterior: Nuevo, Dejó de comprar, Aumentó, Disminuyó, Sin cambio (comparación de kg del mes calendario).",
  ]);
  aoa.push([]);
  const headerRow = historico
    ? [
        "Planta",
        "Cliente",
        "Categoría",
        "Subcategoría",
        "Kg mes (real)",
        "Descuento MXN mes",
        "Descuento $/kg mes",
        "Estatus",
      ]
    : [
        "Planta",
        "Cliente",
        "Categoría",
        "Subcategoría",
        "Kg mes (real)",
        "Kg mes (proyectado)",
        "Descuento MXN mes",
        "Descuento $/kg mes",
        "Estatus",
      ];
  aoa.push(headerRow);

  for (const r of rows) {
    if (historico) {
      aoa.push([
        r.planta,
        r.cliente,
        r.categoria,
        r.subcategoria,
        Math.round(r.kg * 100) / 100,
        Math.round(r.monto * 100) / 100,
        r.descKg != null ? Math.round(r.descKg * 1e6) / 1e6 : "",
        r.estatus || "",
      ]);
    } else {
      aoa.push([
        r.planta,
        r.cliente,
        r.categoria,
        r.subcategoria,
        Math.round(r.kg * 100) / 100,
        Math.round(Number(r.kgProy || 0) * 100) / 100,
        Math.round(r.monto * 100) / 100,
        r.descKg != null ? Math.round(r.descKg * 1e6) / 1e6 : "",
        r.estatus || "",
      ]);
    }
  }

  if (rows.length === 0) {
    if (historico) {
      aoa.push(["(sin datos)", "", "", "", 0, 0, "", ""]);
    } else {
      aoa.push(["(sin datos)", "", "", "", 0, 0, 0, "", ""]);
    }
  }

  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 6, showGridLines: true }],
  });
  excelTheme.writeAoa(ws, aoa);
  const lastCol0 = historico ? 7 : 8;
  excelTheme.applyTitleStyle(ws, 1, 0, lastCol0);
  excelTheme.applyTitleStyle(ws, 2, 0, lastCol0);
  excelTheme.applyTitleStyle(ws, 3, 0, lastCol0);
  excelTheme.applyTitleStyle(ws, 4, 0, lastCol0);
  excelTheme.applyHeaderRow(ws, 6, 0, lastCol0);
  const lastR = aoa.length - 1;
  excelTheme.applyBordersRange(ws, 5, 0, lastR, lastCol0);
  if (historico) {
    excelTheme.setColumnWidths(ws, [22, 36, 16, 18, 14, 18, 16, 22]);
  } else {
    excelTheme.setColumnWidths(ws, [22, 36, 16, 18, 14, 18, 18, 16, 22]);
  }
  for (let r0 = 6; r0 <= lastR; r0++) {
    if (historico) {
      const kgReal = ws.getCell(r0 + 1, 5).value;
      const mxn = ws.getCell(r0 + 1, 6).value;
      const dk = ws.getCell(r0 + 1, 7).value;
      if (typeof kgReal === "number") ws.getCell(r0 + 1, 5).numFmt = excelTheme.FMT_NUMBER;
      if (typeof mxn === "number") ws.getCell(r0 + 1, 6).numFmt = excelTheme.FMT_CURRENCY_MXN;
      if (typeof dk === "number") ws.getCell(r0 + 1, 7).numFmt = excelTheme.FMT_NUMBER;
    } else {
      const kgReal = ws.getCell(r0 + 1, 5).value;
      const kgProy = ws.getCell(r0 + 1, 6).value;
      const mxn = ws.getCell(r0 + 1, 7).value;
      const dk = ws.getCell(r0 + 1, 8).value;
      if (typeof kgReal === "number") ws.getCell(r0 + 1, 5).numFmt = excelTheme.FMT_NUMBER;
      if (typeof kgProy === "number") ws.getCell(r0 + 1, 6).numFmt = excelTheme.FMT_NUMBER;
      if (typeof mxn === "number") ws.getCell(r0 + 1, 7).numFmt = excelTheme.FMT_CURRENCY_MXN;
      if (typeof dk === "number") ws.getCell(r0 + 1, 8).numFmt = excelTheme.FMT_NUMBER;
    }
  }
}

/**
 * Hoja: venta kg y descuento $ proyectados por planta, categoría (canal) y subcategoría (subcanal).
 * Misma regla que /api/dashboard/venta-proyeccion-mes (14 días × DOW → mes objetivo).
 */
async function appendHojaProyeccionCatSub(client, wb, opts) {
  const targetYear = opts.targetYear;
  const targetMonth = opts.targetMonth;
  const sheetName = (opts.sheetName || "Proy cat-sub mes").toString().trim().slice(0, 31) || "Proy cat-sub mes";
  const scaleToForecastTotal = Boolean(opts.scaleToForecastTotal);
  const useMtdRuleOfThree = Boolean(opts.useMtdRuleOfThree);
  const useMtdAcumulado = Boolean(opts.useMtdAcumulado);
  const historicoMesCompleto = Boolean(opts.historicoMesCompleto);
  const forecastKgByPlantOpt = opts && opts.forecastKgByPlant && typeof opts.forecastKgByPlant === "object" ? opts.forecastKgByPlant : null;
  let fechaHasta = (opts.fechaHasta || "").toString().trim().slice(0, 10);
  if (!fechaHasta) {
    const t = new Date();
    t.setDate(t.getDate() - 1);
    fechaHasta = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  }
  const firstDayStr = `${targetYear}-${String(targetMonth).padStart(2, "0")}-01`;
  const plantFilter = (opts.plantCodeFilter || "").toString().trim();
  let plants;
  if (plantFilter) {
    plants = [plantFilter];
  } else {
    const r = await client.query(`SELECT plant_code FROM arr.provincia_plants ORDER BY plant_code`);
    plants = (r.rows || []).map((row) => row.plant_code).filter(Boolean);
  }

  const data = [];
  if (historicoMesCompleto) {
    data.push([
      "Real por categoría y subcategoría (venta kg y descuento $, sin proyección)",
      `Mes: ${targetYear}-${String(targetMonth).padStart(2, "0")} (mes completo)`,
      `Periodo: ${firstDayStr} a ${fechaHasta} · Fuente: BD (arr)`,
    ]);
    data.push([
      "Regla: SUM(kg) y SUM(monto descuento) por planta/categoría/subcategoría en el rango; descuentos asignados con arr.cliente_categoria_mes del mes correspondiente.",
    ]);
  } else {
    data.push([
      "Proyección por categoría y subcategoría (venta kg y descuento $)",
      `Mes objetivo: ${targetYear}-${String(targetMonth).padStart(2, "0")}`,
      `Ventana 14 días hasta: ${fechaHasta}`,
    ]);
    data.push([
      "Regla: promedio de los últimos 14 días por día de la semana (cada DOW aparece 2 veces → suma÷2) × cantidad de ese DOW en el mes objetivo. Descuento: misma lógica sobre montos diarios (join cliente_categoria_mes del mes de la ventana).",
    ]);
    if (useMtdAcumulado) {
      data.push([
        "Modo: acumulado real del mes hasta la fecha de corte (sin proyección).",
      ]);
    }
  }
  if (scaleToForecastTotal) {
    data.push([
      "Ajuste: regla de tres por cat/sub para que ΣKg coincida con el total objetivo del mes (por planta).",
    ]);
  }
  data.push([]);
  if (useMtdAcumulado && scaleToForecastTotal) {
    data.push([
      "Planta",
      "Categoría",
      "Subcategoría",
      "Kg Acumulado",
      "Descuento $ Acumulado",
      "Desc $/kg Acumulado",
      "Factor",
      "Kg proyectado",
      "Descuento $ proyectado",
      "Desc $/kg proyectado",
    ]);
  } else {
    data.push([
      "Planta",
      "Categoría",
      "Subcategoría",
      useMtdAcumulado ? "Kg Acumulado" : "Kg proyectados",
      useMtdAcumulado ? "Descuento $ Acumulado" : "Descuento $ proyectado",
      useMtdAcumulado ? "Desc $/kg Acumulado" : "Desc $/kg proyectado",
    ]);
  }

  let forecastKgByPlant = null;
  if (scaleToForecastTotal) {
    if (forecastKgByPlantOpt) {
      try {
        const m = new Map();
        for (const [k, v] of Object.entries(forecastKgByPlantOpt)) {
          const kk = String(k || "").trim();
          const vv = Number(v);
          if (kk && Number.isFinite(vv) && vv >= 0) m.set(kk, vv);
        }
        forecastKgByPlant = m;
      } catch {
        forecastKgByPlant = null;
      }
    } else {
      // Fallback: usar total oficial arr.forecast_mensual del mes objetivo.
      const r = await client.query(
        `SELECT ap.plant_code, COALESCE(SUM(fm.kg_forecast), 0) AS kg_forecast
           FROM arr.forecast_mensual fm
           JOIN public.plantas p
             ON UPPER(TRIM(fm.plant_code)) = UPPER(TRIM(p.nombre))
             OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(fm.plant_code)) = UPPER(TRIM(p.clave)))
           JOIN arr.provincia_plants ap
             ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
             OR (ap.plant_code = p.clave AND TRIM(COALESCE(p.clave,'')) <> '')
          WHERE fm.year = $1 AND fm.month = $2
          GROUP BY ap.plant_code`,
        [targetYear, targetMonth]
      );
      forecastKgByPlant = new Map((r.rows || []).map((row) => [String(row.plant_code || "").trim(), Number(row.kg_forecast || 0)]));
    }
  }

  for (const p of plants) {
    let rows = [];
    if (useMtdAcumulado) {
      const mtd = await fetchMtdKgMontoByCatSub(client, p, targetYear, targetMonth, fechaHasta);
      rows = mtd.map((r) => ({
        plant_code: r.plant_code,
        categoria: r.categoria,
        subcategoria: r.subcategoria,
        kg_acum: Math.round(Number(r.kg || 0) * 100) / 100,
        desc_mxn_acum: Math.round(Number(r.monto || 0) * 100) / 100,
      }));
    } else if (useMtdRuleOfThree) {
      const mtd = await fetchMtdKgMontoByCatSub(client, p, targetYear, targetMonth, fechaHasta);
      rows = mtd.map((r) => ({
        plant_code: r.plant_code,
        categoria: r.categoria,
        subcategoria: r.subcategoria,
        kg_proyectado: Math.round(Number(r.kg || 0) * 100) / 100,
        descuento_mxn_proyectado: Math.round(Number(r.monto || 0) * 100) / 100,
        descuento_por_kg_proyectado: Number(r.kg || 0) > 0 ? Math.round((Number(r.monto || 0) / Number(r.kg || 0)) * 1000000) / 1000000 : null,
      }));
      const sumKg = rows.reduce((s, r) => s + (Number(r.kg_proyectado) || 0), 0);
      if (sumKg <= 0) {
        const block = await ventaProyeccionMes.computeProyeccionCanalSubMes(client, p, targetYear, targetMonth, fechaHasta);
        rows = Array.isArray(block.rows) ? block.rows : [];
      }
    } else {
      const block = await ventaProyeccionMes.computeProyeccionCanalSubMes(client, p, targetYear, targetMonth, fechaHasta);
      rows = Array.isArray(block.rows) ? block.rows : [];
    }

    // Caso pedido: acumulado + factor + proyección por regla de tres para cerrar con IGF.
    if (useMtdAcumulado && scaleToForecastTotal && forecastKgByPlant) {
      const targetKg = forecastKgByPlant.get(String(p || "").trim()) || 0;
      const totalAcumKg = rows.reduce((s, r) => s + (Number(r.kg_acum) || 0), 0);
      const factor = totalAcumKg > 0 && targetKg > 0 ? targetKg / totalAcumKg : 0;

      // Si no hubo datos MTD para la planta, deja un renglón en cero (para que "aparezca" en la hoja).
      if (!rows.length) {
        rows = [{
          plant_code: p,
          categoria: "(sin datos)",
          subcategoria: "",
          kg_acum: 0,
          desc_mxn_acum: 0,
        }];
      }

      // Proyecta por cat/sub = acumulado * factor
      for (const r of rows) {
        const kgA = Number(r.kg_acum) || 0;
        const mxnA = Number(r.desc_mxn_acum) || 0;
        const kgP = Math.round((kgA * factor) * 100) / 100;
        const mxnP = Math.round((mxnA * factor) * 100) / 100;
        r.factor = factor;
        r.kg_proj = kgP;
        r.desc_mxn_proj = mxnP;
        r.descKg_acum = kgA > 0 ? Math.round((mxnA / kgA) * 1000000) / 1000000 : null;
        r.descKg_proj = kgP > 0 ? Math.round((mxnP / kgP) * 1000000) / 1000000 : null;
      }

      // Ajuste final por redondeo para que ΣKg proyectado = targetKg
      const sumKgP = rows.reduce((s, r) => s + (Number(r.kg_proj) || 0), 0);
      const diff = Math.round((targetKg - sumKgP) * 100) / 100;
      if (Math.abs(diff) >= 0.01 && rows.length) {
        let idx = 0;
        let maxKg = -1;
        for (let i = 0; i < rows.length; i++) {
          const kg = Number(rows[i].kg_proj) || 0;
          if (kg > maxKg) {
            maxKg = kg;
            idx = i;
          }
        }
        const r = rows[idx];
        const kgOld = Number(r.kg_proj) || 0;
        const kgNew = Math.max(0, Math.round((kgOld + diff) * 100) / 100);
        const descKg = kgOld > 0 ? (Number(r.desc_mxn_proj) || 0) / kgOld : 0;
        r.kg_proj = kgNew;
        r.desc_mxn_proj = Math.round((kgNew * descKg) * 100) / 100;
        r.descKg_proj = kgNew > 0 ? Math.round((Number(r.desc_mxn_proj) / kgNew) * 1000000) / 1000000 : null;
      }

      for (const row of rows) {
        data.push([
          row.plant_code,
          row.categoria,
          row.subcategoria,
          row.kg_acum,
          row.desc_mxn_acum,
          row.descKg_acum != null ? row.descKg_acum : "",
          row.factor,
          row.kg_proj,
          row.desc_mxn_proj,
          row.descKg_proj != null ? row.descKg_proj : "",
        ]);
      }
      continue;
    }

    if (useMtdAcumulado && !scaleToForecastTotal) {
      for (const row of rows) {
        const kgA = Number(row.kg_acum) || 0;
        const mxnA = Number(row.desc_mxn_acum) || 0;
        const descKg = kgA > 0 ? Math.round((mxnA / kgA) * 1000000) / 1000000 : "";
        data.push([row.plant_code, row.categoria, row.subcategoria, kgA, mxnA, descKg !== "" ? descKg : ""]);
      }
      continue;
    }

    // Default: comportamiento previo (solo 3 columnas numéricas).
    for (const row of rows) {
      data.push([
        row.plant_code,
        row.categoria,
        row.subcategoria,
        row.kg_proyectado,
        row.descuento_mxn_proyectado,
        row.descuento_por_kg_proyectado != null ? row.descuento_por_kg_proyectado : "",
      ]);
    }
  }

  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 5, showGridLines: true }],
  });
  excelTheme.writeAoa(ws, data);
  const maxC = Math.max(0, ...data.map((row) => (row ? row.length : 0))) - 1;
  for (let r = 1; r <= Math.min(3, data.length); r++) {
    excelTheme.applyTitleStyle(ws, r, 0, Math.max(maxC, 0));
  }
  const plantaHeaderIdx = data.findIndex((row) => row && row[0] === "Planta");
  const headerRow1Based = plantaHeaderIdx >= 0 ? plantaHeaderIdx + 1 : Math.min(5, data.length);
  if (plantaHeaderIdx >= 0 && maxC >= 0) {
    excelTheme.applyHeaderRow(ws, headerRow1Based, 0, maxC);
    excelTheme.applyBordersRange(ws, plantaHeaderIdx, 0, data.length - 1, maxC);
  }
  const widths = new Array(Math.max(maxC + 1, 1)).fill(14);
  widths[0] = 20;
  excelTheme.setColumnWidths(ws, widths);
}

const DOW_HEADERS_EXCEL = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function meanNonEmpty(values) {
  let s = 0;
  let c = 0;
  for (const v of values) {
    if (v == null || v === "" || !Number.isFinite(Number(v))) continue;
    s += Number(v);
    c += 1;
  }
  return c ? s / c : null;
}

function isoDowFromDate(d) {
  return d.getDay() === 0 ? 7 : d.getDay();
}

function formatYmdLocal(d) {
  const pad2 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * PROM mes (por día de semana) — misma receta que el modal Pronóstico.
 * Orden ISO lunes→domingo. Día desmarcado no entra. Día ausente/no finito se omite.
 * @returns {(number|string)[]} 7 celdas; "" si no hay observaciones en ese weekday.
 */
function computePromMesByDow(valueMap, opts = {}) {
  const prom = ["", "", "", "", "", "", ""];
  if (!opts.enableLookback || !opts.lookbackStartYmd || !opts.lookbackEndYmd) return prom;
  const startDt = parseYmdToDate(opts.lookbackQueryFromYmd || opts.lookbackVisualStartYmd || opts.lookbackStartYmd);
  const endDt = parseYmdToDate(opts.lookbackEndYmd);
  if (!startDt || !endDt) return prom;
  const sel = opts.selectedByYmd && typeof opts.selectedByYmd.get === "function" ? opts.selectedByYmd : new Map();
  const valsByDow = [[], [], [], [], [], [], []];
  const promDayCount = Math.min(120, Math.max(1, Math.round((endDt.getTime() - startDt.getTime()) / 86400000) + 1));
  for (let i = 0; i < promDayCount; i++) {
    const d = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate());
    d.setDate(d.getDate() + i);
    if (d > endDt) break;
    const key = formatYmdLocal(d);
    const raw = valueMap && valueMap.get ? valueMap.get(key) : undefined;
    if (raw == null || !Number.isFinite(Number(raw))) continue;
    const inStrict = key >= opts.lookbackStartYmd && key <= opts.lookbackEndYmd;
    const ok = sel.has(key) ? sel.get(key) !== false : inStrict;
    if (!ok) continue;
    valsByDow[isoDowFromDate(d) - 1].push(Number(raw));
  }
  for (let k = 0; k < 7; k++) {
    const m = meanNonEmpty(valsByDow[k]);
    prom[k] = m != null ? Math.round(m * 100) / 100 : "";
  }
  return prom;
}

/**
 * Construye filas de la tabla semana×DOW para un Map(fecha->valor).
 * - isSum=true: total semana/mes = suma.
 * - isSum=false: total semana/mes = promedio (no suma).
 */
/**
 * @param {Date | null} corteDtForPending - Si está en el mes objetivo: marca en pendingMaskRows los días del mes estrictamente posteriores al corte (faltan por transcurrir).
 */
function buildSemanaDowTableRows(year, month, byDateValue, isSum, corteDtForPending = null, selPlant = null) {
  const pad2 = (n) => String(n).padStart(2, "0");
  const fmtYmd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const fmtDmy = (d) => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
  const isoDow = (d) => (d.getDay() === 0 ? 7 : d.getDay()); // 1..7 (L..D)
  const startOfIsoWeekMon = (d) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - (isoDow(x) - 1));
    return x;
  };
  const addDays = (d, n) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  };
  const isoWeekNumber = (d) => {
    // ISO week algorithm: week starts Monday; week 1 has Jan 4th.
    const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const day = isoDow(date);
    // shift to Thursday
    date.setDate(date.getDate() + (4 - day));
    const yearStart = new Date(date.getFullYear(), 0, 1);
    const diffDays = Math.floor((date - yearStart) / 86400000);
    return Math.floor(diffDays / 7) + 1;
  };

  const lastDay = new Date(year, month, 0).getDate();
  const firstDt = new Date(year, month - 1, 1);
  const lastDt = new Date(year, month - 1, lastDay);

  // "Lookback" visual: permite mostrar días previos (mes anterior) sin afectar totales del mes.
  // Se activa solo si byDateValue trae el contexto (opcional).
  const meta = byDateValue && typeof byDateValue === "object" ? byDateValue.__meta : null;
  const lookbackStart = meta && meta.lookbackStart ? parseYmdToDate(meta.lookbackStart) : null;
  const lookbackEnd = meta && meta.lookbackEnd ? parseYmdToDate(meta.lookbackEnd) : null;

  // Primer lunes de fila: el más temprano entre la semana del día 1 del mes y la del inicio de lookback (como cuadrícula Excel).
  const monthWeekMon = startOfIsoWeekMon(firstDt);
  const lbWeekMon = lookbackStart && lookbackEnd ? startOfIsoWeekMon(lookbackStart) : null;
  const firstGridMonday =
    lbWeekMon != null ? (lbWeekMon.getTime() < monthWeekMon.getTime() ? lbWeekMon : monthWeekMon) : monthWeekMon;
  const endWeekSun = addDays(startOfIsoWeekMon(lastDt), 6);

  const rows = [];
  const lookbackMaskRows = []; // null o bool[7] por renglón (true = celda fuera del mes, solo referencia visual)
  const pendingMonthMaskRows = []; // null o bool[7]: true = día del mes aún no ocurrido (post corte)
  const cellBgRows = []; // 'hist' | 'lookback' | 'pending' | '' por celda DOW
  const promHighlightRows = []; // true si el día entra en el PROM (lookback + dato + no desmarcado)
  const cellFechaRows = []; // YYYY-MM-DD por celda DOW (misma fila que cells)
  rows.push(["Semana (año)", ...DOW_HEADERS_EXCEL, "Total semana"]);
  lookbackMaskRows.push(null);
  pendingMonthMaskRows.push(null);
  cellBgRows.push(null);
  promHighlightRows.push(null);
  cellFechaRows.push(null);

  const corteNorm =
    corteDtForPending &&
    corteDtForPending.getFullYear() === year &&
    corteDtForPending.getMonth() + 1 === month
      ? new Date(corteDtForPending.getFullYear(), corteDtForPending.getMonth(), corteDtForPending.getDate())
      : null;

  for (let wkMon = firstGridMonday, guard = 0; guard < 80 && wkMon <= endWeekSun; guard++, wkMon = addDays(wkMon, 7)) {
    const wkSun = addDays(wkMon, 6);
    const weekNo = isoWeekNumber(wkMon);
    const cells = ["", "", "", "", "", "", ""];
    const lbMask = [false, false, false, false, false, false, false];
    const pendingMask = [false, false, false, false, false, false, false];
    const cellBg = ["", "", "", "", "", "", ""];
    const promH = [false, false, false, false, false, false, false];
    const cellFechas = ["", "", "", "", "", "", ""];
    if (corteNorm) {
      for (let i = 0; i < 7; i++) {
        const d = addDays(wkMon, i);
        const inMonth = d.getFullYear() === year && d.getMonth() + 1 === month;
        if (!inMonth) continue;
        const d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        // Incluye el día de corte: “en curso”, se proyecta igual que el resto del mes (azul).
        if (d0 >= corteNorm) pendingMask[isoDow(d) - 1] = true;
      }
    }
    let rowSum = 0;
    const weekVals = [];

    for (let i = 0; i < 7; i++) {
      const d = addDays(wkMon, i);
      const inMonth = d.getFullYear() === year && (d.getMonth() + 1) === month;
      const inLookbackStrict = lookbackStart && lookbackEnd ? d >= lookbackStart && d <= lookbackEnd : false;
      const inLookbackVisual = lbWeekMon && lookbackEnd ? d >= firstGridMonday && d <= lookbackEnd : false;
      if (!inMonth && !inLookbackVisual) continue;
      const col = isoDow(d) - 1; // 0..6 (L..D)
      if (!inMonth && inLookbackVisual) lbMask[col] = true;
      const fecha = fmtYmd(d);
      cellFechas[col] = fecha;
      const raw = byDateValue.get(fecha);
      const t = raw != null && Number.isFinite(Number(raw)) ? Number(raw) : null;
      const d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      if (corteNorm && inMonth && d0 >= corteNorm) {
        cellBg[col] = "pending";
      } else if (t != null) {
        if (!inMonth && inLookbackVisual) cellBg[col] = "lookback";
        else if (inMonth) cellBg[col] = "hist";
      }
      if (inLookbackVisual && t != null && Number.isFinite(t)) {
        const defaultSel = inLookbackStrict;
        const selOk = selPlant && selPlant.has(fecha) ? selPlant.get(fecha) !== false : defaultSel;
        if (selOk) promH[col] = true;
      }
      if (t != null) {
        const v = Math.round(t * 100) / 100;
        cells[col] = v;
        weekVals.push(v);
        // Total semana: SOLO cuenta días del mes objetivo (los lookback son referencia visual).
        if (inMonth) rowSum += (isSum ? v : 0);
      }
    }

    const totalSemana = isSum
      ? Math.round(rowSum * 100) / 100
      : (() => {
          const m = meanNonEmpty(weekVals);
          return m != null ? Math.round(m * 100) / 100 : "";
        })();
    rows.push([`Semana ${weekNo} (${fmtDmy(wkMon)}–${fmtDmy(wkSun)})`, ...cells, totalSemana]);
    lookbackMaskRows.push(lbMask);
    pendingMonthMaskRows.push(pendingMask);
    cellBgRows.push(cellBg);
    promHighlightRows.push(promH);
    cellFechaRows.push(cellFechas);
  }

  return {
    rows,
    height: rows.length,
    lookbackMaskRows,
    pendingMonthMaskRows,
    cellBgRows,
    promHighlightRows,
    cellFechaRows,
  };
}

/**
 * Hoja: por cada planta (provincia), tabla semana×DOW de venta (ton) y,
 * desde columna K, la misma tabla pero de descuento ($/kg) diario.
 */
function promOptsFromCtx(ctx, selPlant) {
  return {
    enableLookback: ctx.enableLookback,
    lookbackStartYmd: ctx.lookbackStartYmd,
    lookbackEndYmd: ctx.lookbackEndYmd,
    lookbackQueryFromYmd: ctx.lookbackQueryFromYmd,
    lookbackVisualStartYmd: ctx.lookbackVisualStartYmd,
    selectedByYmd: selPlant || new Map(),
  };
}

function selectionForPlant(selAll, plant) {
  if (!selAll || typeof selAll.get !== "function") return new Map();
  const key = String(plant || "").trim();
  if (selAll.has(key)) return selAll.get(key) || new Map();
  for (const [k, v] of selAll) {
    if (plantsEquivalent(k, key)) return v || new Map();
  }
  return new Map();
}

function projectionForPlant(projection, plant) {
  if (!projection || !projection.byPlant || typeof projection.byPlant.get !== "function") return null;
  const key = String(plant || "").trim();
  if (projection.byPlant.has(key)) return projection.byPlant.get(key);
  for (const [k, v] of projection.byPlant) {
    if (plantsEquivalent(k, key)) return v;
  }
  return null;
}

function weekdayPromAt(promDow, date) {
  if (!promDow || !date) return null;
  const iso = date.getDay() === 0 ? 7 : date.getDay();
  const v = promDow[iso - 1];
  if (v === "" || v == null || !Number.isFinite(Number(v))) return null;
  return Number(v);
}

function categoryVentaMaps(byFecha, plant) {
  const casa = new Map();
  const com = new Map();
  for (const [fecha, rec] of byFecha || []) {
    const slot = rec && rec[plant];
    if (!slot) continue;
    if (Number(slot.CASA) > 0) casa.set(fecha, Number(slot.CASA) / 1000);
    if (Number(slot.COMISIONISTA) > 0) com.set(fecha, Number(slot.COMISIONISTA) / 1000);
  }
  return { casa, com };
}

function categoryDescMaps(byFecha, plant) {
  const casa = new Map();
  const com = new Map();
  for (const [fecha, rec] of byFecha || []) {
    const slot = rec && rec[plant];
    if (!slot) continue;
    const casaRate = descuentoCategoriaRate(slot.CASA && slot.CASA.kg, slot.CASA && slot.CASA.monto);
    const comRate = descuentoCategoriaRate(slot.COMISIONISTA && slot.COMISIONISTA.kg, slot.COMISIONISTA && slot.COMISIONISTA.monto);
    if (casaRate != null) casa.set(fecha, casaRate);
    if (comRate != null) com.set(fecha, comRate);
  }
  return { casa, com };
}

function assemblePronosticoProjection(ctx, selAll, canal) {
  const ventaByFecha = (canal && canal.ventaByFecha) || new Map();
  const descByFecha = (canal && canal.descByFecha) || new Map();
  const byPlant = new Map();
  const year = ctx.corteDt.getFullYear();
  const month = ctx.corteDt.getMonth() + 1;
  for (const p of ctx.plants || []) {
    const selPlant = selectionForPlant(selAll, p);
    const opts = promOptsFromCtx(ctx, selPlant);
    const ventaSheet = buildVentaPronosticoSheetLike(year, month, ctx, p, selPlant);
    const ventaCat = categoryVentaMaps(ventaByFecha, p);
    const descCat = categoryDescMaps(descByFecha, p);
    const descMap = ctx.descMapByPlant.get(p) || new Map();
    byPlant.set(String(p).trim(), {
      plant: p,
      selPlant,
      ventaSheet,
      promVentaTotal: ventaSheet.prom_mes_dow,
      promDescTotal: computePromMesByDow(descMap, opts),
      promVentaCasa: computePromMesByDow(ventaCat.casa, opts),
      promVentaComisionista: computePromMesByDow(ventaCat.com, opts),
      promDescCasa: computePromMesByDow(descCat.casa, opts),
      promDescComisionista: computePromMesByDow(descCat.com, opts),
      proyVentaTotal: ventaSheet.proy_total_ton,
    });
  }
  return { ctx, selAll: selAll || new Map(), byPlant, corteYmdStr: ctx.corteYmdStr };
}

async function loadCanalLookback(client, plants, fromYmd, toYmd) {
  const empty = { ventaByFecha: new Map(), descByFecha: new Map() };
  if (!client || !fromYmd || !toYmd || !plants || !plants.length) return empty;
  let ventaByFecha = new Map();
  let descByFecha = new Map();
  try {
    const ventaR = await client.query(
      `WITH prov_map AS (${SQL_PROV_MAP})
       SELECT pm.prov_name AS plant_code, v.fecha, v.canal AS canal, SUM(v.kg) AS kg
         FROM arr.ventas_diarias_cliente v
         JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
            OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
        WHERE v.fecha >= $1::date AND v.fecha <= $2::date
        GROUP BY pm.prov_name, v.fecha, v.canal`,
      [fromYmd, toYmd]
    );
    ventaByFecha = aggregateVentaDiariaPorCanal(ventaR.rows || [], plants).byFecha;
  } catch {
    ventaByFecha = new Map();
  }
  try {
    const kgR = await client.query(
      `WITH prov_map AS (${SQL_PROV_MAP})
       SELECT pm.prov_name AS plant_code, v.fecha, v.canal AS canal, SUM(v.kg) AS kg
         FROM arr.ventas_diarias_cliente v
         JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
            OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
        WHERE v.fecha >= $1::date AND v.fecha <= $2::date
        GROUP BY pm.prov_name, v.fecha, v.canal`,
      [fromYmd, toYmd]
    );
    const montoR = await client.query(
      `WITH prov_map AS (${SQL_PROV_MAP})
       SELECT pm.prov_name AS plant_code, d.fecha, c.canal AS canal, SUM(d.monto) AS monto
         FROM arr.descuentos_diarios_cliente d
         JOIN prov_map pm ON UPPER(TRIM(d.plant_code)) = pm.key_nombre
            OR (pm.key_clave <> '' AND UPPER(TRIM(d.plant_code)) = pm.key_clave)
         LEFT JOIN arr.cliente_categoria_mes c
           ON c.cliente_norm = d.cliente_norm
          AND c.year = EXTRACT(YEAR FROM d.fecha)::int
          AND c.month = EXTRACT(MONTH FROM d.fecha)::int
          AND (
                UPPER(TRIM(c.plant_code)) = UPPER(TRIM(d.plant_code))
             OR UPPER(TRIM(c.plant_code)) = UPPER(TRIM(pm.prov_name))
             OR (pm.key_clave <> '' AND UPPER(TRIM(c.plant_code)) = pm.key_clave)
              )
        WHERE d.fecha >= $1::date AND d.fecha <= $2::date
        GROUP BY pm.prov_name, d.fecha, c.canal`,
      [fromYmd, toYmd]
    );
    descByFecha = aggregateDescuentoDiarioPorCanal(kgR.rows || [], montoR.rows || [], plants).byFecha;
  } catch {
    descByFecha = new Map();
  }
  return { ventaByFecha, descByFecha };
}

async function buildPronosticoProjectionContext(client, year, month, fechaCorte) {
  const ctx = await buildPronosticoVentaDescMaps(client, year, month, fechaCorte);
  const selAll = await loadPronosticoDiasSeleccionMap(client, year, month, ctx.corteYmdStr);
  const canal = ctx.enableLookback
    ? await loadCanalLookback(client, ctx.plants, ctx.lookbackQueryFromYmd || ctx.lookbackStartYmd, ctx.lookbackEndYmd)
    : { ventaByFecha: new Map(), descByFecha: new Map() };
  return assemblePronosticoProjection(ctx, selAll, canal);
}

async function appendHojaAcapulcoSemanaDow(client, wb, year, month, opts = {}) {
  const fechaCorte = (opts && opts.fechaCorte ? String(opts.fechaCorte).trim().slice(0, 10) : "") || "";
  /** Fila Excel 1-based fila "PROY" venta (col I) y fila "PROY" desc $/kg — pueden diferir 1 fila (desc tiene un resumen más). */
  const plantToProyVentaExcelRow = new Map();
  const plantToProyDescExcelRow = new Map();
  /** Misma fuente que el modal Pronóstico / mini IGF: mapas + lookback extendido + arr.pronostico_dias_seleccion. */
  const projection = opts && opts.projection ? opts.projection : null;
  const ctx = projection
    ? projection.ctx
    : await buildPronosticoVentaDescMaps(client, year, month, fechaCorte);
  const selAll = projection
    ? projection.selAll
    : await loadPronosticoDiasSeleccionMap(client, year, month, ctx.corteYmdStr);
  const plants = opts.plantCode
    ? (ctx.plants || []).filter((p) => plantsEquivalent(p, opts.plantCode))
    : (ctx.plants || []);
  const { fmtYmd, isoDow, sum } = ctx;
  const corteDt = ctx.corteDt;

  const aoa = [];
  const COLK = 10; // 0-index => columna K
  let pronosticoProyDescKgCol0 = COLK + 9;
  let pronosticoDescColComputed = false;
  const styleBlocks = [];
  let curRow = 0;

  /**
   * Ocurrencias de cada DOW desde la fecha de corte hasta fin de mes.
   * Con corte en el mes: incluye el día de corte (día “en curso” → cuenta para POR COMPRAR).
   * Sin corte en mes (corte = fin de mes): mismo comportamiento que antes (ningún día restante).
   */
  const countRemainingDowInMonth = (dow1to7) => {
    let c = 0;
    const startDay = ctx.isCorteEnMes ? ctx.corteDt.getDate() : ctx.corteDt.getDate() + 1;
    for (let day = startDay; day <= ctx.lastDay; day++) {
      const d = new Date(year, month - 1, day);
      if (isoDow(d) === dow1to7) c += 1;
    }
    return c;
  };

  for (const p of plants) {
    const pack = projection ? projectionForPlant(projection, p) : null;
    const selPlant = pack ? pack.selPlant : (selAll.get(String(p).trim()) || new Map());
    const ventaSheet = pack ? pack.ventaSheet : buildVentaPronosticoSheetLike(year, month, ctx, p, selPlant);
    const ventaWeeks = ventaSheet.ventaWeeks;
    const promMesVenta = ventaSheet.prom_mes_dow;
    const totalMesVenta = ventaSheet.total_mes_dow;
    const porComprarVenta = ventaSheet.por_comprar_dow;
    const proyVenta = ventaSheet.proy_dow;

    const ventaMap = ctx.ventaMapByPlant.get(p) || new Map();
    const descMap = new Map(ctx.descMapByPlant.get(p) || new Map());
    if (ctx.enableLookback && ctx.lookbackStartYmd && ctx.lookbackEndYmd) {
      descMap.__meta = { lookbackStart: ctx.lookbackStartYmd, lookbackEnd: ctx.lookbackEndYmd };
    }

    const header1 = [];
    header1[0] = `${p} — venta (ton)`;
    header1[1] = `${year}-${String(month).padStart(2, "0")}`;
    header1[COLK] = `${p} — descuento ($/kg)`;
    header1[COLK + 1] = `${year}-${String(month).padStart(2, "0")}`;
    aoa.push(header1);
    const header1Row = curRow;
    curRow++;

    const header2 = [];
    // Quitar texto (lo que marcaste en amarillo) para todas las plantas.
    header2[0] = "";
    header2[COLK] = "";
    aoa.push(header2);
    curRow++;
    aoa.push([]);
    curRow++;

    // === Bloque VENTA (ton): mismos totales que modal Pronóstico / IGF (buildVentaPronosticoSheetLike) ===
    // Armar tabla venta: semanas + filas resumen
    const ventaRows = [];
    const ventaMask = [];
    const ventaPendingMask = [];
    for (let i = 0; i < ventaWeeks.rows.length; i++) {
      ventaRows.push(ventaWeeks.rows[i]);
      ventaMask.push(ventaWeeks.lookbackMaskRows[i] || null);
      ventaPendingMask.push(ventaWeeks.pendingMonthMaskRows[i] || null);
    }
    ventaRows.push(["PROM mes (por día de semana)", ...promMesVenta, sum(promMesVenta.filter((x) => x !== ""))]);
    ventaMask.push(null);
    ventaPendingMask.push(null);
    ventaRows.push(["TOTAL mes (por día de semana)", ...totalMesVenta, sum(totalMesVenta)]);
    ventaMask.push(null);
    ventaPendingMask.push(null);
    // Alinear con desc (fila "PROM" en $): fila vacía en toneladas.
    ventaRows.push(["", "", "", "", "", "", "", "", ""]);
    ventaMask.push(null);
    ventaPendingMask.push(null);
    ventaRows.push(["POR COMPRAR", ...porComprarVenta, sum(porComprarVenta.filter((x) => x !== ""))]);
    ventaMask.push(null);
    ventaPendingMask.push(null);
    ventaRows.push(["PROY", ...proyVenta, sum(proyVenta)]);
    ventaMask.push(null);
    ventaPendingMask.push(null);

    // === Bloque DESCUENTO ($/kg) + cálculos en dinero (PROM desc con misma regla de días que venta) ===
    const corteForPending = ctx.isCorteEnMes ? ctx.corteDt : null;
    const descWeeks = buildSemanaDowTableRows(year, month, descMap, false, corteForPending, selPlant);

    const totalMesDescMxn = [0, 0, 0, 0, 0, 0, 0];
    // TOTAL mes en dinero solo incluye días "cerrados" (excluye el día de corte si está "en curso"/azul).
    const lastClosedDay = ctx.isCorteEnMes ? Math.max(0, corteDt.getDate() - 1) : corteDt.getDate();
    for (let day = 1; day <= lastClosedDay; day++) {
      const d = new Date(year, month - 1, day);
      const key = fmtYmd(d);
      const ratio = descMap.get(key);
      const vTon = ventaMap.get(key);
      if (ratio == null || vTon == null) continue;
      if (!Number.isFinite(Number(ratio)) || !Number.isFinite(Number(vTon))) continue;
      totalMesDescMxn[isoDow(d) - 1] += Number(ratio) * Number(vTon);
    }
    for (let i = 0; i < 7; i++) totalMesDescMxn[i] = Math.round(totalMesDescMxn[i] * 100) / 100;

    const promMesDescRatio = pack
      ? pack.promDescTotal
      : computePromMesByDow(descMap, {
        enableLookback: ctx.enableLookback,
        lookbackStartYmd: ctx.lookbackStartYmd,
        lookbackEndYmd: ctx.lookbackEndYmd,
        lookbackQueryFromYmd: ctx.lookbackQueryFromYmd,
        lookbackVisualStartYmd: ctx.lookbackVisualStartYmd,
        selectedByYmd: selPlant,
      });

    // PROM (dinero) = promMesDescRatio * promMesVenta
    const promDescMxn = promMesDescRatio.map((r, i) => {
      if (r === "" || promMesVenta[i] === "") return "";
      return Math.round((Number(r) * Number(promMesVenta[i])) * 100) / 100;
    });
    const porComprarDescMxn = promDescMxn.map((v, idx) => {
      const n = countRemainingDowInMonth(idx + 1);
      return v !== "" ? Math.round((Number(v) * n) * 100) / 100 : "";
    });
    const proyDescMxn = totalMesDescMxn.map((v, i) => {
      const pc = porComprarDescMxn[i] !== "" ? Number(porComprarDescMxn[i]) : 0;
      return Math.round((Number(v) + pc) * 100) / 100;
    });

    const descRows = [];
    const descMask = [];
    const descPendingMask = [];
    for (let i = 0; i < descWeeks.rows.length; i++) {
      descRows.push(descWeeks.rows[i]);
      descMask.push(descWeeks.lookbackMaskRows[i] || null);
      descPendingMask.push(descWeeks.pendingMonthMaskRows[i] || null);
    }
    // PROM mes (ratio) igual al formato (no entra en Desc/kg)
    descRows.push(["PROM mes (por día de semana)", ...promMesDescRatio, meanNonEmpty(promMesDescRatio.filter((x) => x !== "")) || ""]);
    descMask.push(null);
    descPendingMask.push(null);
    // TOTAL mes / PROM / POR COMPRAR / PROY en dinero (con $)
    descRows.push(["TOTAL mes (por día de semana)", ...totalMesDescMxn, sum(totalMesDescMxn)]);
    descMask.push(null);
    descPendingMask.push(null);
    descRows.push(["PROM", ...promDescMxn, sum(promDescMxn.filter((x) => x !== ""))]);
    descMask.push(null);
    descPendingMask.push(null);
    descRows.push(["POR COMPRAR", ...porComprarDescMxn, sum(porComprarDescMxn.filter((x) => x !== ""))]);
    descMask.push(null);
    descPendingMask.push(null);
    descRows.push(["PROY", ...proyDescMxn, sum(proyDescMxn)]);
    descMask.push(null);
    descPendingMask.push(null);

    // Agregar columna Desc/kg para descuento (solo en filas de dinero)
    const addDescKgCol = (rowLabel, numByDow, denByDow) => {
      const num = sum(numByDow);
      const den = sum(denByDow);
      const ratio = den > 0 ? Math.round((num / den) * 100) / 100 : "";
      for (let i = 0; i < descRows.length; i++) {
        if (descRows[i] && descRows[i][0] === rowLabel) {
          const row = descRows[i];
          // Ya existe celda placeholder ("") en índice 9 → reemplazar, no push (evita columna U en vez de T).
          if (row.length === 10 && row[9] === "") {
            row[9] = ratio;
          } else if (row.length === 9) {
            row.push(ratio);
          } else {
            row.push(ratio);
          }
          return;
        }
      }
    };
    // expandir header para Desc/kg
    descRows[0] = [...descRows[0], "Desc /kg"];
    // Para filas normales, agrega celda vacía
    for (let i = 1; i < descRows.length; i++) {
      if (!Array.isArray(descRows[i])) continue;
      if (descRows[i].length === 9) descRows[i].push("");
    }
    // TOTAL mes: Σ(desc_mxn)/Σ(venta)
    addDescKgCol("TOTAL mes (por día de semana)", totalMesDescMxn, totalMesVenta);
    addDescKgCol("PROM", promDescMxn.map((x) => (x === "" ? 0 : Number(x))), promMesVenta.map((x) => (x === "" ? 0 : Number(x))));
    addDescKgCol("POR COMPRAR", porComprarDescMxn.map((x) => (x === "" ? 0 : Number(x))), porComprarVenta.map((x) => (x === "" ? 0 : Number(x))));
    addDescKgCol("PROY", proyDescMxn, proyVenta);

    const height = Math.max(ventaRows.length, descRows.length);
    const tableStartRow = curRow;

    for (let i = 0; i < height; i++) {
      const row = [];
      const left = ventaRows[i] || [];
      const right = descRows[i] || [];
      for (let c = 0; c < left.length; c++) row[c] = left[c];
      for (let c = 0; c < right.length; c++) row[COLK + c] = right[c];
      aoa.push(row);
      curRow++;
    }

    const ventaProyExcel1Based = tableStartRow + ventaRows.length;
    const descProyExcel1Based = tableStartRow + descRows.length;
    registerPronosticoProyRows(plantToProyVentaExcelRow, String(p).trim(), ventaProyExcel1Based);
    registerPronosticoProyRows(plantToProyDescExcelRow, String(p).trim(), descProyExcel1Based);

    if (!pronosticoDescColComputed) {
      const proyDescLine = descRows[descRows.length - 1];
      if (Array.isArray(proyDescLine) && proyDescLine.length > 0) {
        pronosticoProyDescKgCol0 = COLK + proyDescLine.length - 1;
      }
      pronosticoDescColComputed = true;
    }

    aoa.push([]);
    curRow++;

    const Wweek = ventaWeeks.rows.length;
    styleBlocks.push({
      header1Row,
      tableStartRow,
      height,
      ventaMask,
      descMask,
      ventaPendingMask,
      descPendingMask,
      colOffsetRight: COLK,
      descColCount: descRows[0] ? descRows[0].length : 9,
      summaryRows: {
        firstWeekExcelRow: tableStartRow + 2,
        lastWeekExcelRow: tableStartRow + Wweek,
        promRowExcel: tableStartRow + Wweek + 1,
        totalRowExcel: tableStartRow + Wweek + 2,
        promDescMxnRowExcel: tableStartRow + Wweek + 3,
        porRowExcel: tableStartRow + Wweek + 4,
        proyRowExcel: tableStartRow + Wweek + 5,
      },
    });
  }

  const ws = wb.addWorksheet(SHEET_PRONOSTICO, {
    views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
  });
  excelTheme.writeAoa(ws, aoa);
  excelTheme.applyPronosticoPlantBlocks(ws, aoa, styleBlocks, COLK);
  // No llamar applyPronosticoSummaryFormulas: esa rutina reemplazaba PROM/POR COMPRAR/PROY por
  // "promedio de los 2 últimos valores" en cada columna y descartaba lookback + selección de días (dashboard).
  return {
    plantToProyVentaExcelRow,
    plantToProyDescExcelRow,
    pronosticoProyVentaCol0: 8,
    pronosticoProyDescKgCol0,
  };
}

async function getPlantCodesFromArr(client, year, month) {
  const r = await client.query(
    `SELECT DISTINCT plant_code FROM arr.forecast_mensual WHERE year = $1 AND month = $2`,
    [year, month]
  );
  const fromForecast = (r.rows || []).map((row) => row.plant_code).filter(Boolean);
  if (fromForecast.length > 0) return fromForecast;
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const r2 = await client.query(
    `SELECT DISTINCT plant_code FROM arr.ventas_diarias_cliente WHERE fecha >= $1::date AND fecha <= $2::date`,
    [firstDay, lastDayStr]
  );
  return (r2.rows || []).map((row) => row.plant_code).filter(Boolean);
}

/** Plantas provincia en orden (para columnas del Excel). */
async function getProvinciaPlantsOrdered(client) {
  const r = await client.query(
    `SELECT plant_code FROM arr.provincia_plants ORDER BY plant_code`
  );
  return (r.rows || []).map((row) => (row.plant_code || "").trim()).filter(Boolean);
}

/**
 * Grid venta toneladas: plantas en columnas, días en filas.
 * Fuente: arr.venta_toneladas_diarias_provincia; si está vacía, fallback desde arr.ventas_diarias_cliente (prov_map).
 * Forecast por planta: arr.forecast_mensual mapeado por nombre/clave a provincia_plants.
 */
async function getVentaToneladasGrid(client, year, month, fechaCorteYmd = "") {
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const plants = await getProvinciaPlantsOrdered(client);
  if (plants.length === 0) return { plants: [], byDate: [], forecastByPlant: new Map(), cutoffDay: lastDay + 1 };

  const r = await client.query(
    `SELECT plant_code, fecha, venta_ton
     FROM arr.venta_toneladas_diarias_provincia
     WHERE fecha >= $1::date AND fecha <= $2::date
     ORDER BY fecha`,
    [firstDay, lastDayStr]
  );
  const byDateMap = new Map(); // fecha -> { byPlant: {}, tot }
  for (const row of r.rows || []) {
    const fecha = row.fecha && (typeof row.fecha === "string" ? row.fecha : row.fecha.toISOString?.().slice(0, 10));
    if (!fecha) continue;
    if (!byDateMap.has(fecha)) byDateMap.set(fecha, { fecha, byPlant: {}, tot: 0 });
    const rec = byDateMap.get(fecha);
    const v = Number(row.venta_ton) || 0;
    rec.byPlant[row.plant_code] = v;
    rec.tot += v;
  }
  if (byDateMap.size === 0) {
    const fallback = await client.query(
      `WITH prov_map AS (
         SELECT DISTINCT p.nombre AS prov_name, UPPER(TRIM(p.nombre)) AS key_nombre, UPPER(TRIM(COALESCE(p.clave, ''))) AS key_clave
         FROM public.plantas p
         JOIN arr.provincia_plants ap ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
           OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.clave)))
         WHERE UPPER(TRIM(COALESCE(p.nombre, ''))) != 'CORPORATIVO' AND UPPER(TRIM(COALESCE(p.clave, ''))) != 'CORPORATIVO'
       )
       SELECT pm.prov_name AS plant_code, v.fecha, ROUND(SUM(v.kg) / 1000.0, 0)::INTEGER AS venta_ton
       FROM arr.ventas_diarias_cliente v
       JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
       WHERE v.fecha >= $1::date AND v.fecha <= $2::date
       GROUP BY pm.prov_name, v.fecha ORDER BY v.fecha`,
      [firstDay, lastDayStr]
    );
    for (const row of fallback.rows || []) {
      const fecha = row.fecha && (typeof row.fecha === "string" ? row.fecha : row.fecha.toISOString?.().slice(0, 10));
      if (!fecha) continue;
      if (!byDateMap.has(fecha)) byDateMap.set(fecha, { fecha, byPlant: {}, tot: 0 });
      const rec = byDateMap.get(fecha);
      const v = Number(row.venta_ton) || 0;
      rec.byPlant[row.plant_code] = v;
      rec.tot += v;
    }
  }
  const byDate = [];
  for (let d = 1; d <= lastDay; d++) {
    const fecha = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const rec = byDateMap.get(fecha) || { fecha, byPlant: {}, tot: 0 };
    byDate.push({ day: d, fecha, byPlant: rec.byPlant, tot: rec.tot });
  }

  const forecastR = await client.query(
    `SELECT ap.plant_code, COALESCE(SUM(fm.kg_forecast), 0) AS kg_forecast
     FROM arr.forecast_mensual fm
     JOIN public.plantas p ON UPPER(TRIM(fm.plant_code)) = UPPER(TRIM(p.nombre))
       OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(fm.plant_code)) = UPPER(TRIM(p.clave)))
     JOIN arr.provincia_plants ap ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
       OR (ap.plant_code = p.clave AND TRIM(COALESCE(p.clave,'')) <> '')
     WHERE fm.year = $1 AND fm.month = $2
     GROUP BY ap.plant_code`,
    [year, month]
  );
  const forecastByPlant = new Map((forecastR.rows || []).map((row) => [row.plant_code, Number(row.kg_forecast || 0) / 1000]));

  // Corte: después de la fecha seleccionada no debe aparecer venta (cero).
  // cutoffDay funciona como "primer día NO real" (para isReal = day < cutoffDay).
  let cutoffDay = lastDay + 1;
  const corte = String(fechaCorteYmd || "").trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(corte)) {
    const [cy, cm, cd] = corte.split("-").map((x) => parseInt(x, 10));
    if (cy === year && cm === month && Number.isFinite(cd) && cd >= 1 && cd <= lastDay) cutoffDay = cd + 1;
  }
  for (const d of byDate) {
    if (d.day >= cutoffDay) {
      for (const p of plants) d.byPlant[p] = 0;
      d.tot = 0;
    }
  }
  return { plants, byDate, forecastByPlant, cutoffDay, fechaCorte: corte || null };
}

const SQL_COMDESC_EVIDENCE = `WITH prov_map AS (
         SELECT DISTINCT p.nombre AS prov_name, UPPER(TRIM(p.nombre)) AS key_nombre, UPPER(TRIM(COALESCE(p.clave, ''))) AS key_clave
         FROM public.plantas p
         JOIN arr.provincia_plants ap ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
           OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.clave)))
         WHERE UPPER(TRIM(COALESCE(p.nombre, ''))) != 'CORPORATIVO'
       ),
       k AS (
         SELECT pm.prov_name AS plant_code, v.fecha, SUM(v.kg) AS total_kg
         FROM arr.ventas_diarias_cliente v
         JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
           OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
         WHERE v.fecha >= $1::date AND v.fecha <= $2::date
         GROUP BY pm.prov_name, v.fecha
       ),
       d AS (
         SELECT pm.prov_name AS plant_code, d.fecha, COUNT(*)::int AS row_count, SUM(d.monto) AS total_monto
         FROM arr.descuentos_diarios_cliente d
         JOIN prov_map pm ON UPPER(TRIM(d.plant_code)) = pm.key_nombre
           OR (pm.key_clave <> '' AND UPPER(TRIM(d.plant_code)) = pm.key_clave)
         WHERE d.fecha >= $1::date AND d.fecha <= $2::date
         GROUP BY pm.prov_name, d.fecha
       )
       SELECT k.plant_code, k.fecha::text AS fecha, k.total_kg, d.total_monto, d.row_count,
              CASE
                WHEN COALESCE(d.row_count, 0) = 0 THEN 0
                ELSE ROUND((d.total_monto / NULLIF(k.total_kg, 0))::numeric, 2)
              END AS descuento_por_kg
         FROM k
         LEFT JOIN d ON k.plant_code = d.plant_code AND k.fecha = d.fecha
        WHERE k.total_kg > 0`;

function discountFechaKey(value) {
  return arrFechaKey(value);
}

function finiteDiscountRate(value) {
  if (value == null || value === "") return null;
  const rate = Number(value);
  return Number.isFinite(rate) ? rate : null;
}

function mergeDiscountRates(primaryRows, evidenceRows) {
  const rows = [];
  const occupied = [];
  const push = (row) => {
    const plant = String(row && row.plant_code || "").trim();
    const fecha = discountFechaKey(row && row.fecha);
    const rate = finiteDiscountRate(row && row.descuento_por_kg);
    if (!plant || !fecha || rate == null) return;
    const taken = occupied.some((item) => item.fecha === fecha && plantsEquivalent(item.plant, plant));
    if (taken) return;
    rows.push({ plant_code: plant, fecha, descuento_por_kg: rate });
    occupied.push({ plant, fecha });
  };
  for (const row of primaryRows || []) push(row);
  for (const row of evidenceRows || []) push(row);
  return rows;
}

async function loadComDescEvidence(client, start, end) {
  try {
    const result = await client.query(SQL_COMDESC_EVIDENCE, [start, end]);
    return (result && result.rows) || [];
  } catch (_error) {
    return [];
  }
}

/**
 * Grid descuento por kilo: plantas en columnas, días en filas.
 * La fila provincial explícita gana, incluso si es cero.
 * Cada planta/fecha con venta y sin fila provincial se llena con la evidencia agrupada del mes.
 * Venta positiva y cero filas de descuento quedan en cero. Sin venta no se fabrica tasa.
 */
async function getDescuentoPorKiloGrid(client, year, month, fechaCorteYmd = "") {
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const plants = await getProvinciaPlantsOrdered(client);
  if (plants.length === 0) return { plants: [], byDate: [], cutoffDay: lastDay + 1 };

  const r = await client.query(
    `SELECT plant_code, fecha, descuento_por_kg
     FROM arr.descuento_por_kilo_diario_provincia
     WHERE fecha >= $1::date AND fecha <= $2::date
     ORDER BY fecha`,
    [firstDay, lastDayStr]
  );
  const evidenceRows = await loadComDescEvidence(client, firstDay, lastDayStr);
  const byDateMap = new Map();
  const closed = /^\d{4}-\d{2}-\d{2}$/.test(fechaCorteYmd) && fechaCorteYmd > lastDayStr;
  const evidence = closed ? evidenceRows.filter(row => row.row_count > 0 && row.total_monto != null && Number(row.total_kg) > 0)
    .map(row => ({ ...row, descuento_por_kg: Number(row.total_monto) / Number(row.total_kg) })) : evidenceRows;
  const rates = closed ? mergeDiscountRates(evidence, r.rows || []) : mergeDiscountRates(r.rows || [], evidence);
  for (const row of rates) {
    if (!byDateMap.has(row.fecha)) byDateMap.set(row.fecha, { fecha: row.fecha, byPlant: {} });
    byDateMap.get(row.fecha).byPlant[row.plant_code] = row.descuento_por_kg;
  }
  const byDate = [];
  for (let d = 1; d <= lastDay; d++) {
    const fecha = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const rec = byDateMap.get(fecha) || { fecha, byPlant: {} };
    byDate.push({ day: d, fecha, byPlant: { ...rec.byPlant } });
  }

  const forecastR = await client.query(
    `SELECT ap.plant_code, COALESCE(SUM(fm.desc_forecast), 0) AS desc_forecast, COALESCE(SUM(fm.kg_forecast), 0) AS kg_forecast
     FROM arr.forecast_mensual fm
     JOIN public.plantas p ON UPPER(TRIM(fm.plant_code)) = UPPER(TRIM(p.nombre))
       OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(fm.plant_code)) = UPPER(TRIM(p.clave)))
     JOIN arr.provincia_plants ap ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre)) OR (ap.plant_code = p.clave AND TRIM(COALESCE(p.clave,'')) <> '')
     WHERE fm.year = $1 AND fm.month = $2
     GROUP BY ap.plant_code`,
    [year, month]
  );
  const descKgByPlant = new Map();
  for (const row of forecastR.rows || []) {
    const kg = Number(row.kg_forecast || 0);
    const desc = Number(row.desc_forecast || 0);
    descKgByPlant.set(row.plant_code, kg > 0 ? desc / kg : 0);
  }
  // Corte: después de la fecha seleccionada no debe aparecer descuento (cero).
  let cutoffDay = lastDay + 1;
  const corte = String(fechaCorteYmd || "").trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(corte)) {
    const [cy, cm, cd] = corte.split("-").map((x) => parseInt(x, 10));
    if (cy === year && cm === month && Number.isFinite(cd) && cd >= 1 && cd <= lastDay) cutoffDay = cd + 1;
  }
  for (const d of byDate) {
    if (d.day >= cutoffDay) {
      for (const p of plants) d.byPlant[p] = 0;
    }
  }
  return { plants, byDate, cutoffDay, fechaCorte: corte || null };
}

async function getVentaDiariaProvincia(client, year, month, plantCodes, provinciaEmpresas, lastDayStr, todayStr) {
  if (plantCodes.length === 0) return { byDate: [], forecastKg: 0 };
  const placeholders = plantCodes.map((_, i) => `$${i + 1}`).join(",");
  const r = await client.query(
    `SELECT fecha, SUM(kg) AS kg FROM arr.ventas_diarias_cliente
     WHERE plant_code IN (${placeholders}) AND fecha >= $${plantCodes.length + 1}::date AND fecha <= $${plantCodes.length + 2}::date
     GROUP BY fecha ORDER BY fecha`,
    [...plantCodes, `${year}-${String(month).padStart(2, "0")}-01`, lastDayStr]
  );
  const byDate = (r.rows || []).map((row) => ({ fecha: row.fecha, kg: Number(row.kg || 0), isProjected: row.fecha > todayStr }));
  const forecastR = await client.query(
    `SELECT COALESCE(SUM(kg_forecast), 0) AS total FROM arr.forecast_mensual WHERE plant_code IN (${placeholders}) AND year = $${plantCodes.length + 1} AND month = $${plantCodes.length + 2}`,
    [...plantCodes, year, month]
  );
  const forecastKg = Number(forecastR.rows && forecastR.rows[0] ? forecastR.rows[0].total : 0);

  const descR = await client.query(
    `SELECT d.fecha, SUM(d.monto) AS monto FROM arr.descuentos_diarios_cliente d
     WHERE d.plant_code IN (${placeholders}) AND d.fecha >= $${plantCodes.length + 1}::date AND d.fecha <= $${plantCodes.length + 2}::date
     GROUP BY d.fecha ORDER BY d.fecha`,
    [...plantCodes, `${year}-${String(month).padStart(2, "0")}-01`, lastDayStr]
  );
  const descByDate = new Map((descR.rows || []).map((row) => [row.fecha, Number(row.monto || 0)]));
  for (const d of byDate) {
    d.desc = descByDate.get(d.fecha) || 0;
  }
  return { byDate, forecastKg, provinciaEmpresas };
}

async function getCompromisoTotalProvincia(client, year, month, provinciaEmpresas) {
  if (provinciaEmpresas.length === 0) return 0;
  const v1 = await client.query(
    `SELECT c.empresa, c.venta_ton FROM igf.compromiso_lines c
     JOIN igf.versions v ON v.id = c.version_id
     WHERE v.plant_code = 'GLOBAL' AND v.year = $1 AND v.month = $2 AND v.version_number = 1`,
    [year, month]
  );
  let total = 0;
  for (const row of v1.rows || []) {
    const emp = (row.empresa || "").trim();
    if (provinciaEmpresas.some((p) => emp.toUpperCase().includes(p.toUpperCase())))
      total += (row.venta_ton || 0) * 1000;
  }
  return total;
}

const PROVINCIA_SEP_COL = 9;
const PROVINCIA_CAT_START_COL = 10;
const FMT_DESC_KG_3 = "#,##0.000";
const SQL_PROV_MAP = `
  SELECT DISTINCT p.nombre AS prov_name,
         UPPER(TRIM(p.nombre)) AS key_nombre,
         UPPER(TRIM(COALESCE(p.clave, ''))) AS key_clave
    FROM public.plantas p
    JOIN arr.provincia_plants ap
      ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
      OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.clave)))
   WHERE UPPER(TRIM(COALESCE(p.nombre, ''))) != 'CORPORATIVO'
     AND UPPER(TRIM(COALESCE(p.clave, ''))) != 'CORPORATIVO'
`;

function arrFechaKey(value) {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date && typeof value.toISOString === "function") return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/** CASA / COMISIONISTA: case, acento y espacios. Sin alias fuzzy. Canal desconocido → null. */
function canonicalArrCanal(raw) {
  const s = String(raw == null ? "" : raw)
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .toUpperCase();
  if (s === "CASA") return "CASA";
  if (s === "COMISIONISTA") return "COMISIONISTA";
  return null;
}

function resolveProvinciaCutoffDay(year, month, fechaCorteYmd, lastDay) {
  let cutoffDay = lastDay + 1;
  const corte = String(fechaCorteYmd || "").trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(corte)) {
    const [cy, cm, cd] = corte.split("-").map((x) => parseInt(x, 10));
    if (cy === year && cm === month && Number.isFinite(cd) && cd >= 1 && cd <= lastDay) cutoffDay = cd + 1;
  }
  return cutoffDay;
}

function emptyCanalKg() {
  return { CASA: 0, COMISIONISTA: 0 };
}

function emptyCanalMonto() {
  return {
    CASA: { kg: 0, monto: 0, montoCaptured: false },
    COMISIONISTA: { kg: 0, monto: 0, montoCaptured: false },
  };
}

/**
 * Kg observados por planta/fecha/canal. Los kg con canal null u otro no entran a CASA.
 * @returns {{ byFecha: Map<string, Record<string, {CASA:number, COMISIONISTA:number}>>, unclassifiedKg: number }}
 */
function aggregateVentaDiariaPorCanal(rows, plants) {
  const byFecha = new Map();
  let unclassifiedKg = 0;
  for (const row of rows || []) {
    const fecha = arrFechaKey(row.fecha);
    const plant = resolveCanonicalPlantCode(row.plant_code, plants);
    if (!fecha || !plant) continue;
    const canal = canonicalArrCanal(row.canal);
    const kg = Number(row.kg) || 0;
    if (!canal) {
      unclassifiedKg += kg;
      continue;
    }
    if (!byFecha.has(fecha)) byFecha.set(fecha, {});
    const rec = byFecha.get(fecha);
    if (!rec[plant]) rec[plant] = { CASA: null, COMISIONISTA: null };
    const prev = rec[plant][canal];
    rec[plant][canal] = (prev == null ? 0 : prev) + kg;
  }
  return { byFecha, unclassifiedKg };
}

/**
 * Numerador y denominador de la MISMA categoría.
 * kg: arr.ventas_diarias_cliente.canal. monto: arr.cliente_categoria_mes.canal (sin default Casa).
 */
function capturedMonto(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function aggregateDescuentoDiarioPorCanal(kgRows, montoRows, plants) {
  const byFecha = new Map();
  const unclassifiedByFecha = new Map();
  let unclassifiedKg = 0;
  let unclassifiedMonto = 0;
  function slot(fecha, plant) {
    if (!byFecha.has(fecha)) byFecha.set(fecha, {});
    const rec = byFecha.get(fecha);
    if (!rec[plant]) rec[plant] = emptyCanalMonto();
    return rec[plant];
  }
  for (const row of kgRows || []) {
    const fecha = arrFechaKey(row.fecha);
    const plant = resolveCanonicalPlantCode(row.plant_code, plants);
    if (!fecha || !plant) continue;
    const canal = canonicalArrCanal(row.canal);
    const kg = Number(row.kg) || 0;
    if (!canal) {
      unclassifiedKg += kg;
      continue;
    }
    slot(fecha, plant)[canal].kg += kg;
  }
  for (const row of montoRows || []) {
    const fecha = arrFechaKey(row.fecha);
    const plant = resolveCanonicalPlantCode(row.plant_code, plants);
    if (!fecha || !plant) continue;
    const canal = canonicalArrCanal(row.canal);
    const monto = Number(row.monto) || 0;
    const seen = capturedMonto(row.monto);
    if (!canal) {
      unclassifiedMonto += monto;
      if (seen != null) unclassifiedByFecha.set(fecha, (unclassifiedByFecha.get(fecha) || 0) + seen);
      continue;
    }
    const target = slot(fecha, plant)[canal];
    target.monto += monto;
    if (seen != null) target.montoCaptured = true;
  }
  return { byFecha, unclassifiedKg, unclassifiedMonto, unclassifiedByFecha };
}

/** null = sin evidencia (kg <= 0). 0 = descuento real cero con kg > 0. Presentación en magnitud positiva. */
function descuentoCategoriaRate(kg, monto) {
  const k = Number(kg);
  if (!Number.isFinite(k) || k <= 0) return null;
  const m = Number(monto);
  const mag = Number.isFinite(m) ? Math.abs(m) : 0;
  return mag / k;
}

/** ACUM = ABS(SUM(monto)) / SUM(kg) del mismo canal. No es promedio de tasas diarias. */
function acumDescuentoPonderado(pairs) {
  let kg = 0;
  let monto = 0;
  for (const p of pairs || []) {
    kg += Number(p && p.kg) || 0;
    monto += Number(p && p.monto) || 0;
  }
  return descuentoCategoriaRate(kg, monto);
}

function findWorksheetLabelRow(ws, label) {
  const max = Math.max(ws.rowCount || 0, 40);
  for (let r = 1; r <= max + 8; r++) {
    const v = ws.getCell(r, 1).value;
    if (String(v == null ? "" : v).trim() === label) return r;
  }
  return null;
}

function writeProvinciaCanalColumns(ws, opts) {
  const plants = (opts && opts.plants) || [];
  const byDate = (opts && opts.byDate) || [];
  const cutoffDay = opts && opts.cutoffDay != null ? opts.cutoffDay : 999;
  const mode = opts && opts.mode === "descuento" ? "descuento" : "venta";
  const projection = opts && !opts.closedExport ? opts.pronosticoProjection : null;
  const corteYmd = projection && projection.corteYmdStr ? String(projection.corteYmdStr) : "";
  const year = Number(opts && opts.year);
  const month = Number(opts && opts.month);
  if (!plants.length || !byDate.length) return;
  const isClosedDay = (d) => (corteYmd ? d.fecha < corteYmd : d.day < cutoffDay);

  const startCol = PROVINCIA_CAT_START_COL;
  const endCol = startCol + plants.length * 2 - 1;
  ws.getColumn(PROVINCIA_SEP_COL).width = 4;
  ws.getCell(1, PROVINCIA_SEP_COL).value = null;

  plants.forEach((p, i) => {
    const cCasa = startCol + i * 2;
    const cCom = cCasa + 1;
    ws.getCell(1, cCasa).value = `${p}\nCASA`;
    ws.getCell(1, cCom).value = `${p}\nCOMISIONISTA`;
    ws.getColumn(cCasa).width = 14;
    ws.getColumn(cCom).width = 16;
  });
  excelTheme.applyHeaderRow(ws, 1, startCol - 1, endCol - 1);
  const row1 = ws.getRow(1);
  if (!row1.height || row1.height < 30) row1.height = 32;

  const realDays = byDate.filter(isClosedDay);
  byDate.forEach((d, i) => {
    const excelRow = i + 2;
    const isReal = isClosedDay(d);
    const fill = isReal ? excelTheme.FILL_BAND_REAL : excelTheme.FILL_BAND_PROY;
    const dt = new Date(year, month - 1, d.day);
    plants.forEach((p, pi) => {
      const pair = (d.byPlant && d.byPlant[p]) || null;
      const cCasa = startCol + pi * 2;
      const pack = projection && (mode === "venta" || !isReal) ? projectionForPlant(projection, p) : null;
      const forecast = pack
        ? {
          casa: weekdayPromAt(mode === "venta" ? pack.promVentaCasa : pack.promDescCasa, dt),
          com: weekdayPromAt(mode === "venta" ? pack.promVentaComisionista : pack.promDescComisionista, dt),
        }
        : null;
      writeCanalPairCells(ws, excelRow, cCasa, pair, isReal, mode, fill, forecast, {
        fecha: d.fecha,
        closedExport: Boolean(opts && opts.closedExport),
        corteYmd,
        day: d.day,
        cutoffDay,
      });
    });
  });

  const acumRow = findWorksheetLabelRow(ws, "ACUM");
  if (acumRow) {
    plants.forEach((p, pi) => {
      const cCasa = startCol + pi * 2;
      const cCom = cCasa + 1;
      if (mode === "venta") {
        const sumCanal = (canal) => realDays.reduce((s, d) => s + (Number(d.byPlant && d.byPlant[p] && d.byPlant[p][canal]) || 0), 0);
        setCanalNumber(ws, acumRow, cCasa, sumCanal("CASA"), FMT_VENTA_TON_3);
        setCanalNumber(ws, acumRow, cCom, sumCanal("COMISIONISTA"), FMT_VENTA_TON_3);
      } else {
        const pairs = (canal) => realDays.map((d) => (d.byPlant && d.byPlant[p] && d.byPlant[p][canal]) || { kg: 0, monto: 0 })
          .filter(pair => !(opts && opts.closedExport) || pair.montoCaptured);
        setCanalNumber(ws, acumRow, cCasa, acumDescuentoPonderado(pairs("CASA")), FMT_DESC_KG_3);
        setCanalNumber(ws, acumRow, cCom, acumDescuentoPonderado(pairs("COMISIONISTA")), FMT_DESC_KG_3);
      }
    });
  }

  if (mode === "venta") {
    const promRow = findWorksheetLabelRow(ws, "PROM");
    if (promRow && acumRow) {
      plants.forEach((p, pi) => {
        const cCasa = startCol + pi * 2;
        const cCom = cCasa + 1;
        const casa = ws.getCell(acumRow, cCasa).value;
        const com = ws.getCell(acumRow, cCom).value;
        setCanalNumber(ws, promRow, cCasa, realDays.length && typeof casa === "number" ? casa / realDays.length : null, FMT_VENTA_TON_3);
        setCanalNumber(ws, promRow, cCom, realDays.length && typeof com === "number" ? com / realDays.length : null, FMT_VENTA_TON_3);
      });
    }
  }

  const lastLabel = mode === "venta" ? findWorksheetLabelRow(ws, "Dif Comp") : acumRow;
  const lastR0 = (lastLabel || byDate.length + 1) - 1;
  excelTheme.applyBordersRange(ws, 0, startCol - 1, lastR0, endCol - 1);
}

function capturedCanalKg(pair, key) {
  if (!pair || pair[key] == null || pair[key] === "") return null;
  const n = Number(pair[key]);
  return Number.isFinite(n) ? n : null;
}

function projectMissingVenta(captured, fecha, corteYmd) {
  if (corteYmd && String(fecha) >= String(corteYmd)) return true;
  if (!corteYmd) return false;
  return captured == null;
}

function canalIsAfterCutoff(fecha, corteYmd, day, cutoffDay) {
  if (corteYmd) return String(fecha) >= String(corteYmd);
  const cutoff = Number(cutoffDay);
  return Number.isFinite(cutoff) && Number(day) >= cutoff;
}

function projectedCanalValue(projected, captured, forecastValue, afterCutoff, fecha, corteYmd) {
  if (!projected) return captured;
  if (forecastValue != null && Number.isFinite(Number(forecastValue))) return Number(forecastValue);
  if (corteYmd && String(fecha) === String(corteYmd)) return null;
  return afterCutoff ? 0 : null;
}

function finiteCanalTon(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function resolveCanalTon(capturedTon, fecha, corteYmd, day, cutoffDay, forecastValue) {
  const captured = finiteCanalTon(capturedTon);
  const forecast = finiteCanalTon(forecastValue);
  const corte = String(corteYmd || "").slice(0, 10);
  const ymd = String(fecha || "").slice(0, 10);
  if (corte && ymd === corte) {
    if (captured != null) return captured;
    if (forecast != null) return forecast;
    return null;
  }
  const after = canalIsAfterCutoff(fecha, corteYmd, day, cutoffDay);
  const projected = after || captured == null;
  return projectedCanalValue(projected, captured, forecast, after, fecha, corteYmd);
}

function resolveComisionCd(primary, fecha, corteYmd, forecastValue) {
  const projected = Boolean(corteYmd) && String(fecha) >= String(corteYmd);
  if (projected) {
    return forecastValue == null || !Number.isFinite(Number(forecastValue)) ? null : Number(forecastValue);
  }
  if (primary == null || primary === "" || !Number.isFinite(Number(primary))) return null;
  return Number(primary);
}

function writeCanalPairCells(ws, excelRow, cCasa, pair, isReal, mode, fill, forecast, dayCtx) {
  const cCom = cCasa + 1;
  let casa;
  let com;
  let fmt;
  let casaFill = fill;
  let comFill = fill;
  if (mode === "venta") {
    const fecha = dayCtx && dayCtx.fecha;
    const corteYmd = dayCtx && dayCtx.corteYmd;
    const casaCap = capturedCanalKg(pair, "CASA");
    const comCap = capturedCanalKg(pair, "COMISIONISTA");
    if (dayCtx && dayCtx.closedExport) {
      setCanalNumber(ws, excelRow, cCasa, casaCap, FMT_VENTA_TON_3, fill);
      setCanalNumber(ws, excelRow, cCom, comCap, FMT_VENTA_TON_3, fill);
      return;
    }
    const after = canalIsAfterCutoff(fecha, corteYmd, dayCtx && dayCtx.day, dayCtx && dayCtx.cutoffDay);
    casa = resolveCanalTon(casaCap, fecha, corteYmd, dayCtx && dayCtx.day, dayCtx && dayCtx.cutoffDay, forecast && forecast.casa);
    com = resolveCanalTon(comCap, fecha, corteYmd, dayCtx && dayCtx.day, dayCtx && dayCtx.cutoffDay, forecast && forecast.com);
    const casaProjected = after || casaCap == null;
    const comProjected = after || comCap == null;
    casaFill = casaProjected ? excelTheme.FILL_BAND_PROY : excelTheme.FILL_BAND_REAL;
    comFill = comProjected ? excelTheme.FILL_BAND_PROY : excelTheme.FILL_BAND_REAL;
    fmt = FMT_VENTA_TON_3;
    setCanalNumber(ws, excelRow, cCasa, casa, fmt, casaFill);
    setCanalNumber(ws, excelRow, cCom, com, fmt, comFill);
    return;
  }
  if (!isReal) {
    if (forecast) {
      casa = forecast.casa == null ? null : forecast.casa;
      com = forecast.com == null ? null : forecast.com;
    } else {
      casa = 0;
      com = 0;
    }
    fmt = FMT_DESC_KG_3;
  } else {
    const casaPart = pair && pair.CASA ? pair.CASA : { kg: 0, monto: 0 };
    const comPart = pair && pair.COMISIONISTA ? pair.COMISIONISTA : { kg: 0, monto: 0 };
    const closed = Boolean(dayCtx && dayCtx.closedExport);
    casa = closed && !casaPart.montoCaptured ? null : descuentoCategoriaRate(casaPart.kg, casaPart.monto);
    com = closed && !comPart.montoCaptured ? null : descuentoCategoriaRate(comPart.kg, comPart.monto);
    fmt = FMT_DESC_KG_3;
  }
  setCanalNumber(ws, excelRow, cCasa, casa, fmt, fill);
  setCanalNumber(ws, excelRow, cCom, com, fmt, fill);
}

function setCanalNumber(ws, excelRow, col, value, fmt, fill) {
  const cell = ws.getCell(excelRow, col);
  if (value == null || value === "") cell.value = null;
  else cell.value = value;
  if (typeof cell.value === "number" && fmt) cell.numFmt = fmt;
  if (fill) cell.fill = fill;
}

async function getVentaDiariaPorCanalGrid(client, year, month, fechaCorteYmd, plants, cutoffDay) {
  const lastDay = new Date(year, month, 0).getDate();
  const list = Array.isArray(plants) ? plants : [];
  const cutoff = Number.isFinite(cutoffDay) ? cutoffDay : resolveProvinciaCutoffDay(year, month, fechaCorteYmd, lastDay);
  if (!list.length) return { plants: [], byDate: [], cutoffDay: cutoff, unclassifiedKg: 0 };
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const r = await client.query(
    `WITH prov_map AS (${SQL_PROV_MAP})
     SELECT pm.prov_name AS plant_code, v.fecha, v.canal AS canal, SUM(v.kg) AS kg
       FROM arr.ventas_diarias_cliente v
       JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
          OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
      WHERE v.fecha >= $1::date AND v.fecha <= $2::date
      GROUP BY pm.prov_name, v.fecha, v.canal`,
    [firstDay, lastDayStr]
  );
  const { byFecha, unclassifiedKg } = aggregateVentaDiariaPorCanal(r.rows || [], list);
  const byDate = [];
  for (let d = 1; d <= lastDay; d++) {
    const fecha = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const rec = byFecha.get(fecha) || {};
    const byPlant = {};
    for (const p of list) {
      const raw = rec[p];
      if (!raw) {
        byPlant[p] = { CASA: null, COMISIONISTA: null };
      } else {
        byPlant[p] = {
          CASA: raw.CASA == null ? null : Number(raw.CASA) / 1000,
          COMISIONISTA: raw.COMISIONISTA == null ? null : Number(raw.COMISIONISTA) / 1000,
        };
      }
    }
    byDate.push({ day: d, fecha, byPlant });
  }
  return { plants: list, byDate, cutoffDay: cutoff, unclassifiedKg };
}

async function getVentaDiariaClasificadaRows(client, year, month, plantCode) {
  const selected = String(plantCode || "").trim();
  if (!selected) return [];
  const lastDay = new Date(year, month, 0).getDate();
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const result = await client.query(
    `WITH prov_map AS (${SQL_PROV_MAP})
     SELECT pm.prov_name AS plant_code, v.fecha, v.canal AS canal,
            COALESCE(v.subcanal, '') AS subcanal, SUM(v.kg) AS kg
       FROM arr.ventas_diarias_cliente v
       JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
          OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
      WHERE v.fecha >= $1::date AND v.fecha <= $2::date
      GROUP BY pm.prov_name, v.fecha, v.canal, COALESCE(v.subcanal, '')`,
    [firstDay, lastDayStr]
  );
  const rows = [];
  for (const row of result.rows || []) {
    if (!plantsEquivalent(row.plant_code, selected)) continue;
    const kg = Number(row.kg);
    if (!Number.isFinite(kg)) continue;
    rows.push({
      fecha: arrFechaKey(row.fecha),
      canal: row.canal,
      subcanal: row.subcanal,
      kg,
    });
  }
  return rows;
}

async function getDescuentoDiarioPorCanalGrid(client, year, month, fechaCorteYmd, plants, cutoffDay) {
  const lastDay = new Date(year, month, 0).getDate();
  const list = Array.isArray(plants) ? plants : [];
  const cutoff = Number.isFinite(cutoffDay) ? cutoffDay : resolveProvinciaCutoffDay(year, month, fechaCorteYmd, lastDay);
  if (!list.length) return { plants: [], byDate: [], cutoffDay: cutoff, unclassifiedKg: 0, unclassifiedMonto: 0 };
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const kgR = await client.query(
    `WITH prov_map AS (${SQL_PROV_MAP})
     SELECT pm.prov_name AS plant_code, v.fecha, v.canal AS canal, SUM(v.kg) AS kg
       FROM arr.ventas_diarias_cliente v
       JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
          OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
      WHERE v.fecha >= $1::date AND v.fecha <= $2::date
      GROUP BY pm.prov_name, v.fecha, v.canal`,
    [firstDay, lastDayStr]
  );
  const montoR = await client.query(
    `WITH prov_map AS (${SQL_PROV_MAP})
     SELECT pm.prov_name AS plant_code, d.fecha, c.canal AS canal, SUM(d.monto) AS monto
       FROM arr.descuentos_diarios_cliente d
       JOIN prov_map pm ON UPPER(TRIM(d.plant_code)) = pm.key_nombre
          OR (pm.key_clave <> '' AND UPPER(TRIM(d.plant_code)) = pm.key_clave)
       LEFT JOIN arr.cliente_categoria_mes c
         ON c.cliente_norm = d.cliente_norm
        AND c.year = $3
        AND c.month = $4
        AND (
              UPPER(TRIM(c.plant_code)) = UPPER(TRIM(d.plant_code))
           OR UPPER(TRIM(c.plant_code)) = UPPER(TRIM(pm.prov_name))
           OR (pm.key_clave <> '' AND UPPER(TRIM(c.plant_code)) = pm.key_clave)
            )
      WHERE d.fecha >= $1::date AND d.fecha <= $2::date
      GROUP BY pm.prov_name, d.fecha, c.canal`,
    [firstDay, lastDayStr, year, month]
  );
  const { byFecha, unclassifiedKg, unclassifiedMonto } = aggregateDescuentoDiarioPorCanal(kgR.rows || [], montoR.rows || [], list);
  const byDate = [];
  for (let d = 1; d <= lastDay; d++) {
    const fecha = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const rec = byFecha.get(fecha) || {};
    const byPlant = {};
    for (const p of list) byPlant[p] = rec[p] || emptyCanalMonto();
    byDate.push({ day: d, fecha, byPlant });
  }
  return { plants: list, byDate, cutoffDay: cutoff, unclassifiedKg, unclassifiedMonto };
}

async function getDescuentoImporteClasificado(client, year, month, plantCode) {
  const selected = String(plantCode || "").trim();
  if (!selected) return { byFecha: new Map(), unclassified: [], unclassifiedTotal: 0 };
  const lastDay = new Date(year, month, 0).getDate();
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const montoR = await client.query(
    `WITH prov_map AS (${SQL_PROV_MAP})
     SELECT pm.prov_name AS plant_code, d.fecha, c.canal AS canal, SUM(d.monto) AS monto
       FROM arr.descuentos_diarios_cliente d
       JOIN prov_map pm ON UPPER(TRIM(d.plant_code)) = pm.key_nombre
          OR (pm.key_clave <> '' AND UPPER(TRIM(d.plant_code)) = pm.key_clave)
       LEFT JOIN arr.cliente_categoria_mes c
         ON c.cliente_norm = d.cliente_norm
        AND c.year = $3
        AND c.month = $4
        AND (
              UPPER(TRIM(c.plant_code)) = UPPER(TRIM(d.plant_code))
           OR UPPER(TRIM(c.plant_code)) = UPPER(TRIM(pm.prov_name))
           OR (pm.key_clave <> '' AND UPPER(TRIM(c.plant_code)) = pm.key_clave)
            )
      WHERE d.fecha >= $1::date AND d.fecha <= $2::date
      GROUP BY pm.prov_name, d.fecha, c.canal`,
    [firstDay, lastDayStr, year, month]
  );
  const { byFecha, unclassifiedMonto, unclassifiedByFecha } = aggregateDescuentoDiarioPorCanal(
    [],
    montoR.rows || [],
    [selected]
  );
  const out = new Map();
  const slot = byFecha;
  for (const [fecha, rec] of slot) {
    const plant = rec[selected];
    if (!plant) continue;
    out.set(fecha, {
      casa: plant.CASA.montoCaptured ? plant.CASA.monto : null,
      comisionista: plant.COMISIONISTA.montoCaptured ? plant.COMISIONISTA.monto : null,
    });
  }
  const unclassified = [];
  for (const [fecha, monto] of unclassifiedByFecha) unclassified.push({ fecha, monto });
  return { byFecha: out, unclassified, unclassifiedTotal: unclassifiedMonto };
}

function precioYmd(value) {
  if (value == null || value === "") return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    return value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "";
}

const PRECIO_PLANT_PAIRS = [
  ["Queretaro", "Querétaro"],
  ["Tehuacan", "Tehuacán"],
];

function precioPlantAlias(exact) {
  for (const [a, b] of PRECIO_PLANT_PAIRS) {
    if (exact === a) return b;
    if (exact === b) return a;
  }
  return null;
}

function precioLookupCodes(exact) {
  const codes = [];
  const add = (value) => {
    const text = String(value || "").trim();
    if (text && !codes.includes(text)) codes.push(text);
  };
  add(exact);
  add(precioPlantAlias(exact));
  const canon = canonicalForecastPlantKey(exact);
  if (canon) {
    add(canon);
    add(precioPlantAlias(canon));
  }
  return codes;
}

function mergePrecioCodeRows(rows, exact, codes) {
  const byFecha = new Map();
  for (const row of rows || []) {
    const fecha = precioYmd(row.fecha);
    if (!fecha) continue;
    const code = String(row.plant_code || "").trim();
    if (!codes.includes(code)) continue;
    const slot = byFecha.get(fecha) || {};
    slot[code] = precioNumero(row.precio);
    byFecha.set(fecha, slot);
  }
  const out = [];
  for (const [fecha, slot] of byFecha) {
    const exactValue = Object.prototype.hasOwnProperty.call(slot, exact) ? slot[exact] : undefined;
    let precio = null;
    if (exactValue !== undefined && precioValido(exactValue)) precio = exactValue;
    else {
      for (const code of codes) {
        if (code === exact || !Object.prototype.hasOwnProperty.call(slot, code)) continue;
        if (precioValido(slot[code])) {
          precio = slot[code];
          break;
        }
      }
    }
    if (precio == null) {
      if (exactValue !== undefined) precio = exactValue;
      else {
        for (const code of codes) {
          if (Object.prototype.hasOwnProperty.call(slot, code)) {
            precio = slot[code];
            break;
          }
        }
      }
    }
    out.push({ fecha, precio });
  }
  return out;
}

function precioNumero(raw) {
  if (raw == null || raw === "") return null;
  const precio = Number(raw);
  return Number.isFinite(precio) ? precio : null;
}

function precioValido(precio) {
  return precio != null && precio > 0;
}

function mapPrecioRows(rows) {
  return (rows || []).map((row) => ({
    fecha: precioYmd(row.fecha),
    precio: precioNumero(row.precio),
  }));
}

function mergePrecioAliasRows(rows, exact, alias) {
  const byFecha = new Map();
  for (const row of rows || []) {
    const fecha = precioYmd(row.fecha);
    if (!fecha) continue;
    const code = String(row.plant_code || "").trim();
    if (code !== exact && code !== alias) continue;
    const slot = byFecha.get(fecha) || {};
    slot[code === exact ? "exact" : "alias"] = precioNumero(row.precio);
    byFecha.set(fecha, slot);
  }
  const out = [];
  for (const [fecha, slot] of byFecha) {
    let precio = null;
    if (slot.exact !== undefined && precioValido(slot.exact)) precio = slot.exact;
    else if (slot.alias !== undefined && precioValido(slot.alias)) precio = slot.alias;
    else if (slot.exact !== undefined) precio = slot.exact;
    else precio = slot.alias;
    out.push({ fecha, precio });
  }
  return out;
}

async function loadUltimoPrecioPrevio(client, exact, codes, monthStart) {
  const list = (codes || []).filter(Boolean);
  if (!list.length || !monthStart) return null;
  const result = await client.query(
    `SELECT fecha, precio, plant_code
       FROM arr.precio_diario
      WHERE plant_code = ANY($1::text[])
        AND fecha < $2::date
        AND precio IS NOT NULL
        AND precio > 0
        AND fecha = (
          SELECT MAX(p.fecha)
            FROM arr.precio_diario p
           WHERE p.plant_code = ANY($1::text[])
             AND p.fecha < $2::date
             AND p.precio IS NOT NULL
             AND p.precio > 0
        )`,
    [list, monthStart]
  );
  const rows = (result.rows || []).filter((row) => {
    const fecha = precioYmd(row.fecha);
    return fecha && fecha < monthStart && precioValido(precioNumero(row.precio));
  });
  if (!rows.length) return null;
  const merged = mergePrecioCodeRows(rows, exact, list);
  let best = null;
  for (const row of merged) {
    if (!precioValido(row.precio)) continue;
    if (!best || row.fecha > best.fecha) best = { fecha: row.fecha, precio: Number(row.precio) };
  }
  return best;
}

async function withOpeningPrecio(client, exact, codes, monthStart, monthRows) {
  const prior = await loadUltimoPrecioPrevio(client, exact, codes, monthStart);
  if (!prior) return monthRows;
  return monthRows.concat([prior]);
}

async function loadPrecioDiario(client, plantCode, year, month) {
  const y = Number(year);
  const m = Number(month);
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const exact = String(plantCode || "").trim();
  const codes = precioLookupCodes(exact);
  const alias = precioPlantAlias(exact);
  if (codes.length > 2) {
    const result = await client.query(
      `SELECT fecha, precio, plant_code
         FROM arr.precio_diario
        WHERE plant_code = ANY($1::text[])
          AND fecha >= $2::date
          AND fecha < $3::date
        ORDER BY fecha ASC`,
      [codes, start, next]
    );
    return withOpeningPrecio(client, exact, codes, start, mergePrecioCodeRows(result.rows, exact, codes));
  }
  if (!alias) {
    const result = await client.query(
      `SELECT fecha, precio
       FROM arr.precio_diario
      WHERE plant_code = $1
        AND fecha >= $2::date
        AND fecha < $3::date
      ORDER BY fecha ASC`,
      [exact, start, next]
    );
    return withOpeningPrecio(client, exact, codes, start, mapPrecioRows(result.rows));
  }
  const result = await client.query(
    `SELECT fecha, precio, plant_code
       FROM arr.precio_diario
      WHERE plant_code IN ($1, $4)
        AND fecha >= $2::date
        AND fecha < $3::date
      ORDER BY fecha ASC`,
    [exact, start, next, alias]
  );
  return withOpeningPrecio(client, exact, codes, start, mergePrecioAliasRows(result.rows, exact, alias));
}

function resolvePrecioDailySeries(year, month, rows) {
  const y = Number(year);
  const m = Number(month);
  const lastDay = new Date(y, m, 0).getDate();
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const byFecha = new Map();
  let openingFecha = "";
  let openingPrecio = null;
  for (const row of rows || []) {
    const fecha = precioYmd(row && row.fecha);
    if (!fecha) continue;
    const stored = row.precio == null || !Number.isFinite(Number(row.precio)) ? null : Number(row.precio);
    if (fecha < start) {
      if (stored != null && stored > 0 && fecha >= openingFecha) {
        openingFecha = fecha;
        openingPrecio = stored;
      }
      continue;
    }
    byFecha.set(fecha, stored);
  }
  let lastValidPrecio = openingPrecio;
  const out = [];
  for (let day = 1; day <= lastDay; day += 1) {
    const fecha = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const stored = byFecha.has(fecha) ? byFecha.get(fecha) : null;
    const own = stored != null && Number.isFinite(Number(stored)) && Number(stored) > 0 ? Number(stored) : null;
    if (own != null) lastValidPrecio = own;
    out.push({ fecha, precio: own != null ? own : lastValidPrecio });
  }
  return out;
}

function appendPrecioWorksheet(wb, year, month, rows, sheetName) {
  const y = Number(year);
  const m = Number(month);
  const series = resolvePrecioDailySeries(y, m, rows);
  const ws = wb.addWorksheet(sheetName || "PRECIO");
  const border = { style: "thin", color: { argb: "FF000000" } };
  const box = { top: border, left: border, bottom: border, right: border };
  const headers = ["Fecha", "PRECIO"];
  headers.forEach((label, i) => {
    const cell = ws.getCell(1, i + 1);
    cell.value = label;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
    cell.font = { bold: true, name: "Calibri", size: 11, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = box;
  });
  for (const item of series) {
    const day = Number(item.fecha.slice(8, 10));
    const dateCell = ws.getCell(day + 1, 1);
    dateCell.value = new Date(Date.UTC(y, m - 1, day));
    dateCell.numFmt = "dd-mmm";
    dateCell.alignment = { horizontal: "center" };
    dateCell.border = box;
    const priceCell = ws.getCell(day + 1, 2);
    const precio = item.precio;
    priceCell.value = precio == null ? null : precio;
    if (precio != null) priceCell.numFmt = "0.00000000";
    priceCell.alignment = { horizontal: "right" };
    priceCell.border = box;
  }
  ws.getColumn(1).width = 15;
  ws.getColumn(2).width = 17;
  return ws;
}

function renderProvinciaDiariaSheets(partial) {
  const wb = new ExcelJS.Workbook();
  const year = partial.year;
  const month = partial.month;
  hojaA(wb, partial.ventaTonGrid, year, month, partial.compTotalKg != null ? partial.compTotalKg : 0, "", "", {
    proyTonByPlant: partial.proyTonByPlant || null,
    ventaCanal: partial.ventaCanal || null,
    omitTotProvincia: Boolean(partial && partial.omitTotProvincia),
    pronosticoProjection: partial.pronosticoProjection || null,
  });
  hojaB(wb, partial.descuentoGrid, partial.ventaTonGrid, year, month, "", "", partial.descuentoCanal || null, {
    pronosticoProjection: partial.pronosticoProjection || null,
    priorDescuentoByDate: partial.priorDescuentoByDate || [],
  });
  if (partial && Array.isArray(partial.precioDiario)) {
    appendPrecioWorksheet(wb, year, month, partial.precioDiario);
  }
  if (partial && partial.comprasPayload) {
    const comprasOpts = { plantName: partial.comprasPlantName || "" };
    if (partial.fechaCorte) comprasOpts.corteYmd = String(partial.fechaCorte).trim().slice(0, 10);
    appendComprasWorksheet(wb, partial.comprasPayload, comprasOpts);
  }
  return wb;
}

function actualExportTons(grid, canalGrid) {
  if (canalGrid && canalGrid.unclassifiedKg) return grid;
  const pairs = new Map(((canalGrid && canalGrid.byDate) || []).map((day) => [day.fecha, day.byPlant]));
  return { ...grid, byDate: grid.byDate.map((day) => {
    const byPlant = { ...day.byPlant };
    const channels = pairs.get(day.fecha) || {};
    for (const plant of grid.plants) {
      const pair = channels[plant];
      if (pair && (Number.isFinite(pair.CASA) || Number.isFinite(pair.COMISIONISTA))) {
        byPlant[plant] = (pair.CASA || 0) + (pair.COMISIONISTA || 0);
      }
    }
    return { ...day, byPlant };
  }) };
}

function hojaA(wb, ventaTonGrid, year, month, compTotalKg, lastDayStr, todayStr, opts = {}) {
  const { plants, byDate, forecastByPlant, cutoffDay = 999 } = ventaTonGrid;
  const omitTotProvincia = Boolean(opts && opts.omitTotProvincia);
  const headers = ["DÍA", ...plants, omitTotProvincia ? null : "Tot Provincia"];
  const data = [headers];
  const proyTonByPlant = (opts && opts.proyTonByPlant instanceof Map) ? opts.proyTonByPlant : null;
  const closedExport = Boolean(opts && opts.closedExport);
  const projection = opts && !closedExport ? opts.pronosticoProjection : null;
  const corteYmd = projection && projection.corteYmdStr ? String(projection.corteYmdStr) : "";
  const isClosedDay = (d) => (corteYmd ? d.fecha < corteYmd : d.day < cutoffDay);

  const projectedByRow = [];
  for (const d of byDate) {
    const row = [d.day];
    const dt = new Date(year, month - 1, d.day);
    const projectedCells = [Boolean(corteYmd) && String(d.fecha) >= String(corteYmd)];
    let tot = 0;
    let totSeen = false;
    for (const p of plants) {
      const raw = d.byPlant && Object.prototype.hasOwnProperty.call(d.byPlant, p) ? d.byPlant[p] : null;
      const captured = raw == null || raw === "" || !Number.isFinite(Number(raw)) ? null : Number(raw);
      const pack = projection ? projectionForPlant(projection, p) : null;
      const forecast = pack ? weekdayPromAt(pack.promVentaTotal, dt) : null;
      const projected = projectMissingVenta(captured, d.fecha, corteYmd);
      const v = projected ? (forecast == null ? "" : forecast) : captured;
      projectedCells.push(projected);
      row.push(v);
      if (typeof v === "number") {
        tot += v;
        totSeen = true;
      }
    }
    projectedCells.push(Boolean(corteYmd) && String(d.fecha) >= String(corteYmd));
    projectedByRow.push(projectedCells);
    row.push(omitTotProvincia ? null : (totSeen ? tot : ""));
    data.push(row);
  }

  const realDates = byDate.filter(isClosedDay);
  const realDays = realDates.length;
  const acums = plants.map((p) => realDates.reduce((s, d) => s + (Number(d.byPlant[p]) || 0), 0));
  const totAcum = acums.reduce((s, a) => s + a, 0);
  const proms = plants.map((p) => (realDays ? acums[plants.indexOf(p)] / realDays : ""));
  const totProm = realDays ? totAcum / realDays : "";
  const proys = plants.map((p) => {
    const pack = projection ? projectionForPlant(projection, p) : null;
    if (pack && Number.isFinite(Number(pack.proyVentaTotal))) return Number(pack.proyVentaTotal);
    return (proyTonByPlant && proyTonByPlant.has(p)) ? proyTonByPlant.get(p) : (forecastByPlant.get(p) ?? "");
  });
  const totProy = plants.reduce((s, p, i) => s + (Number(proys[i]) || 0), 0) || "";

  data.push([]);
  data.push(["ACUM", ...acums, omitTotProvincia ? null : totAcum]);
  data.push(["PROM", ...proms, omitTotProvincia ? null : totProm]);
  data.push(["PROY", ...proys, omitTotProvincia ? null : totProy]);
  data.push(["Comp", ...plants.map(() => ""), omitTotProvincia ? null : (compTotalKg != null ? compTotalKg / 1000 : "")]);
  data.push(["Dif Comp", ...plants.map(() => ""), omitTotProvincia ? null : (compTotalKg != null ? totAcum - compTotalKg / 1000 : "")]);
  if (closedExport) data.push(["Cierre real: un día sin captura queda en blanco."]);
  const ws = wb.addWorksheet((opts && opts.sheetName) || "Provincia Venta Diaria", {
    views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
  });
  excelTheme.writeAoa(ws, data);
  excelTheme.applyHeaderRow(ws, 1, 0, headers.length - 1);
  for (let i = 0; i < byDate.length; i++) {
    const flags = projectedByRow[i] || [];
    for (let j = 0; j < headers.length; j++) {
      const cell = ws.getCell(i + 2, j + 1);
      const projected = j === 0 || j === headers.length - 1
        ? Boolean(corteYmd) && String(byDate[i].fecha) >= String(corteYmd)
        : Boolean(flags[j]);
      cell.fill = projected ? excelTheme.FILL_BAND_PROY : excelTheme.FILL_BAND_REAL;
      if (j >= 1 && typeof cell.value === "number") cell.numFmt = FMT_VENTA_TON_3;
    }
  }
  for (let r = 1; r <= data.length; r++) {
    const label = String(ws.getCell(r, 1).value == null ? "" : ws.getCell(r, 1).value).trim();
    if (!["ACUM", "PROM", "PROY", "Comp", "Dif Comp"].includes(label)) continue;
    for (let c = 2; c <= headers.length; c++) {
      const cell = ws.getCell(r, c);
      if (typeof cell.value === "number") cell.numFmt = FMT_VENTA_TON_3;
    }
  }
  const lastDataR0 = data.length - 1;
  excelTheme.applyBordersRange(ws, 0, 0, lastDataR0, headers.length - 1);
  excelTheme.setColumnWidths(ws, [14, ...plants.map(() => 12), 16]);
  if (opts && opts.ventaCanal && Array.isArray(opts.ventaCanal.byDate)) {
    writeProvinciaCanalColumns(ws, {
      mode: "venta",
      plants,
      byDate: opts.ventaCanal.byDate,
      cutoffDay,
      year,
      month,
      pronosticoProjection: projection,
      closedExport,
    });
  }
}

function finiteGridRate(value) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return null;
  return Number(value);
}

function gridPlantValue(byPlant, plant) {
  if (!byPlant || typeof byPlant !== "object") return undefined;
  if (Object.prototype.hasOwnProperty.call(byPlant, plant)) return byPlant[plant];
  const key = Object.keys(byPlant).find((name) => plantsEquivalent(name, plant));
  return key == null ? undefined : byPlant[key];
}

function capturedRateMap(byDate, plant, corteYmd) {
  const map = new Map();
  const corte = String(corteYmd || "").slice(0, 10);
  for (const day of byDate || []) {
    const fecha = String(day && day.fecha || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) continue;
    if (corte && fecha >= corte) continue;
    const rate = finiteGridRate(gridPlantValue(day.byPlant, plant));
    if (rate == null) continue;
    map.set(fecha, rate);
  }
  return map;
}

function hojaB(wb, descuentoGrid, ventaTonGrid, year, month, lastDayStr, todayStr, descuentoCanal, opts = {}) {
  const { plants, byDate, cutoffDay = 999 } = descuentoGrid;
  const headers = ["DÍA", ...plants];
  const data = [headers];
  const closedExport = Boolean(opts && opts.closedExport);
  const projection = opts && !closedExport ? opts.pronosticoProjection : null;
  const corteYmd = projection && projection.corteYmdStr ? String(projection.corteYmdStr) : "";
  const isClosedDay = (d) => (corteYmd ? d.fecha < corteYmd : d.day < cutoffDay);
  const { resolveRealDayComDesc } = require("./igf-diario-grafica");
  const priorByDate = (opts && opts.priorDescuentoByDate) || [];
  const sameMonthRates = new Map((plants || []).map((plant) => [plant, capturedRateMap(byDate, plant, corteYmd)]));
  const priorMonthRates = new Map((plants || []).map((plant) => [plant, capturedRateMap(priorByDate, plant, "")]));
  const ventaByFecha = new Map(((ventaTonGrid && ventaTonGrid.byDate) || []).map((d) => [d.fecha, d.byPlant || {}]));

  for (const d of byDate) {
    const row = [d.day];
    const dt = new Date(year, month - 1, d.day);
    for (const p of plants) {
      const pack = projectionForPlant(projection, p);
      const forecast = pack ? weekdayPromAt(pack.promDescTotal, dt) : null;
      const projected = Boolean(corteYmd) && String(d.fecha) >= String(corteYmd);
      let cd;
      if (closedExport) {
        cd = finiteGridRate(d.byPlant[p]);
      } else if (projected) {
        cd = resolveComisionCd(d.byPlant[p], d.fecha, corteYmd, forecast);
      } else {
        const ventaTon = finiteGridRate(gridPlantValue(ventaByFecha.get(d.fecha), p));
        cd = resolveRealDayComDesc({
          fecha: d.fecha,
          ventaKg: ventaTon == null ? null : ventaTon * 1000,
          ownRate: d.byPlant[p],
          sameMonthRates: sameMonthRates.get(p),
          priorMonthRates: priorMonthRates.get(p),
        }).cdKg;
      }
      row.push(cd == null ? "" : cd);
    }
    data.push(row);
  }

  const acumByPlant = plants.map((p) => {
    let num = 0;
    let den = 0;
    for (const d of byDate.filter(isClosedDay)) {
      const desc = d.byPlant[p];
      const ventaTon = (ventaByFecha.get(d.fecha) || {})[p];
      const descNum = desc != null && desc !== "" ? Number(desc) : null;
      const vTon = ventaTon != null && ventaTon !== "" ? Number(ventaTon) : null;
      if (descNum == null || vTon == null) continue;
      if (!Number.isFinite(descNum) || !Number.isFinite(vTon) || vTon === 0) continue;
      num += descNum * vTon;
      den += vTon;
    }
    if (den === 0) return "";
    return Math.round((num / den) * 1e6) / 1e6;
  });
  data.push([]);
  data.push(["ACUM", ...acumByPlant]);
  if (closedExport) data.push(["Cierre real: un día sin captura queda en blanco."]);
  const ws = wb.addWorksheet((opts && opts.sheetName) || "Provincia Comisiones", {
    views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
  });
  excelTheme.writeAoa(ws, data);
  excelTheme.applyHeaderRow(ws, 1, 0, headers.length - 1);
  for (let i = 0; i < byDate.length; i++) {
    const day = byDate[i].day;
    const isReal = corteYmd ? byDate[i].fecha < corteYmd : day < cutoffDay;
    const fill = isReal ? excelTheme.FILL_BAND_REAL : excelTheme.FILL_BAND_PROY;
    for (let j = 0; j < headers.length; j++) {
      const cell = ws.getCell(i + 2, j + 1);
      cell.fill = fill;
      if (j >= 1 && typeof cell.value === "number") cell.numFmt = excelTheme.FMT_NUMBER;
    }
  }
  const lastR0 = data.length - 1;
  excelTheme.applyBordersRange(ws, 0, 0, lastR0, headers.length - 1);
  excelTheme.setColumnWidths(ws, [14, ...plants.map(() => 12)]);
  if (descuentoCanal && Array.isArray(descuentoCanal.byDate)) {
    writeProvinciaCanalColumns(ws, {
      mode: "descuento",
      plants,
      byDate: descuentoCanal.byDate,
      cutoffDay,
      year,
      month,
      pronosticoProjection: projection,
      closedExport,
    });
  }
}

async function hojaC(client, wb, year, month, provinciaPlantas, centroPlantas, plantCodes) {
  const versionIds = await client.query(
    `SELECT id, version_number FROM igf.versions WHERE plant_code = 'GLOBAL' AND year = $1 AND month = $2 ORDER BY version_number`,
    [year, month]
  );
  const v1Id = (versionIds.rows || []).find((r) => r.version_number === 1)?.id;
  const vMaxRow = (versionIds.rows || []).filter((r) => r.version_number != null).sort((a, b) => b.version_number - a.version_number)[0];
  const vMaxId = vMaxRow ? vMaxRow.id : null;

  const cols = await client.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'igf' AND table_name = 'compromiso_lines' ORDER BY ordinal_position`
  );
  const colNames = (cols.rows || []).map((r) => r.column_name).filter((c) => IGF_VAR_ORDER.includes(c));
  const varOrder = IGF_VAR_ORDER.filter((c) => colNames.includes(c));

  const data = [];
  data.push(["Hoja 3 - IGF Ejecutivo", year, month]);
  data.push([]);
  data.push(["Bloque Provincia: V1 (Compromiso), vMax, Forecast, Deltas $/kg y MXN"]);
  data.push(["Empresa", ...varOrder.flatMap((v) => [v + " V1", v + " vMax", v + " Forecast", "Delta " + v + " $/kg", "Delta " + v + " MXN"])]);
  if (v1Id && vMaxId) {
    const linesV1 = await client.query(`SELECT empresa, * FROM igf.compromiso_lines WHERE version_id = $1`, [v1Id]);
    const linesVMax = await client.query(`SELECT empresa, * FROM igf.compromiso_lines WHERE version_id = $1`, [vMaxId]);
    const byEmpV1 = new Map((linesV1.rows || []).map((r) => [(r.empresa || "").trim(), r]));
    const byEmpVMax = new Map((linesVMax.rows || []).map((r) => [(r.empresa || "").trim(), r]));
    const forecastByPlant = await getForecastByPlant(client, year, month, plantCodes);
    for (const emp of provinciaPlantas) {
      const r1 = byEmpV1.get(emp);
      const rMax = byEmpVMax.get(emp);
      const forecast = forecastByPlant.get(emp) || {};
      const kgV1 = (r1 && r1.venta_ton != null) ? r1.venta_ton * 1000 : 0;
      const kgMax = (rMax && rMax.venta_ton != null) ? rMax.venta_ton * 1000 : 0;
      const kgF = forecast.kg_forecast || 0;
      const row = [emp];
      for (const col of varOrder) {
        const v1Val = r1 && r1[col] != null ? Number(r1[col]) : null;
        const vMaxVal = rMax && rMax[col] != null ? Number(rMax[col]) : null;
        let fVal = null;
        if (col === "venta_ton") fVal = kgF / 1000;
        else if (col === "com_desc_kg") fVal = forecast.desc_kg_forecast;
        if (fVal == null && (col === "hg_pct" || col === "hg_kg")) fVal = vMaxVal;
        const deltaKg = (fVal != null && v1Val != null) ? fVal - v1Val : null;
        const mxnV1 = (v1Val != null && kgV1) ? v1Val * kgV1 : null;
        const mxnF = (fVal != null && kgF) ? fVal * kgF : null;
        const deltaMxn = (mxnF != null && mxnV1 != null) ? mxnF - mxnV1 : null;
        row.push(v1Val, vMaxVal, fVal, deltaKg, deltaMxn);
      }
      data.push(row);
    }
  }
  data.push([]);
  data.push(["Bloque Centro: V1 vs vMax (sin Forecast)"]);
  data.push(["Empresa", ...varOrder.flatMap((v) => [v + " V1", v + " vMax", "Delta " + v + " $/kg", "Delta " + v + " MXN"])]);
  if (v1Id && vMaxId) {
    const linesV1 = await client.query(`SELECT empresa, * FROM igf.compromiso_lines WHERE version_id = $1`, [v1Id]);
    const linesVMax = await client.query(`SELECT empresa, * FROM igf.compromiso_lines WHERE version_id = $1`, [vMaxId]);
    const byEmpV1 = new Map((linesV1.rows || []).map((r) => [(r.empresa || "").trim(), r]));
    const byEmpVMax = new Map((linesVMax.rows || []).map((r) => [(r.empresa || "").trim(), r]));
    for (const emp of centroPlantas) {
      const r1 = byEmpV1.get(emp);
      const rMax = byEmpVMax.get(emp);
      const kgV1 = (r1 && r1.venta_ton != null) ? r1.venta_ton * 1000 : 0;
      const kgMax = (rMax && rMax.venta_ton != null) ? rMax.venta_ton * 1000 : 0;
      const row = [emp];
      for (const col of varOrder) {
        const v1Val = r1 && r1[col] != null ? Number(r1[col]) : null;
        const vMaxVal = rMax && rMax[col] != null ? Number(rMax[col]) : null;
        const deltaKg = (vMaxVal != null && v1Val != null) ? vMaxVal - v1Val : null;
        const mxnV1 = (v1Val != null && kgV1) ? v1Val * kgV1 : null;
        const mxnMax = (vMaxVal != null && kgMax) ? vMaxVal * kgMax : null;
        const deltaMxn = (mxnMax != null && mxnV1 != null) ? mxnMax - mxnV1 : null;
        row.push(v1Val, vMaxVal, deltaKg, deltaMxn);
      }
      data.push(row);
    }
  }
  data.push([]);
  data.push(["Totales: Total Provincia y Total Centro (ponderados por kg para $/kg, suma para MXN)"]);
  const ws = wb.addWorksheet("IGF Ejecutivo", {
    views: [{ state: "frozen", ySplit: 4, showGridLines: true }],
  });
  excelTheme.writeAoa(ws, data);
  const ncols = Math.max(0, ...data.map((row) => (row ? row.length : 0)));
  if (ncols > 0) {
    excelTheme.applyTitleStyle(ws, 1, 0, Math.min(ncols - 1, 5));
    excelTheme.applyBordersRange(ws, 3, 0, data.length - 1, ncols - 1);
    excelTheme.setColumnWidths(ws, Array.from({ length: ncols }, (_, i) => (i === 0 ? 20 : 11)));
  }
}

async function getForecastByPlant(client, year, month, plantCodes) {
  if (plantCodes.length === 0) return new Map();
  const placeholders = plantCodes.map((_, i) => `$${i + 1}`).join(",");
  const r = await client.query(
    `SELECT plant_code, SUM(kg_forecast) AS kg_forecast, SUM(desc_forecast) AS desc_forecast
     FROM arr.forecast_mensual WHERE plant_code IN (${placeholders}) AND year = $${plantCodes.length + 1} AND month = $${plantCodes.length + 2}
     GROUP BY plant_code`,
    [...plantCodes, year, month]
  );
  const byPlant = new Map();
  for (const row of r.rows || []) {
    const kg = Number(row.kg_forecast || 0);
    const desc = Number(row.desc_forecast || 0);
    byPlant.set((row.plant_code || "").trim(), {
      kg_forecast: kg,
      desc_forecast: desc,
      desc_kg_forecast: kg > 0 ? desc / kg : null,
    });
  }
  return byPlant;
}

/** Texto legible de celda (incl. resultado de fórmula). */
function getWorksheetCellText(ws, excelRow, col) {
  const cell = ws.getCell(excelRow, col);
  const v = cell.value;
  if (v == null || v === "") return "";
  if (typeof v === "object" && v.formula != null && v.result !== undefined && v.result !== null) {
    return String(v.result).trim();
  }
  if (typeof v === "object" && v.richText && Array.isArray(v.richText)) {
    return v.richText.map((x) => x.text || "").join("").trim();
  }
  return String(v).trim();
}

function copyWorksheetRowScalars(wsSrc, excelSrcRow, wsDst, excelDstRow, colCount) {
  for (let c = 1; c <= colCount; c++) {
    const src = wsSrc.getCell(excelSrcRow, c);
    const dst = wsDst.getCell(excelDstRow, c);
    const v = src.value;
    if (v && typeof v === "object" && v.formula != null) {
      dst.value = v.result !== undefined && v.result !== null ? v.result : null;
    } else {
      dst.value = v;
    }
    if (src.numFmt) dst.numFmt = src.numFmt;
  }
}

function findIgfMiniResumenHeaderRow(ws) {
  const maxR = 250;
  for (let r = 1; r <= maxR; r++) {
    const a = getWorksheetCellText(ws, r, 1);
    const b = getWorksheetCellText(ws, r, 2);
    const l = getWorksheetCellText(ws, r, 12);
    if (a === "Empresa" && b === "Venta" && l.indexOf("Resultado") >= 0) return r;
  }
  return null;
}

function findGtPueblaMiniDataRow(ws, miniHeaderRow) {
  for (let i = 1; i <= 8; i++) {
    const er = miniHeaderRow + i;
    const a = getWorksheetCellText(ws, er, 1);
    if (!a) continue;
    if (scorePlantMatch(normEmpresaKey("GT Puebla"), normEmpresaKey(a)) >= 500) return er;
  }
  return miniHeaderRow + 1;
}

function plantLabelMatchesPueblaExport(label) {
  const g = normEmpresaKey(String(label || "").trim());
  if (!g) return false;
  const p = normEmpresaKey("Puebla");
  const gt = normEmpresaKey("GT Puebla");
  if (g === p || g === gt) return true;
  return scorePlantMatch(p, g) >= 4000 || scorePlantMatch(gt, g) >= 4000;
}

function findHeaderRowColA(ws, wantA, maxR = 80) {
  const lim = Math.min(ws.actualRowCount || ws.rowCount || maxR, maxR);
  for (let r = 1; r <= lim; r++) {
    if (getWorksheetCellText(ws, r, 1) === wantA) return r;
  }
  return null;
}

function countNonEmptyCols(ws, excelRow, maxCol = 20) {
  let n = 0;
  for (let c = 1; c <= maxCol; c++) {
    const v = ws.getCell(excelRow, c).value;
    if (v != null && String(v).trim() !== "") n = c;
  }
  return Math.max(n, 1);
}

/**
 * Hoja consolidada "Puebla": (1) mini-resumen IGF GT Puebla, (2) filas Proy cat-sub Forecast, (3) filas Clientes desc mes.
 * Copia valores calculados (las fórmulas del mini IGF se convierten en resultado para esta hoja).
 */
function appendHojaPueblaConsolidada(wb) {
  const name = "Puebla";
  const prevPuebla = wb.getWorksheet(name);
  if (prevPuebla) wb.removeWorksheet(prevPuebla.id);

  const ws = wb.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
  });

  let excelRow = 1;
  const titleFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7EEF7" } };

  const writeSectionTitle = (text) => {
    const cell = ws.getCell(excelRow, 1);
    cell.value = text;
    cell.font = { bold: true, size: 12, color: { argb: "FF1F2937" } };
    cell.fill = titleFill;
    excelRow += 1;
  };

  // —— 1) IGF Forecast: encabezado mini-resumen + fila GT Puebla ——
  writeSectionTitle("1. IGF Forecast — mini resumen (GT Puebla)");
  const igf = wb.getWorksheet("IGF Forecast");
  const miniHdr = igf ? findIgfMiniResumenHeaderRow(igf) : null;
  if (miniHdr != null) {
    const dataR = findGtPueblaMiniDataRow(igf, miniHdr);
    const nCols = 12;
    copyWorksheetRowScalars(igf, miniHdr, ws, excelRow, nCols);
    excelRow += 1;
    copyWorksheetRowScalars(igf, dataR, ws, excelRow, nCols);
    excelRow += 1;
    try {
      excelTheme.applyHeaderRow(ws, excelRow - 2, 0, nCols - 1);
      excelTheme.applyBordersRangeBlack(ws, excelRow - 2 - 1, 0, excelRow - 1 - 1, nCols - 1);
    } catch {
      /* ignore */
    }
  } else {
    ws.getCell(excelRow, 1).value =
      "(No disponible: el mini-resumen IGF solo se genera con plantilla Compromiso 18 columnas, o la hoja IGF Forecast no existe.)";
    excelRow += 1;
  }

  excelRow += 1;

  // —— 2) Proy cat-sub Forecast — Puebla ——
  writeSectionTitle("2. Proy cat-sub Forecast — planta Puebla");
  const proy = wb.getWorksheet("Proy cat-sub Forecast");
  if (!proy) {
    ws.getCell(excelRow, 1).value = "(Hoja «Proy cat-sub Forecast» no incluida en esta exportación.)";
    excelRow += 1;
  } else {
    const hdrR = findHeaderRowColA(proy, "Planta", 40);
    if (hdrR == null) {
      ws.getCell(excelRow, 1).value = "(No se encontró la tabla en Proy cat-sub Forecast.)";
      excelRow += 1;
    } else {
      const nCol = countNonEmptyCols(proy, hdrR, 14);
      const rowsOut = [hdrR];
      const maxData = hdrR + 2000;
      for (let r = hdrR + 1; r <= maxData; r++) {
        const a = getWorksheetCellText(proy, r, 1);
        if (!a) continue;
        if (plantLabelMatchesPueblaExport(a)) rowsOut.push(r);
      }
      if (rowsOut.length <= 1) {
        ws.getCell(excelRow, 1).value = "(Sin filas con planta Puebla en Proy cat-sub Forecast.)";
        excelRow += 1;
      } else {
        const startOut = excelRow;
        for (const sr of rowsOut) {
          copyWorksheetRowScalars(proy, sr, ws, excelRow, nCol);
          excelRow += 1;
        }
        try {
          excelTheme.applyHeaderRow(ws, startOut, 0, nCol - 1);
          excelTheme.applyBordersRangeBlack(ws, startOut - 1, 0, excelRow - 1 - 1, nCol - 1);
        } catch {
          /* ignore */
        }
      }
    }
  }

  excelRow += 1;

  // —— 3) Clientes desc mes — Puebla ——
  writeSectionTitle("3. Clientes desc mes — planta Puebla");
  const cli = wb.getWorksheet("Clientes desc mes");
  if (!cli) {
    ws.getCell(excelRow, 1).value = "(Hoja «Clientes desc mes» no encontrada.)";
    excelRow += 1;
  } else {
    const hdrR = (() => {
      const lim = 30;
      for (let r = 1; r <= lim; r++) {
        const a = getWorksheetCellText(cli, r, 1);
        const b = getWorksheetCellText(cli, r, 2);
        if (a === "Planta" && b === "Cliente") return r;
      }
      return null;
    })();
    if (hdrR == null) {
      ws.getCell(excelRow, 1).value = "(No se encontró el encabezado en Clientes desc mes.)";
      excelRow += 1;
    } else {
      const nCol = countNonEmptyCols(cli, hdrR, 12);
      const rowsOut = [hdrR];
      const maxData = hdrR + 25000;
      for (let r = hdrR + 1; r <= maxData; r++) {
        const a = getWorksheetCellText(cli, r, 1);
        if (!a) continue;
        if (plantLabelMatchesPueblaExport(a)) rowsOut.push(r);
      }
      if (rowsOut.length <= 1) {
        ws.getCell(excelRow, 1).value = "(Sin filas con planta Puebla en Clientes desc mes.)";
        excelRow += 1;
      } else {
        const startOut = excelRow;
        for (const sr of rowsOut) {
          copyWorksheetRowScalars(cli, sr, ws, excelRow, nCol);
          excelRow += 1;
        }
        try {
          excelTheme.applyHeaderRow(ws, startOut, 0, nCol - 1);
          excelTheme.applyBordersRangeBlack(ws, startOut - 1, 0, excelRow - 1 - 1, nCol - 1);
        } catch {
          /* ignore */
        }
      }
    }
  }

  excelTheme.setColumnWidths(
    ws,
    [22, 36, 16, 18, 14, 16, 16, 16, 16, 18, 14, 14].concat(Array.from({ length: 8 }, () => 12))
  );
}

/**
 * Mapa plant_code → (fecha YYYY-MM-DD → incluir en promedio PROM). Si no hay fila en BD, se asume true.
 */
async function loadPronosticoDiasSeleccionMap(client, year, month, corteDayYmd) {
  const m = new Map();
  try {
    const r = await client.query(
      `SELECT plant_code, fecha, selected
         FROM arr.pronostico_dias_seleccion
        WHERE year = $1::int AND month = $2::int AND corte_day = $3::date`,
      [year, month, corteDayYmd]
    );
    for (const row of r.rows || []) {
      const p = String(row.plant_code || "").trim();
      const fecha =
        row.fecha && (typeof row.fecha === "string" ? row.fecha.slice(0, 10) : row.fecha.toISOString?.().slice(0, 10));
      if (!p || !fecha) continue;
      if (!m.has(p)) m.set(p, new Map());
      m.get(p).set(fecha, row.selected !== false);
    }
  } catch {
    /* tabla puede no existir aún */
  }
  return m;
}

/**
 * Misma construcción de mapas que Pronostico / Excel (venta ton y desc $/kg por día).
 */
async function buildPronosticoVentaDescMaps(client, year, month, fechaCorte) {
  const corteStr = String(fechaCorte || "").trim().slice(0, 10);
  const ventaTonGrid = await getVentaToneladasGrid(client, year, month, /^\d{4}-\d{2}-\d{2}$/.test(corteStr) ? corteStr : "");
  const descuentoGrid = await getDescuentoPorKiloGrid(client, year, month, /^\d{4}-\d{2}-\d{2}$/.test(corteStr) ? corteStr : "");
  const plants = ventaTonGrid.plants || [];
  const byDateVenta = ventaTonGrid.byDate || [];
  const byDateDesc = descuentoGrid.byDate || [];

  const ventaMapByPlant = new Map();
  for (const p of plants) ventaMapByPlant.set(p, new Map());
  for (const d of byDateVenta) {
    const fecha = d.fecha;
    for (const p of plants) {
      const v = d.byPlant && d.byPlant[p] != null ? Number(d.byPlant[p]) : null;
      if (v != null && Number.isFinite(v)) ventaMapByPlant.get(p).set(fecha, v);
    }
  }

  const descMapByPlant = new Map();
  for (const p of plants) descMapByPlant.set(p, new Map());
  for (const d of byDateDesc) {
    const fecha = d.fecha;
    for (const p of plants) {
      const v = d.byPlant && d.byPlant[p] != null ? Number(d.byPlant[p]) : null;
      if (v != null && Number.isFinite(v)) descMapByPlant.get(p).set(fecha, v);
    }
  }

  const lastDay = new Date(year, month, 0).getDate();
  const lastDt = new Date(year, month - 1, lastDay);
  const corteDtInput = parseYmdToDate(fechaCorte);
  const corteDt =
    corteDtInput && corteDtInput.getFullYear() === year && corteDtInput.getMonth() + 1 === month
      ? new Date(corteDtInput.getFullYear(), corteDtInput.getMonth(), corteDtInput.getDate())
      : lastDt;
  const isCorteEnMes = Boolean(corteDtInput && corteDtInput.getFullYear() === year && corteDtInput.getMonth() + 1 === month);
  const enableLookback = Boolean(isCorteEnMes);

  const pad2 = (n) => String(n).padStart(2, "0");
  const fmtYmd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const isoDow = (d) => (d.getDay() === 0 ? 7 : d.getDay());
  const sum = (arr) => arr.reduce((a, b) => a + (Number(b) || 0), 0);
  const corteYmdStr = fmtYmd(corteDt);

  let lookbackStartYmd = null;
  let lookbackEndYmd = null;
  let lookbackVisualStartYmd = null;
  let lookbackQueryFromYmd = null;
  if (enableLookback) {
    const end = new Date(corteDt.getFullYear(), corteDt.getMonth(), corteDt.getDate());
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    start.setDate(start.getDate() - 27);
    lookbackStartYmd = fmtYmd(start);
    lookbackEndYmd = fmtYmd(end);
    const monLb = mondayOfIsoWeekContainingYmd(lookbackStartYmd);
    lookbackVisualStartYmd = monLb ? fmtYmd(monLb) : lookbackStartYmd;
    const monthMondayDt = mondayOfIsoWeekContainingYmd(`${year}-${pad2(month)}-01`);
    const lbMondayDt = monLb;
    const gridDataFromDt =
      lbMondayDt && monthMondayDt
        ? lbMondayDt.getTime() < monthMondayDt.getTime()
          ? lbMondayDt
          : monthMondayDt
        : monthMondayDt || lbMondayDt;
    lookbackQueryFromYmd = gridDataFromDt ? fmtYmd(gridDataFromDt) : lookbackVisualStartYmd;

    try {
      const qVenta = await client.query(
        `SELECT plant_code, fecha, venta_ton
           FROM arr.venta_toneladas_diarias_provincia
          WHERE fecha >= $1::date AND fecha <= $2::date
          ORDER BY fecha`,
        [lookbackQueryFromYmd, lookbackEndYmd]
      );
      for (const row of qVenta.rows || []) {
        const fecha = row.fecha && (typeof row.fecha === "string" ? row.fecha : row.fecha.toISOString?.().slice(0, 10));
        if (!fecha) continue;
        const rawP = (row.plant_code || "").toString().trim();
        const p = resolveCanonicalPlantCode(rawP, plants) || rawP;
        if (!p || !ventaMapByPlant.has(p)) continue;
        const v = Number(row.venta_ton);
        if (Number.isFinite(v)) ventaMapByPlant.get(p).set(fecha, v);
      }
    } catch {
      /* best-effort */
    }
    try {
      await mergeVentaLookbackGapsFromVentasCliente(client, ventaMapByPlant, plants, lookbackQueryFromYmd, lookbackEndYmd);
    } catch {
      /* best-effort */
    }
    try {
      const qDesc = await client.query(
        `SELECT plant_code, fecha, descuento_por_kg
           FROM arr.descuento_por_kilo_diario_provincia
          WHERE fecha >= $1::date AND fecha <= $2::date
          ORDER BY fecha`,
        [lookbackQueryFromYmd, lookbackEndYmd]
      );
      for (const row of qDesc.rows || []) {
        const fecha = row.fecha && (typeof row.fecha === "string" ? row.fecha : row.fecha.toISOString?.().slice(0, 10));
        if (!fecha) continue;
        const rawP = (row.plant_code || "").toString().trim();
        const p = resolveCanonicalPlantCode(rawP, plants) || rawP;
        if (!p || !descMapByPlant.has(p)) continue;
        const v = Number(row.descuento_por_kg);
        if (Number.isFinite(v)) descMapByPlant.get(p).set(fecha, v);
      }
    } catch {
      /* best-effort */
    }
    try {
      await mergeDescLookbackGapsFromDiariosCliente(client, descMapByPlant, plants, lookbackQueryFromYmd, lookbackEndYmd);
    } catch {
      /* best-effort */
    }
  }

  return {
    plants,
    ventaMapByPlant,
    descMapByPlant,
    lastDay,
    corteDt,
    corteDtInput,
    isCorteEnMes,
    enableLookback,
    lookbackStartYmd,
    lookbackEndYmd,
    lookbackVisualStartYmd,
    lookbackQueryFromYmd,
    corteYmdStr,
    fmtYmd,
    isoDow,
    sum,
    pad2,
  };
}

/** Misma fecha de corte que `buildPronosticoVentaDescMaps` / snapshot (sin armar grids). */
function getPronosticoCorteYmdStr(year, month, fechaCorte) {
  const lastDay = new Date(year, month, 0).getDate();
  const lastDt = new Date(year, month - 1, lastDay);
  const corteDtInput = parseYmdToDate(fechaCorte);
  const corteDt =
    corteDtInput && corteDtInput.getFullYear() === year && corteDtInput.getMonth() + 1 === month
      ? new Date(corteDtInput.getFullYear(), corteDtInput.getMonth(), corteDtInput.getDate())
      : lastDt;
  const pad2 = (n) => String(n).padStart(2, "0");
  return `${corteDt.getFullYear()}-${pad2(corteDt.getMonth() + 1)}-${pad2(corteDt.getDate())}`;
}

async function savePronosticoMiniSnapshot(client, year, month, corteDayYmd, proyByPlant) {
  if (!proyByPlant || typeof proyByPlant.forEach !== "function") return;
  for (const [plant_code, v] of proyByPlant) {
    const pv = v && Number.isFinite(Number(v.proy_venta_ton)) ? Number(v.proy_venta_ton) : null;
    if (pv == null) continue;
    const dk = v && v.proy_desc_kg != null && Number.isFinite(Number(v.proy_desc_kg)) ? Number(v.proy_desc_kg) : null;
    await client.query(
      `INSERT INTO arr.pronostico_mini_snapshot (year, month, corte_day, plant_code, proy_venta_ton, proy_desc_kg, updated_at)
       VALUES ($1::int, $2::int, $3::date, $4, $5, $6, now())
       ON CONFLICT (year, month, corte_day, plant_code)
       DO UPDATE SET proy_venta_ton = EXCLUDED.proy_venta_ton, proy_desc_kg = EXCLUDED.proy_desc_kg, updated_at = now()`,
      [year, month, corteDayYmd, String(plant_code).trim(), pv, dk]
    );
  }
}

async function loadPronosticoMiniSnapshot(client, year, month, corteDayYmd) {
  const m = new Map();
  try {
    const r = await client.query(
      `SELECT plant_code, proy_venta_ton, proy_desc_kg
         FROM arr.pronostico_mini_snapshot
        WHERE year = $1::int AND month = $2::int AND corte_day = $3::date`,
      [year, month, corteDayYmd]
    );
    for (const row of r.rows || []) {
      const p = String(row.plant_code || "").trim();
      m.set(p, {
        proy_venta_ton: Number(row.proy_venta_ton),
        proy_desc_kg: row.proy_desc_kg != null ? Number(row.proy_desc_kg) : 0,
      });
    }
  } catch {
    /* */
  }
  return m;
}

/**
 * Tabla venta (ton) como en hoja Pronostico: semanas × DOW + PROM / TOTAL / POR COMPRAR / PROY.
 * respeta arr.pronostico_dias_seleccion en el PROM (como computePronosticoProyByPlant).
 */
function buildVentaPronosticoSheetLike(year, month, ctx, plantKey, selPlant) {
  const ventaMap = ctx.ventaMapByPlant.get(plantKey) || new Map();
  const vm = new Map(ventaMap);
  if (ctx.enableLookback && ctx.lookbackStartYmd && ctx.lookbackEndYmd) {
    vm.__meta = { lookbackStart: ctx.lookbackStartYmd, lookbackEnd: ctx.lookbackEndYmd };
  }
  const corteForPending = ctx.isCorteEnMes ? ctx.corteDt : null;
  const ventaWeeks = buildSemanaDowTableRows(year, month, vm, true, corteForPending, selPlant);
  const { fmtYmd, isoDow, sum } = ctx;
  const corteDt = ctx.corteDt;
  const lastDay = ctx.lastDay;

  const totalMesVenta = [0, 0, 0, 0, 0, 0, 0];
  // TOTAL mes solo incluye días "cerrados". Si el corte está en el mes, el día de corte está "en curso" (azul) y NO se suma.
  const lastClosedDay = ctx.isCorteEnMes ? Math.max(0, corteDt.getDate() - 1) : corteDt.getDate();
  for (let day = 1; day <= lastClosedDay; day++) {
    const d = new Date(year, month - 1, day);
    const key = fmtYmd(d);
    const v = vm.get(key);
    if (v != null && Number.isFinite(Number(v))) totalMesVenta[isoDow(d) - 1] += Number(v);
  }
  for (let i = 0; i < 7; i++) totalMesVenta[i] = Math.round(totalMesVenta[i] * 100) / 100;

  const promMesVenta = computePromMesByDow(vm, {
    enableLookback: ctx.enableLookback,
    lookbackStartYmd: ctx.lookbackStartYmd,
    lookbackEndYmd: ctx.lookbackEndYmd,
    lookbackQueryFromYmd: ctx.lookbackQueryFromYmd,
    lookbackVisualStartYmd: ctx.lookbackVisualStartYmd,
    selectedByYmd: selPlant,
  });

  const countRemainingDowInMonth = (dow1to7) => {
    let c = 0;
    const startDay = ctx.isCorteEnMes ? corteDt.getDate() : corteDt.getDate() + 1;
    for (let day = startDay; day <= lastDay; day++) {
      const d = new Date(year, month - 1, day);
      if (isoDow(d) === dow1to7) c += 1;
    }
    return c;
  };

  const porComprarVenta = promMesVenta.map((v, idx) => {
    const n = countRemainingDowInMonth(idx + 1);
    return v !== "" ? Math.round(Number(v) * n * 100) / 100 : "";
  });
  const proyVenta = totalMesVenta.map((v, i) => {
    const pc = porComprarVenta[i] !== "" ? Number(porComprarVenta[i]) : 0;
    return Math.round((Number(v) + pc) * 100) / 100;
  });
  const proyVentaTon = Math.round(sum(proyVenta) * 100) / 100;

  const weeks = [];
  for (let i = 1; i < ventaWeeks.rows.length; i++) {
    const row = ventaWeeks.rows[i];
    const bg = (ventaWeeks.cellBgRows && ventaWeeks.cellBgRows[i]) || ["", "", "", "", "", "", ""];
    const ph = (ventaWeeks.promHighlightRows && ventaWeeks.promHighlightRows[i]) || [false, false, false, false, false, false, false];
    const cf = (ventaWeeks.cellFechaRows && ventaWeeks.cellFechaRows[i]) || ["", "", "", "", "", "", ""];
    weeks.push({
      label: row[0],
      dow: [row[1], row[2], row[3], row[4], row[5], row[6], row[7]],
      total_semana: row[8],
      cell_bg: bg,
      prom_highlight: ph,
      cell_fecha: cf,
    });
  }

  const promFiltered = promMesVenta.filter((x) => x !== "");
  const porcFiltered = porComprarVenta.filter((x) => x !== "");

  return {
    title: `${plantKey} — venta (ton)`,
    year_month: `${year}-${String(month).padStart(2, "0")}`,
    columns: ["Semana (año)", ...DOW_HEADERS_EXCEL, "Total semana"],
    weeks,
    prom_mes_dow: promMesVenta,
    prom_mes_total: sum(promFiltered.map((x) => Number(x))),
    total_mes_dow: totalMesVenta,
    total_mes_sum: sum(totalMesVenta),
    por_comprar_dow: porComprarVenta,
    por_comprar_sum: sum(porcFiltered.map((x) => Number(x))),
    proy_dow: proyVenta,
    proy_total_ton: proyVentaTon,
    /** Misma tabla que export Excel / estilos (filas semana + máscaras). */
    ventaWeeks,
  };
}

/**
 * Detalle lookback + filas resumen para una planta (misma lógica que hoja Pronostico).
 */
async function getPronosticoPlantDetail(client, year, month, plantCode, fechaCorte) {
  const ctx = await buildPronosticoVentaDescMaps(client, year, month, fechaCorte);
  const pNorm = String(plantCode || "").trim();
  let p = ctx.plants.find((x) => String(x).trim() === pNorm) || null;
  if (!p) {
    const n = normEmpresaKey(pNorm);
    for (const cand of ctx.plants) {
      if (normEmpresaKey(cand) === n || normEmpresaKey(cand).includes(n) || n.includes(normEmpresaKey(cand))) {
        p = cand;
        break;
      }
    }
  }
  if (!p) return null;
  const ventaMap = ctx.ventaMapByPlant.get(p) || new Map();
  const descMap = ctx.descMapByPlant.get(p) || new Map();
  const selPlant = (await loadPronosticoDiasSeleccionMap(client, year, month, ctx.corteYmdStr)).get(String(p).trim()) || new Map();

  const days = [];
  if (ctx.enableLookback && ctx.lookbackStartYmd && ctx.lookbackEndYmd) {
    const startDt = parseYmdToDate(ctx.lookbackQueryFromYmd || ctx.lookbackVisualStartYmd || ctx.lookbackStartYmd);
    const endDt = parseYmdToDate(ctx.lookbackEndYmd);
    for (let d = new Date(startDt); d <= endDt; d.setDate(d.getDate() + 1)) {
      const key = ctx.fmtYmd(d);
      const venta_ton = ventaMap.has(key) ? Number(ventaMap.get(key)) : null;
      const desc_ratio = descMap.has(key) ? Number(descMap.get(key)) : null;
      const inStrict = key >= ctx.lookbackStartYmd && key <= ctx.lookbackEndYmd;
      const selected = selPlant.has(key) ? selPlant.get(key) !== false : inStrict;
      days.push({ fecha: key, venta_ton, desc_ratio, selected });
    }
  }

  const proyMap = await computePronosticoProyByPlant(client, year, month, {
    fechaCorte,
    prebuiltVentaDescCtx: ctx,
  });
  const proy = proyMap.get(String(p).trim()) || null;

  const venta_sheet = buildVentaPronosticoSheetLike(year, month, ctx, p, selPlant);

  return {
    plant_code: String(p).trim(),
    year,
    month,
    corte_day: ctx.corteYmdStr,
    lookback_start: ctx.lookbackStartYmd,
    lookback_end: ctx.lookbackEndYmd,
    lookback_visual_start: ctx.lookbackQueryFromYmd || ctx.lookbackVisualStartYmd || ctx.lookbackStartYmd,
    days,
    venta_sheet,
    proy_venta_ton: proy ? proy.proy_venta_ton : null,
    proy_desc_kg: proy ? proy.proy_desc_kg : null,
    dow_headers: DOW_HEADERS_EXCEL,
  };
}

/**
 * Calcula PROY (venta ton) y descuento PROY ($/kg) por planta provincia,
 * con la misma lógica usada en la hoja "Pronostico" del Excel.
 * @returns {Promise<Map<string,{proy_venta_ton:number,proy_desc_kg:number}>>}
 */
async function computePronosticoProyByPlant(client, year, month, opts = {}) {
  const fechaCorte = (opts && opts.fechaCorte ? String(opts.fechaCorte).trim().slice(0, 10) : "") || "";
  const ctx =
    opts && opts.prebuiltVentaDescCtx
      ? opts.prebuiltVentaDescCtx
      : await buildPronosticoVentaDescMaps(client, year, month, fechaCorte);
  const {
    plants,
    ventaMapByPlant,
    descMapByPlant,
    lastDay,
    corteDt,
    isCorteEnMes,
    enableLookback,
    lookbackStartYmd,
    lookbackEndYmd,
    lookbackVisualStartYmd,
    lookbackQueryFromYmd,
    fmtYmd,
    isoDow,
    sum,
    corteYmdStr,
  } = ctx;

  const selAll = await loadPronosticoDiasSeleccionMap(client, year, month, corteYmdStr);

  const countRemainingDowInMonth = (dow1to7) => {
    let c = 0;
    const startDay = isCorteEnMes ? corteDt.getDate() : corteDt.getDate() + 1;
    for (let day = startDay; day <= lastDay; day++) {
      const d = new Date(year, month - 1, day);
      if (isoDow(d) === dow1to7) c += 1;
    }
    return c;
  };

  const out = new Map();
  for (const p of plants) {
    const ventaMap = ventaMapByPlant.get(p) || new Map();
    const descMap = descMapByPlant.get(p) || new Map();
    const selPlant = selAll.get(String(p).trim()) || new Map();

    // TOTAL mes venta (hasta corte)
    const totalMesVenta = [0, 0, 0, 0, 0, 0, 0];
    // TOTAL mes solo incluye días "cerrados". Si el corte está en el mes, el día de corte está "en curso" (azul) y NO se suma.
    const lastClosedDay = isCorteEnMes ? Math.max(0, corteDt.getDate() - 1) : corteDt.getDate();
    for (let day = 1; day <= lastClosedDay; day++) {
      const d = new Date(year, month - 1, day);
      const key = fmtYmd(d);
      const v = ventaMap.get(key);
      if (v != null && Number.isFinite(Number(v))) totalMesVenta[isoDow(d) - 1] += Number(v);
    }
    for (let i = 0; i < 7; i++) totalMesVenta[i] = Math.round(totalMesVenta[i] * 100) / 100;

    const promOpts = {
      enableLookback,
      lookbackStartYmd,
      lookbackEndYmd,
      lookbackQueryFromYmd,
      lookbackVisualStartYmd,
      selectedByYmd: selPlant,
    };
    const promMesVenta = computePromMesByDow(ventaMap, promOpts);

    // POR COMPRAR / PROY venta
    const porComprarVenta = promMesVenta.map((v, idx) => {
      const n = countRemainingDowInMonth(idx + 1);
      return v !== "" ? Math.round(Number(v) * n * 100) / 100 : "";
    });
    const proyVenta = totalMesVenta.map((v, i) => {
      const pc = porComprarVenta[i] !== "" ? Number(porComprarVenta[i]) : 0;
      return Math.round((Number(v) + pc) * 100) / 100;
    });
    const proyVentaTon = Math.round(sum(proyVenta) * 100) / 100;
    const promMesDescRatio = computePromMesByDow(descMap, promOpts);
    let proyDescKg;
    if (monthlyFinancials.usesOctoberContract(year, month)) {
      const series = monthlyFinancials.discountSeriesFromMaps({
        year,
        month,
        corteYmd: corteYmdStr,
        corteInMonth: isCorteEnMes,
        ventaByFecha: ventaMap,
        descByFecha: descMap,
        promVenta: promMesVenta,
        promDesc: promMesDescRatio,
      });
      proyDescKg = monthlyFinancials.weightedByVenta(series, (day) => day.cdKg, (day) => day.ventaKg);
    } else {
      // TOTAL mes descuento en dinero (ratio * venta_ton) por DOW
      const totalMesDescMxn = [0, 0, 0, 0, 0, 0, 0];
      for (let day = 1; day <= lastClosedDay; day++) {
        const d = new Date(year, month - 1, day);
        const key = fmtYmd(d);
        const ratio = descMap.get(key);
        const vTon = ventaMap.get(key);
        if (ratio == null || vTon == null) continue;
        if (!Number.isFinite(Number(ratio)) || !Number.isFinite(Number(vTon))) continue;
        totalMesDescMxn[isoDow(d) - 1] += Number(ratio) * Number(vTon);
      }
      for (let i = 0; i < 7; i++) totalMesDescMxn[i] = Math.round(totalMesDescMxn[i] * 100) / 100;

      // PROM (dinero) = promRatio * promVenta
      const promDescMxn = promMesDescRatio.map((r, i) => {
        if (r === "" || promMesVenta[i] === "") return "";
        return Math.round(Number(r) * Number(promMesVenta[i]) * 100) / 100;
      });
      const porComprarDescMxn = promDescMxn.map((v, idx) => {
        const n = countRemainingDowInMonth(idx + 1);
        return v !== "" ? Math.round(Number(v) * n * 100) / 100 : "";
      });
      const proyDescMxn = totalMesDescMxn.map((v, i) => {
        const pc = porComprarDescMxn[i] !== "" ? Number(porComprarDescMxn[i]) : 0;
        return Math.round((Number(v) + pc) * 100) / 100;
      });
      proyDescKg = proyVentaTon > 0 ? Math.round((sum(proyDescMxn) / proyVentaTon) * 100) / 100 : 0;
    }

    out.set(String(p).trim(), { proy_venta_ton: proyVentaTon, proy_desc_kg: proyDescKg });
  }
  return out;
}

/**
 * Venta real del mes calendario (ton) por planta provincia.
 * Fuente: SUM(kg) en arr.ventas_diarias_cliente / 1000 (sin proyección).
 * @returns {Promise<Map<string, number>>} plant_code → venta_ton
 */
async function getVentaRealTonProvinciaByPlant(client, year, month) {
  const firstDay = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const lastDayStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const r = await client.query(
    `WITH prov_map AS (
         SELECT DISTINCT p.nombre AS prov_name, UPPER(TRIM(p.nombre)) AS key_nombre, UPPER(TRIM(COALESCE(p.clave, ''))) AS key_clave
         FROM public.plantas p
         JOIN arr.provincia_plants ap ON UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.nombre))
           OR (p.clave IS NOT NULL AND TRIM(p.clave) <> '' AND UPPER(TRIM(ap.plant_code)) = UPPER(TRIM(p.clave)))
         WHERE UPPER(TRIM(COALESCE(p.nombre, ''))) != 'CORPORATIVO' AND UPPER(TRIM(COALESCE(p.clave, ''))) != 'CORPORATIVO'
       )
       SELECT pm.prov_name AS plant_code, ROUND(SUM(v.kg) / 1000.0, 2)::numeric AS venta_ton
         FROM arr.ventas_diarias_cliente v
         JOIN prov_map pm ON UPPER(TRIM(v.plant_code)) = pm.key_nombre
            OR (pm.key_clave <> '' AND UPPER(TRIM(v.plant_code)) = pm.key_clave)
        WHERE v.fecha >= $1::date AND v.fecha <= $2::date
        GROUP BY pm.prov_name`,
    [firstDay, lastDayStr]
  );
  const out = new Map();
  for (const row of r.rows || []) {
    const code = String(row.plant_code || "").trim();
    const ton = Number(row.venta_ton);
    if (!code || !Number.isFinite(ton)) continue;
    out.set(code, ton);
  }
  return out;
}

function applyIgfDiarioAcumuladoMini(mini, byPlant) {
  const lookup = byPlant || {};
  const rows = ((mini && mini.rows) || []).map((row) => {
    const code = String((row && row.plant_code) || "").trim();
    const hit = lookup[code] || lookup[String((row && row.empresa) || "").trim()] || null;
    if (!hit || hit.margen == null || hit.hg == null) return { ...row };
    const margen = Number(hit.margen);
    const hgKg = Number(hit.hg);
    const venta = Number(row.ventaTon) || 0;
    const com = Number(row.comDesc) || 0;
    const ingreso = Math.round((margen + com - hgKg) * venta * 1000);
    const operativos = Math.round(Number(row.operativos) || 0);
    const corporativos = Math.round(Number(row.corporativos) || 0);
    const gasto = operativos + corporativos;
    const utilOperImporte = ingreso - operativos;
    const resultadoFinalImporte = utilOperImporte - corporativos;
    return {
      ...row,
      margen,
      hgKg,
      ingreso,
      operativos,
      corporativos,
      gasto,
      utilOperImporte,
      resultadoFinalImporte,
    };
  });
  const sumB = rows.reduce((sum, row) => sum + (Number(row.ventaTon) || 0), 0);
  const wAvg = (getter) => (
    sumB > 0
      ? Math.round((rows.reduce((sum, row) => sum + getter(row) * (Number(row.ventaTon) || 0), 0) / sumB) * 10000) / 10000
      : 0
  );
  const zona = {
    empresa: "Zona Provincia",
    plant_code: null,
    ventaTon: Math.round(sumB * 100) / 100,
    margen: wAvg((row) => Number(row.margen) || 0),
    comDesc: wAvg((row) => Number(row.comDesc) || 0),
    impuestos: wAvg((row) => Number(row.impuestos) || 0),
    hgKg: wAvg((row) => Number(row.hgKg) || 0),
    ingreso: rows.reduce((sum, row) => sum + (Number(row.ingreso) || 0), 0),
    operativos: rows.reduce((sum, row) => sum + (Number(row.operativos) || 0), 0),
    corporativos: rows.reduce((sum, row) => sum + (Number(row.corporativos) || 0), 0),
    gasto: rows.reduce((sum, row) => sum + (Number(row.gasto) || 0), 0),
    utilOperImporte: rows.reduce((sum, row) => sum + (Number(row.utilOperImporte) || 0), 0),
    resultadoFinalImporte: rows.reduce((sum, row) => sum + (Number(row.resultadoFinalImporte) || 0), 0),
  };
  return { ...(mini || {}), rows, zona };
}

module.exports = {
  generarDashboardArrForecast,
  getProvinciaPlantCodes,
  getPlantasZona,
  computePronosticoProyByPlant,
  computePromMesByDow,
  buildPronosticoVentaDescMaps,
  getPronosticoCorteYmdStr,
  savePronosticoMiniSnapshot,
  loadPronosticoMiniSnapshot,
  getPronosticoPlantDetail,
  loadPronosticoDiasSeleccionMap,
  resolveProyFromPlantMap,
  resolveCanonicalPlantCode,
  resolveArrClientesMesPlantCode,
  computeClientesDescuentoMes,
  getVentaRealTonProvinciaByPlant,
  applyIgfDiarioAcumuladoMini,
  SQL_COMDESC_EVIDENCE,
  mergeDiscountRates,
  loadComDescEvidence,
  getDescuentoPorKiloGrid,
  canonicalArrCanal,
  aggregateVentaDiariaPorCanal,
  aggregateDescuentoDiarioPorCanal,
  descuentoCategoriaRate,
  acumDescuentoPonderado,
  getVentaDiariaPorCanalGrid,
  getVentaDiariaClasificadaRows,
  getDescuentoDiarioPorCanalGrid,
  getDescuentoImporteClasificado,
  renderProvinciaDiariaSheets,
  appendHojaAcapulcoSemanaDow,
  assemblePronosticoProjection,
  buildPronosticoProjectionContext,
  weekdayPromAt,
  projectionForPlant,
  loadPrecioDiario,
  resolvePrecioDailySeries,
  appendPrecioWorksheet,
  resolveCanalTon,
  resolveComisionCd,
  actualExportTons,
  appendIgfMonthProjection,
  hojaA,
  hojaB,
  canonicalForecastPlantKey,
  forecastPlantAliases,
  plantsEquivalent,
  scopeProvinciaGrid,
  resolveForecastExportPlant,
  listIgfDiarioProvinciaPlants,
  igfLabelForForecastPlant,
  empresaMatchesForecastPlant,
  FMT_VENTA_TON_3,
};
