"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {configured,getScope,safeQuery,coverage,difference,summarize,salesResult,readConsulta,registerRoutes,PATH}=require("../lib/gpr-provincia-consulta");
const env={
  // Identidades y clave únicamente de ensayo.
  DASHBOARD_JWT_SECRET:"test-only-signing-key-4819276398471592837465",
  GPR_PROVINCIA_READ_ENABLED:"1",GPR_PROVINCIA_TITULAR_ID:"101",GPR_PROVINCIA_DELEGADA_ID:"102",
  GPR_PROVINCIA_GG_ACAPULCO_ID:"103",GPR_PROVINCIA_PLANTAS_DELEGADA:"ACAPULCO",
};
const clock=()=>new Date("2026-12-11T22:00:00Z");
const sess=(id,role,other={})=>({actor_id:id,role,exp:2000000000,...other});
const dirs=[
  {id:101,role_key:"ZP",role_name:"Director ZP"},
  {id:102,role_key:"GA",plant_name:null},
  {id:103,role_key:"GG",plant_name:"Acapulco"},
  {id:104,role_key:"GG",plant_name:"Puebla"},
  {id:105,role_key:"GG",plant_name:"Acapulco"},
  {id:106,role_key:"GA",plant_name:null},
  {id:108,role_key:"AD",plant_name:null},
];
const get=(id,role,other={})=>getScope(configured(env),sess(id,role,other),dirs.find(x=>x.id===id),clock());
test("apagado por defecto, sin identidad inequívoca o delegación explícita",()=>{
  for(const patch of [{GPR_PROVINCIA_READ_ENABLED:"0"},{GPR_PROVINCIA_DELEGADA_ID:"101"},{GPR_PROVINCIA_PLANTAS_DELEGADA:""},{DASHBOARD_JWT_SECRET:"short"}])
    assert.equal(configured({...env,...patch}),null);
});
test("solo titular, delegación y GG designado ven Acapulco; otros GG su planta",()=>{
  assert.equal(get(101,"ZP").length,6);
  assert.deepEqual(get(102,"GA"),["ACAPULCO"]);
  assert.deepEqual(get(103,"GG"),["ACAPULCO"]);
  assert.deepEqual(get(104,"GG"),["PUEBLA"]);
  assert.deepEqual(get(105,"GG"),[]);
  assert.deepEqual(get(106,"GA"),[]);
  assert.deepEqual(get(101,"GG"),[]);
  assert.deepEqual(get(103,"GG",{scope:"seh"}),[]);
  assert.deepEqual(get(103,"GG",{exp:0}),[]);
  assert.deepEqual(getScope(configured(env),sess(103,"GG"),{...dirs[2],plant_key:"PUEBLA"},clock()),[]);
});
test("AD en sesión y GA en directorio solo para la identidad delegada",()=>{
  assert.deepEqual(get(102,"AD",{plantas_permitidas:["PUEBLA"]}),["ACAPULCO"]);
  assert.deepEqual(get(102,"GA"),["ACAPULCO"]);
  const all=configured({...env,GPR_PROVINCIA_PLANTAS_DELEGADA:"PUEBLA,TEHUACAN,ACAPULCO,QUERETARO,SAN_LUIS,MORELOS"});
  assert.equal(getScope(all,sess(102,"AD"),dirs[1],clock()).length,6);
  for (const role of ["ZP","GG","GV","CF_CDMX","ad"]) assert.deepEqual(get(102,role),[]);
  assert.deepEqual(get(106,"AD",{actor_nombre:"Delegada de prueba"}),[]);
  assert.deepEqual(get(108,"AD"),[]);
  assert.deepEqual(get(102,"AD",{scope:"seh"}),[]);
  assert.deepEqual(get(102,"AD",{seh_only:true}),[]);
  assert.deepEqual(get(102,"AD",{exp:0}),[]);
  for (const role_key of ["AD","GG","GV","ZP"]) {
    assert.deepEqual(getScope(configured(env),sess(102,"AD"),{...dirs[1],role_key},clock()),[]);
  }
  assert.deepEqual(getScope(configured(env),sess(102,"AD"),null,clock()),[]);
  assert.deepEqual(getScope(configured(env),sess(102,"AD"),dirs[5],clock()),[]);
});
test("filtros estrictos sin acceso por claves forzadas",()=>{
  const base={planta:"ACAPULCO",mes:"2026-11",corte:"2026-12-10",estacion:"EST_PRUEBA"};
  assert.equal(safeQuery(base,["PUEBLA"],"2026-12-11").status,403);
  assert.equal(safeQuery({...base,empresa:"E7"},["ACAPULCO"],"2026-12-11").status,403);
  for(const x of [{corte:"2026-12-12"},{mes:"2026-13"},{revision:"0"},{estacion:"a b"},{t:"token"},{empresa:["E9","E10"]}])
    assert.notEqual(safeQuery({...base,...x},["ACAPULCO"],"2026-12-11").status,200);
  assert.deepEqual(safeQuery(base,["ACAPULCO"],"2026-12-11").empresas,["E9","E10"]);
});
test("un cero verificado no es dato faltante ni una base incompleta es total",()=>{
  const rz={estado:"COTEJADO",centavos:"0",base:"ORD"};
  assert.deepEqual(coverage([rz],1),rz);
  assert.equal(coverage([rz],2).centavos,null);
  assert.equal(coverage([rz,{...rz,base:"NO_ORD"}],2).estado,"NO_COMPARABLE");
  assert.equal(difference(rz,{...rz,base:"NO_ORD"}).centavos,null);
  assert.equal(difference({...rz,centavos:"97"},rz).centavos,"97");
});
test("gráfica y variación no duplican detalle ni rellenan un mes faltante",()=>{
  const q=safeQuery({planta:"ACAPULCO",mes:"2026-11"},["ACAPULCO"],"2026-12-11");
  const r={empresa:"E9",periodo:q.mes,serie:"SOLICITADO",nivel:"PLANTA",rubro:"TOTAL_REPORTADO",estado:"COTEJADO",centavos:"123",base:"ORD"};
  const s=summarize(q,[r,{...r,nivel:"RUBRO"},{...r,empresa:"E10",centavos:"777"}]);
  assert.equal(s.totals.find(x=>x.periodo===q.mes&&x.serie===r.serie).centavos,"900");
  assert.equal(s.deltas.find(x=>x.serie===r.serie).centavos,null);
  assert.deepEqual(s.coberturaEmpresa.find(x=>x.periodo===q.mes&&x.empresa==="E9"),{periodo:q.mes,empresa:"E9",presupuesto:"COTEJADO",gastoReportado:"SIN_DATO"});
  assert.equal(s.coberturaEmpresa.find(x=>x.periodo==="2026-10"&&x.empresa==="E10").presupuesto,"SIN_DATO");
});
test("ARR alias ambiguo, ausencia y litro derivado se distinguen",()=>{
  assert.equal(salesResult({mapeada:true,ambigua:true,registros:10,kilos:"2"}).estado,"NO_COMPARABLE");
  assert.equal(salesResult({mapeada:true,ambigua:false,registros:0,kilos:null}).litros,null);
  assert.equal(salesResult({mapeada:true,ambigua:false,registros:2,kilos:"54"}).litros,"100.00");
  assert.equal(salesResult({mapeada:true,ambigua:false,registros:1,kilos:"0"}).litros,"0.00");
});

const integ = process.env.GPR_POSTGRES_TEST === "1";
test("PostgreSQL aislado: migración, cortes, cruce de estación y recorrido HTTP/Excel", {skip:!integ}, async (t)=>{
  const {PGlite}=require("@electric-sql/pglite");
  const express=require("express");
  const ExcelJS=require("exceljs");
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    CREATE SCHEMA arr;
    CREATE TABLE arr.ventas_diarias_pdv (plant_code text, fecha date, pdv_original text, kg numeric, canal text, subcanal text);
    CREATE TABLE public.roles (id integer PRIMARY KEY, clave text, nombre text);
    CREATE TABLE public.plantas (id integer PRIMARY KEY, clave text, nombre text);
    CREATE TABLE public.usuarios (id integer PRIMARY KEY, rol_id integer, planta_id integer, activo boolean);
    INSERT INTO public.roles VALUES (1,'ZP','Director ZP'),(2,'GA','Gerencia Regional'),(3,'GG','Gerencia General'),(4,'AD','Asistencia de Dirección');
    INSERT INTO public.plantas VALUES (1,'A','Acapulco'),(2,'P','Puebla');
    INSERT INTO public.usuarios VALUES (101,1,null,true),(102,2,null,true),(103,3,1,true),
      (104,3,2,true),(105,3,1,true),(106,2,null,true),(107,3,1,false),(108,4,null,true);`);
  const sql=fs.readFileSync(path.join(__dirname,"../sql/20261212_gpr_provincia_consulta.sql"),"utf8");
  await db.exec(sql);await db.exec(sql);
  await db.exec(`
    INSERT INTO public.gpr_provincia_estacion VALUES ('EST_PRUEBA','ACAPULCO','Estación de prueba'),('EST_OTRA','ACAPULCO','Otra estación'),('PUE_PRUEBA','PUEBLA','Estación Puebla');
    INSERT INTO public.gpr_provincia_alias_arr VALUES
      ('EST_PRUEBA','ACAPULCO','ESTACION EJEMPLO B1','2026-11-01',null),
      ('EST_PRUEBA','ACAPULCO','ESTACION EJEMPLO B1','2026-11-10',null);
    INSERT INTO arr.ventas_diarias_pdv VALUES ('Acapulco','2026-11-05','ESTACION EJEMPLO B1',27,'Casa','Carburación'),
      ('Acapulco','2026-11-11','ESTACION EJEMPLO B1',27,'Casa','Portátil'),
      ('Puebla','2026-11-11','ESTACION EJEMPLO B1',999,'Casa','Carburación'),
      ('Acapulco','2026-10-31','ESTACION EJEMPLO B1',999,'Casa','Carburación'),
      ('Acapulco','2026-11-12','NO MAPEADO',999,'Casa','Carburación');
    INSERT INTO public.gpr_provincia_revision
      (empresa,periodo,serie,revision,vigente_desde,registrado_en,estado,base_comparacion,fuente,huella)
    VALUES
      ('E9','2026-11-01','SOLICITADO',1,'2026-11-01','2026-11-02','COTEJADO','ORDINARIO','Prueba E9',repeat('a',64)),
      ('E10','2026-11-01','SOLICITADO',1,'2026-11-01','2026-11-02','COTEJADO','ORDINARIO','Prueba E10',repeat('b',64)),
      ('E10','2026-11-01','GASTO_REPORTADO',1,'2026-11-01','2026-11-02','COTEJADO','ORDINARIO','Cierre de ensayo',repeat('c',64)),
      ('E9','2026-11-01','SOLICITADO',2,'2026-11-15','2026-12-05','COTEJADO','ORDINARIO','Prueba E9 v2',repeat('d',64)),
      ('E7','2026-11-01','SOLICITADO',1,'2026-11-01','2026-11-02','COTEJADO','ORDINARIO','Prueba E7',repeat('e',64));
    INSERT INTO public.gpr_provincia_linea VALUES
      (1,'PLANTA','TOTAL_REPORTADO','',null,'COTEJADO',2000,'Resumen!G7'),
      (2,'PLANTA','TOTAL_REPORTADO','',null,'COTEJADO',5000,'Resumen!G8'),
      (3,'ESTACION','RENTA','EST_PRUEBA','EST_PRUEBA','COTEJADO',7000,'Control!H5'),
      (4,'PLANTA','TOTAL_REPORTADO','',null,'COTEJADO',3000,'Resumen!G7'),
      (5,'PLANTA','TOTAL_REPORTADO','',null,'COTEJADO',0,'Resumen!G6');`);
  const g=(extra)=>safeQuery({planta:"ACAPULCO",mes:"2026-11",...extra},["ACAPULCO"],"2026-12-11");
  for(const [corte, cents] of [["2026-11-10","7000"],["2026-11-30","7000"],["2026-12-09","8000"]]){
    const z=await readConsulta(db,g({corte}));
    assert.equal(z.data.totals.find(x=>x.periodo==="2026-11"&&x.serie==="SOLICITADO").centavos,cents);
    assert.equal(z.data.gastoPresupuesto.centavos,null);
    const line=z.data.rows.find(x=>x.empresa==="E9"&&x.serie==="SOLICITADO");
    assert.equal(line?.cambioRevision.centavos,cents==="8000"?"1000":null);
    assert.equal(z.data.historial.filter(x=>x.empresa==="E9").length,cents==="8000"?2:1);
  }
  await assert.rejects(db.exec("INSERT INTO public.gpr_provincia_linea VALUES (2,'RUBRO','SUELDO_NOMINAL','',null,'COTEJADO',999,'Resumen!G9')"));
  const q=g({estacion:"EST_PRUEBA",corte:"2026-12-09"});
  let z=await readConsulta(db,q);
  assert.equal(z.data.venta.kilos,"54.00");assert.equal(z.data.venta.litros,"100.00");assert.equal(z.data.rentaPorLitro,null);
  assert.deepEqual(z.data.venta.canales,[
    {canal:"Casa",subcanal:"Carburación",kilos:"27.00",litros:"50.00"},
    {canal:"Casa",subcanal:"Portátil",kilos:"27.00",litros:"50.00"}
  ]);
  assert.equal(z.data.ventaFacturada.centavos,null);assert.equal(z.data.rentaReportada.centavos,"7000");
  assert.equal(z.data.comparacionEstacion.empresaRenta,"E10");
  assert.equal(z.data.comparacionEstacion.empresaVendedoraArr,null);
  assert.equal(z.data.comparacionEstacion.pagoComprobado,"SIN_DATO");
  assert.equal(z.data.comparacionEstacion.estado,"NO_COMPARABLE");
  const parcial=await readConsulta(db,g({estacion:"EST_PRUEBA",corte:"2026-11-10"}));
  assert.equal(parcial.data.venta.litros,"50.00");
  assert.equal(parcial.data.comparacionEstacion.corteDentroDelMes,true);
  assert.equal(parcial.data.rentaPorLitro,null);
  assert.match(parcial.data.comparacionEstacion.motivos[0],/no incluye todo el mes/);
  // Una recarga cambia la serie comercial actual para ese corte; el gasto no se reescribe.
  await db.exec("UPDATE arr.ventas_diarias_pdv SET kg=54 WHERE plant_code='Acapulco' AND fecha='2026-11-05'");
  const recarga=await readConsulta(db,q);
  assert.equal(recarga.data.venta.litros,"150.00");
  assert.equal(recarga.data.rentaReportada.centavos,"7000");
  assert.equal(recarga.data.rentaPorLitro,null);
  assert.match(recarga.data.venta.fuente,/carga vigente.*no es una versión histórica/);
  await db.exec("UPDATE arr.ventas_diarias_pdv SET kg=27 WHERE plant_code='Acapulco' AND fecha='2026-11-05'");
  await db.exec(`
    INSERT INTO public.gpr_provincia_revision(empresa,periodo,serie,revision,vigente_desde,registrado_en,estado,base_comparacion,fuente,huella)
    VALUES ('E9','2026-11-01','FACTURACION_COTEJADA',1,'2026-11-30','2026-11-30','COTEJADO','ORDINARIO','Factura de ensayo',repeat('f',64));
    INSERT INTO public.gpr_provincia_linea VALUES (6,'ESTACION','FACTURACION_TOTAL','EST_PRUEBA','EST_PRUEBA','COTEJADO',25000,'Control!H5');
  `);
  const factura=await readConsulta(db,q);
  assert.equal(factura.data.ventaFacturada.centavos,"25000");
  assert.equal(factura.data.comparacionEstacion.empresaFacturacion,"E9");
  assert.equal(factura.data.comparacionEstacion.empresaVendedoraArr,null);
  assert.equal(factura.data.rentaPorLitro,null);
  assert.match(factura.data.comparacionEstacion.motivos.join(" "),/empresas distintas/);
  assert.equal(await readConsulta(db,{...q,estacion:"PUE_PRUEBA"}).then(x=>x.status),404);
  await db.exec("INSERT INTO public.gpr_provincia_alias_arr VALUES ('EST_OTRA','ACAPULCO','ESTACION EJEMPLO B1','2026-11-15',null)");
  z=await readConsulta(db,q);
  assert.equal(z.data.venta.estado,"NO_COMPARABLE");assert.equal(z.data.rentaPorLitro,null);
  await db.exec("DELETE FROM public.gpr_provincia_alias_arr WHERE estacion='EST_OTRA'");
  const previous=process.env.DASHBOARD_JWT_SECRET;process.env.DASHBOARD_JWT_SECRET=env.DASHBOARD_JWT_SECRET;
  t.after(()=>{if(previous===undefined)delete process.env.DASHBOARD_JWT_SECRET;else process.env.DASHBOARD_JWT_SECRET=previous;});
  const {dashboardAuthMiddleware,createDashboardToken}=require("../lib/dashboard-auth");
  const app=express();
  registerRoutes(app,{clock,pool:{query:db.query.bind(db),connect:async()=>({query:db.query.bind(db),release(){}})},
    auth:dashboardAuthMiddleware,env,excelFactory:()=>new ExcelJS.Workbook()});
  const server=app.listen(0,"127.0.0.1");t.after(()=>new Promise(resolve=>server.close(resolve)));
  await new Promise((resolve,reject)=>server.on("listening",resolve).on("error",reject));
  const endpoint="http://127.0.0.1:"+server.address().port+PATH;
  const request=(suffix,id,role,extra={})=>fetch(endpoint+suffix,{headers:id?{Authorization:"Bearer "+createDashboardToken({actor_id:id,role,...extra})}:{}});
  const query="?planta=ACAPULCO&mes=2026-11&corte=2026-12-09&estacion=EST_PRUEBA";
  for(const [id,role] of [[101,"ZP"],[102,"GA"],[102,"AD"],[103,"GG"]]){
    const response=await request(query,id,role);assert.equal(response.status,200);
    assert.equal((await response.json()).rentaPorLitro,null);
    assert.match(response.headers.get("cache-control"),/no-store/);
  }
  const access=await request("/acceso",102,"AD",{plantas_permitidas:["PUEBLA"]});
  assert.equal(access.status,200);
  assert.deepEqual((await access.json()).plantas.map(p=>p.id),["ACAPULCO"]);
  assert.equal((await request("/acceso",106,"AD")).status,403);
  assert.equal((await request("/acceso",108,"AD")).status,403);
  for(const suffix of [query,"/excel"+query]){
    assert.equal((await request(suffix)).status,401);
    for(const [id,role] of [[104,"GG"],[105,"GG"],[106,"GA"],[106,"AD"],[107,"GG"],[108,"AD"]])
      assert.equal((await request(suffix,id,role)).status,403);
    assert.equal((await request(suffix,101,"ZP",{scope:"seh"})).status,403);
    assert.equal((await request(suffix,102,"AD",{scope:"seh"})).status,403);
    assert.equal((await fetch(endpoint+suffix,{headers:{Authorization:"Bearer sesion-no-valida"}})).status,401);
  }
  const puebla="?planta=PUEBLA&mes=2026-11&corte=2026-12-09";
  assert.equal((await request(puebla,104,"GG")).status,200);
  for(const suffix of [puebla,"/excel"+puebla])
    assert.equal((await request(suffix,102,"AD",{plantas_permitidas:["PUEBLA"]})).status,403);
  for(const [id,role] of [[101,"ZP"],[102,"AD"],[103,"GG"]]){
    const ex=await request("/excel"+query,id,role);assert.equal(ex.status,200);
    const book=new ExcelJS.Workbook();await book.xlsx.load(Buffer.from(await ex.arrayBuffer()));
    assert.equal(book.getWorksheet("Venta por estación").getCell("B4").value,"100.00");
    const estacion=book.getWorksheet("Venta por estación");
    assert.equal(estacion.getCell("B5").value,null);
    assert.equal(estacion.getCell("B7").value,250);
    assert.equal(estacion.getCell("B16").value,"No identificada");
    const valores=book.getWorksheet("Consulta").getRows(4,2).map(row=>row.getCell(9).value).sort((a,b)=>a-b);
    assert.deepEqual(valores,[70,250]);
  }
  const excelCobertura=await request("/excel"+puebla,104,"GG");
  assert.equal(excelCobertura.status,200);
  const workbookCobertura=new ExcelJS.Workbook();await workbookCobertura.xlsx.load(Buffer.from(await excelCobertura.arrayBuffer()));
  const hojaCobertura=workbookCobertura.getWorksheet("Cobertura");
  assert.deepEqual(hojaCobertura.getRow(5).values.slice(1),["2026-11","E7","COTEJADO","SIN_DATO"]);
  await db.exec("UPDATE public.usuarios SET activo=false WHERE id=102");
  for(const suffix of ["/acceso",query,"/excel"+query])
    assert.equal((await request(suffix,102,"AD")).status,403);
});
