-- First read-only review; apply only after the separate human production decision.
-- No seeds, user grants, triggers, writes on legacy tables, or deployment hooks.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.gpr_acapulco_ordinary_review (
  company_key text NOT NULL CHECK (company_key IN ('E9','E10')),
  period date NOT NULL CHECK (extract(day FROM period) = 1),
  effective_date date NOT NULL CHECK (effective_date >= period),
  version integer NOT NULL CHECK (version > 0),
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  -- Fixed aggregate categories only; no names, salaries, free text or detail rows.
  nomina bigint NOT NULL CHECK (nomina BETWEEN -9999999999999 AND 9999999999999),
  rentas bigint NOT NULL CHECK (rentas BETWEEN -9999999999999 AND 9999999999999),
  servicios bigint NOT NULL CHECK (servicios BETWEEN -9999999999999 AND 9999999999999),
  taller bigint NOT NULL CHECK (taller BETWEEN -9999999999999 AND 9999999999999),
  mantenimiento bigint NOT NULL CHECK (mantenimiento BETWEEN -9999999999999 AND 9999999999999),
  generales bigint NOT NULL CHECK (generales BETWEEN -9999999999999 AND 9999999999999),
  impuestos bigint NOT NULL CHECK (impuestos BETWEEN -9999999999999 AND 9999999999999),
  PRIMARY KEY (company_key, period, version),
  UNIQUE (company_key, period, source_sha256)
);
CREATE INDEX IF NOT EXISTS gpr_acapulco_ordinary_cut_idx
  ON public.gpr_acapulco_ordinary_review (company_key, period, effective_date DESC, version DESC);
COMMIT;
