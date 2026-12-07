'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const ExcelJS=require('exceljs');
const {appendAcapulcoIgfProductivity}=require('../lib/igf-acapulco-productividad');

const day=n=>'2026-12-0'+n;
const at=(n,d,kg)=>({fecha:day(d),canal:'Casa',subcanal:'Autotanque',pdv_original:'AT-'+n,unidad_candidata:'AT-'+n,estado_pdv:'unidad_candidata',kg});
const est=(pdv_original,d,kg)=>({fecha:day(d),canal:'Casa',subcanal:'Carburación',pdv_original,estado_pdv:'texto_sin_resolver',kg});
test('December download keeps financial tabs and merges stations, without forecasting workshop days',async()=>{
 const w=new ExcelJS.Workbook(),original=w.addWorksheet('IGF ORIGINAL');
 original.getCell('A1').value={formula:'2+2',result:4};
 const rows=[at('004',1,6210),at('005',1,54),at('026',1,54),at('036',7,54),
   est('BOULEVARD B1',1,54),est('BOULEVARD (HIDROGAS)',2,108),est('VACACIONAL B2',2,54),
   est('ZAPAGAS B1',1,54),est('ZAPATA B1',1,108),est('PT-033',3,100)];
 await appendAcapulcoIgfProductivity(w,{query:async()=>({rows:[{legacy_keys:15,unmatched_keys:0,observed_days:6,rows}]})},{
  plant:'Acapulco',year:2026,month:12,isIgfDiario:true,uploadDay:day(7),now:new Date(day(7)+'T20:00Z')});
 const z=new ExcelJS.Workbook();await z.xlsx.load(await w.xlsx.writeBuffer());
 assert.equal(z.worksheets.length,9);
 assert.equal(z.worksheets[8].getCell('A1').result,4);
 const p=z.getWorksheet('PIPAS RESUMEN'),e=z.getWorksheet('EST RESUMEN');
 assert.match(p.getCell('D4').text,/27 PIPAS/);
 assert.equal(p.getCell('H39').result,11500);
 assert.equal(p.getCell('H44').value,null);
 assert(Math.abs(e.getCell('H39').result-(700+100/.54))<1e-7);
 const c=z.getWorksheet('PIPAS TIPO C'),cols={};
 c.getRow(11).eachCell((cell,col)=>{cols[cell.text]=col;});
 assert(!cols['AT-005']&&!cols['AT-026']);
 assert.equal(c.getCell(13,cols['AT-036']).fill.fgColor.argb,'FFFFD966');
 assert.equal(c.getCell(13,cols['AT-016']).value,0);
 assert.notEqual(c.getCell(13,cols['AT-016']).fill.fgColor.argb,'FFFFD966');
 assert.equal(c.getCell(19,cols['AT-036']).value,null);
 assert.notEqual(c.getCell(19,cols['AT-036']).fill.fgColor.argb,'FFFFD966');
 const stations=z.worksheets.slice(5,8).flatMap(sh=>sh.getRow(5).values);
 assert.equal(stations.filter(x=>x==='BOULEVARD').length,1);
 assert(!stations.includes('ZAPATA 2'));
});

test('December folios honor the existing permission and keep repair, history, validation and towing separate',async()=>{
 const codes=['F-202610-999','F-202611-998','F-202612-997','F-202610-996','F-202611-995','F-202609-994','F-202612-993','F-202610-992','F-202610-991'];
 const folios=[
  [0,'AT-12','E9','Media reparación de motor','2026-10-29'],
  [1,'AT-20','E9','Ligas de tapa de distribución','2026-11-23'],
  [2,'AT-24','E9','Monoblock','2026-12-03'],
  [3,'AT-24','E9','Monoblock','2026-10-29'],
  [4,'AT-36','E9','Servicio de grúa','2026-11-26'],
  [5,'AT-33','E9','Cabeza de motor','2026-09-11'],
  [6,'AT-24','E9','Monoblock','2026-12-07'], // After cutoff.
  [7,'AT-12','ACAPULCO','Media reparación de motor','2026-10-29'], // Not the verified company.
  [8,'AT-12','E9','Llantas','2026-10-29'], // Not the verified type.
 ].map(([i,unidad,clave,concepto,fecha])=>({folio_codigo:codes[i],unidad,clave,concepto,fecha,importe:'1234.50',estatus:'PENDIENTE_APROB_ZP'}));
 for(const allowed of [false,true]){
  const w=new ExcelJS.Workbook();w.addWorksheet('IGF ORIGINAL').getCell('A1').value=4;
  let queries=0;
  await appendAcapulcoIgfProductivity(w,{query:async(sql)=>{
   if(!sql.includes('public.folios'))return {rows:[{legacy_keys:1,unmatched_keys:0,observed_days:6,rows:[at('004',1,6210)]}]};
   assert(allowed);queries++;
   assert.match(sql,/NOT COALESCE\(f.solo_zp_ad,false\)/);assert.match(sql,/NOT COALESCE\(f.override_planta,false\)/);
   return {rows:folios};
  }},{plant:'Acapulco',year:2026,month:12,isIgfDiario:true,uploadDay:day(7),now:new Date(day(7)+'T20:00Z'),showWorkshopFolios:allowed});
  assert.equal(queries,Number(allowed));
  const z=new ExcelJS.Workbook();await z.xlsx.load(await w.xlsx.writeBuffer());
  const c=z.getWorksheet('PIPAS TIPO C'),cols={};c.getRow(11).eachCell((x,col)=>{cols[x.text]=col;});
  const cell=(eco,row)=>c.getCell(row,cols[eco]).text;
  const p=z.getWorksheet('PIPAS RESUMEN');
  assert.equal(p.getCell('H39').result,11500);
  assert.equal(z.worksheets[8].getCell('A1').value,4);
  if(!allowed){assert(c.getRow(4).hidden);assert(!cell('AT-012',4).includes(codes[0]));continue;}
  assert.equal(c.getRow(4).hidden,false);
  assert(cell('AT-012',4).includes(codes[0]));assert(!cell('AT-012',4).includes(codes[7])&&!cell('AT-012',4).includes(codes[8]));
  assert(cell('AT-020',6).includes('Pend. aprobación ZP'));
  assert(cell('AT-024',4).includes(codes[2])&&!cell('AT-024',4).includes(codes[6]));assert(cell('AT-024',9).includes('Histórico: '+codes[3]));
  assert(!cell('AT-036',4).includes(codes[4]));assert(cell('AT-036',9).includes('Grúa: '+codes[4]));
  assert(!cell('AT-033',4).includes(codes[5]));assert(cell('AT-033',9).includes('Por validar: '+codes[5]));
  assert.equal(cell('AT-016',4),'Trámite de placas');
  assert.equal(c.getCell(19,cols['AT-036']).value,null);
 }
});
