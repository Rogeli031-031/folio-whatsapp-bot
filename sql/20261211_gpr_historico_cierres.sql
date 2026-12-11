-- Candidato fuera de producción. Control de gastos reportado, NO ACTUAL_FINANCIAL/FINAL.
-- Sin aplicación automática, datos iniciales, acceso a IGF ni cambios de roles.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.gpr_historico_cierres (
    empresa_codigo text NOT NULL CHECK (empresa_codigo IN ('E7','E8','E9','E10','E12','E13','E15')),
    periodo date NOT NULL CHECK (extract(day FROM periodo) = 1),
    serie text NOT NULL CHECK (serie IN (
        'GASTO_REAL_REPORTADO_EN_CIERRE',
        'PRESUPUESTO_SOLICITADO_ORDINARIO',
        'PROGRAMACION_DE_CHEQUES_ZC_PROV'
    )),
    rubro text NOT NULL,
    nivel text NOT NULL,
    codigo_detalle text NOT NULL DEFAULT '',
    revision integer NOT NULL CHECK (revision > 0),
    vigente_desde date CHECK (vigente_desde >= periodo),
    estado text NOT NULL CHECK (estado IN ('COTEJADO','POR_VALIDAR','SIN_FUENTE','ERROR_ORIGEN')),
    monto_centavos bigint CHECK (monto_centavos BETWEEN -9999999999999 AND 9999999999999),
    fuente_sha256 text,
    hoja_ref text,
    celda_ref text,
    registrado_en timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (empresa_codigo, periodo, serie, rubro, nivel, codigo_detalle, revision),
    CONSTRAINT gpr_historico_forma_rubro_ck CHECK (
        (nivel = 'PLANTA' AND codigo_detalle = '' AND rubro IN (
            'TOTAL_REPORTADO','OTROS_FUERA_TOTAL','NOMINA_AGREGADA','RENTA','DIESEL',
            'SERVICIOS','TALLER','MANTENIMIENTO','GASTOS_GENERALES','IMPUESTOS'
        )) OR (
            codigo_detalle ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$'
            AND codigo_detalle ~ '[0-9]'
            AND ((nivel = 'ESTACION' AND rubro = 'RENTA') OR (nivel = 'UNIDAD' AND rubro = 'DIESEL'))
        )
    ),
    CONSTRAINT gpr_historico_otros_ck CHECK (
        rubro <> 'OTROS_FUERA_TOTAL' OR serie = 'GASTO_REAL_REPORTADO_EN_CIERRE'
    ),
    CONSTRAINT gpr_historico_cobertura_ck CHECK (
        (estado IN ('SIN_FUENTE','ERROR_ORIGEN') AND monto_centavos IS NULL AND vigente_desde IS NULL)
        OR (estado IN ('COTEJADO','POR_VALIDAR') AND monto_centavos IS NOT NULL)
    ),
    CONSTRAINT gpr_historico_fuente_ck CHECK (
        (estado = 'SIN_FUENTE' AND fuente_sha256 IS NULL AND hoja_ref IS NULL AND celda_ref IS NULL)
        OR (estado <> 'SIN_FUENTE'
            AND fuente_sha256 IS NOT NULL AND fuente_sha256 ~ '^[a-f0-9]{64}$'
            AND hoja_ref IS NOT NULL AND char_length(hoja_ref) BETWEEN 1 AND 80
            AND celda_ref IS NOT NULL AND celda_ref ~ '^[A-Z]{1,3}[1-9][0-9]{0,6}$')
    )
);

-- La misma celda de origen no puede reaparecer como revisión nueva de la misma partida.
CREATE UNIQUE INDEX IF NOT EXISTS gpr_historico_fuente_unica_idx
ON public.gpr_historico_cierres (
    empresa_codigo, periodo, serie, rubro, nivel, codigo_detalle, fuente_sha256, hoja_ref, celda_ref
) WHERE fuente_sha256 IS NOT NULL;

CREATE INDEX IF NOT EXISTS gpr_historico_corte_idx
ON public.gpr_historico_cierres (empresa_codigo, periodo, serie, vigente_desde DESC, revision DESC)
WHERE vigente_desde IS NOT NULL;

-- Sólo el titular que ejecute la migración y los permisos explícitos que se revisen por
-- separado tendrán acceso. No se añade ningún GRANT ni capacidad de exportación.
REVOKE ALL ON TABLE public.gpr_historico_cierres FROM PUBLIC;

-- Si no hay evaluaciones aún, no existe resultado publicable. No se usa la fecha de carga
-- como vigencia ni se promueve un control reportado a FINANCE_PROVIDED/FINAL.
COMMENT ON TABLE public.gpr_historico_cierres IS
'Histórico de controles de gastos reportados. No es ACTUAL_FINANCIAL ni FINAL. Las correcciones se guardan como revisiones nuevas.';

COMMIT;
