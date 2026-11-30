'use strict';
const assert=require('node:assert/strict'),test=require('node:test'), fs=require('node:fs');
const ExcelJS=require('exceljs');
const {parseWorkbook}=require('../lib/igf-san-luis-taller-xlsx');
const header=['NUM DE AT','MARCA','MODELO','CAPACIDAD','FECHA DE INGRESO A TALLER.','FALLA PRESENTADA','REPARABLE / NO REPARABLE','REQUERIMIENTO','COSTO DE REPARACION','APOYO/PTTO','FECHA DE SALIDA','DIAS EN TALLER','KILOMETRAJE','RUTA DE LA UNIDAD','QUE UNIDAD CUBRE','OBSERVACIONES.'];
async function fixture(tweak=()=>{}){
 const w=new ExcelJS.Workbook();w.addWorksheet('PARQUE VEHICULAR').getCell('B11').value='AT-999';
 const s=w.addWorksheet('REPORTE TALLER ');
 s.getCell('B6').value='EMPRESA:  GAS TOMZA DE MEXICO SA DE CV SLP';
 s.getCell('I6').value=new Date('2026-11-27');s.getCell('P6').value=0;
 s.getCell('B8').value='REPORTE DE UNIDADES EN TALLER';
 s.getRow(9).values=['TALLER MENOR',...header];s.getRow(21).values=['TALLER MAYOR',...header];
 s.getCell('I18').value='TOTAL TALLER MENOR:';s.getCell('I31').value='TOTAL TALLER MAYOR:';
 s.getCell('BE10').value='Calendario no importado';
 s.getRow(11).values=[undefined,'AT-1',undefined,undefined,undefined,new Date('2026-11-25'),'Falla de prueba',undefined,undefined,'PTE',undefined,'PTE',-2];
 s.getRow(22).values=[undefined,'S-2',undefined,undefined,undefined,new Date('2026-11-26'),'Falla de prueba',undefined,undefined,220,undefined,new Date('2026-12-04'),{formula:'1/0',result:{error:'#DIV/0!'}}];
 tweak(s,w);return Buffer.from(await w.xlsx.writeBuffer());
}
module.exports={fixture};
if(require.main===module){
 test('San Luis conserva secciones y avisa importe y salida no verificados',async()=>{
  const r=await parseWorkbook(await fixture());
  assert.equal(r.sourceDate,'2026-11-27');assert.equal(r.unitCount,2);assert.equal(r.printedTotal,0);assert.equal(r.calculatedTotal,220);
  assert.deepEqual(r.records.map(x=>[x.kind,x.section,x.repairCost,x.exit,x.reportedDays]),[['Autotanque','Menor',null,null,null],['Cilindrera','Mayor',220,null,null]]);
  assert.equal(r.records[1].exitTiming,'posterior_al_corte');
  for(const code of ['REPAIR_COST_PENDING','INVALID_REPORTED_DAYS','REPAIR_TOTAL_MISMATCH','EXIT_AFTER_CUTOFF'])assert.ok(r.warnings.some(x=>x.code===code),code);
 });
 test('San Luis valida empresa, columnas y datos sin unidad',async()=>{
  for(const edit of [s=>s.getCell('B6').value='EMPRESA: GAS TITANIUM',s=>s.getCell('Q9').value='Otra',s=>s.getCell('B11').value=null,s=>s.getCell('J11').value=-1,s=>s.getCell('L22').value={formula:'TODAY()'},s=>s.getCell('I6').value='fecha incorrecta',(s,w)=>w.addWorksheet('REPORTE TALLER')]){
   await assert.rejects(parseWorkbook(await fixture(edit)),{status:422});
  }
 });
 test('original privado de San Luis 30 de noviembre',{skip:!process.env.SLP_NOV30_XLSX},async()=>{
  const r=await parseWorkbook(fs.readFileSync(process.env.SLP_NOV30_XLSX));
  assert.equal(r.sourceDate,'2026-11-30');assert.equal(r.records.length,11);
  assert.equal(r.unitCount,11);assert.equal(r.records.filter(x=>x.kind==='Autotanque').length,4);
  assert.equal(r.records.filter(x=>x.kind==='Cilindrera').length,7);
  assert.equal(r.records.find(x=>x.unit==='S-101').repairCost,null);
  assert.equal(r.calculatedTotal,1055749.60);assert.equal(r.printedTotal,997749.60);
  assert.ok(r.records.every(x=>x.exit===null));
 });
}
