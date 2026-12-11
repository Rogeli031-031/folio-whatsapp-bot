'use strict';

// Prevalidación pura: sin conexiones PostgreSQL, carga, roles o escrituras.
const EMPRESAS = new Set(['E7', 'E8', 'E9', 'E10', 'E12', 'E13', 'E15']);
const REAL = 'GASTO_REAL_REPORTADO_EN_CIERRE';
const SOLICITADO = 'PRESUPUESTO_SOLICITADO_ORDINARIO';
const PROGRAMACION = 'PROGRAMACION_DE_CHEQUES_ZC_PROV';
const SERIES = new Set([REAL, SOLICITADO, PROGRAMACION]);
const ESTADOS = new Set(['COTEJADO', 'POR_VALIDAR', 'SIN_FUENTE', 'ERROR_ORIGEN']);
const RUBROS = new Set([
  'TOTAL_REPORTADO', 'OTROS_FUERA_TOTAL', 'NOMINA_AGREGADA', 'RENTA', 'DIESEL',
  'SERVICIOS', 'TALLER', 'MANTENIMIENTO', 'GASTOS_GENERALES', 'IMPUESTOS',
]);
const CAMPOS = new Set([
  'empresa_codigo', 'periodo', 'serie', 'rubro', 'nivel', 'codigo_detalle',
  'revision', 'vigente_desde', 'estado', 'monto_centavos',
  'fuente_sha256', 'hoja_ref', 'celda_ref',
]);
const LIMIT = 9_999_999_999_999;

function invalido(codigo) {
  // No imprimir nombres, archivos, referencias ni cifras privadas en los errores.
  const error = new Error(codigo);
  error.code = codigo;
  throw error;
}

function fechaExacta(value) {
  if (typeof value !== 'string' || !/^(19|20)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}

function pesosACentavos(valor) {
  if (valor === '' || valor === null || valor === undefined) return null;
  if (typeof valor !== 'string' || !/^-?(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/.test(valor)) {
    invalido('MONTO_DECIMAL_INVALIDO');
  }
  const [entero, fraccion = ''] = valor.replace(/^-/, '').split('.');
  const c = Number(entero) * 100 + Number(fraccion.padEnd(2, '0'));
  if (!Number.isSafeInteger(c) || c > LIMIT) invalido('MONTO_FUERA_DE_RANGO');
  return c && valor.startsWith('-') ? -c : c;
}

function validacion(reg) {
  if (reg === null || typeof reg !== 'object' || Array.isArray(reg)) invalido('FILA_INVALIDA');
  if (Object.keys(reg).some(k => !CAMPOS.has(k))) invalido('CAMPOS_NO_PERMITIDOS');
  const {
    empresa_codigo, periodo, serie, rubro, nivel, codigo_detalle = '',
    revision, vigente_desde = null, estado, monto_centavos,
    fuente_sha256 = null, hoja_ref = null, celda_ref = null,
  } = reg;
  if (!EMPRESAS.has(empresa_codigo)) invalido('EMPRESA_NO_ADMITIDA');
  if (!fechaExacta(periodo) || !periodo.endsWith('-01')) invalido('PERIODO_INVALIDO');
  if (!SERIES.has(serie)) invalido('SERIE_NO_ADMITIDA');
  if (!ESTADOS.has(estado)) invalido('ESTADO_NO_ADMITIDO');
  if (!Number.isInteger(revision) || revision < 1 || revision > 2147483647) invalido('REVISION_INVALIDA');
  if (vigente_desde !== null && (!fechaExacta(vigente_desde) || vigente_desde < periodo)) {
    invalido('VIGENCIA_INVALIDA');
  }
  if (!RUBROS.has(rubro) || (rubro === 'OTROS_FUERA_TOTAL' && serie !== REAL)) {
    invalido('RUBRO_NO_ADMITIDO');
  }
  const detalleValido = (nivel === 'ESTACION' && rubro === 'RENTA')
    || (nivel === 'UNIDAD' && rubro === 'DIESEL');
  if (nivel === 'PLANTA' ? codigo_detalle !== '' : (
    !detalleValido || typeof codigo_detalle !== 'string'
    || !/^(?=.*\d)[A-Z0-9][A-Z0-9_-]{0,31}$/.test(codigo_detalle)
  )) invalido('DETALLE_NO_TRAZABLE');
  if (estado === 'SIN_FUENTE' || estado === 'ERROR_ORIGEN') {
    if (monto_centavos !== null || vigente_desde !== null) invalido('AUSENCIA_NO_ES_CERO');
  } else if (!Number.isSafeInteger(monto_centavos) || Math.abs(monto_centavos) > LIMIT) {
    invalido('MONTO_NO_VERIFICADO');
  }
  if (estado === 'SIN_FUENTE') {
    if (fuente_sha256 !== null || hoja_ref !== null || celda_ref !== null) invalido('FUENTE_INCONSISTENTE');
  } else if (typeof fuente_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(fuente_sha256)
    || typeof hoja_ref !== 'string' || !/^[\p{L}\p{N} ._()\-]{1,80}$/u.test(hoja_ref) || !hoja_ref.trim()
    || typeof celda_ref !== 'string' || !/^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(celda_ref)) {
    invalido('TRAZABILIDAD_INCOMPLETA');
  }
  return {
    empresa_codigo, periodo, serie, rubro, nivel, codigo_detalle, revision,
    vigente_desde, estado, monto_centavos, fuente_sha256, hoja_ref, celda_ref,
  };
}

function key(r) {
  return [r.empresa_codigo, r.periodo, r.serie, r.rubro, r.nivel, r.codigo_detalle].join('|');
}
function keyRevision(r) { return `${key(r)}|${r.revision}`; }
function keyFuente(r) {
  if (!r.fuente_sha256) return null;
  return [key(r), r.fuente_sha256, r.hoja_ref, r.celda_ref].join('|');
}

// Simula un lote con un catálogo ya leído. Repetición exacta = no-op,
// colisión o reutilizar una fuente para otra revisión = rechazo total. Sin mutaciones.
function planificarLote(filas, existentes = []) {
  if (!Array.isArray(filas) || !Array.isArray(existentes)) invalido('LOTE_INVALIDO');
  const rowsByRevision = new Map();
  const rowsBySource = new Map();
  const altas = [];
  let sinCambio = 0;
  function register(r, isIncoming) {
    const id = keyRevision(r);
    const source = keyFuente(r);
    if (rowsByRevision.has(id)) {
      if (JSON.stringify(rowsByRevision.get(id)) !== JSON.stringify(r)) invalido('CONFLICTO_REVISION');
      if (isIncoming) sinCambio++;
      return;
    }
    if (source && rowsBySource.has(source)) invalido('FUENTE_REPETIDA_EN_OTRA_REVISION');
    rowsByRevision.set(id, r);
    if (source) rowsBySource.set(source, id);
    if (isIncoming) altas.push(r);
  }
  existentes.forEach(r => register(validacion(r), false));
  filas.forEach(r => register(validacion(r), true));
  return { altas, sinCambio };
}

const estadosCierre = new Map([
  ['COTEJADO_COMO_CONTROL_DE_CIERRE', 'COTEJADO'],
  ['REVISAR_COBERTURA', 'POR_VALIDAR'],
  ['COTEJAR_BASE_DE_COMPARACION', 'POR_VALIDAR'],
  ['BLOQUEADO_ERROR_EN_TOTAL_REAL', 'ERROR_ORIGEN'],
  ['SIN_CONTROL_DE_CIERRE_LOCALIZADO', 'SIN_FUENTE'],
]);

// Adaptadores de los tres CSV de prevalidación. La vigencia se verifica por separado;
// no se toma del nombre ni de la fecha de descarga. Nunca transportar textos de notas,
// nómina nominal, identificadores personales ni contenido de comprobantes.
function desdePrecarga(filas, { revision, vigente_desde = null } = {}) {
  if (!Array.isArray(filas)) invalido('LOTE_INVALIDO');
  const normalizadas = [];
  const excluidas = [];
  filas.forEach((r, index) => {
    if (!r || typeof r !== 'object' || Array.isArray(r)) invalido('FILA_INVALIDA');
    const { serie, periodo, sha256, hoja } = r;
    if (!SERIES.has(serie)) invalido('SERIE_NO_ADMITIDA');
    if (serie === PROGRAMACION && (
      r.agrupacion_codigo === 'ACAPULCO_CONSOLIDADO' || r.agrupacion_codigo === 'PROVINCIA_TOTAL'
    )) {
      excluidas.push({ fila: index + 1, codigo: 'CONSOLIDADO_NO_SUMABLE' });
      return;
    }
    const base = {
      empresa_codigo: serie === PROGRAMACION ? r.agrupacion_codigo : r.planta_codigo,
      periodo, serie, revision, nivel: 'PLANTA', vigente_desde,
      fuente_sha256: sha256 || null, hoja_ref: hoja?.trim() || null,
    };
    if (serie === REAL) {
      const estado = estadosCierre.get(r.estado);
      if (!estado) invalido('ESTADO_NO_ADMITIDO');
      const ausencia = estado === 'ERROR_ORIGEN' || estado === 'SIN_FUENTE';
      normalizadas.push(validacion({
        ...base, rubro: 'TOTAL_REPORTADO', estado, vigente_desde: ausencia ? null : vigente_desde,
        monto_centavos: pesosACentavos(r.monto_reportado_mxn), celda_ref: r.celda_real || null,
      }));
      const otros = pesosACentavos(r.otros_fuera_del_total_mxn);
      if (otros !== null) {
        if (!r.celda_otros || r.celda_otros === r.celda_real) invalido('DOBLE_CONTEO');
        normalizadas.push(validacion({
          ...base, rubro: 'OTROS_FUERA_TOTAL', estado: estado === 'COTEJADO' ? 'COTEJADO' : 'POR_VALIDAR',
          monto_centavos: otros, celda_ref: r.celda_otros,
        }));
      }
      return;
    }
    normalizadas.push(validacion({
      ...base, rubro: 'TOTAL_REPORTADO', estado: 'POR_VALIDAR',
      monto_centavos: pesosACentavos(serie === SOLICITADO ? r.monto_mxn : r.importe_reportado_mxn),
      celda_ref: serie === SOLICITADO ? r.celda : r.celda_monto,
    }));
  });
  const resumen = planificarLote(normalizadas);
  return { filas: resumen.altas, duplicadas: resumen.sinCambio, excluidas };
}

module.exports = { desdePrecarga, pesosACentavos, planificarLote, validarRegistro: validacion };
