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
