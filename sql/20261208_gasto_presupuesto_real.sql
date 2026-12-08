-- Draft for review only. This migration does not seed accounts or grant permissions.
BEGIN;

CREATE TABLE IF NOT EXISTS public.gpr_revision (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_key text NOT NULL,
  period date NOT NULL CHECK (extract(day from period) = 1),
  effective_date date NOT NULL CHECK (effective_date >= period),
  series text NOT NULL CHECK (series IN ('SOLICITADO','AUTORIZADO','REFERENCIA_AJUSTADA')),
  coverage text NOT NULL CHECK (coverage IN ('ORDINARIO','COMPLETO')),
  report_state text NOT NULL CHECK (report_state IN ('ABIERTO','DOCUMENTADO')),
  version integer NOT NULL CHECK (version > 0),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  source_filename text NOT NULL,
  budget_kg numeric(14,2) CHECK (budget_kg > 0),
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  UNIQUE (company_key, period, series, coverage, version),
  UNIQUE (company_key, period, series, coverage, content_hash)
);

CREATE INDEX IF NOT EXISTS gpr_revision_cut_idx
ON public.gpr_revision (company_key, period, series, coverage, effective_date DESC, version DESC);

CREATE TABLE IF NOT EXISTS public.gpr_revision_line (
  revision_id bigint NOT NULL REFERENCES public.gpr_revision(id) ON DELETE RESTRICT,
  line_key text NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('GASTOS_PLANTA', 'CORPORATIVO_ZC_ZP', 'STAFF_CD_JUAREZ', 'CANAL', 'PUNTO_DE_VENTA', 'SIN_ASIGNAR')),
  channel_key text,
  point_key text,
  category text NOT NULL,
  concept text NOT NULL,
  amount_cents bigint NOT NULL,
  source_ref text NOT NULL,
  reason text,
  PRIMARY KEY (revision_id, line_key),
  CHECK ((channel_key IS NOT NULL) = (bucket IN ('CANAL', 'PUNTO_DE_VENTA'))),
  CHECK ((point_key IS NOT NULL) = (bucket = 'PUNTO_DE_VENTA'))
);

-- Independent signed liability snapshots. An absent cut is not a certified zero.
CREATE TABLE IF NOT EXISTS public.gpr_liability_cut (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_key text NOT NULL,
  cut_date date NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  source_ref text NOT NULL,
  certified_zero boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_key, cut_date, version)
);
CREATE TABLE IF NOT EXISTS public.gpr_liability_line (
  cut_id bigint NOT NULL REFERENCES public.gpr_liability_cut(id) ON DELETE RESTRICT,
  line_key text NOT NULL,
  concept text NOT NULL,
  amount_cents bigint NOT NULL,
  payable text NOT NULL CHECK (payable IN ('PAGABLE','NO_PAGABLE','SIN_CLASIFICAR')),
  source_ref text NOT NULL,
  origin_period date CHECK (origin_period IS NULL OR extract(day from origin_period) = 1),
  PRIMARY KEY (cut_id, line_key)
);

-- Dedicated module grants; regional readers and administrators are configured
-- independently of dashboard roles. Never infer scope from a null plant.
CREATE TABLE IF NOT EXISTS public.gpr_reader_grant (
  user_key text NOT NULL,
  company_key text NOT NULL,
  granted_by text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_key, company_key)
);

CREATE TABLE IF NOT EXISTS public.gpr_access_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_key text NOT NULL,
  company_key text NOT NULL,
  action text NOT NULL CHECK (action IN ('GRANT', 'REVOKE')),
  actor_key text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
