# Rama: Dashboard-Historico-Cierres-Consulta
task_id: "DASHBOARD-HISTORICO-CIERRES-CONSULTA-2026"
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-12-11T21:34:00-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-12-11"

objective: "Preparar y probar fuera de producción una vista privada para que Luis consulte los ocho controles de gasto ya cargados, sin alterar datos ni permisos productivos."

in_scope:
  - "docs/dev-loop/CURRENT_TASK.md"
  - "docs/dev-loop/reports/DASHBOARD-HISTORICO-CIERRES-CONSULTA-2026.md"
  - "server.js"
  - "lib/gpr-historico-lectura.js"
  - "test/gpr-historico-lectura.test.js"
  - "frontend-dashboard/app/historico-cierres/page.tsx"
  - "frontend-dashboard/components/HistoricoCierresClient.tsx"
  - "frontend-dashboard/components/IgfForecastClient.tsx (solo enlace de navegación y visibilidad; sin lógica IGF)"
  - "frontend-dashboard/lib/gpr-historico-lectura.ts"

out_of_scope:
  - "Pilotaje Acapulco #216, IGF y ARR (lógica, resultados y datos), Compras, SEH, Claude, Director IA y sus contratos."
  - "Nómina, detalle de estaciones o unidades, presupuesto, cheques, otros cierres, exportación y accesos de terceros."
  - "Migraciones, escrituras, credenciales, permisos, configuración y despliegues de producción."

contracts_in_force:
  - "docs/director-ia/DIRECTOR_IA_CONSTITUTION.md"
  - "docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md"
  - "docs/director-ia/FINANCIAL-ACTUAL-EVIDENCE-CONTRACT.md"

allowed_actions:
  - "Implementar consulta GET de los ocho TOTAL_REPORTADO cotejados de E7/E8/E12, usando la sesión existente y un control en servidor que deniegue a todos salvo la cuenta titular autorizada; cerrar por defecto si faltan condiciones."
  - "Mostrar empresa, periodo, monto y vigencia; distinguir no cargado de cero, indicar cobertura 3/7, 2/7 y 3/7 y no presentar los datos como cierre FINAL o total comparable de Provincia."
  - "Probar fuera de producción con datos sintéticos: titular y otros usuarios, no acceso directo, meses faltantes, fecha de vigencia y regresión IGF/Compras. Documentar los requisitos y reversión sin ejecutarlos."
  - "Tras G1 humano, hacer commit y push solo a Dashboard-Historico-Cierres-Consulta y entregar PR en borrador para revisión."

forbidden_actions:
  - "Firmar por Luis, guardar datos privados o identificadores de sesión en Git, desplegar, hacer merge o tocar main."
  - "Exponer orígenes privados, convertir faltantes en cero, cambiar el lote o ampliar permisos."

max_attempts: 1
result_report_path: "docs/dev-loop/reports/DASHBOARD-HISTORICO-CIERRES-CONSULTA-2026.md"
