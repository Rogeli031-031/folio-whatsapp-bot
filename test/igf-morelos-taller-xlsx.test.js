'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const ExcelJS=require('exceljs');
const {parseWorkbook}=require('../lib/igf-morelos-taller-xlsx');
const labels=['NUM DE AT','MARCA','MODELO','CAPACIDAD','FECHA DE INGRESO A TALLER.','FALLA PRESENTADA','REPARABLE / NO REPARABLE','REQUERIMIENTO','COSTO DE REPARACION','APOYO/PTTO','FECHA Y AVANCE','FECHA DE SALIDA','RUTA DE LA UNIDAD','QUE UNIDAD CUBRE','OBSERVACIONES.','CUENTA CON APOYO','MONTO DE APOYO'];
async function fixture(mutator){
 const w=new ExcelJS.Workbook(),s=w.addWorksheet('REPORTE TALLER ');
 w.addWorksheet('PARQUE VEHICULAR').getCell('B8').value='AT777';
 s.getCell('B6').value='Empresa: Gas Titanium';
 s.getCell('I6').value='Fecha: 27 Noviembre 2026';
 s.getCell('A8').value='TALLER MENOR';
 s.getRow(9).values=[null,...labels];
 s.getRow(10).values=[null,'PT01','FICTICIA',2020,'Cilindros',new Date('2026-11-20'),'Falla A','REPARABLE','Prueba A',700,'PTTO','',new Date('2026-11-26')];
 s.getCell('I15').value='TOTAL TALLER MENOR:';
 s.getRow(18).values=[null,...labels];
 s.getRow(20).values=[null,...labels.slice(0,10)];
 s.getRow(22).values=[null,'AT201','FICTICIA',2021,5000,new Date('2026-11-21'),'Falla B','REPARABLE','Prueba B',12,'APOYO','',new Date('2026-12-07')];
 s.getCell('I35').value='TOTAL TALLER MAYOR:';
 s.getCell('A37').value='PROCESO DE BAJA';
 s.getCell('B37').value='NUM DE AT';
 s.getCell('A42').value='TALLER MAYOR';
 if(mutator)mutator(s,w);
 return Buffer.from(await w.xlsx.writeBuffer());
}
module.exports={fixture};
if (require.main===module) {
 test('distingue menores, mayores, cilindros y salidas anotadas sin convertirlas en efectivas',async()=>{
  const p=await parseWorkbook(await fixture());
  assert.equal(p.sourceDate,'2026-11-27');
  assert.equal(p.unitCount,2);
  assert.deepEqual(p.records.map(r=>[r.kind,r.section,r.repairCost,r.exit,r.exitTiming]), [
   ['Cilindrera','Menor',700,null,'anotada_al_corte'],['Autotanque','Mayor',12,null,'posterior_al_corte']
  ]);
  assert.equal(p.records[0].capacityL,null);
 });
 test('rechaza otra empresa, fecha errónea, baja no soportada y detalle sin eco',async()=>{
  for(const [cell,value,code] of [
   ['B6','Empresa: Otra Planta','PLANT_NOT_VERIFIED'],['I6','Fecha: 31 Noviembre 2026','WORKBOOK_LAYOUT'],
   ['B38','AT202','WORKBOOK_LAYOUT'],['J11',200,'ROW_WITHOUT_UNIT']
  ])await assert.rejects(()=>fixture(s=>{s.getCell(cell).value=value;}).then(parseWorkbook),{code});
 });
 test('preserva reparaciones de una unidad repetida sin duplicar el conteo',async()=>{
  const p=await parseWorkbook(await fixture(s=>{s.getCell('B23').value='AT-201';}));
  assert.equal(p.unitCount,2);
  assert.equal(p.records.length,3);
  assert.ok(p.warnings.some(w=>w.code==='DUPLICATE_UNIT'));
 });
}
