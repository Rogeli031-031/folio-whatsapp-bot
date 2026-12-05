"use strict";
const NOV = /^AT[ -]?0*(\d{1,5})$/;
const ASSIGN = new Set(["MORELOS","YAUTEPEC","IGUALA"]);
const norm = x=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toUpperCase();
const iso = n=>"2026-11-"+String(n).padStart(2,"0");
const business = n=>n!==16 && new Date(iso(n)).getUTCDay()!==0;

function readMorelosAvailability(worksheet, rows) {
  if(worksheet!=="Noviembre"||!Array.isArray(rows)||!Array.isArray(rows[3])||!Array.isArray(rows[4])
    ||norm(rows[3][2])!=="PLANTA"||norm(rows[3][3])!=="TIPO"||norm(rows[3][4])!=="ECO")
    throw Error("Formato de disponibilidad no verificado");
  for(let n=1;n<=30;n++)if(rows[4][10+n]!==n)throw Error("El calendario de la bitácora está incompleto");
  const units=new Map(), dias=[];
  for(let i=5;i<rows.length;i++){
    const row=rows[i];
    if(!Array.isArray(row))throw Error("Fila de bitácora inválida");
    if(!["PIPA","AUTOTANQUE"].includes(norm(row[3])))continue;
    const assign=norm(row[2]);
    if(!ASSIGN.has(assign))continue;
    const match=NOV.exec(norm(row[4]));
    if(!match||+match[1]<=0)throw Error("Económico en bitácora no válido");
    const eco="AT-"+String(+match[1]).padStart(2,"0");
    if(units.has(eco))throw Error("Económico repetido en bitácora");
    units.set(eco,assign);
    for(let n=1;n<=30;n++){
      const raw=norm(row[10+n]);
      // T is a daily workshop observation. The productivity model separately
      // requires a reconciled zero-movement day before dropping that date.
      const taller=raw==="T"?"COMPLETO_FUERA":(["O","D","N"].includes(raw)?"NO_COMPLETO":"SIN_EVIDENCIA");
      dias.push({unidad:eco,fecha:iso(n),taller});
    }
  }
  if(!units.size)throw Error("No hay padrón de pipas en esta bitácora");
  return {planta:"MORELOS",periodo:"2026-11",unidades:[...units].map(([unidad,asignacion])=>({unidad,asignacion})),
    calendario:Array.from({length:30},(_,i)=>i+1).filter(business).map(iso),dias};
}

module.exports={readMorelosAvailability};
