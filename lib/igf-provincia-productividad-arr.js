"use strict";
const {requireVerifiedSource}=require("./igf-acapulco-productividad");
const REPORT_SQL = `
WITH sales AS (
 SELECT fecha,cliente_norm,canal,subcanal,sum(kg) kg
 FROM arr.ventas_diarias_cliente
 WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date GROUP BY 1,2,3,4
), pdv AS (
 SELECT fecha,cliente_norm,canal,subcanal,unidad_candidata,estado_pdv,kg
 FROM arr.ventas_diarias_pdv
 WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date
), pdv_by_key AS (
 SELECT fecha,cliente_norm,canal,subcanal,sum(kg) kg FROM pdv GROUP BY 1,2,3,4
), audit AS (
 SELECT count(*) FILTER (WHERE s.kg IS DISTINCT FROM p.kg) unmatched_keys,
        count(*) FILTER (WHERE s.fecha IS NOT NULL) legacy_keys,
        count(DISTINCT s.fecha) observed_days
 FROM sales s FULL JOIN pdv_by_key p USING(fecha,cliente_norm,canal,subcanal)
)
SELECT unmatched_keys::int, legacy_keys::int,observed_days::int,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('fecha',p.fecha::text,'canal',p.canal,'subcanal',p.subcanal,
 'unidad_candidata',p.unidad_candidata,'estado_pdv',p.estado_pdv,'kg',p.kg::text)
 ORDER BY p.fecha,p.subcanal,p.unidad_candidata,p.estado_pdv) FROM (
 SELECT fecha,canal,subcanal,unidad_candidata,estado_pdv,sum(kg) kg
 FROM pdv
 WHERE (canal='Casa' AND subcanal='Autotanque')
    OR (canal='Comisionista' AND subcanal IN ('Autotanque','Carburación'))
 GROUP BY 1,2,3,4,5
 ) p),'[]'::jsonb) rows
FROM audit;
`;
const UNIT=/^AT-[0-9]{1,5}$/i;
const EXACT_ARR=Object.freeze({MORELOS:"Morelos", PUEBLA:"Puebla", SANLUIS:"San Luis",
  TEHUACAN:"Tehuacan", QUERETARO:"Queretaro", ACAPULCO:"Acapulco"});
const PROFILE=Object.freeze({
  MORELOS:{casa:new Set(["Autotanque"]),com:new Set(["Autotanque","Carburación"])},
  PUEBLA:{casa:new Set(["Autotanque"]),com:new Set(["Autotanque","Carburación"])},
  SANLUIS:{casa:new Set(["Autotanque"]),com:new Set(["Autotanque","Carburación"])},
});
function eco(v){
  if(typeof v!=="string"||!UNIT.test(v))return null;
  const number=Number(v.slice(3));
  return number>0 ? "AT-"+String(number).padStart(2,"0") : null;
}
function validDay(d) {
  if(typeof d!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
  const v=new Date(d);
  return Number.isFinite(+v)&&v.toISOString().slice(0,10)===d;
}

// A verified, single-company dispatch only. The source query returns grouped
// unit rows after separately reconciling full ARR/PDV ledger grain; this helper
// never yields customer names, pdv_original, or operator information.
async function loadProductivitySales(client,{planta,corte,padron}) {
  if(!Object.hasOwn(PROFILE,planta)||!validDay(corte)||!Array.isArray(padron))
    throw Error("No hay perfil de venta por unidad validado para esta consulta");
  const known=new Set(padron.map(eco));
  if(known.has(null)||known.size===0||known.size!==padron.length)throw Error("Padrón ambiguo");
  const from=corte.slice(0,7)+"-01";
  const {rows}=await client.query(REPORT_SQL,[EXACT_ARR[planta],from,corte]);
  let facts;
  try { facts=requireVerifiedSource(rows[0],corte); }
  catch(error) {
    if(error.code!=="IGF_PRODUCTIVITY_COVERAGE")throw error;
    throw Object.assign(Error("El volumen ARR por punto de venta no concilia o tiene días sin cobertura al corte."),{code:error.code});
  }
  const totals=new Map(), misses=new Map();
  const profile=PROFILE[planta];
  for(const point of facts){
    const key=point.canal==="Casa" && profile.casa.has(point.subcanal) ? "casaKg"
     : point.canal==="Comisionista" && profile.com.has(point.subcanal) ? "comisionistaKg" : null;
    if(!key)continue;
    const kg=Number(point.kg);
    if(!validDay(point.fecha)||point.fecha<from||point.fecha>corte||!Number.isFinite(kg))
      throw Error("Registro ARR no conciliable");
    const unit=point.estado_pdv==="unidad_candidata" ? eco(point.unidad_candidata):null;
    if(!unit||!known.has(unit)){
      const gap=misses.get(point.fecha)||{fecha:point.fecha,casa_kg_sin_atribuir:0,comisionista_kg_sin_atribuir:0};
      gap[key==="casaKg"?"casa_kg_sin_atribuir":"comisionista_kg_sin_atribuir"]+=kg;
      misses.set(point.fecha,gap);
      continue;
    }
    const k=unit+"|"+point.fecha;
    const r=totals.get(k)||{unidad:unit,fecha:point.fecha,casaKg:0,comisionistaKg:0};
    r[key]+=kg;
    totals.set(k,r);
  }
  return {planta,desde:from,corte,cobertura:"ARR_PDV_CONCILIADO", kg_por_litro:0.54,
    filas:[...totals.values()].map((r)=>({unidad:r.unidad,fecha:r.fecha,casaL:r.casaKg<0?null:r.casaKg/0.54,
      comisionistaL:r.comisionistaKg<0?null:r.comisionistaKg/0.54})),
    kilos_sin_atribuir:[...misses.values()]};
}
module.exports={loadProductivitySales};
