"use strict";

const { isDirectorZPForDashboard } = require("./dashboard-es-zp");

const PATH = "/api/dashboard/gasto-presupuesto-real";
const PLANTS = Object.freeze({
  PUEBLA: { label: "Puebla", empresas: ["E7"] },
  TEHUACAN: { label: "Tehuacán", empresas: ["E8"] },
  ACAPULCO: { label: "Acapulco", empresas: ["E9", "E10"] },
  QUERETARO: { label: "Querétaro", empresas: ["E12"] },
  SAN_LUIS: { label: "San Luis Potosí", empresas: ["E13"] },
  MORELOS: { label: "Morelos", empresas: ["E15"] },
});
const SERIES = ["SOLICITADO", "AUTORIZADO_DOCUMENTADO", "GASTO_REPORTADO", "PASIVO_REPORTADO", "FACTURACION_COTEJADA"];
const ALL = Object.keys(PLANTS);
const IDENTITY_SQL = `
  SELECT u.id, r.clave role_key, r.nombre role_name, p.clave plant_key, p.nombre plant_name
  FROM public.usuarios u JOIN public.roles r ON u.rol_id = r.id
  LEFT JOIN public.plantas p ON p.id = u.planta_id
  WHERE u.id = $1 AND u.activo IS TRUE`;
const STATIONS_SQL = `
  SELECT codigo, etiqueta FROM public.gpr_provincia_estacion
  WHERE planta = $1 ORDER BY etiqueta,codigo LIMIT 250`;
const REVISIONS_SQL = `
  WITH v AS (
    SELECT DISTINCT ON (empresa, periodo, serie) *
    FROM public.gpr_provincia_revision
    WHERE empresa = ANY($1::text[]) AND periodo BETWEEN $2::date AND $3::date
      AND vigente_desde <= $4::date AND registrado_en < (($4::date + 1)::timestamp AT TIME ZONE 'America/Mexico_City')
      AND registrado_en <= CURRENT_TIMESTAMP AND estado='COTEJADO'
      AND ($5::integer IS NULL OR periodo <> $3::date OR revision = $5::integer)
    ORDER BY empresa, periodo, serie, vigente_desde DESC, revision DESC
  )
  SELECT v.empresa,to_char(v.periodo,'YYYY-MM') periodo,v.serie,v.revision,v.base_comparacion base,
    to_char(v.vigente_desde,'YYYY-MM-DD') vigencia,v.fuente,l.referencia,l.nivel,l.rubro,l.detalle,
    l.estado,l.monto_centavos::text centavos
  FROM v LEFT JOIN public.gpr_provincia_linea l ON l.revision_id = v.id
    AND ((v.periodo <> $3::date AND $6::text IS NULL AND l.nivel = 'PLANTA' AND l.rubro = 'TOTAL_REPORTADO')
      OR (v.periodo = $3::date AND (($6::text IS NULL AND l.nivel <> 'ESTACION') OR ($6::text IS NOT NULL AND l.estacion = $6))))
  ORDER BY v.periodo,v.empresa,v.serie,l.nivel,l.rubro,l.detalle LIMIT 1601`;
const VERSIONS_SQL = `
  SELECT empresa,serie,revision,to_char(vigente_desde,'YYYY-MM-DD') vigencia,fuente
  FROM public.gpr_provincia_revision
  WHERE empresa = ANY($1::text[]) AND periodo=$2::date AND estado='COTEJADO'
    AND vigente_desde <= $3::date AND registrado_en < (($3::date + 1)::timestamp AT TIME ZONE 'America/Mexico_City')
    AND registrado_en <= CURRENT_TIMESTAMP
  ORDER BY empresa,serie,vigente_desde DESC,revision DESC LIMIT 201`;
const PREVIOUS_SQL = `
  WITH targets AS (
    SELECT DISTINCT ON (empresa,serie) empresa,serie,revision,vigente_desde
    FROM public.gpr_provincia_revision
    WHERE empresa = ANY($1::text[]) AND periodo=$2::date AND estado='COTEJADO'
      AND vigente_desde <= $3::date AND registrado_en < (($3::date + 1)::timestamp AT TIME ZONE 'America/Mexico_City')
      AND registrado_en <= CURRENT_TIMESTAMP AND ($4::int IS NULL OR revision=$4::int)
    ORDER BY empresa,serie,vigente_desde DESC,revision DESC
  ), anterior AS (
    SELECT DISTINCT ON (p.empresa,p.serie) p.*
    FROM public.gpr_provincia_revision p JOIN targets t ON t.empresa=p.empresa AND t.serie=p.serie
    WHERE p.periodo=$2::date AND p.estado='COTEJADO' AND
      (p.vigente_desde,p.revision) < (t.vigente_desde,t.revision) AND
      p.registrado_en < (($3::date + 1)::timestamp AT TIME ZONE 'America/Mexico_City') AND p.registrado_en <= CURRENT_TIMESTAMP
    ORDER BY p.empresa,p.serie,p.vigente_desde DESC,p.revision DESC
  )
  SELECT a.empresa,a.serie,a.revision,a.base_comparacion base,l.nivel,l.rubro,l.detalle,l.estado,l.monto_centavos::text centavos
  FROM anterior a JOIN public.gpr_provincia_linea l ON l.revision_id=a.id
  WHERE ($5::text IS NULL AND l.nivel <> 'ESTACION') OR ($5::text IS NOT NULL AND l.estacion=$5)
  ORDER BY a.empresa,a.serie,l.nivel,l.rubro,l.detalle LIMIT 1601`;
const SALES_SQL = `
  WITH etiquetas AS (
    SELECT a.alias_arr,a.desde,a.hasta FROM public.gpr_provincia_alias_arr a
    WHERE a.planta=$1 AND a.estacion=$2
      AND a.desde < ($3::date + interval '1 month')
      AND (a.hasta IS NULL OR a.hasta > $3::date)
  ), ambig AS (
    SELECT 1 FROM etiquetas e JOIN public.gpr_provincia_alias_arr b
       ON b.planta=$1 AND b.estacion<>$2 AND b.alias_arr=e.alias_arr
      AND greatest(e.desde,b.desde,$3::date) <
          least(coalesce(e.hasta,'infinity'::date),coalesce(b.hasta,'infinity'::date),($3::date + interval '1 month')::date)
    LIMIT 1
  ), mov AS (
    SELECT v.fecha,v.kg,NULLIF(btrim(v.canal),'') canal,NULLIF(btrim(v.subcanal),'') subcanal
    FROM arr.ventas_diarias_pdv v
    WHERE v.plant_code=$4 AND v.fecha >= $3::date AND v.fecha < $3::date + interval '1 month' AND v.fecha <= $5::date
      AND NOT EXISTS (SELECT FROM ambig)
      AND EXISTS (SELECT FROM etiquetas e WHERE v.pdv_original=e.alias_arr AND v.fecha>=e.desde AND (e.hasta IS NULL OR v.fecha<e.hasta))
  ), por_canal AS (
    SELECT canal,subcanal,SUM(kg)::numeric(18,2)::text kilos
    FROM mov WHERE kg IS NOT NULL GROUP BY canal,subcanal
  )
  SELECT EXISTS (SELECT FROM etiquetas) mapeada, EXISTS (SELECT FROM ambig) ambigua,
    to_char(max(fecha) FILTER (WHERE kg IS NOT NULL),'YYYY-MM-DD') ultima_fecha,
    COUNT(kg)::integer registros, SUM(kg)::numeric(18,2)::text kilos,
    COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.canal NULLS LAST,c.subcanal NULLS LAST) FROM por_canal c),'[]'::jsonb) canales
  FROM mov`;

function clean(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
function canonicalPlant(value) {
  const key = clean(value);
  return key === "SAN_LUIS_POTOSI" || key === "SLP" ? "SAN_LUIS" : Object.hasOwn(PLANTS,key) ? key : null;
}
function actorId(id) {
  return (typeof id === "string" || Number.isSafeInteger(id)) && /^[1-9][0-9]{0,14}$/.test(String(id)) ? String(id) : null;
}
function configured(env) {
  const owner = actorId(env.GPR_PROVINCIA_TITULAR_ID);
  const delegate = actorId(env.GPR_PROVINCIA_DELEGADA_ID);
  const acapGG = actorId(env.GPR_PROVINCIA_GG_ACAPULCO_ID);
  const raw = (env.GPR_PROVINCIA_PLANTAS_DELEGADA || "").split(",").map(x=>x.trim()).filter(Boolean);
  const key = env.DASHBOARD_JWT_SECRET || env.JWT_SECRET || "";
  if (env.GPR_PROVINCIA_READ_ENABLED !== "1" || Buffer.byteLength(key) < 32 || key !== key.trim() ||
      key === "folio-dashboard-secret-change-in-production" || !owner || !delegate || !acapGG ||
      new Set([owner,delegate,acapGG]).size !== 3 || !raw.includes("ACAPULCO") || raw.some(x=>!ALL.includes(x))) return null;
  return {owner,delegate,acapGG,delegatePlants:[...new Set(raw)]};
}
function getScope(settings, session, dir, now = new Date()) {
  const id = actorId(session?.actor_id);
  if (!settings || !id || id !== actorId(dir?.id) || session.scope != null || session.seh_only ||
      !Number.isSafeInteger(session.exp) || session.exp * 1000 <= +now) return [];
  const role = clean(dir.role_key);
  if (id === settings.owner)
    return session.role === "ZP" && isDirectorZPForDashboard(dir.role_key, dir.role_name) ? [...ALL] : [];
  if (id === settings.delegate) {
    // Dashboard puede emitir AD para esta cuenta aunque el directorio conserve GA.
    // Mantener la delegación ligada a la identidad activa y a su lista explícita de plantas.
    return role === "GA" && (session.role === "GA" || session.role === "AD") ? [...settings.delegatePlants] : [];
  }
  if (role !== "GG" || session.role !== "GG") return [];
  const byName=canonicalPlant(dir.plant_name), byKey=canonicalPlant(dir.plant_key);
  if (byName && byKey && byName !== byKey) return [];
  const p=byName || byKey;
  return p && (p !== "ACAPULCO" || settings.acapGG === id) ? [p] : [];
}
function mxDay(clock) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit" }).formatToParts(clock);
  return ["year","month","day"].map(k=>p.find(x=>x.type===k).value).join("-");
}
function isoDay(s) {
  if (typeof s !== "string" || !/^20\d{2}-\d\d-\d\d$/.test(s)) return false;
  const d=new Date(s+"T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0,10) === s;
}
function safeQuery(input, scoped, today) {
  if (!input || Object.keys(input).some(x=>!["planta","empresa","mes","corte","revision","estacion"].includes(x))) return {status:400};
  const planta=input.planta;
  if (typeof planta!=="string" || !ALL.includes(planta)) return {status:400};
  if (!scoped.includes(planta)) return {status:403};
  const {empresas}=PLANTS[planta];
  const empresa=input.empresa;
  if (empresa != null && (typeof empresa!=="string" || !empresas.includes(empresa))) return {status:403};
  const corte=input.corte ?? today;
  const mes=input.mes ?? (typeof corte==="string" ? corte.slice(0,7) : "");
  const estacion=input.estacion ?? null;
  const r=input.revision ?? null;
  if (typeof mes!=="string" || !isoDay(mes+"-01") || !isoDay(corte) || corte>today || mes>corte.slice(0,7) ||
      (estacion!==null && (typeof estacion!=="string" || !/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(estacion))) ||
      (r!==null && (typeof r!=="string" || !/^[1-9]\d{0,4}$/.test(r)))) return {status:400};
  const first=new Date(mes+"-01T00:00:00Z"); first.setUTCMonth(first.getUTCMonth()-3);
  return {status:200,planta,empresas:empresa?[empresa]:empresas,mes,corte,desde:first.toISOString().slice(0,10),revision:r?Number(r):null,estacion};
}
function coverage(rows, expected, equalBase=true) {
  if (rows.some(x=>x.estado==="NO_COMPARABLE")) return {estado:"NO_COMPARABLE",centavos:null};
  if (expected===0 || rows.length!==expected || rows.some(x=>x.estado!=="COTEJADO" || x.centavos==null)) return {estado:"SIN_DATO",centavos:null};
  if(equalBase && new Set(rows.map(x=>x.base)).size!==1) return {estado:"NO_COMPARABLE",centavos:null};
  return {estado:"COTEJADO",centavos:rows.reduce((s,x)=>s+BigInt(x.centavos),0n).toString(),base:rows[0].base};
}
function difference(a,b) {
  if(a.estado!=="COTEJADO"||b.estado!=="COTEJADO")return {estado:a.estado==="NO_COMPARABLE"||b.estado==="NO_COMPARABLE"?"NO_COMPARABLE":"SIN_DATO",centavos:null};
  if(a.base!==b.base)return {estado:"NO_COMPARABLE",centavos:null};
  return {estado:"COTEJADO",centavos:(BigInt(a.centavos)-BigInt(b.centavos)).toString()};
}
function summarize(q, allRows) {
  const totals=[];
  const months=Array.from({length:4},(_,i)=>{const d=new Date(q.desde+"T00:00:00Z");d.setUTCMonth(d.getUTCMonth()+i);return d.toISOString().slice(0,7);});
  for(const periodo of months) for(const serie of SERIES) {
    const t=allRows.filter(x=>x.periodo===periodo&&x.serie===serie&&x.nivel==="PLANTA"&&x.rubro==="TOTAL_REPORTADO");
    totals.push({periodo,serie,...coverage(t,q.empresas.length)});
  }
  const rows=allRows.filter(x=>x.periodo===q.mes&&x.nivel);
  const total=(m,s)=>totals.find(x=>x.periodo===m&&x.serie===s);
  const deltas=SERIES.map(serie=>({serie,...difference(total(q.mes,serie),total(months[2],serie))}));
  const gastoPresupuesto=difference(total(q.mes,"GASTO_REPORTADO"),total(q.mes,"SOLICITADO"));
  const coberturaEmpresa=q.estacion?[]:months.flatMap(periodo=>q.empresas.map(empresa=>{
    const rowsEmpresa=allRows.filter(x=>x.periodo===periodo&&x.empresa===empresa&&x.nivel==="PLANTA"&&x.rubro==="TOTAL_REPORTADO");
    return {periodo,empresa,
      presupuesto:coverage(rowsEmpresa.filter(x=>x.serie==="SOLICITADO"),1).estado,
      gastoReportado:coverage(rowsEmpresa.filter(x=>x.serie==="GASTO_REPORTADO"),1).estado};
  }));
  return {rows,totals,deltas,gastoPresupuesto,coberturaEmpresa};
}
function salesResult(row) {
  const fuente="ARR por punto de venta: volumen recalculado con la carga vigente por fecha de venta; no es una versión histórica ni facturación.";
  if(!row?.mapeada || row.ambigua || !row.registros || row.kilos==null)
    return {estado:row?.ambigua?"NO_COMPARABLE":"SIN_DATO",kilos:null,litros:null,ultimaFecha:null,canales:[],fuente};
  const kilos=String(row.kilos);
  const litrosDe=kg=>(Number(kg)/0.54).toFixed(2);
  const canales=(Array.isArray(row.canales)?row.canales:[]).map(c=>({canal:c.canal,subcanal:c.subcanal,kilos:c.kilos,litros:litrosDe(c.kilos)}));
  return {estado:"COTEJADO",kilos,litros:litrosDe(kilos),registros:row.registros,ultimaFecha:row.ultima_fecha,
    conversionKgPorLitro:0.54,canales,fuente};
}
function stationComparison(q,rentas,facturas,venta) {
  const importe=rows=>rows.length>1?{estado:"NO_COMPARABLE",centavos:null}:coverage(rows,1);
  const rentaReportada=importe(rentas), ventaFacturada=importe(facturas);
  const empresaDe=(rows,result)=>result.estado==="COTEJADO"?rows[0].empresa:null;
  const empresaRenta=empresaDe(rentas,rentaReportada), empresaFacturacion=empresaDe(facturas,ventaFacturada);
  const [year,month]=q.mes.split("-").map(Number);
  const ultimoDiaMes=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
  const corteDentroDelMes=q.corte<ultimoDiaMes;
  const motivos=[];
  if(corteDentroDelMes)motivos.push("El corte no incluye todo el mes.");
  if(rentaReportada.estado==="NO_COMPARABLE")motivos.push("La renta reportada tiene más de una partida o una base no comparable.");
  else if(rentaReportada.estado==="SIN_DATO")motivos.push("No hay una renta reportada cotejada al corte.");
  if(venta.estado==="NO_COMPARABLE")motivos.push("El alias de ARR coincide con más de una estación.");
  else if(venta.estado==="SIN_DATO")motivos.push("Sin volumen ARR cotejado para la estación y el periodo.");
  else {
    motivos.push("ARR no identifica la empresa vendedora ni acredita que la carga mensual esté completa.");
    if(Number(venta.kilos)<=0)motivos.push("No hay volumen positivo para calcular el indicador.");
  }
  if(empresaRenta&&empresaFacturacion&&empresaRenta!==empresaFacturacion)
    motivos.push("La renta y la facturación documentadas pertenecen a empresas distintas.");
  const estado=rentaReportada.estado==="NO_COMPARABLE"||venta.estado==="NO_COMPARABLE"||corteDentroDelMes
    ||(rentaReportada.estado==="COTEJADO"&&venta.estado==="COTEJADO")?"NO_COMPARABLE":"SIN_DATO";
  // El ARR actual solo tiene planta. Ni un filtro contable ni el prefijo de PDV prueban empresa o cobertura.
  return {rentaPorLitro:null,rentaReportada,ventaFacturada,comparacionEstacion:{estado,motivos,empresaRenta,
    empresaFacturacion,empresaVendedoraArr:null,pagoComprobado:"SIN_DATO",corteDentroDelMes,ultimoDiaMes}};
}
async function readConsulta(source, q) {
  const stationRows=(await source.query(STATIONS_SQL,[q.planta])).rows;
  if (q.estacion && !stationRows.some(x=>x.codigo===q.estacion)) return {status:404};
  const ro=(await source.query(REVISIONS_SQL,[q.empresas,q.desde,q.mes+"-01",q.corte,q.revision,q.estacion])).rows;
  if(ro.length>1600)return {status:422};
  const historial=(await source.query(VERSIONS_SQL,[q.empresas,q.mes+"-01",q.corte])).rows;
  if(historial.length>200)return {status:422};
  const versiones=[...new Set(historial.map(x=>x.revision))].sort((a,b)=>a-b);
  const model=summarize(q,ro);
  const previous=(await source.query(PREVIOUS_SQL,[q.empresas,q.mes+"-01",q.corte,q.revision,q.estacion])).rows;
  if(previous.length>1600)return {status:422};
  const key=x=>[x.empresa,x.serie,x.nivel,x.rubro,x.detalle].join("|");
  const previousByKey=new Map(previous.map(x=>[key(x),x]));
  model.rows=model.rows.map(line=>{
    const old=previousByKey.get(key(line));
    return {...line,revisionAnterior:old?.revision??null,
      cambioRevision:difference(line,old??{estado:"SIN_DATO",centavos:null})};
  });
  let venta=null;
  let cruce={rentaPorLitro:null,rentaReportada:null,ventaFacturada:null,comparacionEstacion:null};
  if(q.estacion) {
    const pl=q.planta==="SAN_LUIS"?"San Luis":q.planta==="QUERETARO"?"Queretaro":q.planta==="TEHUACAN"?"Tehuacan":PLANTS[q.planta].label;
    venta=salesResult((await source.query(SALES_SQL,[q.planta,q.estacion,q.mes+"-01",pl,q.corte])).rows[0]);
    const rentas=model.rows.filter(x=>x.nivel==="ESTACION"&&x.rubro==="RENTA"&&x.serie==="GASTO_REPORTADO");
    const facturas=model.rows.filter(x=>x.nivel==="ESTACION"&&x.rubro==="FACTURACION_TOTAL"&&x.serie==="FACTURACION_COTEJADA");
    cruce=stationComparison(q,rentas,facturas,venta);
  }
  return {status:200,data:{planta:q.planta,empresas:q.empresas,mes:q.mes,corte:q.corte,revision:q.revision,versiones,historial,
    estaciones:stationRows,estacion:q.estacion,venta,...cruce,...model}};
}
function registerRoutes(app,{pool,auth,env=process.env,clock=()=>new Date(),excelFactory=()=>new (require("exceljs").Workbook)()}) {
  const deny=(res,status=403)=>res.status(status).json({error:"Consulta privada no disponible para esta sesión o planta."});
  const authGate=(req,res,next)=>{
    res.set("Cache-Control","private, no-store");res.vary("Authorization");
    if(!/^Bearer \S+$/i.test(req.get("Authorization")||""))return deny(res,401);
    return auth(req,res,next);
  };
  const scoped=handler=>async(req,res)=>{
    try {
      const config=configured(env), id=actorId(req.dashboardAuth?.actor_id);
      if(!config||!id)return deny(res);
      const dir=(await pool.query(IDENTITY_SQL,[id])).rows;
      const plants=getScope(config,req.dashboardAuth,dir.length===1?dir[0]:null,clock());
      if(!plants.length)return deny(res);
      return await handler(req,res,plants);
    } catch {if(!res.headersSent)return res.status(503).json({error:"Consulta no disponible; no se muestran cifras."});}
  };
  app.get(PATH+"/acceso",authGate,scoped((_req,res,plants)=>res.json({disponible:true,plantas:plants.map(p=>({id:p,...PLANTS[p]}))})));
  function dataRoute(exportExcel) {
    return scoped(async(req,res,scope)=>{
      const q=safeQuery(req.query,scope,mxDay(clock()));
      if(q.status!==200)return q.status===403?deny(res):res.status(400).json({error:"Revisa planta, periodo, fecha de corte o revisión."});
      let result;
      const client=await pool.connect();
      try {
        await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        await client.query("SET LOCAL statement_timeout='5000ms'");
        result=await readConsulta(client,q);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK").catch(()=>{}); throw e;
      } finally {client.release();}
      if(result.status!==200)return res.status(result.status).json({error:"Detalle no disponible. Acota la selección."});
      if(!exportExcel)return res.json(result.data);
      const wb=excelFactory(), sheet=wb.addWorksheet("Consulta");
      sheet.addRow(["Planta",q.planta,"Mes",q.mes,"Corte CDMX",q.corte,"Revisión",q.revision??"Vigente"]);
      sheet.addRow(["Control de gasto reportado; no equivale a pago ni a resultado financiero oficial."]);
      sheet.addRow(["Empresa","Serie","Revisión","Vigencia","Nivel","Rubro","Detalle","Estado","Importe MXN","Fuente","Referencia","Revisión anterior","Cambio vs. revisión anterior MXN"]);
      for(const x of result.data.rows)sheet.addRow([x.empresa,x.serie,x.revision,x.vigencia,x.nivel,x.rubro,x.detalle,x.estado,x.centavos===null?null:Number(x.centavos)/100,x.fuente,x.referencia,x.revisionAnterior,x.cambioRevision.centavos==null?null:Number(x.cambioRevision.centavos)/100]);
      sheet.getRow(3).font={bold:true};sheet.getColumn(9).numFmt="#,##0.00";sheet.getColumn(13).numFmt="#,##0.00";sheet.views=[{state:"frozen",ySplit:3}];
      const summary=wb.addWorksheet("Evolución");
      summary.addRow(["Mes","Serie","Estado","Importe MXN"]);summary.getRow(1).font={bold:true};
      for(const x of result.data.totals)summary.addRow([x.periodo,x.serie,x.estado,x.centavos===null?null:Number(x.centavos)/100]);
      if(q.estacion) {
        const station=wb.addWorksheet("Venta por estación");
        const {venta:v,comparacionEstacion:c,rentaReportada:r,ventaFacturada:f}=result.data;
        const numberOf=o=>o?.centavos==null?null:Number(o.centavos)/100;
        station.addRows([["Estación",q.estacion],["Estado ARR",v?.estado??"SIN_DATO"],["Kilos",v?.kilos??null],["Litros estimados",v?.litros??null],
          ["Renta reportada por litro, MXN",result.data.rentaPorLitro],["Estado facturación",f?.estado??"SIN_DATO"],["Facturación cotejada, MXN",numberOf(f)],["Fuente ARR",v?.fuente??null],
          ["Mes consultado",q.mes],["Corte CDMX",q.corte],["Última venta visible",v?.ultimaFecha??null],
          ["Estado renta reportada",r?.estado??"SIN_DATO"],["Renta reportada, MXN",numberOf(r)],["Empresa que reportó la renta",c.empresaRenta],
          ["Empresa que reportó la facturación",c.empresaFacturacion],["Empresa vendedora en ARR",c.empresaVendedoraArr??"No identificada"],
          ["Pago comprobado",c.pagoComprobado],["Comparación",c.estado],...c.motivos.map(m=>["Nota",m])]);
        station.addRow(["Canal","Subcanal","Kilos","Litros estimados"]).font={bold:true};
        for(const x of v.canales)station.addRow([x.canal??"Sin canal",x.subcanal??"Sin subcanal",Number(x.kilos),Number(x.litros)]);
        station.getColumn(1).width=38;station.getColumn(2).width=60;
      } else {
        const sheetCoverage=wb.addWorksheet("Cobertura");
        sheetCoverage.addRow(["Mes","Empresa","Presupuesto solicitado","Gasto reportado"]).font={bold:true};
        for(const x of result.data.coberturaEmpresa)sheetCoverage.addRow([x.periodo,x.empresa,x.presupuesto,x.gastoReportado]);
        for(const [index,width] of [[1,13],[2,12],[3,26],[4,22]])sheetCoverage.getColumn(index).width=width;
      }
      const binary=await wb.xlsx.writeBuffer();
      res.attachment("Gasto_Presupuesto_Real_"+q.planta+"_"+q.mes+".xlsx");return res.send(Buffer.from(binary));
    });
  }
  app.get(PATH,authGate,dataRoute(false));
  app.get(PATH+"/excel",authGate,dataRoute(true));
}
module.exports={PATH,PLANTS,SERIES,configured,getScope,safeQuery,coverage,difference,summarize,salesResult,readConsulta,registerRoutes};
