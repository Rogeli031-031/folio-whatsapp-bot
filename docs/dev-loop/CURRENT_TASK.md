# Rama: Historico-Cierres-Provincia-Carga1
task_id: "HISTORICO-CIERRES-PROVINCIA-CARGA1-2026"
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-12-11T16:20:00-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-12-11"

objective: "Preparar la primera carga privada de ocho totales cotejados en public.gpr_historico_cierres de folios-db, para ejecución del administrador en pgAdmin."
in_scope:
  - "docs/dev-loop/CURRENT_TASK.md"
  - "docs/dev-loop/reports/HISTORICO-CIERRES-PROVINCIA-CARGA1-2026.md"
  - "Referencia de solo lectura: migración sql/20261211_gpr_historico_cierres.sql del PR #217, commit f104f0d468daf1e6270ab6eecaef360451545cb7."
  - "8 totales de planta, revisión 1: E7, E8 y E12 septiembre con vigencia 2026-10-03; E7 y E12 octubre con vigencia 2026-11-03; E7, E8 y E12 noviembre con vigencia 2026-12-03."
out_of_scope:
  - "Los otros 13 cierres, presupuesto, programación, nómina, otros rubros, IGF, ARR, #216, Dashboard y permisos."
  - "Estados financieros FINAL, cambios a tablas existentes, publicación y despliegue."
contracts_in_force:
  - "docs/director-ia/DIRECTOR_IA_CONSTITUTION.md"
  - "docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md"
  - "docs/director-ia/FINANCIAL-ACTUAL-EVIDENCE-CONTRACT.md"
allowed_actions:
  - "Cotejar el lote con las fuentes privadas; ensayar en aislamiento creación, primera carga y repetición sin duplicados. Verificar respaldo, destino y permisos efectivos antes de presentar el paquete privado al administrador."
  - "Tras revisar el paquete, solo el administrador ejecuta en pgAdmin la migración aditiva y la carga de esos ocho totales. El agente verifica en solo lectura."
  - "Registrar verificación sin importes ni fuentes privadas en GitHub; ante diferencias o permisos inesperados, detenerse antes de confirmar la transacción."
forbidden_actions:
  - "Modificar la autorización humana, escribir en producción como agente, sobrescribir históricos, cambiar permisos o subir datos privados a GitHub."
  - "Fusionar, desplegar, modificar main o abrir otro lote."
max_attempts: 1
result_report_path: "docs/dev-loop/reports/HISTORICO-CIERRES-PROVINCIA-CARGA1-2026.md"
