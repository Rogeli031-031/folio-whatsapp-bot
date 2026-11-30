'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const express=require('express');
const {fixture}=require('./igf-san-luis-taller-xlsx.test');
const {createUpload}=require('../lib/igf-san-luis-taller-upload');

test('acceso se niega si no existe historial o la cuenta no está habilitada',async()=>{
 const deny=createUpload({pool:{query:async()=>{throw Object.assign(new Error(),{code:'42P01'});}}});
 assert.equal(await deny.canUpload(3),false);
 await assert.rejects(()=>deny.preview(3,{}),{status:403});
 const service=createUpload({pool:{query:async()=>({rowCount:0})}});
 await assert.rejects(()=>service.preview(99,{}),{status:403});
});

test('rutas reales verifican permiso, corte del Excel, bytes e historial de San Luis',async()=>{
 const inserts=[], queries=[];
 const history=new Map();
 const query=async (sql,args=[])=>{
  queries.push(sql);
  if(sql.includes('taller_operador'))return {rowCount:[3,8].includes(args[0])?1:0};
  if(sql.startsWith('SELECT id,revision')){const row=history.get(args.join(':'));return {rowCount:row?1:0,rows:row?[row]:[]};}
  if(sql.startsWith('INSERT INTO arr.igf_san_luis_taller_revision')){
   const row={id:1,revision:1};history.set([args[0],args[2]].join(':'),row);return {rowCount:1,rows:[row]};
  }
  if(sql.startsWith('INSERT INTO arr.igf_san_luis_taller_detalle')){
   const data=JSON.parse(args[1]);inserts.push(...data);return {rowCount:data.length};
  }
  return {rowCount:0,rows:[]};
 };
 const pool={query,connect:async()=>({query,release(){}})};
 const app=express();
 app.use(express.json({limit:'3mb'}));
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const requireRoute=(p)=>{assert.equal(p,'./lib/igf-san-luis-taller-upload');return {createUpload};};
 const start=source.indexOf('const igfSanLuisWorkshopUpload'),end=source.indexOf('const igfMorelosWorkshopUpload',start);
 assert.ok(start>=0&&end>start);
 vm.runInNewContext(source.slice(start,end),{app,require:requireRoute,pool,getForecastBusinessTodayYmd:()=> '2026-11-30',dashboardAuthMiddleware:(req,res,next)=>{req.dashboardAuth={actor_id:Number(req.get('X-Test-Account'))};next();}});
 const server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 try{
  const url='http://127.0.0.1:'+server.address().port+'/api/dashboard/igf-diario-taller-san-luis/';
  const call=(step,id,body)=>fetch(url+step,{method:body?'POST':'GET',headers:{'X-Test-Account':String(id),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  assert.deepEqual(await (await call('acceso',3)).json(),{allowed:true});
  assert.deepEqual(await (await call('acceso',8)).json(),{allowed:true});
  const xlsx=(await fixture()).toString('base64');
  assert.equal((await call('preview',99,{xlsx})).status,403);
  const pr=await call('preview',3,{xlsx});assert.equal(pr.status,200);
  const p=await pr.json();assert.equal(p.rowCount,2);assert.equal(p.records[1].exitTiming,'posterior_al_corte');
  const b={xlsx,confirm:p.confirm,reportDate:'2026-11-27',dateConfirmed:true};
  assert.equal((await call('confirm',8,b)).status,409);
  assert.equal((await call('confirm',3,{...b,reportDate:'2026-11-28'})).status,422);
  const t=(await fixture(s=>{s.getCell('J22').value=33;})).toString('base64');
  assert.equal((await call('confirm',3,{...b,xlsx:t})).status,409);
  assert.equal(inserts.length,0);
  assert.deepEqual(await (await call('confirm',3,b)).json(),{id:1,revision:1,duplicate:false});
  assert.deepEqual(await (await call('confirm',3,b)).json(),{id:1,revision:1,duplicate:true});
  assert.equal(inserts.length,2);
  assert.equal(inserts[1].exit,null);
  assert.ok(queries.filter(s=>s.includes('taller')).every(s=>/san[_-]luis/.test(s)));
 }finally{await new Promise(r=>server.close(r));}
});
