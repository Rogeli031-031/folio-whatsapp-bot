# Rama: Gasto-Presupuesto-Real
task_id: "DASHBOARD-GPR-PRIMER-PASE"
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-12-11T13:24:46-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-12-11"

objective: "Preparar y probar la primera publicación de Gasto Presupuesto Real: Acapulco en solo lectura, visible junto a Compras únicamente para Luis."

in_scope:
  - "docs/dev-loop/CURRENT_TASK.md"
  - "docs/dev-loop/reports/DASHBOARD-GPR-PRIMER-PASE.md"
  - "frontend-dashboard/app/gasto-presupuesto-real/page.tsx"
  - "frontend-dashboard/components/GastoPresupuestoRealClient.tsx"
  - "frontend-dashboard/components/IgfForecastClient.tsx"
  - "frontend-dashboard/lib/gasto-presupuesto-real.ts"
  - "lib/gasto-presupuesto-real.js"
  - "server.js"
  - "sql/20261208_gasto_presupuesto_real.sql"
  - "test/gasto-presupuesto-real.test.js"

out_of_scope:
  - "Cambios a IGF, ARR, Compras, Claude y Director IA."
  - "Nómina individual, cargas de datos y acceso de otros usuarios."
  - "Cambios en producción durante la preparación."

contracts_in_force:
  - "docs/director-ia/DIRECTOR_IA_CONSTITUTION.md"
  - "docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md"
  - "docs/director-ia/FINANCIAL-ACTUAL-EVIDENCE-CONTRACT.md"

allowed_actions:
  - "Hacer commit y push solo en Gasto-Presupuesto-Real y abrir el PR en borrador, sin fusionar."
  - "Preparar un PR nuevo en la rama dedicada y ensayar la migración en una base aislada."
  - "Probar acceso exclusivo de Luis a pantalla y Excel, y confirmar que IGF sigue funcionando."
  - "Entregar el PR y el plan de publicación y reversión para revisión humana."

forbidden_actions:
  - "Modificar la autorización humana, fusionar, desplegar o ejecutar cambios en producción."
  - "Subir datos privados o credenciales a GitHub."

max_attempts: 1
result_report_path: "docs/dev-loop/reports/DASHBOARD-GPR-PRIMER-PASE.md"
