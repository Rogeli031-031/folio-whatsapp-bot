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
