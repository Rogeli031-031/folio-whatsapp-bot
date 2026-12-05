-- Run as the owner, after provincia_productividad_cortes_privados.sql.
-- This deliberately refuses to touch the primary operational database.
-- Credentials are provisioned separately via the secret store, never in Git.
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'provincia_reportes_db' THEN
    RAISE EXCEPTION 'Apply only to the private reporting database';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='provincia_productividad_reader') THEN
    CREATE ROLE provincia_productividad_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='provincia_productividad_publisher') THEN
    CREATE ROLE provincia_productividad_publisher NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname IN ('provincia_productividad_reader','provincia_productividad_publisher')
    AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'Existing productivity role exceeds expected scope';
  END IF;
END $$;
GRANT USAGE ON SCHEMA provincia_productividad
  TO provincia_productividad_reader, provincia_productividad_publisher;
GRANT SELECT(id,planta,empresa,desde,hasta,revision,fuente,dias_habiles,unidades,publicado_en)
  ON provincia_productividad.cortes TO provincia_productividad_reader;
GRANT SELECT ON provincia_productividad.unidades TO provincia_productividad_reader;
GRANT INSERT(planta,empresa,desde,hasta,revision,fuente,huella_sha256,dias_habiles,unidades),
  SELECT(id,planta,empresa,desde,hasta,revision,huella_sha256,dias_habiles,unidades,publicado_en),
  UPDATE(publicado_en) ON provincia_productividad.cortes TO provincia_productividad_publisher;
GRANT INSERT(corte_id,economico,capacidad_l,mov_habiles_l,mov_periodo_l,ausencia_acreditada,taller_sin_evidencia,discrepancias_taller),
  SELECT(corte_id) ON provincia_productividad.unidades TO provincia_productividad_publisher;
GRANT USAGE ON SEQUENCE provincia_productividad.cortes_id_seq TO provincia_productividad_publisher;
COMMIT;
