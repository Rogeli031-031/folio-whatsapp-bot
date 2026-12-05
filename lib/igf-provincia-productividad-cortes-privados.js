"use strict";

/*
 * Private historical reporting only. Collected operational records never go
 * into the repo or the LLM service configuration. The caller resolves its
 * authenticated plant code; this reader never accepts a customer/table/key.
 */
const codes = new Set(["ACAPULCO","PUEBLA","TEHUACAN","QUERETARO","SANLUIS","MORELOS"]);
const isDate = v => typeof v==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && Number.isFinite(Date.parse(v+"T00:00:00Z"))
  && new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const query = `
WITH latest AS (
  SELECT DISTINCT ON (empresa) id,empresa,desde,hasta,revision,fuente,
    dias_habiles,unidades,publicado_en
  FROM provincia_productividad.cortes
  WHERE planta=$1 AND desde=$2::date AND hasta=$3::date AND publicado_en IS NOT NULL
  ORDER BY empresa,revision DESC
),
complete AS (
  SELECT l.id FROM latest l
  JOIN provincia_productividad.unidades u ON u.corte_id=l.id
  GROUP BY l.id,l.unidades,l.dias_habiles
  HAVING count(*)=l.unidades AND bool_and(
    u.ausencia_acreditada+u.taller_sin_evidencia+u.discrepancias_taller<=l.dias_habiles)
)
SELECT l.empresa,'AT-' || lpad(u.economico::text,greatest(2,length(u.economico::text)),'0') AS unidad,
  l.desde::text,l.hasta::text,l.revision,l.fuente,l.publicado_en,l.dias_habiles,
  u.capacidad_l,u.mov_habiles_l,u.mov_periodo_l,u.casa_habiles_l,u.com_habiles_l,u.internos_habiles_l,
  round(u.mov_habiles_l/l.dias_habiles,2) AS litros_por_dia_habil,
  CASE WHEN u.taller_sin_evidencia=0 AND u.discrepancias_taller=0
    THEN round(u.mov_habiles_l/nullif(l.dias_habiles-u.ausencia_acreditada,0),2)
    END AS litros_por_dia_ajustado_taller,
  u.ausencia_acreditada,u.taller_sin_evidencia,u.discrepancias_taller
FROM latest l JOIN complete c ON c.id=l.id
JOIN provincia_productividad.unidades u ON u.corte_id=l.id
ORDER BY l.empresa,u.economico LIMIT 201`;
function buildPublishedUnitProductivityQuery(autorizado, desde, hasta) {
  if (!codes.has(autorizado)||!isDate(desde)||!isDate(hasta)||hasta<desde||
      (+new Date(hasta)-+new Date(desde))/86400000>30) throw Error("Rango o planta no autorizada");
  return {text:query,values:[autorizado,desde,hasta]};
}
async function readPublishedUnitProductivity(client, autorizado, desde, hasta) {
  return (await client.query(buildPublishedUnitProductivityQuery(autorizado,desde,hasta))).rows;
}
module.exports = {buildPublishedUnitProductivityQuery,readPublishedUnitProductivity};
