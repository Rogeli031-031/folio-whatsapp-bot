task_id: IGF-TALLER-PUEBLA-SAN-LUIS
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-11-30T11:40:46-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-11-30"

objective: "Aceptar el Excel original de Puebla E7 y habilitar la carga diaria de taller de San Luis Potosí E13 en IGF Diario acumulado, con historial separado y carga exclusiva de Luis y Diana."

in_scope:
  - docs/dev-loop/CURRENT_TASK.md
  - lib/igf-puebla-taller-xlsx.js
  - lib/igf-puebla-taller-upload.js
  - lib/igf-san-luis-taller-xlsx.js
  - lib/igf-san-luis-taller-upload.js
  - frontend-dashboard/components/IgfForecastClient.tsx
  - frontend-dashboard/components/IgfDiarioTallerUpload.tsx
  - frontend-dashboard/lib/api.ts
  - server.js
  - sql/20261130_igf_taller_diario_san_luis.sql
  - test/igf-puebla-taller-xlsx.test.js
  - test/igf-puebla-taller-upload.test.js
  - test/igf-san-luis-taller-xlsx.test.js
  - test/igf-san-luis-taller-upload.test.js
  - docs/dev-loop/reports/IGF-TALLER-PUEBLA-SAN-LUIS.md
out_of_scope:
  - "Morelos, otras plantas, folios, ventas, exportación y permisos existentes."
contracts_in_force:
  - docs/director-ia/DIRECTOR_IA_CONSTITUTION.md
  - docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md
allowed_actions:
  - "Implementar y probar fuera de producción en feat/igf-taller-puebla-san-luis, preparar migración E13 y abrir un PR en borrador."
  - "Puebla: admitir REG. vacío como dato opcional si la fila es válida, conservar validaciones y los dos trabajos T-16. Validar 9 renglones y 8 unidades con el original del 30/11/2026, sin recargar ese corte en producción."
  - "San Luis: botón y vista previa E13 solo para Luis y Diana, historial propio, conservar 11 registros (4 pipas y 7 cilindreras) del archivo original del 30/11/2026; no importar el padrón ni inferir salidas de taller."
  - "Verificar que repetir un archivo idéntico no duplique su revisión y que la vista previa no guarde datos."
forbidden_actions:
  - "Aplicar SQL, conceder acceso en producción, cargar datos productivos, subir originales a GitHub, fusionar o desplegar."
max_attempts: 1
result_report_path: docs/dev-loop/reports/IGF-TALLER-PUEBLA-SAN-LUIS.md
