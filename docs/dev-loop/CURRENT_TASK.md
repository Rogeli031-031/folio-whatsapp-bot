task_id: IGF-TALLER-MORELOS-CARGA
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-11-30T11:24:46-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-11-30"

objective: "Habilitar el reporte diario de taller de Gas Titanium E15 en IGF Diario acumulado, con historial separado y carga exclusiva de Luis y Diana."

in_scope:
  - docs/dev-loop/CURRENT_TASK.md
  - lib/igf-morelos-taller-xlsx.js
  - lib/igf-morelos-taller-upload.js
  - frontend-dashboard/components/IgfForecastClient.tsx
  - frontend-dashboard/components/IgfDiarioTallerUpload.tsx
  - frontend-dashboard/lib/api.ts
  - server.js
  - sql/20261130_igf_taller_diario_morelos.sql
  - test/igf-morelos-taller-xlsx.test.js
  - test/igf-morelos-taller-upload.test.js
  - docs/dev-loop/reports/IGF-TALLER-MORELOS-CARGA.md
out_of_scope:
  - "Otras plantas, folios, ventas y cambios de permisos existentes."
contracts_in_force:
  - docs/director-ia/DIRECTOR_IA_CONSTITUTION.md
  - docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md
allowed_actions:
  - "Implementar y probar fuera de producción en feat/igf-taller-morelos-carga; preparar la migración y abrir un PR borrador."
  - "Validar en privado que el original del 27/11/2026 muestre 13 unidades: 8 pipas y 5 cilindreras, sin confundir fechas previstas con salidas efectivas."
forbidden_actions:
  - "Aplicar SQL, conceder acceso, cargar datos productivos, subir el Excel real a GitHub, fusionar o desplegar."
max_attempts: 1
result_report_path: docs/dev-loop/reports/IGF-TALLER-MORELOS-CARGA.md
