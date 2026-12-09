"use strict";
const crypto = require("node:crypto");
const {buildPublishedUnitProductivityQuery}=require("./lib/igf-provincia-productividad-cortes-privados");
const {decemberProfile}=require("./lib/igf-acapulco-diciembre-2026");
const PATH = "/api/reportes-provincia/v1/consulta";
const PLANTS = Object.freeze({
  ACAPULCO: [1, "Acapulco", [1,11,12]], PUEBLA: [2,"Puebla",[2,14]],
  TEHUACAN: [3,"Tehuacan",[3,15]], QUERETARO: [4,"Queretaro",[4,16]],
  SANLUIS: [5,"San Luis",[5,18]], MORELOS: [6,"Morelos",[6,13]],
});
const query = (text, values) => ({text, values});
const PAGE_SIZE = 200;
const MAX_OFFSET = 100000;
const qText = (inner, params) => query(`${inner} LIMIT ${PAGE_SIZE + 1}`, params);
const sehPage = (v, spec) => {
  const {column, table, fields} = spec;
  const key = v.cursor;
  const after = key ? ` AND CASE WHEN $2::date IS NULL
    THEN ${column} IS NULL AND id > $3::int
    ELSE ${column} > $2::date OR (${column} = $2::date AND id > $3::int) OR ${column} IS NULL END` : "";
  return qText(`SELECT id,${fields},${column}::text AS _pagina_fecha
    FROM public.${table} WHERE planta_id=$1${after}
    ORDER BY ${column} ASC NULLS LAST,id ASC`,key ? [v.pid,key[0],key[1]] : [v.pid]);
};
const dates = ({code,from,to})=>[code,from,to];
const ids = ({ids,from,to})=>[ids,from,to];
function day(value) {
  if (typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d=new Date(value+"T00:00:00Z");
  return Number.isNaN(+d) || d.toISOString().slice(0,10)!==value ? null : d;
}
const folioFields = `f.id, coalesce(f.numero_folio,f.folio_codigo) AS folio,
 f.planta_id, f.estatus, f.categoria, f.subcategoria, f.concepto, f.prioridad,
 coalesce(f.importe,f.monto) AS importe, f.creado_en, f.updated_at`;
const folioGuard = "f.planta_id=ANY($1::int[]) AND coalesce(f.solo_zp_ad,false) IS FALSE";
const workshop = Object.freeze({
  PUEBLA:"puebla", TEHUACAN:"tehuacan", QUERETARO:"queretaro",
  SANLUIS:"san_luis", MORELOS:"morelos"
});
// Report grains are deliberately distinct from ARR's customer grain.
// A source label that is not an explicit code must not leak through as a PDV name.
const ventasPdvSql = `WITH arr_totals AS (
    SELECT fecha,coalesce(canal,'') AS canal,coalesce(subcanal,'') AS subcanal,sum(kg) AS kg
    FROM arr.ventas_diarias_cliente
    WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date
    GROUP BY 1,2,3
  ), pdv_clean AS (
    SELECT fecha,coalesce(canal,'') AS canal,coalesce(subcanal,'') AS subcanal,kg,
      CASE WHEN estado_pdv='unidad_candidata'
          AND upper(btrim(unidad_candidata)) ~ '^AT-[0-9]{1,5}$'
        THEN upper(btrim(unidad_candidata))
        WHEN upper(btrim(pdv_original)) ~ '^(AT|PT|EST|PDV)-[0-9]{1,5}$'
        THEN upper(btrim(pdv_original)) END AS punto_venta,
      CASE WHEN length(btrim(empleado)) BETWEEN 1 AND 120
          AND btrim(empleado) !~ '[[:cntrl:]]'
        THEN btrim(empleado) END AS operador
    FROM arr.ventas_diarias_pdv
    WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date
  ), pdv_groups AS (
    SELECT fecha,canal,subcanal,punto_venta,operador,sum(kg) AS kg
    FROM pdv_clean GROUP BY 1,2,3,4,5
  ), pdv_totals AS (
    SELECT fecha,canal,subcanal,sum(kg) AS kg
    FROM pdv_groups GROUP BY 1,2,3
  ), cobertura AS (
    SELECT fecha,canal,subcanal,a.kg AS kg_arr,
      CASE WHEN a.fecha IS NULL THEN 'arr_no_cargado'
           WHEN p.fecha IS NULL THEN 'detalle_no_cargado'
           WHEN a.kg IS DISTINCT FROM p.kg THEN 'no_conciliado'
           ELSE 'conciliado' END AS estado
    FROM arr_totals a FULL JOIN pdv_totals p USING(fecha,canal,subcanal)
  ), reporte AS (
    SELECT p.fecha,p.canal,p.subcanal,p.punto_venta,p.operador,p.kg,
      c.estado,
      CASE WHEN p.punto_venta IS NULL THEN 'sin_identificar'
           ELSE 'clave_registrada' END AS estado_pdv,
      CASE WHEN p.operador IS NULL THEN 'sin_registro'
           ELSE 'nombre_registrado' END AS estado_operador
    FROM pdv_groups p JOIN cobertura c USING(fecha,canal,subcanal)
    WHERE c.estado='conciliado'
    UNION ALL
    SELECT fecha,canal,subcanal,NULL,NULL,kg_arr,estado,'sin_detalle','sin_detalle'
    FROM cobertura WHERE estado<>'conciliado'
    UNION ALL
    SELECT d.dia::date,NULL,NULL,NULL,NULL,NULL,'sin_datos','sin_detalle','sin_detalle'
    FROM generate_series($2::date::timestamp,$3::date::timestamp,interval '1 day') AS d(dia)
    WHERE NOT EXISTS (SELECT 1 FROM cobertura c WHERE c.fecha=d.dia::date)
  )
  SELECT fecha::text,canal,subcanal,punto_venta,operador,kg,estado,estado_pdv,estado_operador
  FROM reporte
  ORDER BY fecha,canal NULLS LAST,subcanal NULLS LAST,punto_venta NULLS LAST,operador NULLS LAST
  `;

function ventasPdv(v) {
  return qText(ventasPdvSql,dates(v));
}

// Match only strict economic numbers within the selected plant and, for workshop,
// the recorded company. These keys are not global vehicle identifiers.
const ecoShape = '^(AT|T)[ /-]?[0-9]{1,5}$';
const ecoKey = field => `case when upper(btrim(${field}::text)) ~ '${ecoShape}'
  then nullif(ltrim(regexp_replace(upper(btrim(${field}::text)), '^(AT|T)[ /-]?', ''),'0'),'') end`;
function padronPipas(v) {
  const acapulco = v.planta==="ACAPULCO";
  const profile = acapulco && v.to>="2026-12-06"
    ? decemberProfile(v.code,+v.to.slice(0,4),+v.to.slice(5,7)) : null;
  const e9 = profile ? profile.roster : [];
  const shop = workshop[v.planta];
  const report = acapulco
    ? `SELECT DISTINCT ON (company_code) id,report_date AS fecha,company_code AS empresa
        FROM arr.igf_taller_reporte_revision
        WHERE upper(plant_code)=upper($1) AND company_code IN ('E9','E10') AND report_date<=$3::date
        ORDER BY company_code,report_date DESC,revision DESC,id DESC`
    : `SELECT id,report_date AS fecha,NULL::text AS empresa
        FROM arr.igf_${shop}_taller_revision
        WHERE report_date<=$3::date ORDER BY report_date DESC,revision DESC,id DESC LIMIT 1`;
  const detail = acapulco
    ? `SELECT r.empresa,r.fecha,d.eco::text AS unidad,d.section FROM corte_taller r
        JOIN arr.igf_taller_reporte_unidad d ON d.revision_id=r.id`
    : `SELECT r.empresa,r.fecha,d.unit_code AS unidad,d.section FROM corte_taller r
        JOIN arr.igf_${shop}_taller_detalle d ON d.revision_id=r.id
        WHERE upper(btrim(d.kind)) IN ('AUTOTANQUE','PIPA')`;
  const width = acapulco ? 3 : 2;
  const norm = col => `'AT-'||lpad(${col},greatest(${width},length(${col})),'0')`;
  return qText(`WITH corte_taller AS (${report}),
    taller_observado AS (
      SELECT empresa,fecha,${ecoKey("unidad")} AS eco,
        string_agg(DISTINCT seccion,', ' ORDER BY seccion) AS seccion
      FROM (
        SELECT empresa,fecha,unidad,CASE lower(btrim(section))
          WHEN 'mayor' THEN 'Mayor' WHEN 'menor' THEN 'Menor' END AS seccion
        FROM (${detail}) t
      ) s GROUP BY 1,2,3
    ),
    padron_base AS (
      SELECT 'E7'::text AS empresa,a."NUMERO" AS unidad,'gas_uber_puebla'::text AS fuente,
        NULL::date AS fecha_referencia
      FROM gasuber."ID-PDV-AUTOTANQUE" a JOIN gasuber."ID-PLANTAS" p ON p.id=a.planta_id
      WHERE $5::text='PUEBLA' AND p."NOMBRE"=$1
      UNION ALL
      SELECT 'E9',u,'padron_e9_diciembre_2026',DATE '2026-12-06'
      FROM unnest($4::text[]) AS x(u) WHERE $5::text='ACAPULCO'
    ),
    padron AS (
      SELECT empresa,${ecoKey("unidad")} AS eco,min(upper(btrim(unidad))) AS unidad,
        count(*)::int AS registros_padron,fuente,fecha_referencia
      FROM padron_base WHERE ${ecoKey("unidad")} IS NOT NULL GROUP BY 1,2,5,6
    ),
    ventas AS (${ventasPdvSql}),
    pdv_pipa AS (
      SELECT v.*,
        CASE WHEN v.punto_venta LIKE 'AT-%' THEN ${ecoKey("v.punto_venta")} END AS eco
      FROM ventas v
    ),
    movimientos AS (
      SELECT p.fecha::date AS fecha,p.eco,p.canal,p.subcanal,p.estado,sum(p.kg) AS kg
      FROM pdv_pipa p
      WHERE p.eco IS NOT NULL OR lower(btrim(p.subcanal))='autotanque'
        OR p.estado='sin_datos'
      GROUP BY 1,2,3,4,5
    ),
    salida AS (
      SELECT 0 AS orden,'cobertura_padron'::text AS tipo,
        min(p.empresa) AS empresa,NULL::text AS unidad,NULL::text AS unidad_fuente,
        max(p.fecha_referencia) AS fecha,NULL::text AS canal,NULL::text AS subcanal,NULL::numeric AS kg,
        CASE WHEN count(*)=0 THEN 'padron_no_verificado'
             WHEN $5::text='PUEBLA' THEN 'padron_nominal_sin_vigencia'
             ELSE 'padron_historico_empresa' END AS estado,
        min(p.fuente) AS fuente,NULL::text AS taller,
        CASE WHEN count(*)=0 THEN NULL ELSE count(*)::int END AS total_registradas,
        NULL::text AS cruce_padron
      FROM padron p
      UNION ALL
      SELECT 1,'unidad_padron',p.empresa,${norm("p.eco")},p.unidad,p.fecha_referencia,
        NULL,NULL,NULL,CASE WHEN p.registros_padron=1 THEN 'registrada'
                            ELSE 'economico_repetido_revisar' END,p.fuente,NULL,NULL,NULL
      FROM padron p
      UNION ALL
      SELECT 2,'corte_taller',t.empresa,NULL,NULL,t.fecha,NULL,NULL,NULL,
        'parte_registrado','igf_taller',NULL,NULL,NULL FROM corte_taller t
      UNION ALL
      SELECT 3,'unidad_en_parte_taller',t.empresa,${norm("t.eco")},NULL,t.fecha,NULL,NULL,NULL,
        'en_parte_no_disponibilidad_actual','igf_taller',t.seccion,NULL,
        CASE WHEN p.eco IS NOT NULL THEN 'coincide_padron'
             WHEN EXISTS (SELECT 1 FROM padron x WHERE x.empresa IS NOT DISTINCT FROM coalesce(t.empresa,CASE WHEN $5::text='PUEBLA' THEN 'E7' END))
               THEN 'fuera_del_padron_registrado'
             ELSE 'padron_no_verificado' END
      FROM taller_observado t
      LEFT JOIN padron p ON p.eco=t.eco
       AND p.empresa=coalesce(t.empresa,CASE WHEN $5::text='PUEBLA' THEN 'E7' END)
      WHERE t.eco IS NOT NULL
      UNION ALL
      SELECT 4,CASE WHEN m.eco IS NOT NULL THEN 'venta_por_pipa'
                    WHEN m.estado='sin_datos' THEN 'cobertura_venta'
                    ELSE 'venta_sin_pipa_atribuible' END,
        NULL,CASE WHEN m.eco IS NOT NULL THEN ${norm("m.eco")} END,NULL,m.fecha,
        m.canal,m.subcanal,m.kg,m.estado,'arr',NULL,NULL,
        CASE WHEN m.eco IS NULL THEN NULL
             WHEN $5::text='ACAPULCO' THEN 'empresa_no_identificada_en_venta'
             WHEN p.eco IS NOT NULL THEN 'coincide_padron'
             WHEN EXISTS (SELECT 1 FROM padron) THEN 'fuera_del_padron_registrado'
             ELSE 'padron_no_verificado' END
      FROM movimientos m LEFT JOIN padron p ON $5::text='PUEBLA' AND p.eco=m.eco
    )
    SELECT tipo,empresa,unidad,unidad_fuente,fecha::text,canal,subcanal,kg,
      estado,fuente,taller,total_registradas,cruce_padron
    FROM salida ORDER BY orden,fecha NULLS LAST,empresa NULLS LAST,unidad NULLS LAST,
      canal NULLS LAST,subcanal NULLS LAST,estado`,
  [...dates(v),e9,v.planta]);
}
const F = Object.freeze({
  productividad_pipas: {period:true,fullMonth:true,privateStore:true,
    make:v=>buildPublishedUnitProductivityQuery(v.planta,v.from,v.to),
    caveat:"Corte privado histórico por empresa y unidad; no es una consulta en vivo. Sin filas significa corte no publicado. Campos nulos: no conciliados, no son cero."},
  ventas_cliente: {period:true, make:v=>qText(`SELECT fecha, cliente_norm AS cliente, canal, subcanal, kg
    FROM arr.ventas_diarias_cliente WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date
    ORDER BY fecha, cliente_norm, canal, subcanal`,dates(v))},
  ventas_pdv: {period:true,make:ventasPdv,
    caveat:"Fuente: ARR. Kilos conciliados por fecha y canal/subcanal. Punto sin identificar y operador sin registro son distintos. Si el detalle falta o no concilia, solo se muestra el total ARR, sin asignación. Sin datos o ARR no cargado no significan venta cero. Las claves y nombres son los registrados, no una validación de identidad."},
  padron_pipas: {period:true,make:padronPipas,
    caveat:"Padrón registrado, venta y taller son evidencias distintas. Padrón nominal sin vigencia no acredita flota activa ni padrón histórico; padrón E9 no cubre E10. Un corte sin parte no confirma disponibilidad. Las ventas de Acapulco no identifican empresa. Las ventas por pipa proceden de códigos AT y concilian con ARR; el resto de Autotanque se conserva sin pipa atribuible, no es cero. No se incluyen traspasos de la sábana ni datos personales."},
  comisiones_descuentos: {period:true, make:v=>qText(`
    WITH c AS (
      SELECT fecha, cliente_norm, monto, 'concentrado_arr' AS fuente FROM arr.descuentos_diarios_cliente WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date
      UNION ALL SELECT fecha, cliente_norm, monto, 'factura_arr' FROM arr.descuentos_factura WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date
      UNION ALL SELECT fecha, cliente_norm, monto, 'nota_arr' FROM arr.descuentos_notas WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date
      UNION ALL SELECT fecha, cliente_norm, monto, 'extra_arr' FROM arr.descuentos_comision_extra WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date
      UNION ALL SELECT fecha, cliente_norm, monto, 'diarias_arr' FROM arr.descuentos_diarias_cliente WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date
    )
    SELECT c.fecha,c.cliente_norm AS cliente,c.fuente,c.monto,
      EXISTS(SELECT 1 FROM arr.ventas_diarias_cliente v
      WHERE v.plant_code=$1 AND v.fecha=c.fecha AND v.cliente_norm=c.cliente_norm) AS compra_misma_fecha
    FROM c ORDER BY fecha,cliente,fuente`,dates(v)),
    caveat:"No sumar fuentes entre sí ni interpretar el concentrado como comisión pagada."},
  compras: {period:true, make:({ids:pp,from,to})=>qText(`SELECT c.fecha, c.id AS referencia,
    p.nombre AS proveedor, c.kg AS kg_registrado,c.importe AS importe_registrado,
    e.excel_kg AS kg_excel,e.excel_importe AS importe_excel, e.provenance AS origen,
    ft.tarifa AS tarifa_flete_registrada
    FROM arr.compras c LEFT JOIN arr.compras_proveedores p ON p.id=c.proveedor_id AND p.planta_id=c.planta_id
    LEFT JOIN arr.compras_effective e ON e.compra_id=c.id
    LEFT JOIN arr.compras_flete_diario ft ON ft.planta_id=c.planta_id AND ft.proveedor_id=c.proveedor_id AND ft.fecha=c.fecha
    WHERE c.planta_id=ANY($1::int[]) AND c.fecha BETWEEN $2::date AND $3::date
    ORDER BY c.fecha,c.id`,[pp,from,to])},
  hg: {period:true, make:({code,ids:pp,from,to})=>qText(`
    WITH a AS(SELECT fecha, hg_pct FROM arr.hg_diario WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date),
    b AS(SELECT fecha,sum(hg_kilos) AS hg_kilos FROM arr.compras_hg WHERE planta_id=ANY($4::int[]) AND fecha BETWEEN $2::date AND $3::date GROUP BY fecha)
    SELECT coalesce(a.fecha,b.fecha) AS fecha,a.hg_pct,b.hg_kilos FROM a FULL JOIN b USING(fecha) ORDER BY 1`,[code,from,to,pp])},
  precios: {period:true,make:v=>qText(`SELECT fecha,precio_lleno_kilo_max,total_kilos,subsidio,precio
    FROM arr.precio_diario WHERE plant_code=$1 AND fecha BETWEEN $2::date AND $3::date ORDER BY fecha`,dates(v))},
  forecast_arr: {period:true,month:true, make:v=>qText(`SELECT year,month,canal,subcanal,kg_actual,kg_proyectado,kg_forecast,desc_actual,desc_proyectado,desc_forecast,desc_kg_forecast,updated_at
    FROM arr.forecast_mensual WHERE plant_code=$1 AND (year,month)=
    (extract(year FROM $2::date),extract(month FROM $2::date)) ORDER BY canal,subcanal`,[v.code,v.from]),
    caveat:"Componentes ARR por canal. No es el cálculo completo del IGF Forecast."},
  folios: {period:true, make:v=>qText(`SELECT ${folioFields},
    EXISTS (SELECT 1 FROM public.folio_archivos a WHERE a.folio_id=f.id) AS tiene_documentos
    FROM public.folios f WHERE ${folioGuard}
    AND (coalesce(f.creado_en,f.fecha_creacion AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City')::date BETWEEN $2::date AND $3::date
    ORDER BY f.creado_en DESC NULLS LAST,f.id DESC`,ids(v))},
  folio_historial: {folio:true, make:v=>qText(`SELECT h.estatus,h.creado_en,h.actor_rol
    FROM public.folio_historial h JOIN public.folios f ON f.id=h.folio_id
    WHERE ${folioGuard} AND f.id=$2 ORDER BY h.creado_en DESC,h.id DESC`,[v.ids,v.folio])},
  folio_documentos: {folio:true, make:v=>qText(`SELECT a.id,a.tipo,a.status,a.file_name,a.mime_type,a.subido_en,a.monto
    FROM public.folio_archivos a JOIN public.folios f ON f.id=a.folio_id
    WHERE ${folioGuard} AND f.id=$2 ORDER BY a.id`,[v.ids,v.folio]),
    caveat:"Solo metadatos; el archivo se abre en el Dashboard con sus permisos."},
  seh_cumplimiento: {compute:true,caveat:"Indicador oficial del Dashboard al día de consulta, por planta; no acredita cada visita o dictamen de estación."},
  seh_equipos: {keyset:true,make:v=>sehPage(v,{column:"vence",table:"seh_equipos",
    fields:"categoria,nombre,vence,autotanque,locacion,componente,updated_at,(foto_file_name IS NOT NULL) AS tiene_evidencia"})},
  seh_legal: {keyset:true,make:v=>sehPage(v,{column:"vencimiento",table:"seh_carpetas_legales",
    fields:"doc_no,estatus,vencimiento,vencimiento_na,file_name,updated_at,(file_name IS NOT NULL) AS tiene_documento"}),
    caveat:"Carpetas legales por planta. Esta fuente no valida dictámenes individuales de estación."},
  taller: {period:true,make:v=>{
    if(v.planta==="ACAPULCO") return qText(`
      WITH r AS (SELECT DISTINCT ON (report_date,company_code) id,report_date,company_code,revision,source_layout
        FROM arr.igf_taller_reporte_revision WHERE plant_code IN ('Acapulco','ACAPULCO')
        AND report_date BETWEEN $1::date AND $2::date ORDER BY report_date,company_code,revision DESC,id DESC)
      SELECT r.report_date,r.company_code,r.revision,r.source_layout,u.eco AS unidad,u.section
      FROM r JOIN arr.igf_taller_reporte_unidad u ON u.revision_id=r.id ORDER BY r.report_date DESC,r.company_code,u.eco`,[v.from,v.to]);
    const x=workshop[v.planta];
    return qText(`
      WITH r AS (SELECT DISTINCT ON (report_date) id,report_date,revision,source_layout
        FROM arr.igf_${x}_taller_revision WHERE report_date BETWEEN $1::date AND $2::date
        ORDER BY report_date,revision DESC,id DESC)
      SELECT r.report_date,r.revision,r.source_layout,d.unit_code AS unidad,d.section,d.kind,d.source_row
      FROM r JOIN arr.igf_${x}_taller_detalle d ON d.revision_id=r.id
      ORDER BY r.report_date DESC,d.source_row`,[v.from,v.to]);
  }},
  presupuesto: {period:true,month:true,make:v=>qText(`SELECT planta_id,periodo,numero_pre,categoria,subcategoria,monto,concepto,prioridad,estatus,creado_en
    FROM public.presupuesto_solicitudes WHERE planta_id=ANY($1::int[]) AND periodo=to_char($2::date,'YYYY-MM')
    ORDER BY creado_en DESC,id DESC`,[v.ids,v.from])},
  proyectos: {make:v=>qText(`SELECT codigo,nombre,fecha_inicio,fecha_cierre_estimada,fecha_cierre_real,estatus,aprobado_zp
    FROM public.proyectos WHERE planta_id=ANY($1::int[]) ORDER BY creado_en DESC,id DESC`,[v.ids])},
  acciones: {make:v=>qText(`SELECT tema,title,due_date,closed,updated_at
    FROM arr.action_register_items WHERE planta_id=ANY($1::int[])
    ORDER BY updated_at DESC,id DESC`,[v.ids])},
  igf_forecast: {compute:true,period:true,cutoff:true,caveat:"Cálculo IGF por planta. Excluye folios reservados, por lo que puede diferir de una vista administrativa."},
  igf_diario_acumulado: {compute:true,period:true,cutoff:true,caveat:"Mismo cálculo del Dashboard. Desde identifica el mes y hasta la fecha de corte; un corte en el mismo mes puede incluir proyección."},
  igf_registrado: {period:true,month:true,make:v=>publishedIgf(v,"igf","compromiso_lines"),
    caveat:"Versión de origen filtrada por empresa oficial. No equivale al Diario Acumulado ni al Forecast calculado."},
  meta_igf: {period:true,month:true,make:v=>publishedIgf(v,"igf_meta","meta_lines")},
  meta_hg:{period:true,month:true,make:v=>qText(`SELECT v.year,v.month,v.version_number,l.categoria,l.prom,l.kilos,l.comision,l.total,l.pct,l.kilos_h,l.is_total_row
    FROM igf_metahg.versions v JOIN igf_metahg.lines l ON l.version_id=v.id
    WHERE v.plant_code=$1 AND (v.year,v.month)=(extract(year FROM $2::date),extract(month FROM $2::date))
      AND v.is_current IS TRUE AND l.is_active IS TRUE ORDER BY l.row_order,l.id`,[v.code.toLowerCase(),v.from])},
});
const IGF_LABEL = Object.freeze({
 ACAPULCO:"Acapulco",PUEBLA:"GT Puebla",TEHUACAN:"Tehuacan",QUERETARO:"GTM Queretaro",SANLUIS:"GTM San Luis",MORELOS:"Morelos"
});
function publishedIgf(v,schema,table){
 return qText(`SELECT v.year,v.month,v.version_number,l.empresa,l.venta_ton,l.margen_kg,l.com_desc_kg,l.gasto_kg,l.impuesto_kg,l.hg_pct,l.hg_kg,
 l.bancos_planta_kg,l.provision_planta_kg,l.util_oper_kg,l.util_oper_importe,l.gtos_apoyos_corp_kg,l.bancos_corp_kg,l.otros_programas_kg,
 l.inversiones_kg,l.resultado_final_kg,l.resultado_final_importe
 FROM ${schema}.versions v JOIN ${schema}.${table} l ON l.version_id=v.id
 WHERE v.plant_code='GLOBAL' AND l.empresa=$1 AND (v.year,v.month)=(extract(year FROM $2::date),extract(month FROM $2::date))
  AND v.is_current IS TRUE AND l.is_active IS TRUE ORDER BY v.version_number DESC,l.id`,[IGF_LABEL[v.planta],v.from]);
}
function has(obj,k){return Object.prototype.hasOwnProperty.call(obj,k);}
function allowed(req, env) {
  const expected=env.PROVINCIA_REPORTS_BRIDGE_KEY;
  if(typeof expected!=="string"||!/^\w[-\w]{42,127}$/.test(expected))return false;
  const actual=req.headers.authorization;
  if(typeof actual!=="string"||actual.length!==7+expected.length||!/^Bearer [A-Za-z0-9_-]+$/.test(actual))return false;
  return crypto.timingSafeEqual(Buffer.from(actual.slice(7),"utf8"),Buffer.from(expected,"utf8"));
}
function cursorSignature(key, scope, raw) {
  return crypto.createHmac("sha256",key).update("reportes-provincia:v1:").update(scope)
    .update(":").update(raw).digest("base64url");
}
function cursorRead(token, key, scope, keyset) {
  if (typeof token!=="string" || !/^[A-Za-z0-9_-]{2,94}\.[A-Za-z0-9_-]{43}$/.test(token)) throw Error("cursor");
  const [raw,mac]=token.split(".");
  if(!crypto.timingSafeEqual(Buffer.from(cursorSignature(key,scope,raw)),Buffer.from(mac))) throw Error("cursor");
  const k=JSON.parse(Buffer.from(raw,"base64url").toString("utf8"));
  if(keyset ? !Array.isArray(k)||k.length!==2||(k[0]!==null&&!day(k[0]))
      ||!Number.isInteger(k[1])||k[1]<1||k[1]>2147483647
    : !Number.isInteger(k)||k<1||k>MAX_OFFSET) throw Error("cursor");
  return k;
}
function cursorMake(key, scope, value) {
  const raw=Buffer.from(JSON.stringify(value),"utf8").toString("base64url");
  return raw+"."+cursorSignature(key,scope,raw);
}
function build(body,key) {
  if(!body||Object.getPrototypeOf(body)!==Object.prototype||Object.keys(body).some(k=>!["reporte","planta","desde","hasta","folio","cursor"].includes(k)))return null;
  const {reporte,planta,desde,hasta,folio}=body;
  if(typeof reporte!=="string"||typeof planta!=="string"||!has(F,reporte)||!has(PLANTS,planta))return null;
  const f=F[reporte];
  if(f.period){const a=day(desde),b=day(hasta);if(!a||!b)return null;
    if(f.cutoff){if(hasta<desde.slice(0,7)+"-01"||+desde.slice(0,4)<2000)return null;}
    else if(b<a||b-a>30*86400000||(f.month&&desde!==hasta))return null;
    if(f.fullMonth&&(a.getUTCDate()!==1||a.getUTCMonth()!==b.getUTCMonth()||a.getUTCFullYear()!==b.getUTCFullYear()||new Date(+b+86400000).getUTCDate()!==1))return null;}
  else if(desde!==undefined||hasta!==undefined)return null;
  if(f.folio?(!Number.isSafeInteger(folio)||folio<1||folio>2147483647):folio!==undefined)return null;
  const [pid,code,alias]=PLANTS[planta];
  if(f.compute) return has(body,"cursor") ? null : {compute:reporte,pid,from:desde,to:hasta,caveat:f.caveat,scope:{empresa:IGF_LABEL[planta],code,ids:alias}};
  try {
    const scope=JSON.stringify([reporte,planta,desde??null,hasta??null,folio??null]);
    const cursor=has(body,"cursor") ? cursorRead(body.cursor,key,scope,f.keyset) : null;
    const q=f.make({pid,code,ids:alias,from:desde,to:hasta,folio,planta,cursor});
    if(!f.keyset&&cursor!==null){q.text+=` OFFSET $${q.values.length+1}::int`;q.values.push(cursor);}
    return {q,caveat:f.caveat,scope,cursor,keyset:f.keyset,privateStore:f.privateStore};
  }catch{return null;}
}
function attachReader(app,pool,env=process.env,computed=Object.freeze({})){
  const pdfEnabled=env.PROVINCIA_REPORTS_PRIVATE_PDF_ENABLED==="1";
  const downloadEnabled=env.PROVINCIA_REPORTS_PRIVATE_DOWNLOAD_ENABLED==="1";
  if(pdfEnabled||downloadEnabled){
    const {makePrivateObjectReader}=require("./lib/reportes-provincia-s3-privado");
    let s3=null;
    const bucket=env.S3_BUCKET_NAME||env.S3_BUCKET;
    if(bucket&&env.AWS_REGION&&env.AWS_ACCESS_KEY_ID&&env.AWS_SECRET_ACCESS_KEY){
      const {S3Client}=require("@aws-sdk/client-s3");
      s3=new S3Client({region:env.AWS_REGION,
        credentials:{accessKeyId:env.AWS_ACCESS_KEY_ID,secretAccessKey:env.AWS_SECRET_ACCESS_KEY},
        maxAttempts:1});
    }
    if(pdfEnabled){
      const {mountPrivatePdf}=require("./lib/reportes-provincia-pdf-privado");
      mountPrivatePdf(app,pool,makePrivateObjectReader(s3,bucket),env);
    }
    if(downloadEnabled){
      const {MAX_DOWNLOAD_BYTES,mountPrivateDownload}=require("./lib/reportes-provincia-archivo-privado");
      mountPrivateDownload(app,pool,makePrivateObjectReader(s3,bucket,MAX_DOWNLOAD_BYTES),env);
    }
  }
  // A separate, read-only credential is required. Never fall back to the operational pool.
  let productivityPool;
  function getProductivityPool(){
    if(env.PROVINCIA_PRODUCTIVIDAD_ENABLED!=="1"||!env.PROVINCIA_PRODUCTIVIDAD_READ_DATABASE_URL) return null;
    if(!productivityPool){
      const {Pool}=require("pg");
      productivityPool=new Pool({connectionString:env.PROVINCIA_PRODUCTIVIDAD_READ_DATABASE_URL,
        application_name:"reportes_provincia_productividad",max:2,connectionTimeoutMillis:4000,idleTimeoutMillis:30000});
      productivityPool.on("error",()=>{/* idle clients are removed by pg; no connection details logged */});
    }
    return productivityPool;
  }
  app.post(PATH,async(req,res)=>{
    res.set("Cache-Control","no-store");
    if(!allowed(req,env))return res.status(401).json({error:"Sin autorización."});
    const key=env.PROVINCIA_REPORTS_BRIDGE_KEY;
    const spec=build(req.body,key);
    if(!spec)return res.status(400).json({error:"Reporte, planta o fecha fuera de alcance."});
    let client,tx=false;
    try{
      const source=spec.privateStore?getProductivityPool():pool;
      if(!source)return res.status(503).json({error:"Productividad privada aún no habilitada."});
      client=await source.connect();
      await client.query("BEGIN READ ONLY");tx=true;
      await client.query("SET LOCAL statement_timeout='4500ms'");
      const rows=spec.compute
        ? await (has(computed,spec.compute) ? computed[spec.compute](client,spec.pid,spec.from,spec.to,spec.scope) : Promise.reject(new Error("Reporte no configurado")))
        : (await client.query(spec.q)).rows;
      await client.query("ROLLBACK");tx=false;
      const out={planta:req.body.planta,reporte:req.body.reporte,consultado_utc:new Date().toISOString(),filas:[],truncado:false};
      if(spec.caveat)out.nota=spec.caveat;
      // Leave room for the response envelope and signed cursor; shorten pages with large rows.
      let bytes=0;
      for(const row of rows.slice(0,PAGE_SIZE)){
        const {_pagina_fecha,...visible}=row;
        bytes+=Buffer.byteLength(JSON.stringify(visible))+1;
        if(bytes>240000)break;
        out.filas.push(visible);
      }
      if(rows.length>0&&!out.filas.length)return res.status(422).json({error:"Una fila es demasiado grande para esta consulta."});
      if(out.filas.length<rows.length){
        const last=rows[out.filas.length-1];
        const next=spec.keyset?[last._pagina_fecha,last.id]:(spec.cursor??0)+out.filas.length;
        out.truncado=true;
        if(!spec.keyset&&next>MAX_OFFSET)return res.status(422).json({error:"Acota el periodo para continuar."});
        out.siguiente_cursor=cursorMake(key,spec.scope,next);
      }
      return res.type("application/json").send(JSON.stringify(out));
    }catch{
      if(tx&&client){try{await client.query("ROLLBACK");}catch{client.release(true);client=null;}}
      return res.status(503).json({error:"Reporte temporalmente no disponible."});
    }finally{if(client)client.release();}
  });
}
function plantScope(planta) {
  if (typeof planta!=="string" || !has(PLANTS,planta)) return null;
  const [pid,,ids]=PLANTS[planta];
  return {pid,ids:[...ids]};
}
module.exports={attachReader,build,allowed,plantScope,PATH};
