"use strict";

// Archived November 2026 layouts; deliberately not a generic spreadsheet parser.
// Only these sheets and columns were reconciled against the supplied close.
const LAYOUTS=Object.freeze({
  PUEBLA: { name:"TRASP ATS", rows:4, date:1, unit:4, liters:7, dest:9,
    header:[[2,1,"FECHA"],[2,4,"ORIGEN"],[2,9,"DESTINO"],[3,4,"UNIDAD"],[3,7,"LITROS"]] },
  SANLUIS: { name:"TRASPASOS", rows:2, date:0, unit:1, liters:2, dest:3,
    header:[[1,0,"FECHA"],[1,1,"UNIDAD"],[1,2,"LITROS"],[1,3,"DESTINO"]] },
});
function norm(x){
  return String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toUpperCase();
}
function eco(x) {
  const m=/^(?:AT[ -]?)?0*(\d{1,5})$/.exec(norm(x));
  return m && +m[1]>0 ? "AT-"+String(+m[1]).padStart(2,"0") : null;
}
function iso(x) {
  if(x instanceof Date && Number.isFinite(+x))return x.toISOString().slice(0,10);
  if(typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(+new Date(x))
     && new Date(x).toISOString().slice(0,10)===x)return x;
  return null;
}
function extractArchivedTransfers({planta,hoja,rows,padron}) {
  const spec=Object.hasOwn(LAYOUTS,planta)?LAYOUTS[planta]:null;
  if(!spec||hoja!==spec.name||!Array.isArray(rows)||!Array.isArray(padron)
     ||spec.header.some(([r,c,v])=>norm(rows[r]?.[c])!==v))throw Error("No corresponde a la hoja verificada");
  const scope=new Set(padron.map(eco));
  if(!scope.size||scope.has(null)||scope.size!==padron.length)throw Error("Padrón no verificado");
  const output=new Map(), review=[], repeats=[];
  const signatures=new Set();
  for(let i=spec.rows;i<rows.length;i++){
    const row=rows[i];
    if(!Array.isArray(row))throw Error("Fila de traspasos inválida");
    const fecha=iso(row[spec.date]), litros=row[spec.liters];
    if(!fecha||!fecha.startsWith("2026-11-")||litros==null||litros===0) continue;
    const unidad=eco(row[spec.unit]), destino=norm(row[spec.dest]);
    if(!scope.has(unidad)||!destino||!Number.isFinite(litros)||litros<0){
      review.push({fila:i+1,fecha});continue;
    }
    const sig=JSON.stringify([fecha,unidad,litros,destino]);
    if(signatures.has(sig)) repeats.push({fila:i+1,fecha,unidad});
    signatures.add(sig);
    const key=fecha+"|"+unidad, out=output.get(key)||{fecha,unidad,internoL:0};
    out.internoL+=litros;
    output.set(key,out);
  }
  return {planta,hoja,periodo:"2026-11",filas:[...output.values()],filas_por_revisar:review,posibles_repeticiones:repeats};
}

module.exports={extractArchivedTransfers};
