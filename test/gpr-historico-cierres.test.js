'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  pesosACentavos, desdePrecarga, validarRegistro, planificarLote,
} = require('../lib/gpr-historico-cierres');

const real = 'GASTO_REAL_REPORTADO_EN_CIERRE';
const solicitado = 'PRESUPUESTO_SOLICITADO_ORDINARIO';
const zc = 'PROGRAMACION_DE_CHEQUES_ZC_PROV';
const ref = 'a'.repeat(64);
const sourceReal = {
  planta_codigo: 'E9', periodo: '2026-11-01', serie: real, estado: 'COTEJADO_COMO_CONTROL_DE_CIERRE',
  monto_reportado_mxn: '1250.05', otros_fuera_del_total_mxn: '', sha256: ref,
  hoja: 'CONTROL', celda_real: 'F18', celda_otros: '',
};
const reg = desdePrecarga([sourceReal], { revision: 1 }).filas[0];
const safe = code => error => error.code === code && error.message === code;

test('centavos exactos, cero explícito y monto ausente', () => {
  for (const [a, b] of [['0', 0], ['-0.00', 0], ['1.02', 102], ['-15.9', -1590], ['', null]]) {
    assert.equal(pesosACentavos(a), b);
  }
  assert.throws(() => pesosACentavos('1,200.50'), safe('MONTO_DECIMAL_INVALIDO'));
  assert.throws(() => pesosACentavos('0.009'), safe('MONTO_DECIMAL_INVALIDO'));
  assert.throws(() => pesosACentavos(12), safe('MONTO_DECIMAL_INVALIDO'));
});

test('empresas separadas y series distintas sin recuperar vigencia de la carga', () => {
  const s = {
    planta_codigo: 'E9', periodo: sourceReal.periodo, serie: solicitado, monto_mxn: '1999.99',
    sha256: 'b'.repeat(64), hoja: 'COMPARATIVO', celda: 'C30',
  };
  const distinct = desdePrecarga([sourceReal, { ...sourceReal, planta_codigo: 'E10' }, s], { revision: 1 });
  assert.deepEqual(distinct.filas.map(f => f.serie), [real, real, solicitado]);
  assert.deepEqual(distinct.filas.map(f => f.empresa_codigo), ['E9', 'E10', 'E9']);
  assert.ok(distinct.filas.every(f => f.vigente_desde === null));
  assert.equal(distinct.filas[2].estado, 'POR_VALIDAR');
  assert.throws(() => validarRegistro({ ...reg, periodo: '2026-02-30' }), safe('PERIODO_INVALIDO'));
  assert.throws(() => validarRegistro({ ...reg, vigente_desde: '2026-10-31' }), safe('VIGENCIA_INVALIDA'));
});

test('un error en la hoja o un cierre no localizado conserva NULL, nunca 0', () => {
  const ausente = {
    planta_codigo: 'E10', periodo: '2026-09-01', serie: real,
    estado: 'SIN_CONTROL_DE_CIERRE_LOCALIZADO', monto_reportado_mxn: '',
  };
  const error = {
    ...sourceReal, planta_codigo: 'E8', periodo: '2026-10-01',
    estado: 'BLOQUEADO_ERROR_EN_TOTAL_REAL', monto_reportado_mxn: '',
  };
  const v = desdePrecarga([ausente, error], { revision: 1 }).filas;
  assert.deepEqual(v.map(f => [f.estado, f.monto_centavos, f.fuente_sha256]), [
    ['SIN_FUENTE', null, null], ['ERROR_ORIGEN', null, ref],
  ]);
  assert.throws(() => desdePrecarga([{ ...ausente, monto_reportado_mxn: '0' }], { revision: 1 }),
    safe('AUSENCIA_NO_ES_CERO'));
});

test('no volver a sumar un folio incluido y conservar Otros explícitos aparte', () => {
  const excluido = { ...sourceReal, otros_fuera_del_total_mxn: '55.00', celda_otros: 'F14' };
  assert.deepEqual(desdePrecarga([sourceReal], { revision: 1 }).filas.map(f => f.rubro), ['TOTAL_REPORTADO']);
  assert.deepEqual(desdePrecarga([excluido], { revision: 1 }).filas.map(f => [f.rubro, f.monto_centavos]),
    [['TOTAL_REPORTADO', 125005], ['OTROS_FUERA_TOTAL', 5500]]);
  assert.throws(() => desdePrecarga([{ ...excluido, celda_otros: 'F18' }], { revision: 1 }), safe('DOBLE_CONTEO'));
});

test('la programación descarta las filas Acapulco consolidado y Provincia total', () => {
  const p = {
    serie: zc, periodo: '2026-12-01', agrupacion_codigo: 'E12',
    importe_reportado_mxn: '100', sha256: ref, hoja: 'RESUMEN', celda_monto: 'J8',
  };
  const v = desdePrecarga([p, { ...p, agrupacion_codigo: 'ACAPULCO_CONSOLIDADO' },
    { ...p, agrupacion_codigo: 'PROVINCIA_TOTAL' }], { revision: 1 });
  assert.equal(v.filas.length, 1);
  assert.equal(v.filas[0].estado, 'POR_VALIDAR');
  assert.equal(v.excluidas.length, 2);
});

test('reimportar no escribe de nuevo; las correcciones exigen revisión y fuente distintas', () => {
  const anteriores = Object.freeze([Object.freeze(reg)]);
  assert.deepEqual(planificarLote([reg, reg], anteriores), { altas: [], sinCambio: 2 });
  assert.throws(() => planificarLote([{ ...reg, monto_centavos: 1 }], anteriores), safe('CONFLICTO_REVISION'));
  assert.throws(() => planificarLote([{ ...reg, revision: 2 }], anteriores), safe('FUENTE_REPETIDA_EN_OTRA_REVISION'));
  const corregido = { ...reg, revision: 2, fuente_sha256: 'c'.repeat(64), monto_centavos: 1 };
  assert.deepEqual(planificarLote([corregido], anteriores), { altas: [corregido], sinCambio: 0 });
  assert.equal(anteriores[0].monto_centavos, 125005);
});

test('nómina sólo agregada; renta y diésel requieren identificación explícita', () => {
  assert.equal(validarRegistro({ ...reg, rubro: 'RENTA', nivel: 'ESTACION', codigo_detalle: 'EST-10' }).nivel,
    'ESTACION');
  assert.equal(validarRegistro({ ...reg, rubro: 'DIESEL', nivel: 'UNIDAD', codigo_detalle: 'AT-007' }).nivel,
    'UNIDAD');
  assert.throws(() => validarRegistro({ ...reg, rubro: 'NOMINA_AGREGADA', nivel: 'ESTACION', codigo_detalle: 'EST-10' }),
    safe('DETALLE_NO_TRAZABLE'));
  assert.throws(() => validarRegistro({ ...reg, rubro: 'DIESEL', nivel: 'UNIDAD' }), safe('DETALLE_NO_TRAZABLE'));
  assert.throws(() => validarRegistro({ ...reg, id_empleado: 'FICTICIO' }), safe('CAMPOS_NO_PERMITIDOS'));
  assert.throws(() => validarRegistro({ ...reg, estado: 'FINAL' }), safe('ESTADO_NO_ADMITIDO'));
});

// Prueba optativa con el motor PostgreSQL real. Sólo crea un clúster temporal propio
// y corre en modo monousuario, sin TCP, socket ni acceso a una base ya existente.
test('migración aditiva en PostgreSQL 18.7 con restricciones y sin permiso ajeno', {
  skip: !process.env.GPR_TEST_PG_BIN,
}, () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const bin = process.env.GPR_TEST_PG_BIN;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpr-hist-test-'));
  const data = path.join(dir, 'data');
  const cmd = (name, args, input) => spawnSync(path.join(bin, name), args, {
    input, encoding: 'utf8', timeout: 30000, maxBuffer: 2_000_000,
  });
  try {
    const pg = cmd('postgres', ['--version']);
    assert.equal(pg.status, 0);
    assert.match(pg.stdout, /PostgreSQL\) 18\.7\b/);
    const init = cmd('initdb', ['-D', data, '--no-locale', '-E', 'UTF8', '-A', 'trust', '-U', 'gpr_test_root']);
    assert.equal(init.status, 0, init.stderr);
    const prepare = cmd('postgres', ['--single', '-j', '-D', data, '-c', 'io_method=worker', 'postgres'],
      'CREATE ROLE gpr_test_owner;\n\nCREATE ROLE gpr_test_other;\n\nCREATE DATABASE gpr_fixture OWNER gpr_test_owner;\n\n');
    assert.equal(prepare.status, 0);
    assert.doesNotMatch(prepare.stderr, /ERROR:|FATAL:|PANIC:/);
    const ddl = fs.readFileSync(path.join(__dirname, '../sql/20261211_gpr_historico_cierres.sql'), 'utf8')
      .replace(/;$/gm, ';\n');
    const pre = `SET SESSION AUTHORIZATION gpr_test_owner;

CREATE TABLE public.legacy_fixture (sentinel integer PRIMARY KEY);

INSERT INTO public.legacy_fixture VALUES (7);

`;
    const verification = `
DO $$
BEGIN
 IF (SELECT count(*) FROM information_schema.tables WHERE table_schema='public') <> 2 THEN
   RAISE EXCEPTION 'unexpected tables';
 END IF;
 IF (SELECT sentinel FROM public.legacy_fixture) <> 7 OR
    (SELECT count(*) FROM public.gpr_historico_cierres) <> 0 THEN
   RAISE EXCEPTION 'no seed and unrelated table unchanged';
 END IF;
 IF has_table_privilege('gpr_test_other','public.gpr_historico_cierres','SELECT,INSERT,UPDATE,DELETE') THEN
   RAISE EXCEPTION 'unexpected grant';
 END IF;
END $$;

INSERT INTO public.gpr_historico_cierres
(empresa_codigo,periodo,serie,rubro,nivel,codigo_detalle,revision,estado,monto_centavos,fuente_sha256,hoja_ref,celda_ref)
VALUES ('E9','2026-11-01','GASTO_REAL_REPORTADO_EN_CIERRE','TOTAL_REPORTADO','PLANTA','',1,'COTEJADO',200,repeat('a',64),'CONTROL','F18'),
       ('E10','2026-11-01','GASTO_REAL_REPORTADO_EN_CIERRE','TOTAL_REPORTADO','PLANTA','',1,'SIN_FUENTE',NULL,NULL,NULL,NULL),
       ('E9','2026-11-01','GASTO_REAL_REPORTADO_EN_CIERRE','TOTAL_REPORTADO','PLANTA','',2,'COTEJADO',300,repeat('b',64),'CONTROL','F18');

DO $$
DECLARE r public.gpr_historico_cierres%ROWTYPE;
BEGIN
 SELECT * INTO STRICT r FROM public.gpr_historico_cierres WHERE empresa_codigo='E9' AND revision=1;
 IF r.monto_centavos<>200 THEN RAISE EXCEPTION 'history overwritten'; END IF;
 BEGIN
   r.revision:=3;
   INSERT INTO public.gpr_historico_cierres SELECT r.*;
   RAISE EXCEPTION 'reused source accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 BEGIN
   r.empresa_codigo:='E10';
   r.estado:='SIN_FUENTE';
   r.fuente_sha256:=NULL; r.hoja_ref:=NULL; r.celda_ref:=NULL;
   r.monto_centavos:=0;
   INSERT INTO public.gpr_historico_cierres SELECT r.*;
   RAISE EXCEPTION 'missing replaced with zero';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 IF to_regclass('public.gpr_historico_corte_idx') IS NULL THEN RAISE EXCEPTION 'missing index'; END IF;
 RAISE LOG 'HISTORY_SYNTHETIC_PASS';
END $$;

SET SESSION AUTHORIZATION DEFAULT;

SET SESSION AUTHORIZATION gpr_test_other;

SELECT count(*) FROM public.gpr_historico_cierres;

`;
    const result = cmd('postgres', ['--single', '-j', '-D', data, '-c', 'io_method=worker', 'gpr_fixture'],
      pre + ddl + '\n' + ddl + '\n' + verification);
    assert.equal(result.status, 0);
    assert.match(result.stderr, /LOG:  HISTORY_SYNTHETIC_PASS/);
    const failures = result.stderr.split('\n').filter(line => /ERROR:|FATAL:|PANIC:/.test(line));
    assert.equal(failures.length, 1, result.stderr);
    assert.match(failures[0], /permission denied for table gpr_historico_cierres/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
