-- Candidato para ensayo aislado. No carga datos, no cambia tablas previas ni concede permisos.
BEGIN;
CREATE TABLE IF NOT EXISTS public.gpr_provincia_revision (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  empresa text NOT NULL CHECK (empresa IN ('E7','E8','E9','E10','E12','E13','E15')),
  periodo date NOT NULL CHECK (extract(day FROM periodo) = 1),
  serie text NOT NULL CHECK (serie IN ('SOLICITADO','AUTORIZADO_DOCUMENTADO','GASTO_REPORTADO','PASIVO_REPORTADO','FACTURACION_COTEJADA')),
  revision integer NOT NULL CHECK (revision > 0),
  vigente_desde date NOT NULL CHECK (vigente_desde >= periodo),
  registrado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  estado text NOT NULL CHECK (estado IN ('COTEJADO','OBSERVADO')),
  base_comparacion text NOT NULL CHECK (base_comparacion ~ '^[A-Z][A-Z0-9_]{2,47}$'),
  fuente text NOT NULL CHECK (length(trim(fuente)) BETWEEN 1 AND 120 AND fuente !~ '[:/\\\\]'),
  huella text NOT NULL CHECK (huella ~ '^[a-f0-9]{64}$'),
  UNIQUE (empresa, periodo, serie, revision),
  UNIQUE (empresa, periodo, serie, huella)
);
CREATE INDEX IF NOT EXISTS gpr_provincia_revision_consulta_idx
  ON public.gpr_provincia_revision (empresa, periodo, serie, vigente_desde DESC, revision DESC);
CREATE TABLE IF NOT EXISTS public.gpr_provincia_estacion (
  codigo text PRIMARY KEY CHECK (codigo ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'),
  planta text NOT NULL CHECK (planta IN ('PUEBLA','TEHUACAN','ACAPULCO','QUERETARO','SAN_LUIS','MORELOS')),
  etiqueta text NOT NULL CHECK (length(trim(etiqueta)) BETWEEN 1 AND 100),
  UNIQUE (codigo, planta)
);
CREATE TABLE IF NOT EXISTS public.gpr_provincia_alias_arr (
  estacion text NOT NULL,
  planta text NOT NULL,
  alias_arr text NOT NULL CHECK (length(trim(alias_arr)) BETWEEN 1 AND 160),
  desde date NOT NULL,
  hasta date CHECK (hasta > desde),
  FOREIGN KEY (estacion, planta) REFERENCES public.gpr_provincia_estacion(codigo,planta),
  PRIMARY KEY (planta, alias_arr, desde)
);
CREATE TABLE IF NOT EXISTS public.gpr_provincia_linea (
  revision_id bigint NOT NULL REFERENCES public.gpr_provincia_revision(id),
  nivel text NOT NULL CHECK (nivel IN ('PLANTA','RUBRO','CANAL','ESTACION')),
  rubro text NOT NULL CHECK (rubro ~ '^[A-Z0-9][A-Z0-9_]{1,47}$' AND rubro !~ '(^|_)(NOMINAL|EMPLEADO|TRABAJADOR|NSS|CURP|RFC)($|_)'),
  detalle text NOT NULL DEFAULT '' CHECK (detalle ~ '^[A-Z0-9_-]{0,50}$'),
  estacion text REFERENCES public.gpr_provincia_estacion(codigo),
  estado text NOT NULL CHECK (estado IN ('COTEJADO','SIN_DATO','NO_COMPARABLE')),
  monto_centavos bigint CHECK (abs(monto_centavos::numeric) <= 90000000000000),
  referencia text NOT NULL CHECK (length(trim(referencia)) BETWEEN 1 AND 100 AND referencia ~ '[A-Z]{1,3}[0-9]{1,7}$'),
  PRIMARY KEY (revision_id,nivel,rubro,detalle),
  CHECK ((estacion IS NOT NULL) = (nivel = 'ESTACION')),
  CHECK (nivel <> 'ESTACION' OR detalle = estacion),
  CHECK ((estado = 'COTEJADO') = (monto_centavos IS NOT NULL)),
  CHECK (nivel <> 'PLANTA' OR detalle = '')
);
COMMIT;
