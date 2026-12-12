# Propuesta de tarea | GPR Provincia: validar acceso de Diana
# Guardar solo en una rama nueva GPR-Provincia-Validacion-Acceso, sin fusionar.
# Solo el aprobador humano completa la autorización y cambia el estado.

task_id: "DASHBOARD-GPR-PROVINCIA-ACCESO-DELEGADO-2026"
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-12-12T12:09:00-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-12-12"

objective: "Validar fuera de producción la delegación explícita de Diana para el lector de Gasto Presupuesto Real, sin ampliar acceso por rol."

in_scope:
  - "docs/dev-loop/CURRENT_TASK.md"
  - "lib/gpr-provincia-consulta.js"
  - "test/gpr-provincia-consulta.test.js"
  - "docs/dev-loop/reports/DASHBOARD-GPR-PROVINCIA-ACCESO-DELEGADO-2026.md"

out_of_scope:
  - "Cambiar roles en el directorio, accesos efectivos, configuración, credenciales ni datos de producción; no aplicar migraciones o cargas."
  - "Cambiar cálculos o cruces de ARR, IGF, Compras, SEH, Histórico, Director IA o conectores de ChatGPT/Claude."
  - "Nómina individual, alta de nuevos usuarios o reglas de acceso regional ajenas a esta corrección. No tocar main, #220 ni contratos."

contracts_in_force:
  - "docs/director-ia/DIRECTOR_IA_CONSTITUTION.md"
  - "docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md"
  - "docs/director-ia/FINANCIAL-ACTUAL-EVIDENCE-CONTRACT.md"

allowed_actions:
  - "Partir de la revisión cerrada eb4ad91cc05c755a3fe9f7099a30107550999d34 del PR #220, conservándola intacta, e implementar y probar solo en la rama nueva."
  - "Contrastar directorio activo e identidad autenticada; habilitar en el candidato solo el identificador delegado configurado explícitamente para Diana. No permitir acceso a cualquier AD o GA ni confiar en el nombre."
  - "Probar con datos e identidades ficticios la pantalla/API y Excel: Diana delegada con plantas autorizadas; un AD/GA no delegado y una sesión inválida quedan fuera; cada GG solo consulta su planta; Ruiz Cortines solo Luis, Diana y Sebastián. Conservar cero documentado, sin datos y acceso denegado como estados separados."
  - "Dejar reporte de pruebas y borrador de PR de la rama nueva para revisión humana. No publicar ni activar el módulo."

forbidden_actions:
  - "Firmar o cambiar campos reservados de la autorización humana; fusionar, desplegar, tocar secretos, publicar datos reales o ampliar permisos en producción."
  - "Iniciar el siguiente alcance sin nueva autorización. No encender agentes ni iniciar llamadas."

max_attempts: 1
result_report_path: "docs/dev-loop/reports/DASHBOARD-GPR-PROVINCIA-ACCESO-DELEGADO-2026.md"
