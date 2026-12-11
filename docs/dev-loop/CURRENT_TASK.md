# Rama: Historico-Cierres-Provincia
task_id: "HISTORICO-CIERRES-PROVINCIA-2026"
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-12-11T16:04:46-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-12-11"

objective: "Preparar y probar fuera de producción un registro versionado de los cierres de septiembre a noviembre de 2026 de Provincia, separado de presupuesto solicitado, programación, folios e IGF."
in_scope:
  - "docs/dev-loop/CURRENT_TASK.md"
  - "sql/20261211_gpr_historico_cierres.sql"
  - "lib/gpr-historico-cierres.js"
  - "test/gpr-historico-cierres.test.js"
  - "docs/dev-loop/reports/HISTORICO-CIERRES-PROVINCIA-2026.md"
out_of_scope:
  - "Producción, cargas reales, despliegue, integración, cambios a main, #216, IGF, ARR, Compras, Claude, roles vigentes y Director IA."
  - "Nómina individual, nombres, salarios, comprobantes personales y archivos privados en GitHub."
  - "Publicar estados finales, distribuir importes sin detalle de origen o llenar faltantes con cero."
contracts_in_force:
  - "docs/director-ia/DIRECTOR_IA_CONSTITUTION.md"
  - "docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md"
  - "docs/director-ia/FINANCIAL-ACTUAL-EVIDENCE-CONTRACT.md"
allowed_actions:
  - "Diseñar y ensayar DDL aditivo en PostgreSQL aislado. Modelar empresa, mes, serie, rubro, revisión, vigencia, estado, huella y referencia de origen."
  - "Preparar validación previa de archivos sin escritura; separar E9/E10, evitar duplicar folios y preservar valor ausente con motivo. Incorporar dimensiones de estación/unidad solo cuando sean explícitas y verificables; no distribuir totales."
  - "Usar datos sintéticos en las pruebas versionadas; prevalidar los controles cotejados localmente sin publicar importes privados y comprobar que una carga repetida no duplica ni sobrescribe."
  - "Hacer commit y push solo a Historico-Cierres-Provincia, después de autorización humana, entregar PR en borrador y plan de carga/reversión para revisión. No fusionar."
forbidden_actions:
  - "Editar la autorización humana, aprobar gates, cargar datos en producción, subir datos privados/credenciales a GitHub, modificar main, fusionar o desplegar."
max_attempts: 1
result_report_path: "docs/dev-loop/reports/HISTORICO-CIERRES-PROVINCIA-2026.md"
