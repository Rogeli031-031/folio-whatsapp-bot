-- Infrastructure only. Does not load or update operational records.
-- Apply only in the approved reports datastore with separate publisher/reader grants.
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'provincia_reportes_db' THEN
    RAISE EXCEPTION 'Apply only to the private reporting database';
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS provincia_productividad;
REVOKE ALL ON SCHEMA provincia_productividad FROM PUBLIC;

CREATE TABLE IF NOT EXISTS provincia_productividad.cortes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  planta text NOT NULL CHECK (planta IN ('ACAPULCO','PUEBLA','TEHUACAN','QUERETARO','SANLUIS','MORELOS')),
  empresa text NOT NULL CHECK (empresa ~ '^[A-Z0-9_]{2,40}$'),
  desde date NOT NULL,
  hasta date NOT NULL CHECK (hasta >= desde AND hasta - desde <= 30),
  revision integer NOT NULL CHECK (revision > 0),
  fuente text NOT NULL CHECK (fuente IN ('SABANA_FISICA','ARR_MAS_INTERNOS')),
  huella_sha256 char(64) NOT NULL CHECK (huella_sha256 ~ '^[0-9a-f]{64}$'),
  dias_habiles smallint NOT NULL CHECK (dias_habiles > 0 AND dias_habiles <= hasta - desde + 1),
  unidades integer NOT NULL CHECK (unidades BETWEEN 1 AND 200),
  publicado_en timestamptz,
  UNIQUE(planta, empresa, desde, hasta, revision)
);

CREATE TABLE IF NOT EXISTS provincia_productividad.unidades (
  corte_id bigint NOT NULL REFERENCES provincia_productividad.cortes(id),
  economico integer NOT NULL CHECK(economico BETWEEN 1 AND 9999),
  capacidad_l numeric(10,2) CHECK (capacidad_l > 0 AND capacidad_l <= 50000),
  mov_habiles_l numeric(14,3) CHECK (mov_habiles_l >= 0),
  mov_periodo_l numeric(14,3) CHECK (mov_periodo_l >= mov_habiles_l AND mov_periodo_l >= 0),
  casa_habiles_l numeric(14,3) CHECK (casa_habiles_l >= 0),
  com_habiles_l numeric(14,3) CHECK (com_habiles_l >= 0),
  internos_habiles_l numeric(14,3) CHECK (internos_habiles_l >= 0),
  ausencia_acreditada smallint NOT NULL CHECK (ausencia_acreditada >= 0),
  taller_sin_evidencia smallint NOT NULL CHECK (taller_sin_evidencia >= 0),
  discrepancias_taller smallint NOT NULL CHECK (discrepancias_taller >= 0),
  PRIMARY KEY(corte_id,economico)
);

CREATE INDEX IF NOT EXISTS provincia_productividad_cortes_consulta_idx
ON provincia_productividad.cortes(planta, desde, hasta, empresa, revision DESC)
WHERE publicado_en IS NOT NULL;

REVOKE ALL ON ALL TABLES IN SCHEMA provincia_productividad FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA provincia_productividad FROM PUBLIC;
COMMIT;
