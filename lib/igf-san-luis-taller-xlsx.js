'use strict';
const {inflateRawSync}=require('node:zlib');
const fail=code=>{throw Object.assign(new Error(code),{code,status:422});};
// Same bounded archive validation as Acapulco; no dependency on its layout.
function assertXlsxBytes(buffer){
 if(buffer.length<22||buffer.length>2000000)fail('INVALID_XLSX');
 let end=-1;
 for(let i=buffer.length-22;i>=Math.max(0,buffer.length-65557);i--){
  if(buffer.readUInt32LE(i)===0x06054b50&&i+22+buffer.readUInt16LE(i+20)===buffer.length){end=i;break;}
 }
 if(end<0||buffer.readUInt16LE(end+4)||buffer.readUInt16LE(end+6))fail('INVALID_XLSX');
 const entries=buffer.readUInt16LE(end+10), bytes=buffer.readUInt32LE(end+12), offset=buffer.readUInt32LE(end+16);
 if(!entries||entries>160||entries!==buffer.readUInt16LE(end+8)||offset+bytes!==end)fail('INVALID_XLSX');
 const names=new Set(), segments=[];let pos=offset,total=0;
 for(let i=0;i<entries;i++){
  if(pos+46>end||buffer.readUInt32LE(pos)!==0x02014b50)fail('INVALID_XLSX');
  const flags=buffer.readUInt16LE(pos+8), method=buffer.readUInt16LE(pos+10), size=buffer.readUInt32LE(pos+24), n=buffer.readUInt16LE(pos+28), ext=buffer.readUInt16LE(pos+30), comment=buffer.readUInt16LE(pos+32);
  if(pos+46+n+ext+comment>end||(flags&1)||![0,8].includes(method))fail('INVALID_XLSX');
  const name=buffer.subarray(pos+46,pos+46+n).toString('utf8').toLowerCase();
  if(names.has(name)||/\\|(?:^|\/)\.\.(?:\/|$)|vmacros|vbaproject|externallinks|activex|embeddings/.test(name))fail('INVALID_XLSX');
  names.add(name);total+=size;if(total>12000000)fail('INVALID_XLSX');
  const local=buffer.readUInt32LE(pos+42),compressed=buffer.readUInt32LE(pos+20);
  if(local+30>offset||buffer.readUInt32LE(local)!==0x04034b50||buffer.readUInt16LE(local+8)!==method||buffer.readUInt16LE(local+6)!==flags)fail('INVALID_XLSX');
  const ln=buffer.readUInt16LE(local+26),le=buffer.readUInt16LE(local+28),data=local+30+ln+le;
  if(data+compressed>offset||ln!==n||!buffer.subarray(local+30,local+30+ln).equals(buffer.subarray(pos+46,pos+46+n)))fail('INVALID_XLSX');
  segments.push([local,data+compressed]);
  let unpacked;try{unpacked=method===8?inflateRawSync(buffer.subarray(data,data+compressed),{maxOutputLength:Math.max(1,size+1)}):buffer.subarray(data,data+compressed);}catch{fail('INVALID_XLSX');}
  if(unpacked.length!==size)fail('INVALID_XLSX');
  if(/\.(?:xml|rels)$/.test(name)){
   const xml=unpacked.toString('utf8');
   if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail('INVALID_XLSX');
   if(/TargetMode\s*=\s*["']External/i.test(xml))fail('INVALID_XLSX');
  }
  pos+=46+n+ext+comment;
 }
 segments.sort((a,b)=>a[0]-b[0]);
 if(segments.some((one,i)=>i&&one[0]<segments[i-1][1]))fail('INVALID_XLSX');
 if(pos!==end||!names.has('xl/workbook.xml'))fail('INVALID_XLSX');
}
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toUpperCase();
const empty=v=>v===null||v===undefined||v==='';
const DAY=86400000;
function isoDay(v) {
 if(typeof v!=='string'||!/^\d{4}-\d\d-\d\d$/.test(v)||v<'1900-01-01'||v>'2199-12-31')return null;
 const t=Date.parse(v+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===v?v:null;
}
function dayValue(v,date1904){
 if(v instanceof Date)return Number.isFinite(v.getTime())?isoDay(v.toISOString().slice(0,10)):null;
 if(Number.isInteger(v)&&v>=61&&v<=110000)return isoDay(new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:30)+v*DAY).toISOString().slice(0,10));
 if(typeof v!=='string')return null;
 const s=v.trim(),m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
 return isoDay(m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):s);
}
const fields='BCDEFGHIJKLMNOPQ';
const headers=['NUM DE AT','MARCA','MODELO','CAPACIDAD','FECHA DE INGRESO A TALLER.','FALLA PRESENTADA','REPARABLE / NO REPARABLE','REQUERIMIENTO','COSTO DE REPARACION','APOYO/PTTO','FECHA DE SALIDA','DIAS EN TALLER','KILOMETRAJE','RUTA DE LA UNIDAD','QUE UNIDAD CUBRE','OBSERVACIONES.'];
function parseLayout(sheet,{date1904=false}={}){
 if(!sheet||sheet.rowCount>160||sheet.columnCount>64)fail('WORKBOOK_LAYOUT');
 const v=(r,c,t)=>sheet.cell(r,c,t);
 if(norm(v(6,'B')).replace(/^EMPRESA:\s*/, '')!=='GAS TOMZA DE MEXICO SA DE CV SLP')fail('PLANT_NOT_VERIFIED');
 if(norm(v(8,'B'))!=='REPORTE DE UNIDADES EN TALLER')fail('WORKBOOK_LAYOUT');
 const sourceDate=dayValue(v(6,'I','date'),date1904);
 if(!sourceDate)fail('WORKBOOK_LAYOUT');
 const range=Array.from({length:sheet.rowCount-8},(_,i)=>i+9);
 const markers=range.filter(r=>/^TALLER (MENOR|MAYOR)$/.test(norm(v(r,'A'))));
 const totals=range.filter(r=>/^TOTAL TALLER (MENOR|MAYOR):$/.test(norm(v(r,'I'))));
 if(markers.length!==2||totals.length!==2||!(markers[0]<totals[0]&&totals[0]<markers[1]&&markers[1]<totals[1]))fail('WORKBOOK_LAYOUT');
 const records=[],warnings=[],seen=new Set();let latestEntry=null;
 const isEmpty=x=>empty(x)||(typeof x==='string'&&!x.trim());
 const readCell=(r,c)=>v(r,c,c==='M'?'days':c==='J'?'number':c==='F'||c==='L'?'date':undefined);
 for(const r of range){
  if((r<markers[0]||(r>totals[0]&&r<markers[1])||r>totals[1])&&[...fields].some(c=>!isEmpty(readCell(r,c))))fail('WORKBOOK_LAYOUT');
 }
 for(const [i,section] of ['Menor','Mayor'].entries()){
  const head=markers[i], limit=totals[i], name=section.toUpperCase();
  if(norm(v(head,'A'))!=='TALLER '+name||norm(v(limit,'I'))!=='TOTAL TALLER '+name+':'||![...fields].every((c,j)=>norm(v(head,c))===headers[j]))fail('WORKBOOK_LAYOUT');
  for(let r=head+1;r<limit;r++){
   const raw=v(r,'B');
   if(isEmpty(raw)){
    if([...fields.slice(1)].some(c=>!isEmpty(readCell(r,c))))fail('ROW_WITHOUT_UNIT');
    continue;
   }
   if(typeof raw!=='string')fail('WORKBOOK_ROW');
   const unit=norm(raw), match=/^(AT|S)[ -]?(\d{1,6})$/.exec(unit);
   if(!match)fail('WORKBOOK_ROW');
   const unitKey=match[1]+'-'+match[2];const kind=match[1]==='AT'?'Autotanque':'Cilindrera';
   const warn=code=>warnings.push({row:r,unit,code});
   if(seen.has(unitKey))warn('DUPLICATE_UNIT');seen.add(unitKey);
   const text=(c,cache)=>{const x=v(r,c,cache);return isEmpty(x)?null:x instanceof Date?x.toISOString().slice(0,10):String(x).trim().slice(0,1500);};
   const entryRaw=v(r,'F','date'), entered=dayValue(entryRaw,date1904);
   if(!entered)warn(isEmpty(entryRaw)?'MISSING_ENTRY_DATE':'INVALID_ENTRY_DATE');
   if(entered&&entered>sourceDate)fail('WORKBOOK_ROW');
   if(entered&&(!latestEntry||entered>latestEntry))latestEntry=entered;
   const exitDateAsReported=dayValue(v(r,'L','date'),date1904), exitAsReported=text('L','date');
   const pendingExit=/^(PTE\.?|PENDIENTE|\-)$/.test(norm(exitAsReported));
   const exitTiming=!exitAsReported?null:!exitDateAsReported?'no_interpretada':exitDateAsReported>sourceDate?'posterior_al_corte':'anotada_al_corte';
   if(exitAsReported&&!pendingExit)warn(exitTiming==='posterior_al_corte'?'EXIT_AFTER_CUTOFF':'EXIT_NOT_VERIFIED');
   if(entered&&exitDateAsReported&&exitDateAsReported<entered)warn('EXIT_BEFORE_ENTRY');
   const cost=v(r,'J','number'), costPending=/^(PTE\.?|PENDIENTE)$/.test(norm(cost));
   const repairCost=isEmpty(cost)||costPending||norm(cost)==='-'?null:cost;
   if(repairCost!==null&&(!Number.isFinite(repairCost)||repairCost<0||repairCost>1e8))fail('INVALID_REPAIR_COST');
   if(costPending)warn('REPAIR_COST_PENDING');
   const dayRaw=v(r,'M','days');
   // Keep the literal days value for audit; do not use it to count availability.
   if(!isEmpty(dayRaw)&&(!Number.isSafeInteger(dayRaw)||dayRaw<0||dayRaw>20000))warn('INVALID_REPORTED_DAYS');
   records.push({sourceRow:r,unit,unitKey,kind,section,brand:text('C'),model:text('D'),capacityAsReported:text('E'),
    entered,entryAsReported:text('F','date'),fault:text('G'),repairable:text('H'),requested:text('I'),repairCost,
    repairCostPending:costPending,supportType:text('K'),exit:null,exitDateAsReported,exitAsReported,exitTiming,
    reportedDays:null,daysAsReported:text('M','days'),odometerAsReported:text('N'),route:text('O'),coveringUnit:text('P'),notes:text('Q')});
   if(records.length>120)fail('WORKBOOK_ROW');
  }
 }
 const total=v(6,'P','number');
 const printedTotal=Number.isFinite(total)&&total>=0?total:null;
 const calculatedTotal=records.reduce((sum,row)=>sum+Math.round((row.repairCost??0)*100),0)/100;
 if(printedTotal!==null&&Math.round(printedTotal*100)!==Math.round(calculatedTotal*100))warnings.push({row:6,unit:null,code:'REPAIR_TOTAL_MISMATCH'});
 return {layout:'SanLuis-E13-v1',sourceDate,tabDate:null,latestEntry,unitCount:seen.size,records,warnings,printedTotal,calculatedTotal};
}
async function parseWorkbook(bytes,ExcelJS=require('exceljs')){
 if(!Buffer.isBuffer(bytes))fail('INVALID_XLSX');
 assertXlsxBytes(bytes);
 const workbook=new ExcelJS.Workbook();
 try{await workbook.xlsx.load(bytes);}catch{fail('INVALID_XLSX');}
 const visible=workbook.worksheets.filter(s=>s.state==='visible');
 const get=name=>{const matches=visible.filter(s=>norm(s.name)===name);if(matches.length!==1)fail('WORKBOOK_LAYOUT');return matches[0];};
 const adapt=s=>({rowCount:s.rowCount,columnCount:s.columnCount,cell(r,c,cache){
  const cell=s.getCell(c+r);if(cell.isMerged&&cell.master!==cell)return null;
  let k=cell.value;
  if(cell.type===ExcelJS.ValueType.Formula){
   k=cell.result;
   if((cache==='number'&&Number.isFinite(k))||(cache==='date'&&(k instanceof Date||Number.isFinite(k))))return k;
   if(cache==='days')return k?.error??k??null;
   fail('NON_LITERAL_WORKSHOP_CELL');
  }
  if(cache==='days'&&typeof k?.error==='string')return k.error;
  if(k instanceof Date||typeof k==='string'||Number.isFinite(k)||k===null)return k;
  if(Array.isArray(k?.richText))return k.richText.map(t=>t.text).join('');
  fail('NON_LITERAL_WORKSHOP_CELL');
 }});
 return parseLayout(adapt(get('REPORTE TALLER')),{date1904:workbook.properties.date1904===true});
}
module.exports={parseWorkbook,isoDay};
