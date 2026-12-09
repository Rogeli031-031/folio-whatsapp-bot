"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {attachReader,build}=require("./reportes-provincia-reader");
const key="x".repeat(48);
const equipment={reporte:"seh_equipos",planta:"ACAPULCO"};
const sales={reporte:"ventas_cliente",planta:"ACAPULCO",desde:"2026-12-01",hasta:"2026-12-03"};
async function run(body,rows,token=key){
  let handler,selected; const sql=[];
  const client={release(){},async query(q){sql.push(q);if(typeof q==="object"){selected=q;return {rows};}}};
  attachReader({post(_,fn){handler=fn;}},{async connect(){return client;}},{PROVINCIA_REPORTS_BRIDGE_KEY:key});
  const res={code:200,set(){},type(){return this;},status(n){this.code=n;return this;},json(o){this.output=o;return this;},send(s){this.output=JSON.parse(s);return this;}};
  await handler({body,headers:{authorization:"Bearer "+token}},res);
  return {code:res.code,data:res.output,sql,selected};
}
test("SEH allows continuation after 200 and preserves plant authorization",async()=>{
  const rows=Array.from({length:353},(_,i)=>({id:i+1,_pagina_fecha:"2027-01-01",planta_id:1}));
  const first=await run(equipment,rows.slice(0,201));
  assert.equal(first.data.filas.length,200);
  assert.ok(first.data.siguiente_cursor);
  assert.ok(!("_pagina_fecha" in first.data.filas[0]));
  assert.deepEqual(first.sql.filter(x=>typeof x==="string"),["BEGIN READ ONLY","SET LOCAL statement_timeout='4500ms'","ROLLBACK"]);
  const cursor=first.data.siguiente_cursor;
  const second=await run({...equipment,cursor},rows.slice(200));
  assert.deepEqual(second.selected.values,[1,"2027-01-01",200]);
  assert.match(second.selected.text,/planta_id=\$1.*CASE/s);
  assert.match(second.selected.text,/ORDER BY vence ASC NULLS LAST,id ASC/);
  assert.equal(second.data.filas.length,153);
  assert.equal(second.data.truncado,false);
  assert.equal(second.data.siguiente_cursor,undefined);
  for(const body of [{...equipment,planta:"PUEBLA",cursor},{...equipment,reporte:"seh_legal",cursor},
    {...equipment,cursor:(cursor[0]==="A"?"B":"A")+cursor.slice(1)}]){
    const denied=await run(body,[]);assert.equal(denied.code,400);assert.equal(denied.sql.length,0);
  }
  const noAuth=await run({...equipment,cursor},[],key+"x");
  assert.equal(noAuth.code,401);assert.equal(noAuth.sql.length,0);
});
test("SEH continues through records without an expiration",async()=>{
  const rows=Array.from({length:201},(_,i)=>({id:i+1,_pagina_fecha:null}));
  const first=await run(equipment,rows);
  const page=await run({...equipment,cursor:first.data.siguiente_cursor},[rows[200]]);
  assert.deepEqual(page.selected.values,[1,null,200]);
  assert.match(page.selected.text,/THEN vence IS NULL AND id > \$3::int/);
});
test("byte-limited pages continue with a bounded offset linked to exact dates",async()=>{
  const rows=Array.from({length:3},(_,i)=>({n:i,padding:"ñ".repeat(80000)}));
  const first=await run(sales,rows);
  assert.equal(first.data.filas.length,1);
  const cursor=first.data.siguiente_cursor;
  const second=await run({...sales,cursor},rows.slice(1));
  assert.equal(second.data.filas[0].n,1);
  assert.equal(second.selected.values.at(-1),1);
  assert.match(second.selected.text,/LIMIT 201 OFFSET \$4::int$/);
  assert.equal((await run({...sales,hasta:"2026-12-04",cursor},[])).code,400);
  assert.equal(build({...equipment,cursor:"abc"},key),null);
});

const pdv={reporte:"ventas_pdv",planta:"PUEBLA",desde:"2026-12-01",hasta:"2026-12-07"};
test("PDV uses only exact plant and date parameters on both ARR sources",()=>{
  const names={PUEBLA:"Puebla",TEHUACAN:"Tehuacan",ACAPULCO:"Acapulco",
    QUERETARO:"Queretaro",SANLUIS:"San Luis",MORELOS:"Morelos"};
  for(const [planta,code] of Object.entries(names)){
    const {q}=build({...pdv,planta},key);
    assert.deepEqual(q.values,[code,pdv.desde,pdv.hasta]);
    assert.equal((q.text.match(/WHERE plant_code=\$1 AND fecha BETWEEN \$2::date AND \$3::date/g)||[]).length,2);
  }
  for(const body of [
    {...pdv,planta:"GLOBAL"},{...pdv,planta:"toString"},{...pdv,planta:"PUEBLA,TEHUACAN"},
    {...pdv,desde:"2026-02-30"},{...pdv,hasta:"2027-01-01"},{...pdv,folio:1},
    {...pdv,operador:"Operador de prueba"},{...pdv,desde:null}
  ]) assert.equal(build(body,key),null);
});

test("PDV bridge denies anonymous reads and binds pagination to plant and dates",async()=>{
  const rows=Array.from({length:201},(_,i)=>({fecha:"2026-12-03",canal:"Casa",
    subcanal:"Autotanque",punto_venta:"AT-"+(i+1),operador:null,kg:"1",estado:"conciliado",
    estado_pdv:"clave_registrada",estado_operador:"sin_registro"}));
  const noAuth=await run(pdv,rows,"invalid");
  assert.equal(noAuth.code,401);
  assert.equal(noAuth.sql.length,0);
  const first=await run(pdv,rows);
  assert.equal(first.code,200);
  assert.equal(first.data.filas.length,200);
  assert.ok(first.data.nota.includes("no significan venta cero"));
  assert.deepEqual(first.sql.filter(x=>typeof x==="string"),
    ["BEGIN READ ONLY","SET LOCAL statement_timeout='4500ms'","ROLLBACK"]);
  const cursor=first.data.siguiente_cursor;
  const next=await run({...pdv,cursor},rows.slice(200));
  assert.deepEqual(next.selected.values,["Puebla",pdv.desde,pdv.hasta,200]);
  assert.equal(next.data.filas.length,1);
  for(const filters of [{planta:"TEHUACAN"},{hasta:"2026-12-08"},{reporte:"ventas_cliente"}]){
    const denied=await run({...pdv,cursor,...filters},[]);
    assert.equal(denied.code,400);
    assert.equal(denied.sql.length,0);
  }
});

test("PDV projection keeps registered operator, not customer, and suppresses unverified allocations",()=>{
  const {q}=build(pdv,key);
  assert.match(q.text,/sum\(kg\) AS kg[\s\S]*GROUP BY 1,2,3,4,5/);
  assert.match(q.text,/FULL JOIN pdv_totals p USING\(fecha,canal,subcanal\)/);
  assert.match(q.text,/WHERE c\.estado='conciliado'/);
  assert.match(q.text,/NULL,NULL,kg_arr,estado,'sin_detalle','sin_detalle'/);
  assert.match(q.text,/THEN btrim\(empleado\) END AS operador/);
  assert.doesNotMatch(q.text,/cliente_norm|SELECT\s+\*|THEN pdv_original|n[oó]mina|salario/i);
});

const fleet={reporte:"padron_pipas",planta:"PUEBLA",desde:"2026-12-01",hasta:"2026-12-07"};
test("fleet uses the explicitly allowed plant and separate dates for sales and shop cutoff",()=>{
  const maps={PUEBLA:["Puebla","puebla"],TEHUACAN:["Tehuacan","tehuacan"],
    QUERETARO:["Queretaro","queretaro"],SANLUIS:["San Luis","san_luis"],
    MORELOS:["Morelos","morelos"],ACAPULCO:["Acapulco",null]};
  for(const [planta,[code,taller]] of Object.entries(maps)){
    const {q}=build({...fleet,planta},key);
    assert.deepEqual(q.values.slice(0,3),[code,fleet.desde,fleet.hasta]);
    assert.equal(q.values[4],planta);
    assert.match(q.text,/p\."NOMBRE"=\$1/);
    assert.match(q.text,/report_date<=\$3::date/);
    assert.match(q.text,/cobertura_padron/);
    assert.match(q.text,/venta_sin_pipa_atribuible/);
    assert.doesNotMatch(q.text,/"(PLACAS|SERIE)"|\b(salario|nomina)\b/i);
    if(taller)assert.ok(q.text.includes("arr.igf_"+taller+"_taller_revision"));
    else assert.match(q.text,/company_code IN \('E9','E10'\)/);
    assert.equal(q.values[3].length,planta==="ACAPULCO"?27:0);
  }
  for(const bad of [{planta:"GLOBAL"},{planta:"E7"},{planta:"PUEBLA,TEHUACAN"},
    {planta:"constructor"},{desde:"2026-02-29"},{hasta:"2025-12-31"},
    {hasta:"2027-01-01"},{empleado:"fixture"},{folio:123}]){
    assert.equal(build({...fleet,...bad},key),null);
  }
});
test("Acapulco roster is E9 historical and not copied to prior or later cutoffs",()=>{
  const a={...fleet,planta:"ACAPULCO"};
  const december=build(a,key).q;
  assert.equal(december.values[3].length,27);
  assert.ok(!december.values[3].includes("AT-005")&&!december.values[3].includes("AT-026"));
  for(const [desde,hasta] of [["2026-12-01","2026-12-05"],["2026-11-01","2026-11-30"],
    ["2027-01-01","2027-01-05"]]){
    assert.deepEqual(build({...a,desde,hasta},key).q.values[3],[]);
  }
  assert.match(december.text,/empresa_no_identificada_en_venta/);
  assert.match(december.text,/en_parte_no_disponibilidad_actual/);
});
test("fleet bridge is read-only and only its exact plant, report and period can continue",async()=>{
  const denied=await run(fleet,[],"invalid");
  assert.equal(denied.code,401);
  assert.deepEqual(denied.sql,[]);
  const rows=Array.from({length:201},(_,i)=>({tipo:"unidad_padron",unidad:"AT-"+(i+1),kg:null}));
  const first=await run(fleet,rows);
  assert.equal(first.code,200);
  assert.equal(first.data.filas.length,200);
  assert.match(first.data.nota,/no acredita flota activa/);
  assert.deepEqual(first.sql.filter(x=>typeof x==="string"),
    ["BEGIN READ ONLY","SET LOCAL statement_timeout='4500ms'","ROLLBACK"]);
  const cursor=first.data.siguiente_cursor;
  assert.ok(cursor);
  const next=await run({...fleet,cursor},rows.slice(200));
  assert.equal(next.selected.values.at(-1),200);
  assert.equal(next.data.filas.length,1);
  for(const changed of [{planta:"MORELOS"},{hasta:"2026-12-08"},{reporte:"ventas_pdv"}]){
    const fail=await run({...fleet,...changed,cursor},[]);
    assert.equal(fail.code,400);
    assert.deepEqual(fail.sql,[]);
  }
});
