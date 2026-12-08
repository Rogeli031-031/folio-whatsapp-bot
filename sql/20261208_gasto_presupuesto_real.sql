-- Draft for review only. This migration does not seed accounts or grant permissions.
BEGIN;

CREATE TABLE IF NOT EXISTS public.gpr_revision (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_key text NOT NULL,
  period date NOT NULL CHECK (extract(day from period) = 1),
  effective_date date NOT NULL CHECK (effective_date >= period),
  version integer NOT NULL CHECK (version > 0),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  source_filename text NOT NULL,
  budget_kg numeric(14,2) CHECK (budget_kg > 0),
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  UNIQUE (company_key, period, version),
  UNIQUE (company_key, period, content_hash)
);

CREATE INDEX IF NOT EXISTS gpr_revision_cut_idx
ON public.gpr_revision (company_key, period, effective_date DESC, version DESC);

CREATE TABLE IF NOT EXISTS public.gpr_revision_line (
  revision_id bigint NOT NULL REFERENCES public.gpr_revision(id) ON DELETE RESTRICT,
  line_key text NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('GASTOS_PLANTA', 'CORPORATIVO_ZC_ZP', 'STAFF_CD_JUAREZ', 'CANAL', 'PUNTO_DE_VENTA', 'PASIVO')),
  channel_key text,
  point_key text,
  concept text NOT NULL,
  amount_cents bigint NOT NULL,
  source_ref text NOT NULL,
  reason text,
  origin_period date,
  PRIMARY KEY (revision_id, line_key),
  CHECK ((channel_key IS NOT NULL) = (bucket IN ('CANAL', 'PUNTO_DE_VENTA'))),
  CHECK ((point_key IS NOT NULL) = (bucket = 'PUNTO_DE_VENTA')),
  CHECK ((origin_period IS NOT NULL) = (bucket = 'PASIVO')),
  CHECK (origin_period IS NULL OR extract(day from origin_period) = 1)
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
