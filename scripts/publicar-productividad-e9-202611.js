"use strict";

// Run only by the reporting publisher with an already approved normalized
// workbook outside the repo. Applies no DDL and never touches operational data.
const fs=require("node:fs");
const {Client}=require("pg");
const {buildAcapulcoE9}=require("../lib/igf-provincia-productividad-acapulco-e9");
const PLANT="ACAPULCO", EMPRESA="E9_GAS_URIBE", START="2026-11-01", END="2026-11-30";
const REV=1, BUSINESS=24, UNITS=27;
const publicNumber = n => typeof n==="number" && Number.isFinite(n) && n>=0;
function pack(path,control){
  const meta=fs.statSync(path);
  if(!meta.isFile()||meta.size<100||meta.size>1024*1024)throw Error("Paquete fuera de alcance");
  const input=JSON.parse(fs.readFileSync(path,"utf8"));
  if(input.empresa!==EMPRESA||input.desde!==START||input.corte!==END
    ||input.calendario?.length!==BUSINESS||!/^[0-9a-f]{64}$/.test(input.provenance?.source_sha256||"")
    ||input.rows?.length!==810)throw Error("Revisión de origen no autorizada");
  const cut=buildAcapulcoE9(input);
  if(cut.unidades.length!==UNITS||cut.incidencias.length) throw Error("Cobertura de unidad inconclusa");
  let business=0,calendar=0;
  const rows=cut.unidades.map(u=>{
    const h=u.habiles, c=u.calendario_completo;
    if(!publicNumber(h.movimiento_l)||!publicNumber(c.movimiento_l)||h.dias!==BUSINESS)
      throw Error("Cobertura diaria inconclusa");
    const e=Number(u.unidad.replace(/^AT-/,""));
    if(!Number.isSafeInteger(e)||e<1||e>9999)throw Error("Económico inválido");
    const caps=new Set(input.rows.filter(r=>r[2]===e).map(r=>r[3]));
    const capacity=caps.size===1?[...caps][0]:null;
    business+=h.movimiento_l;calendar+=c.movimiento_l;
    return {e,capacity,business:h.movimiento_l,calendar:c.movimiento_l,
      workshopUnknown:h.jornadas_sin_evidencia_suficiente.length};
  });
  if(!control||control.hash!==input.provenance.source_sha256
    ||!publicNumber(control.habiles)||!publicNumber(control.periodo)
    ||business!==control.habiles||calendar!==control.periodo)
    throw Error("No coincide con el control privado del corte histórico");
  return {hash:input.provenance.source_sha256,rows};
}

async function publish(path, controlPath, env=process.env) {
  if(!path||!controlPath||!env.PROVINCIA_PRODUCTIVIDAD_PUBLISH_DATABASE_URL)throw Error("Falta acceso del publicador");
  const controlFile=fs.statSync(controlPath);
  if(!controlFile.isFile()||controlFile.size>4096)throw Error("Control privado inválido");
  const {hash,rows}=pack(path,JSON.parse(fs.readFileSync(controlPath,"utf8")));
  const db=new Client({connectionString:env.PROVINCIA_PRODUCTIVIDAD_PUBLISH_DATABASE_URL,
    application_name:"publicador_productividad_e9",connectionTimeoutMillis:5000});
  try {
    await db.connect();
    await db.query("BEGIN");
    await db.query("SET LOCAL statement_timeout='4000ms'");
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[`${PLANT}|${EMPRESA}|${START}|${END}`]);
    const args=[PLANT,EMPRESA,START,END,REV,hash,BUSINESS,UNITS];
    const created=(await db.query(`
      INSERT INTO provincia_productividad.cortes(planta,empresa,desde,hasta,revision,fuente,huella_sha256,dias_habiles,unidades)
      VALUES($1,$2,$3,$4,$5,'SABANA_FISICA',$6,$7,$8)
      ON CONFLICT(planta,empresa,desde,hasta,revision) DO NOTHING RETURNING id`,args)).rows[0];
    if(!created) {
      const previous=(await db.query(`
        SELECT huella_sha256,publicado_en FROM provincia_productividad.cortes
        WHERE planta=$1 AND empresa=$2 AND desde=$3 AND hasta=$4 AND revision=$5`,args.slice(0,5))).rows[0];
      if(previous?.huella_sha256===hash&&previous.publicado_en){await db.query("ROLLBACK");return "ya_publicado";}
      throw Error("Existe otra publicación o un corte pendiente");
    }
    for(const u of rows){
      await db.query(`
        INSERT INTO provincia_productividad.unidades
          (corte_id,economico,capacidad_l,mov_habiles_l,mov_periodo_l,ausencia_acreditada,taller_sin_evidencia,discrepancias_taller)
        VALUES($1,$2,$3,$4,$5,0,$6,0)`,[created.id,u.e,u.capacity,u.business,u.calendar,u.workshopUnknown]);
    }
    const marked=await db.query(`UPDATE provincia_productividad.cortes SET publicado_en=clock_timestamp()
      WHERE id=$1 AND unidades=(SELECT count(*) FROM provincia_productividad.unidades WHERE corte_id=$1)`,[created.id]);
    if(marked.rowCount!==1)throw Error("Conteo no coincide; no publicado");
    await db.query("COMMIT");
    return "publicado";
  } catch(error) {
    try{await db.query("ROLLBACK");}catch{/* connection is closed below */}
    throw error;
  } finally {
    await db.end().catch(()=>{});
  }
}
if(require.main===module) {
  publish(process.argv[2],process.argv[3]).then(v=>console.log(v),()=>{
    console.error("No se publicó el corte. Revisar permisos, fuente y revisión del publicador.");
    process.exitCode=1;
  });
}
module.exports={pack,publish};
