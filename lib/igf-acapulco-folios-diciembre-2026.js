'use strict';

// Manually reconciled against the E9 workshop reports. Keep categories separate:
// a shared eco, amount, or repair family alone does not establish a repair link.
const rules={
 'AT-012': [['E9','2026-10','repair',/reparaci[oó]n de motor/i,'Media reparación de motor']],
 'AT-020': [['E9','2026-11','repair',/ligas.*distribuci[oó]n/i,'Ligas de tapa de distribución']],
 'AT-024': [
  ['E9','2026-12','repair',/monoblock/i,'Monoblock de motor'],
  ['E9','2026-12','repair',/reparaci[oó]n de motor/i,'Media reparación y filtros'],
  ['E9','2026-10','history',/reparaci[oó]n de motor/i,'Media reparación; no sumar con diciembre'],
  ['E9','2026-10','history',/monoblock/i,'Monoblock; no sumar con diciembre'],
  ['ACAPULCO','2026-10','history',/anticongelante/i,'Intervención anterior; no sumar'],
 ],
 'AT-033': [
  ['E9','2026-09','review',/cabeza de motor/i,'Cabeza de motor; confirmar vigencia'],
  ['ACAPULCO','2026-10','review',/cabeza de motor/i,'Cabeza de motor; confirmar vigencia'],
 ],
 'AT-036': [['E9','2026-11','tow',/gr[uú]a/i,'Grúa, no reparación del turbo']],
 'AT-013': [['ACAPULCO','2026-11','review',/collar[ií]n/i,'Refacciones mixtas; validar vínculo con el clutch']],
 'AT-018': [['ACAPULCO','2026-10','history',/suspensi[oó]n/i,'Suspensión; distinto de pintura y faldón']],
 'AT-035': [['E9','2026-09','history',/motor remanofacturado/i,'Motor; distinto de la caja de velocidades']],
};
const query=`SELECT p.clave, f.folio_codigo, f.unidad, COALESCE(f.concepto, f.descripcion) AS concepto,
 COALESCE(f.importe, f.monto)::text AS importe, f.estatus,
 COALESCE(f.fecha_creacion,f.creado_en)::date::text AS fecha
 FROM public.folios f JOIN public.plantas p ON p.id=f.planta_id
 LEFT JOIN public.categorias cat ON cat.id=f.categoria_id
 WHERE p.clave IN ('E9','ACAPULCO') AND (lower(cat.clave)='taller' OR lower(f.categoria)='taller')
   AND NOT COALESCE(f.solo_zp_ad,false) AND NOT COALESCE(f.override_planta,false)
   AND substring(upper(trim(f.unidad)) from '^AT[- ]?0*([1-9][0-9]{0,3})$')=ANY($1::text[])
   AND COALESCE(f.fecha_creacion,f.creado_en)::date BETWEEN DATE '2026-09-01' AND $2::date
 ORDER BY f.folio_codigo`;
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);
async function readDecemberFolios(client,cutoff){
 if(typeof cutoff!=='string'||!/^2026-12-\d{2}$/.test(cutoff))throw new Error('Fuera del alcance de folios de Acapulco');
 const {rows}=await client.query(query,[Object.keys(rules).map(eco=>String(Number(eco.slice(3)))),cutoff]);
 const byEco=new Map(), counts=new Map(), matched=new Map();
 for(const row of rows)counts.set(row.folio_codigo,(counts.get(row.folio_codigo)||0)+1);
 for(const row of rows){
  if(!/^F-\d{6}-\d+$/.test(row.folio_codigo||'')||counts.get(row.folio_codigo)!==1||
     !validDate(row.fecha)||row.fecha>cutoff)continue;
  const candidate=/^AT[ -]*0*(\d+)$/i.exec(String(row.unidad??'').trim());
  if(!candidate)continue;
  const eco='AT-'+candidate[1].padStart(3,'0');
  const rulesForEco=rules[eco]||[];
  const i=rulesForEco.findIndex(([company,period,,pattern])=>company===row.clave&&row.fecha.startsWith(period+'-')&&pattern.test(String(row.concepto??'')));
  if(i<0)continue;
  const amount=row.importe==null||String(row.importe).trim()===''?null:Number(row.importe);
  if(amount!==null&&(!Number.isFinite(amount)||amount<0))continue;
  const status=/^[A-Z0-9_]{1,40}$/.test(row.estatus||'')?row.estatus:null;
  const key=eco+':'+i;
  const list=matched.get(key)||[];
  list.push({eco,code:row.folio_codigo,kind:rulesForEco[i][2],label:rulesForEco[i][3],amount,status,createdAt:row.fecha});
  matched.set(key,list);
 }
 for(const list of matched.values())for(const {eco,...f} of list){
  if(list.length>1&&f.kind==='repair'){f.kind='review';f.label+='; más de un folio coincide.';}
  const all=byEco.get(eco)||[];all.push(f);byEco.set(eco,all);
 }
 return byEco;
}
module.exports={readDecemberFolios};
