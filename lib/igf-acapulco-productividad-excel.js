'use strict';

const MONTHS = 'ENERO FEBRERO MARZO ABRIL MAYO JUNIO JULIO AGOSTO SEPTIEMBRE OCTUBRE NOVIEMBRE DICIEMBRE'.split(' ');
const COLORS = { tint:'FFD9DDE1', navy:'FF203864', meta:'FFD4D4D4', forecast:'FFFFFF00', red:'FFFF0000', green:'FF00B050', gold:'FFFFD966', ink:'FF000000', paper:'FFFFFFFF' };
const COLORS_TAB = { RESUMEN:COLORS.red,A:COLORS.gold,B:COLORS.green,C:COLORS.red };
const sum = (a) => a.reduce((v,x)=>v+(x??0),0);
function letters(c) { let s=''; for(;c>0;c=Math.floor((c-1)/26)) s=String.fromCharCode(65+(c-1)%26)+s; return s; }
function fmt(cell,style) {
 const sizes={title:20,hero:36,subtitle:20,subhero:26,period:26,header:12,totalhead:22,date:11,daily:14,total:16,avg:14,meta:14,forecast:16,variance:11,footer:11};
 const bold=['title','hero','subtitle','subhero','period','header','totalhead','total','meta','forecast','variance'].includes(style);
 cell.font={name:'Lato', size:sizes[style],bold,color:{argb:style==='totalhead'?COLORS.paper:COLORS.ink}};
 cell.alignment={horizontal:'center',vertical:'middle',wrapText:['subtitle','subhero','header'].includes(style)};
 const bg={header:COLORS.tint,totalhead:COLORS.navy,meta:COLORS.meta,forecast:COLORS.forecast,variance:COLORS.meta}[style];
 if(bg) cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:bg}};
 if(style==='daily'||style==='total'||style==='avg'||style==='meta'||style==='forecast'||style==='variance')cell.numFmt='#,##0;[Red](#,##0);0';
 if(style==='header'||style==='totalhead'){const ln={style:'thin',color:{argb:COLORS.ink}};cell.border={top:ln,bottom:ln,left:ln,right:ln};}
}
const FOLIO_ROWS=6;
function make(wb,name,key,model,kind,endCol,logoId,offset=0) {
 const at=(r)=>r<4?r:r+offset;
 const ws=wb.addWorksheet(name,{properties:{tabColor:{argb:COLORS_TAB[key]}},views:[{showGridLines:false}]});
 const isSummary=key==='RESUMEN';
 const prefix=(kind==='AT'?'PIPAS PROPIAS':'ESTACIONES PROPIAS');
 ws.getColumn(1).width=isSummary?9.33:5.11; ws.getColumn(2).width=isSummary?16.44:(model.december&&kind==='AT'?24:14.55); ws.getColumn(3).width=1.55;
 for(let i=4;i<=endCol;i++)ws.getColumn(i).width=isSummary?20:17.55;
 ws.getColumn(endCol-1).width=1.55;
 [isSummary?31.2:55.8,isSummary?77.25:67.5,40.2,18.6,isSummary?36:32.1,14.7].forEach((h,i)=>{ws.getRow(at(i+1)).height=h;});
 for(let r=1;r<=3;r++)ws.mergeCells(r,2,r,endCol);
 ws.getCell('B1').value=String(model.plant||'Acapulco').toUpperCase();fmt(ws.getCell('B1'),isSummary?'title':'hero');
 ws.getCell('B2').value='VENTA DE\n'+prefix;fmt(ws.getCell('B2'),isSummary?'subtitle':'subhero');
 ws.getCell('B3').value=(isSummary?'MES ':'TIPO '+key+'  •  ')+MONTHS[model.month-1]+' '+model.year;fmt(ws.getCell('B3'),'period');
 if(logoId != null){
  const anchors={RESUMEN:[[0,0,649604,0],[3,1,803274,568386]],A:[[3,0,792479,708660],[5,2,422273,73086]],B:[[1,0,0,0],[3,1,935197,212151]],C:[[0,0,857249,0],[3,1,934243,415986]]};
  const [tl,br]=anchors[key].map(([nativeCol,nativeRow,nativeColOff,nativeRowOff])=>({nativeCol,nativeRow,nativeColOff,nativeRowOff}));
  ws.addImage(logoId,{tl,br,editAs:'oneCell'});
 }
 const cell4=ws.getCell(at(4),2);
 cell4.value='Litros | Corte '+model.cutoff;
 fmt(cell4,'footer');
 const setCell=(row,col,v,style)=>{const c=ws.getCell(row,col);if(v!==null&&v!==undefined)c.value=v;fmt(c,style);return c;};
 const value=(row,col,v,style)=>setCell(at(row),col,v,style);
 model.allDays.forEach((d,index)=>{const r=index+7;ws.getRow(at(r)).height=21.9;const c=value(r,2,new Date(d+'T00:00:00Z'),'date');c.numFmt='ddd dd-mmm';});
 for(const [r,l] of [[39,'Total'],[41,'PROMEDIO'],[43,'META'],[44,'PROYECCIÓN'],[46,'VARIACIÓN']]) {ws.getRow(at(r)).height=23;value(r,2,l,r===39?'total':'footer');}
 function daily(row,col,v){const c=value(row,col,v,'daily');if(row%2===1)c.fill={type:'pattern',pattern:'solid',fgColor:{argb:COLORS.tint}};}
 return {ws,value,daily,setCell,at};
}
function formula(expression,result){return {formula:expression,result};}
function putDecemberFolios(ws,model,x,col,setCell){
 const byEco=model.decemberFolios;
 const related=byEco?.get(x.label)||[];
 const hasLinked=Array.isArray(x.workshop?.latest?.folios)&&x.workshop.latest.folios.some(f=>f.relation==='confirmed_repair');
 if(!x.workshop&&!related.length&&x.label!=='AT-016')return;
 const labels={4:'FOLIOS / IMPORTE SOLICITADO',5:'CREACIÓN',6:'ESTATUS / DEPÓSITO',8:'SEGUIMIENTO',9:'OTROS FOLIOS (NO SUMAR)'};
 const put=(row,text,note)=>{
  const c=setCell(row,col,text,'footer');
  c.alignment={wrapText:true,horizontal:'center',vertical:'middle'};
  if(note)c.note=note;
  ws.getRow(row).height=Math.max(ws.getRow(row).height||0,Math.max(30,34*text.split('\n').length));
  return c;
 };
 for(const [r,label] of Object.entries(labels))setCell(Number(r),2,label,'footer');
 const repairs=related.filter(f=>f.kind==='repair');
 const other=related.filter(f=>f.kind!=='repair');
 const money=n=>n===null?'importe no verificado':new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(n);
 const status=f=>f.status==='PENDIENTE_APROB_ZP'?'Pend. aprobación ZP':f.status?f.status.replace(/_/g,' '):'Estatus no disponible';
 const category={history:'Histórico',review:'Por validar',tow:'Grúa'};
 if(repairs.length){
  put(4,repairs.map(f=>f.code+' · '+money(f.amount)).join('\n'),
   repairs.map(f=>f.code+': '+f.label+'. Importe solicitado, no comprobante de pago.').join('\n'));
  ws.getCell(4,col).fill={type:'pattern',pattern:'solid',fgColor:{argb:COLORS.tint}};
  put(5,repairs.map(f=>f.code+' · '+f.createdAt).join('\n'));
  put(6,repairs.map(f=>f.code+' · '+status(f)).join('\n'),
   'Estatus actual del folio. Esta revisión no acredita depósito ni fecha de cierre.');
 }else if(!hasLinked){
  const c=put(4,x.label==='AT-016'?'Trámite de placas':byEco===null?'Consulta de folios no disponible':'Sin folio directo verificado');
  c.fill={type:'pattern',pattern:'solid',fgColor:{argb:COLORS.tint}};
 }
 if(other.length)put(9,other.map(f=>category[f.kind]+': '+f.code).join('\n'),
  other.map(f=>category[f.kind]+': '+f.code+' · '+money(f.amount)+' · '+status(f)+'. '+f.label+'.').join('\n'));
 if(model.december.observations[x.label])put(8,model.december.observations[x.label]);
 for(let i=4;i<=9;i++)ws.getRow(i).hidden=false;
}
function putDetail(wb,name,key,model,kind,items,logo) {
 const finish=items.length+5, last=letters(finish);
 const offset=kind==='AT'&&(model.december||items.some(x=>x.workshop))?FOLIO_ROWS:0;
 const {ws,value,daily,setCell,at}=make(wb,name,key,model,kind,finish,logo,offset);
 if(offset){
  const titles=['FOLIOS / COSTO','CREACIÓN','DEPÓSITO Y CIERRE','DÍAS TALLER','SEGUIMIENTO','FOLIOS POR VALIDAR'];
  titles.forEach((label,i)=>{
   const r=4+i;
   setCell(r,2,label,'footer');
   ws.getRow(r).height=22;
   ws.getRow(r).hidden=true;
  });
 }
 value(5,finish,'TOTAL','totalhead');
 if(kind==='EST')value(42,2,'META DIARIA (L)','footer');
 const elapsed=kind==='EST'?(model.stationElapsed??model.elapsed):model.elapsed;
 const full=kind==='EST'?(model.stationFullDays??model.fullBusinessDays):model.fullBusinessDays;
 const until=Number(model.cutoff.slice(-2))+6;
 for(let i=0;i<items.length;i++){
  const x=items[i],col=i+4,c=letters(col), denom=x.elapsed??elapsed, projected=denom>0?Math.round(x.total/denom*full):null;
  const h=value(5,col,x.label,'header');
  if(model.december?.observations?.[x.label])h.note=model.december.observations[x.label];
  else if(x.sourceLabels.length>0)h.note='Puntos de venta: '+x.sourceLabels.join(', ');
  else if(kind==='EST')h.note='No se identificó un punto de venta para esta meta al corte. No dar por confirmada una venta cero.';
  if(kind==='EST')value(42,col,x.dailyGoal,'meta');
  x.litres.forEach((v,j)=>{
   daily(j+7,col,v);
   if(model.allDays[j]<=model.cutoff&&x.workshop?.days.includes(model.allDays[j])){
    const cell=ws.getCell(at(j+7),col);
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:v||!x.workshop.wholeDays.includes(model.allDays[j])?COLORS.gold:COLORS.red}};
    cell.note=v?'Traslape: se conservó la venta. No se descuenta día sin confirmación de jornada completa.':x.workshop.wholeDays.includes(model.allDays[j])?'Jornada completa confirmada.':'Taller reportado; no consta jornada completa.';
   }
  });
  if(x.workshop){
   const latest=x.workshop.latest;
   const folios=Array.isArray(latest.folios)?latest.folios.filter(f=>/^F-\d{6}-\d+$/.test(f.code||'')&&typeof f.amount==='number'&&Number.isFinite(f.amount)):[];
   if(folios.length){
    const linked=folios.filter(f=>f.relation==='confirmed_repair');
    const pending=linked.some(f=>!(f.depositVerified===true?f.depositAt:null));
    const color=pending||!linked.length?COLORS.red:COLORS.forecast;
    const highlight={type:'pattern',pattern:'solid',fgColor:{argb:color}};
    const text=(rows,fn)=>rows.map(fn).join('\n');
    const rows=[
     [4,'FOLIOS / COSTO',text(folios,f=>f.code+'  MXN '+f.amount.toFixed(2)+(f.relation==='confirmed_repair'?'':' (otra falla)'))],
     [5,'CREACIÓN',text(folios,f=>f.code+': '+(f.createdAt||'Sin dato'))],
     [6,'DEPÓSITO Y CIERRE',text(folios,f=>f.code+': '+((f.depositVerified===true?f.depositAt:null)||'No verificado'))],
     [7,'DÍAS TALLER',x.workshop.days.length],
     [8,'SEGUIMIENTO',typeof latest.comment==='string'?latest.comment:'']
    ];
    for(const [rr,label,data] of rows){
     setCell(rr,2,label,'footer');
     const cell=setCell(rr,col,data,'footer');
     cell.alignment={wrapText:true,horizontal:'center',vertical:'middle'};
     ws.getRow(rr).height=Math.max(ws.getRow(rr).height||0,rr===7?22:Math.max(44,folios.length*17));
     if(rr<=6)cell.fill=highlight;
    }
   }else{
    setCell(7,2,'DÍAS TALLER','footer');
    setCell(7,col,x.workshop.days.length,'footer');
    setCell(8,2,'SEGUIMIENTO','footer');
    const comment=setCell(8,col,typeof latest.comment==='string'?latest.comment:'','footer');
    if(model.plant!=='Acapulco'){
     comment.alignment={wrapText:true,horizontal:'center',vertical:'middle'};
     ws.getRow(8).height=Math.max(ws.getRow(8).height||0,Math.min(148,18+18*(comment.text.split('\n').length)));
    }
    setCell(4,2,'FOLIOS / COSTO','footer');
    setCell(4,col,'Sin folio atribuible','footer').fill={type:'pattern',pattern:'solid',fgColor:{argb:COLORS.red}};
   }
   if(Array.isArray(latest.folioCandidates)&&latest.folioCandidates.length){
    setCell(9,2,'FOLIOS POR VALIDAR','footer');
    const cell=setCell(9,col,latest.folioCandidates.join(', '),'footer');
    cell.note='Coincidencia estricta de empresa jurídica, taller y eco. No acredita vínculo con esta reparación; no se aplica costo ni depósito.';
    cell.alignment={wrapText:true,horizontal:'center',vertical:'middle'};
    ws.getRow(9).height=48;
   }
   value(40,col,denom,'avg');
   value(40,2,'DÍAS HÁBILES NETOS','footer');
  }
  if(kind==='AT'&&model.december&&model.decemberFolios!==undefined)putDecemberFolios(ws,model,x,col,setCell);
  value(39,col,formula('SUM('+c+at(7)+':'+c+at(until)+')',x.total),'total');
  const avgCell=value(41,col,denom>0?formula(kind==='EST'?c+at(39)+'/'+denom:'ROUND('+c+at(39)+'/'+denom+',0)',x.avg):null,'avg');
 if(kind==='EST')avgCell.numFmt='#,##0.00';
  if(x.goal!=null)value(43,col,x.goal,'meta'); else value(43,col,null,'meta');
  value(44,col,denom>0?formula('ROUND('+c+at(39)+'/'+denom+'*'+String(full)+',0)',projected):null,'forecast');
  if(x.goal!=null)value(46,col,model.december?formula(c+at(39)+'-'+c+at(43),x.total-x.goal):formula(c+at(44)+'-'+c+at(43),projected-x.goal),'variance');else value(46,col,null,'variance');
 }
 for(let r=7;r<7+model.allDays.length;r++){
  if(r>until){daily(r,finish,null);continue;}
  const result=sum(items.map(x=>x.litres[r-7]));
  const f=items.length?'SUM(D'+at(r)+':'+letters(finish-2)+at(r)+')':'0';
  daily(r,finish,formula(f,result));
 }
 const m=sum(items.map(x=>x.total)), goal=kind==='EST'?sum(items.map(x=>x.goal)):null;
 const projected=sum(items.map(x=>(x.elapsed??elapsed)>0?Math.round(x.total/(x.elapsed??elapsed)*full):null));
 value(39,finish,formula('SUM('+last+at(7)+':'+last+at(until)+')',m),'total');
 const avgCell=value(41,finish,formula(kind==='EST'?last+at(39)+'/'+String(elapsed):'ROUND('+last+at(39)+'/'+String(elapsed)+',0)',kind==='EST'?m/elapsed:Math.round(m/elapsed)),'avg');
 if(kind==='EST')avgCell.numFmt='#,##0.00';
 if(kind==='EST')value(42,finish,sum(items.map(x=>x.dailyGoal)),'meta');
 value(43,finish,goal,'meta');
 value(44,finish,formula(items.length?'SUM(D'+at(44)+':'+letters(finish-2)+at(44)+')':'0',projected),'forecast');
 value(46,finish,goal==null?null:model.december?formula(last+at(39)+'-'+last+at(43),m-goal):formula(last+at(44)+'-'+last+at(43),projected-goal),'variance');
 return { sheet:ws,last,items,m,goal,projected,elapsed,at };
}
// Sin una meta verificada se muestran los litros, no se asigna un tipo A/B/C.
function addUnratedStations(ws,value,daily,model,items) {
 const start=10, end=start+items.length, last=letters(end);
 const elapsed=model.stationElapsed, full=model.stationFullDays;
 const closed=Number(model.cutoff.slice(-2));
 value(5,end,'TOTAL SIN META','totalhead');
 items.forEach((x,i)=>{
  const col=start+i, c=letters(col);
  ws.getColumn(col).width=22;
  value(5,col,x.label,'header').note='Puntos de venta: '+x.sourceLabels.join(', ');
  value(6,col,'Sin meta','footer');
  x.litres.forEach((v,j)=>daily(j+7,col,v));
  value(39,col,formula('SUM('+c+'7:'+c+(6+closed)+')',x.total),'total');
  value(41,col,formula(c+'39/'+elapsed,x.avg),'avg').numFmt='#,##0.00';
  if(!model.december)value(44,col,formula('ROUND('+c+'39/'+elapsed+'*'+full+',0)',Math.round(x.total/elapsed*full)),'forecast');
 });
 ws.getColumn(end).width=22;
 for(let i=0;i<closed;i++){
  const r=i+7;
  daily(r,end,formula('SUM(J'+r+':'+letters(end-1)+r+')',sum(items.map(x=>x.litres[i]))));
 }
 const m=sum(items.map(x=>x.total)), projected=sum(items.map(x=>Math.round(x.total/elapsed*full)));
 value(39,end,formula('SUM('+last+'7:'+last+(6+closed)+')',m),'total');
 value(41,end,formula(last+'39/'+elapsed,m/elapsed),'avg').numFmt='#,##0.00';
 if(!model.december)value(44,end,formula('SUM(J44:'+letters(end-1)+'44)',projected),'forecast');
 return {sheet:ws,last,items,m,projected,goal:null,elapsed,unrated:true};
}

function decemberNotes(ws,model,kind,row){
 const line=(r,text,header=false)=>{
  ws.mergeCells(r,2,r,8);
  const c=ws.getCell(r,2);c.value=text;fmt(c,header?'header':'footer');
  c.alignment={horizontal:'left',vertical:'middle',wrapText:true};
  ws.getRow(r).height=header?24:36;
 };
 if(kind==='AT'){
  ws.mergeCells('D4:H4');
  const h=ws.getCell('D4');
  h.value='FLOTA ACAPULCO: '+model.december.roster.length+' PIPAS';fmt(h,'header');
  const c=ws.getCell('B6');
  c.value=model.trucks.filter(x=>x.sourceLabels.length&&x.total>0).length+' con venta registrada | '+model.trucks.filter(x=>!x.sourceLabels.length).length+' sin venta registrada';
  ws.mergeCells('B6:H6');fmt(c,'footer');c.alignment={horizontal:'left'};
  line(row++,'PADRÓN DE ACAPULCO · GAS URIBE E9',true);
  for(const x of model.trucks.slice().sort((a,b)=>a.label.localeCompare(b.label))){
   const extra=model.december.observations[x.label]||(!model.december.roster.includes(x.label)?'Venta con eco fuera del padrón; revisar asignación.':!x.sourceLabels.length?'Sin venta registrada.':'');
   line(row++,x.label+' | Tipo '+x.tier+' | '+Math.round(x.total).toLocaleString('es-MX')+' L'+(extra?' | '+extra:''));
  }
  line(row,'AT-005 no se incluye: trasladada a Tehuacán. AT-026 no existe en el parque.');
 }else{
  ws.mergeCells('B6:F6');
  const link=ws.getCell('B6');link.value={text:'Ver comentarios operativos de estaciones',hyperlink:"#'EST RESUMEN'!B"+row};fmt(link,'footer');
  link.alignment={horizontal:'left',vertical:'middle'};
  line(row++,'COMENTARIOS OPERATIVOS · ESTACIONES',true);
  for(const note of model.december.stationsNotes)line(row++,note);
 }
}

function putSummary(wb,name,model,kind,groups,logo) {
 const {ws,value,daily}=make(wb,name,'RESUMEN',model,kind,8,logo);
 const closed=Number(model.cutoff.slice(-2));
 value(5,8,'TOTAL','totalhead');
 const unrated=kind==='EST'?model.stations.filter(x=>x.tier===null):[];
 if(unrated.length){
  ws.getColumn(7).width=20;
  groups=[...groups,addUnratedStations(ws,value,daily,model,unrated)];
 }
 const groupRef=(g,row)=>g.sheet===ws?g.last+row:"'"+g.sheet.name+"'!"+g.last+(g.at?g.at(row):row);
 groups.forEach((g,i)=>value(5,i+4,(g.unrated?'SIN META':['TIPO A','TIPO B','TIPO C','SIN BASE'][i])+'   '+String(g.items.filter(x=>!model.december||x.label!=='PT-033 POR ASIGNAR').length),'header'));
 for(let d=0;d<model.allDays.length;d++){
  const r=d+7;
  const elapsed=d<closed;
  const amounts=groups.map(g=>sum(g.items.map(x=>x.litres[d])));
  groups.forEach((g,i)=>daily(r,i+4,elapsed?formula(groupRef(g,r),amounts[i]):null));
  daily(r,8,elapsed?formula('SUM(D'+r+':'+(groups.length===4?'G':'F')+r+')',sum(amounts)):null);
 }
 const expected=(g,r)=>r===39?g.m:r===41?(kind==='EST'?g.m/g.elapsed:Math.round(g.m/g.elapsed)):r===43?g.goal:r===44?g.projected:g.goal===null?null:(model.december?g.m:g.projected)-g.goal;
 const style={39:'total',41:'avg',43:'meta',44:'forecast',46:'variance'};
 for(const row of [39,41,43,44,46]){
  const vals=groups.map(g=>expected(g,row));
  groups.forEach((g,i)=>{ const c=value(row,i+4,vals[i]===null?null:formula(groupRef(g,row),vals[i]),style[row]); if(kind==='EST'&&row===41)c.numFmt='#,##0.00'; });
  const v=(!model.december && unrated.length>0 && (row===43||row===46))||vals.every(x=>x===null)?null:row===41?(kind==='EST'?sum(groups.map(g=>g.m))/groups[0].elapsed:Math.round(sum(groups.map(g=>g.m))/groups[0].elapsed)):sum(vals);
  const f=row===41?(kind==='EST'?'H39/'+String(groups[0].elapsed):'ROUND(H39/'+String(groups[0].elapsed)+',0)'):'SUM(D'+row+':'+(groups.length===4?'G':'F')+row+')';
  const c=value(row,8,v===null?null:formula(f,v),style[row]); if(kind==='EST'&&row===41)c.numFmt='#,##0.00';
 }
 if(kind==='EST'){
  value(42,2,'META DIARIA (L)','footer');
  groups.forEach((g,i)=>value(42,i+4,g.unrated?null:formula(groupRef(g,42),sum(g.items.map(x=>x.dailyGoal))),'meta'));
  value(42,8,unrated.length&&!model.december?null:formula('SUM(D42:F42)',sum(groups.flatMap(g=>g.items.map(x=>x.dailyGoal)))),'meta');
 }
 const unresolved=new Map();
 for(const x of model.unresolved.filter(r=>r.kind===kind))unresolved.set(x.raw,(unresolved.get(x.raw)??0)+x.kg);
 if(unresolved.size){
  value(48,2,'PUNTOS SIN HOMOLOGAR (kg, no clasificados)','footer');
  value(48,8,sum([...unresolved.values()]),'avg');
  [...unresolved].sort().forEach(([label,kg],i)=>{value(49+i,2,label||'(sin dato)','footer');value(49+i,8,kg,'avg');});
 }
 if(kind==='EST'){
  const unmatched=model.stations.filter(x=>x.sourceLabels.length===0).map(x=>x.label);
  if(unmatched.length){const row=51+unresolved.size;value(row,2,'METAS SIN PUNTO HOMOLOGADO','footer');unmatched.forEach((x,i)=>value(row+1+i,2,x,'footer'));}
 }
 if(model.december)decemberNotes(ws,model,kind,Math.max(63,55+unresolved.size+(kind==='EST'?model.stations.filter(x=>!x.sourceLabels.length).length:0)));
 return ws;
}
function prependProductivity(wb, model, {logo={buffer:require('./igf-acapulco-productividad-logo'),extension:'png'}}={}) {
 const legacy=wb.worksheets.slice();
 const logoId=logo?wb.addImage(logo):null;
 const ordered=[];
 for(const [kind,items,label] of [['AT',model.trucks,'PIPAS'],['EST',model.stations,'EST']]){
  const groups=['A','B','C'].map(k=>putDetail(wb,label+' TIPO '+k,k,model,kind,items.filter(x=>x.tier===k),logoId));
  if(kind==='AT'&&items.some(x=>x.tier===null))groups.push(putDetail(wb,'PIPAS SIN BASE','C',model,kind,items.filter(x=>x.tier===null),logoId));
  const summary=putSummary(wb,label+' RESUMEN',model,kind,groups,logoId);
  if(model.december){
   for(const [ws,at] of [[summary,r=>r],...groups.map(g=>[g.sheet,g.at])]){
    const row=ws.getRow(at(44));
    for(let col=4;col<=row.cellCount;col++){
     row.getCell(col).value=null;
     row.getCell(col).fill={type:'pattern',pattern:'none'};
    }
    row.getCell(2).value='PROYECCIÓN (NO INCLUIDA)';
    if(kind==='EST'){
     ws.getCell(at(43),2).value='META AL CORTE';
     ws.getCell(at(46),2).value='VARIACIÓN VS META AL CORTE';
    }
   }
  }
  ordered.push(summary,...groups.map(g=>g.sheet));
 }
 [...ordered,...legacy].forEach((w,i)=>{w.orderNo=i+1;});
 return ordered;
}
function prependUnavailable(wb,{plant='Acapulco',year,month,cutoff,message}) {
 const legacy=wb.worksheets.slice();
 const ordered=[];
 for(const prefix of ['PIPAS','EST']){
  for(const [name,key] of [['RESUMEN','RESUMEN'],['TIPO A','A'],['TIPO B','B'],['TIPO C','C']]){
   const ws=wb.addWorksheet(prefix+' '+name,{properties:{tabColor:{argb:COLORS_TAB[key]}},views:[{showGridLines:false}]});
   ws.getColumn(2).width=24;
   ws.mergeCells('B1:H1');ws.mergeCells('B2:H2');ws.mergeCells('B4:H4');ws.getRow(4).height=36;
   ws.getCell('B1').value=plant.toUpperCase();fmt(ws.getCell('B1'),'title');
   ws.getCell('B2').value='PRODUCTIVIDAD NO DISPONIBLE';fmt(ws.getCell('B2'),'period');
   ws.getCell('B3').value=cutoff||MONTHS[Number(month)-1]+' '+year;fmt(ws.getCell('B3'),'footer');
   ws.getCell('B4').value=message;fmt(ws.getCell('B4'),'header');
   ordered.push(ws);
  }
 }
 [...ordered,...legacy].forEach((w,i)=>{w.orderNo=i+1;});
}
function appendFileNote(sheet,text) {
 const cell=sheet.getCell('B47');
 cell.value=text;
 fmt(cell,'footer');
 cell.font={name:'Lato',size:11,italic:true};
 cell.alignment={horizontal:'left',vertical:'middle'};
}
module.exports={prependProductivity,prependUnavailable,appendFileNote};
