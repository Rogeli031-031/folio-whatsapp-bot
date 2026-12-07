'use strict';

// Verified December roster (E9 PARQUE VEHICULAR and Director corrections).
// AT-005 transferred to Tehuacán; AT-026 is not in the fleet.
const roster=Object.freeze([3,4,6,10,11,12,13,16,18,20,21,22,23,24,28,29,30,33,35,36,37,38,39,40,41,42,43]
 .map(n=>'AT-'+String(n).padStart(3,'0')));
const excluded=Object.freeze(['AT-005','AT-026']);
const aliases=Object.freeze({
 'BOULEVARD (HIDROGAS)':'BOULEVARD','TOLVA (HIDROGAS)':'TOLVA',
 'PEDREGOSO (HIDROGAS)':'PEDREGOSO','VACACIONAL B2':'VACACIONAL'
});
const unrated=Object.freeze({'ZAPAGAS':'ZAPAGAS','PT-033':'PT-033 POR ASIGNAR'});
// Reports by actual report date, not estimated time in the shop (E9, Dec 1–5).
const e9ByDay=Object.freeze({
 '2026-12-01':[6,10,12,13,18,20,24,33,35,36],
 '2026-12-02':[12,13,18,20,24,30,33,35,36],
 '2026-12-03':[12,13,18,20,24,30,33,35,36],
 '2026-12-04':[10,12,13,18,20,24,30,33,35,36],
 '2026-12-05':[12,13,18,20,24,30,33,35,36],
});
const observations=Object.freeze({
 'AT-016':'Detenida por documentación. Factura conseguida; placas en trámite.',
 'AT-036':'En taller. Posible falla de turbo, pendiente de confirmar.',
});
const stationsNotes=Object.freeze([
 'Boulevard B1 y Boulevard (Hidrogas) son una sola estación. El ARR no distingue la venta a crédito; conciliar con los folios sin sumar ventas no verificadas.',
 'San Luis Acatlán, Constituyentes, Retorno y La Libertad: pendientes de reubicación. La Libertad es distinta de Libertadores.',
 'Cruz Grande estuvo cerrada por falta de carburador. Ya se consiguió y la venta a FEMSA se realiza en esa estación (comentario operativo).',
 'PT-033 es una cilindrera: su volumen de carburación se incluye una vez en el total, pendiente de identificar la estación que lo surtió. No es una estación adicional.',
]);
function decemberProfile(plant,year,month){
 return plant==='Acapulco'&&year===2026&&month===12?{roster,excluded,aliases,unrated,observations,stationsNotes}:null;
}
function markVerifiedWorkshop(model,workshop){
 const dated=new Map();
 for(const [date,units] of Object.entries(e9ByDay)){
  if(date>model.cutoff)continue;
  for(const n of units){
   const eco='AT-'+String(n).padStart(3,'0');
   const ds=dated.get(eco)||new Set();
   ds.add(date);dated.set(eco,ds);
  }
 }
 const fromDb=new Map(workshop.model.trucks.filter(x=>x.workshop).map(x=>[x.label,x.workshop]));
 return {...model,trucks:model.trucks.map(x=>{
  const db=fromDb.get(x.label);
  const days=[...new Set([...(dated.get(x.label)||[]),...(db?.days||[])])].filter(d=>d<=model.cutoff).sort();
  return days.length?{...x,workshop:{days,wholeDays:[],latest:db?.latest||{}}}:x;
 })};
}
module.exports={decemberProfile,markVerifiedWorkshop};
