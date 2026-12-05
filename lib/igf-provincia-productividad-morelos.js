"use strict";

// Loader-side adapter. Never accepts a user-selected worksheet or source name.
// Use only for the Gas Titanium/Morelos layout verified at the Nov 2026 close.
const MODELO = "MORELOS_TRASPASOS_CIERRE_2026_11";
const FIRST = "2026-11-01";
const LAST = "2026-11-30";

function canonicalCode(v) {
  const match = /^(?:A\s*\.?\s*T\s*\.?[\s-]*)?0*(\d{1,5})$/i.exec(String(v ?? "").trim());
  if (!match || Number(match[1]) === 0) return null;
  return "AT-" + String(Number(match[1])).padStart(2, "0");
}
function norm(x) {
  return String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim().replace(/\s+/g, " ").toUpperCase();
}
function normalizedDate(value) {
  if (value instanceof Date && Number.isFinite(+value)) return value.toISOString().slice(0,10);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(+new Date(value))
      && new Date(value).toISOString().slice(0,10) === value) return value;
  return null;
}
function parseMorelosTransfers(rows, economics) {
  if (!Array.isArray(rows) || !Array.isArray(rows[0]) || !Array.isArray(rows[1]) || !Array.isArray(economics))
    throw Error("Formato de traspasos incompleto");
  const h1=rows[0], h2=rows[1];
  if (norm(h1[1])!=="FECHA" || norm(h1[2])!=="ORIGEN" || norm(h1[5])!=="DESTINO" || norm(h2[6])!=="LITROS")
    throw Error("No corresponde al layout de traspasos de Morelos");
  const allowed = new Set(economics.map(canonicalCode));
  if (allowed.has(null) || allowed.size !== economics.length || allowed.size === 0)
    throw Error("Padrón por económico inválido");
  const facts=new Map(), unresolved=[];
  let duplicateSignatures=new Set(), repeats=[];
  for(let i=2; i<rows.length; i++){
    const row=rows[i];
    if (!Array.isArray(row)) throw Error("Fila inválida");
    const date=normalizedDate(row[1]), litros=row[6];
    if (!date || date<FIRST || date>LAST || litros==null || litros===0) continue;
    const label=norm(row[9]);
    if (/^VENTA COMISIONISTA(?:\s|$)/.test(label)) continue;
    const eco=canonicalCode(row[2]), destination=norm(row[5]);
    if (!allowed.has(eco) || !destination || typeof litros!=="number" || !Number.isFinite(litros) || litros<0) {
      unresolved.push({fila:i+1,fecha:date}); continue;
    }
    // Repeated-looking rows are surfaced, not silently dropped: they may reflect two trips.
    const sig=JSON.stringify([eco,date,destination,litros,label]);
    if (duplicateSignatures.has(sig)) repeats.push({fila:i+1,fecha:date,unidad:eco});
    duplicateSignatures.add(sig);
    const key=eco+"|"+date;
    const f=facts.get(key)||{unidad:eco,fecha:date,internoL:0};
    f.internoL+=litros;
    facts.set(key,f);
  }
  return { fuente:MODELO, filas:[...facts.values()], filas_por_revisar:unresolved, posibles_repeticiones:repeats };
}

module.exports={parseMorelosTransfers};
