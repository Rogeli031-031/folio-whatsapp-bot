# Histórico de cierres de Provincia

Candidato para revisión humana. La autorización de preparación aislada se conserva en el commit `7ed49ae2145e226a649b594429cfeb5478ef9df7` de la rama dedicada. No se tomó ninguna decisión de integración ni carga.

## Alcance

- Migración aditiva con una sola tabla nueva, sin datos iniciales, cambios de roles, servicios, ruta API ni interfaz. El registro es **control de gasto reportado**, no `ACTUAL_FINANCIAL`, sello `FINAL` ni resultado financiero. No se conecta a IGF, ARR, Compras, Director IA o Claude.
- Empresa, mes, serie, rubro, nivel, revisión, vigencia, estado y referencia por huella/hoja/celda. Los tres conjuntos no se sustituyen entre sí. Gas Uribe e Hidrogás permanecen separados; los totales agrupados no se convierten en cargos adicionales.
- Validación previa sin escritura ni credenciales. Si falta evidencia o hay error de origen, el monto queda nulo y el motivo se conserva. Una revisión con vigencia desconocida no se presume vigente por fecha de archivo o carga. La repetición exacta no añade filas; una colisión no permite sobrescribir. La misma celda no se carga como otra revisión de la misma partida.
- El total reportado y Otros fuera del total son conceptos explícitos; no sumar componentes y padre indiscriminadamente. Renta por estación y diésel por unidad sólo admiten códigos trazables; no se reparte un total de planta. La nómina se limita a agregados de planta. No se guardan nombres ni salarios individuales.

## Verificación realizada

- Siete pruebas de Node para normalización, centavos, series y empresas independientes, nulos, referencia de origen, duplicados, cobertura y exclusión de nómina individual.
- Octava prueba con motor PostgreSQL 18.7 temporal y datos sintéticos: dos ejecuciones de DDL, tabla previa intacta, catálogo nuevo vacío, historial sin sobrescritura en la prevalidación, rechazo de la misma referencia como segunda revisión y de una ausencia con importe cero, y lectura denegada a un rol ajeno. Sin conexión a base productiva. Ejecución local: `GPR_TEST_PG_BIN=/ruta/a/bin node --test test/gpr-historico-cierres.test.js`.
- Se verificaron de nuevo los archivos de precarga en entorno privado. Aplicar el validador dos veces a la misma entrada no genera altas adicionales. Se conservaron los controles pendientes y ausencias, las series separadas y los consolidados no sumables. Las fuentes privadas, importes, filas y reportes locales no forman parte de Git.

## Paso posterior para revisión humana

1. Confirmar vigencia de negocio por empresa y mes, reconciliar límites/totales y verificar qué referencias incluyen folios u otros gastos. Separar controles cotejados, cobertura por confirmar y ausencias. No promover un control al estado financiero final ni usar una fecha de archivo como cierre.
2. Aprobar la tabla y el mecanismo de carga por separado. Aplicar la migración sólo bajo autorización humana de producción y con respaldo vigente comprobado. Verificar el catálogo resultante y privilegios efectivos; no reutilizar la autorización de IGF ni el PR independiente de Acapulco. Definir acceso de mínimo privilegio sin habilitar vistas ni exportaciones automáticamente; no conceder actualización o borrado al futuro rol de carga.
3. Presentar un lote de sólo filas aprobadas y comprobar llave, referencias, diferencias y corte antes de una transacción. Repetir el lote en ensayo y verificar que no inserta nada. Una corrección es una revisión nueva; el histórico anterior se conserva. No importar directo a la bitácora de solicitudes ni a tablas de cálculo.
4. Si falla un lote, revertir su transacción, conservar fuentes y revisar discrepancias. Si un lote ya está registrado, deshabilitar el acceso del flujo nuevo o corregir con revisión autorizada, sin eliminar ni truncar históricos y sin afectar IGF. No activar ni publicar nada desde este candidato.

## Registro del resultado
```yaml
task_id: HISTORICO-CIERRES-PROVINCIA-2026
outcome: DONE
files_touched:
  - docs/dev-loop/CURRENT_TASK.md
  - sql/20261211_gpr_historico_cierres.sql
  - lib/gpr-historico-cierres.js
  - test/gpr-historico-cierres.test.js
  - docs/dev-loop/reports/HISTORICO-CIERRES-PROVINCIA-2026.md
files_not_touched: [main, contratos, IGF, ARR, Compras, Claude, Director IA, otros PR, producción]
contracts_consulted: [DIRECTOR_IA_CONSTITUTION, DIRECTOR_IA_ARCHITECTURE_INDEX, FINANCIAL-ACTUAL-EVIDENCE-CONTRACT]
contracts_modified: []
ambiguities_or_contradictions: []
deviations_from_current_task: []
next_task_proposed: "Revisión humana del candidato y del eventual proceso de carga."
secrets_check: none
human_decision_needed: [integración, vigencias, cobertura, carga, permisos]
```
