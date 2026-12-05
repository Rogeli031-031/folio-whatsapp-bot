"use strict";

/*
 * E9 Gas Uribe only (not HidroGas). Input is cached cell values from an
 * approved workbook, with ISO dates normalized by the trusted source loader.
 * The operational total in N is the sum of sale, bonuses, A-C and transfers.
 * It is not meter load (I), and does not imply an ARR Casa/Com split.
 */
const { buildProductividadUnidad } = require("./igf-provincia-productividad-operativa");

const schema = new Map([[1,"FECHA"],[2,"ECO"],[3,"CAP"],[9,"VENTA"],
  [10,"BON."],[11,"A-C"],[12,"TRASP"],[13,"TOTAL"]]);
const str = v => String(v ?? "").trim().toUpperCase();
const iso = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && Number.isFinite(Date.parse(v + "T00:00:00Z"))
  && new Date(v + "T00:00:00Z").toISOString().slice(0,10) === v;
const number = v => typeof v === "number" && Number.isFinite(v) && v >= 0;
const eco = v => Number.isSafeInteger(v) && v > 0 && v <= 9999;

function parseSabanaAcapulcoE9({ empresa, hoja, headers, rows, desde, corte }) {
  if (empresa !== "E9_GAS_URIBE" || hoja !== "SABANA ATS" || !Array.isArray(headers)
      || !Array.isArray(rows) || rows.length > 18000 || !iso(desde) || !iso(corte) || desde > corte
      || Array.from(schema).some(([i,h]) => str(headers[i]) !== h)) {
    throw new Error("Fuente operativa E9 no reconocida");
  }
  const entries = new Map(), duplicates = new Set(), gaps = [];
  for (let index=0; index<rows.length; index++) {
    const row = rows[index];
    if (!Array.isArray(row)) throw new Error("Fila operativa E9 inválida");
    const d = row[1], e = row[2];
    if (d == null && e == null) continue;
    if (iso(d) && (d < desde || d > corte)) continue;
    if (!iso(d) || !eco(e)) { gaps.push({ fila:index+4, motivo:"fecha_economico_invalido" }); continue; }
    const key = d+":"+e;
    if (entries.has(key) || duplicates.has(key)) {
      entries.delete(key); duplicates.add(key);
      gaps.push({ fecha:d, economico:e, motivo:"duplicado" });
      continue;
    }
    // Blank component cells are zeros only when the matching positive or
    // zero total is itself present and reconciles to those components.
    const parts = row.slice(9,13);
    const n = row[13];
    const ok = number(n) && parts.length===4 && parts.every(x=>x==null || number(x))
      && Math.abs(n-parts.reduce((total,x)=>total+(x??0),0))<0.01;
    if (!ok) gaps.push({ fecha:d, economico:e, motivo:"salidas_no_conciliadas" });
    const capacity = number(row[3]) && row[3]>0 && row[3]<=50000 ? row[3] : null;
    entries.set(key,{ fecha:d, economico:e, fisicoL:ok?n:null,
      capacidadNominalL:capacity, detalle_operativo:ok?{
        venta_l:parts[0]??0, bonificaciones_l:parts[1]??0,
        ac_l:parts[2]??0, traspasos_todos_l:parts[3]??0,
      }:null });
  }
  return { entries, gaps };
}

function buildAcapulcoE9({ padronEconomicos, calendario, ...source }) {
  if (!Array.isArray(padronEconomicos) || !padronEconomicos.length
      || !padronEconomicos.every(eco) || new Set(padronEconomicos).size !== padronEconomicos.length
      || !Array.isArray(calendario) || !calendario.length) throw Error("Padrón o calendario E9 inválido");
  const {entries,gaps} = parseSabanaAcapulcoE9(source);
  const padron = new Set(padronEconomicos);
  const grouped = new Map(padronEconomicos.map(e=>[e,[]]));
  for (const item of entries.values()) {
    if (!padron.has(item.economico)) {
      gaps.push({ fecha:item.fecha, economico:item.economico, motivo:"fuera_padron" });
      continue;
    }
    grouped.get(item.economico).push(item);
  }
  const units = [...grouped].sort(([a],[b])=>a-b).map(([eco,items]) => {
    const capacities = new Set(items.map(v=>v.capacidadNominalL).filter(v=>v!=null));
    if (capacities.size>1) gaps.push({ economico:eco, motivo:"capacidad_variable" });
    return buildProductividadUnidad({ unidad:"AT-"+String(eco).padStart(2,"0"),
      desde:source.desde, corte:source.corte, modo:"SABANA_FISICA", calendario,
      capacidadNominalL:capacities.size===1?[...capacities][0]:null,
      dias:items.map(({fecha,fisicoL})=>({fecha,fisicoL})) });
  });
  return { planta:"ACAPULCO", empresa:"E9_GAS_URIBE", unidades:units, incidencias:gaps };
}

module.exports = { parseSabanaAcapulcoE9, buildAcapulcoE9 };
