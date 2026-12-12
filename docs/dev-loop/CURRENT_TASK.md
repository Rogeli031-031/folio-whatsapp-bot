# Rama: Rotacion-Firma-Dashboard-Sin-Corte
task_id: "DASHBOARD-ROTACION-FIRMA-SIN-CORTE-2026"
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-12-11T22:17:00-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-12-11"

objective: "Preparar y probar fuera de producción el cambio de firma del Dashboard sin invalidar enlaces vigentes antes de su vencimiento original."

in_scope:
  - "docs/dev-loop/CURRENT_TASK.md"
  - "docs/dev-loop/reports/DASHBOARD-ROTACION-FIRMA-SIN-CORTE-2026.md"
  - "lib/dashboard-auth.js"
  - "lib/dashboard-signing-rotation.js"
  - "test/dashboard-signing-rotation.test.js"

out_of_scope:
  - "PR #216, PR #218, cambios de roles y permisos, frontend, lógica de IGF y ARR, Reportes Provincia y Director IA."
  - "Cambios de credenciales, configuración, datos o despliegues de producción; habilitar el histórico; fusionar; tocar main."

contracts_in_force:
  - "docs/director-ia/DIRECTOR_IA_CONSTITUTION.md"
  - "docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md"

allowed_actions:
  - "Preparar compatibilidad temporal con ambas claves, desactivada por defecto. Solo emitir enlaces con la clave nueva desde el corte explícito, una vez comprobada la compatibilidad en todas las instancias."
  - "Conservar el vencimiento original y retirar la aceptación anterior a más tardar al final de la vigencia máxima desde la última emisión con ella. No relajar roles, usos ni alcance SEH."
  - "Probar fuera de producción con claves ficticias: Dashboard, Compras, perfiles de planta, enlaces de WhatsApp, descarga Cómo cambió de IGF, SEH, configuración incompleta y rechazo de enlaces vencidos y alterados."
  - "Documentar despliegue gradual, condiciones para detenerlo y reversión sin ejecutarlos. Tras G1, hacer commit y push solo a esta rama y abrir PR en borrador."

forbidden_actions:
  - "Firmar por Luis, guardar claves o tokens reales, extender su vigencia, ampliar permisos ni alterar contratos."
  - "Publicar o fusionar, habilitar el histórico mientras la firma anterior se siga aceptando, o tocar Render o main."

max_attempts: 1
result_report_path: "docs/dev-loop/reports/DASHBOARD-ROTACION-FIRMA-SIN-CORTE-2026.md"
