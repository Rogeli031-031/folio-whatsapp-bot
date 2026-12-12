# Propuesta GPR | cruce verificable por estación y cobertura por planta
# Guardar solo en nueva rama GPR-Provincia-Cruce-Estacion, sin fusionar.
# Solo el aprobador humano escribe la autorización y cambia el estado.

task_id: "DASHBOARD-GPR-PROVINCIA-CRUCE-ESTACION-2026"
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-12-12T12:20:00-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-12-12"

objective: "Probar fuera de producción una comparación confiable de renta, volumen y, cuando exista respaldo, facturación del mismo mes y estación, indicando qué datos se tienen por planta."

in_scope:
  - "docs/dev-loop/CURRENT_TASK.md"
  - "lib/gpr-provincia-consulta.js"
  - "test/gpr-provincia-consulta.test.js"
  - "frontend-dashboard/lib/gpr-provincia-consulta.ts"
  - "frontend-dashboard/components/GastoPresupuestoRealClient.tsx"
  - "docs/dev-loop/reports/DASHBOARD-GPR-PROVINCIA-CRUCE-ESTACION-2026.md"

out_of_scope:
  - "Producción, cargas, migraciones, permisos, credenciales, cambios de roles y nuevos conectores o agentes."
  - "Modificar ARR de origen, IGF, Compras, Histórico, SEH, Director IA, ramas #220/#221, main ni contratos."
  - "Cambiar catálogo o confirmar un alias dudoso por semejanza; copiar a Git datos reales, nómina o documentos fuente."

contracts_in_force:
  - "docs/director-ia/DIRECTOR_IA_CONSTITUTION.md"
  - "docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md"
  - "docs/director-ia/FINANCIAL-ACTUAL-EVIDENCE-CONTRACT.md"

allowed_actions:
  - "Usar como base cerrada el commit cb038953db0626b21252f2cf44e6afac60cb76f3 de #221. Cotejar las fuentes internas autorizadas en solo lectura; no cargar ni corregir cifras."
  - "Mantener empresa que reporta renta, empresa vendedora y estación física como datos distintos; separar canal y mes. Comparar solo si la correspondencia tiene respaldo y el periodo/base son equivalentes. Sin correspondencia confirmada o mes incompleto, conservar cifras por separado sin producir un cociente definitivo."
  - "Separar presupuesto, renta reportada, pago comprobado, volumen y facturación cotejada. Conservar cero documentado, sin dato al corte y no comparable. Si ARR no conserva la versión de la carga, identificar la venta como recalculada con la carga vigente y no como foto histórica."
  - "Cotejar Ruiz Cortines como caso de aceptación, octubre y noviembre, preservando el acceso exclusivo del titular, Diana y Sebastián. Probar con identidades y datos ficticios empresa/canal distintos, alias ambiguo, ventas parciales, recarga histórica y falta de factura. No ampliar permisos ni cambiar comportamiento de otros módulos."
  - "Elaborar una matriz privada de cobertura del presupuesto y controles de cierre por empresa/mes, señalando omisiones, vigencia sin respaldo y bases no comparables. En Git registrar resultados y casos sintéticos, no importes ni documentos reales. Dejar PR en borrador para revisar; no fusionar."

forbidden_actions:
  - "Firmar por el aprobador o alterar sus campos reservados; habilitar accesos, enviar a terceros, fusionar o publicar."
  - "Escribir a bases productivas, inferir facturación de kilos o monto estimado sin respaldo, o tratar un control como cierre financiero oficial."

max_attempts: 1
result_report_path: "docs/dev-loop/reports/DASHBOARD-GPR-PROVINCIA-CRUCE-ESTACION-2026.md"
