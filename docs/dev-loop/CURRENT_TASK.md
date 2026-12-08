# Repositorio: Rogeli031-031/folio-whatsapp-bot
# Rama de implementación propuesta: feat/gasto-presupuesto-real
task_id: "DASHBOARD-GASTO-PRESUPUESTO-REAL"
status: IN_PROGRESS
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-12-07T19:18:39-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-12-07"

objective: "Implementar y probar fuera de producción el módulo Gastos y Presupuesto, accesible desde el botón Gasto Presupuesto Real junto a Compras, con importación mensual y revisiones conservadas."
in_scope:
  - "docs/dev-loop/CURRENT_TASK.md"
  - "frontend-dashboard/components/IgfForecastClient.tsx"
  - "frontend-dashboard/components/UsuariosAdminModal.tsx"
  - "frontend-dashboard/app/gasto-presupuesto-real/page.tsx"
  - "frontend-dashboard/components/GastoPresupuestoRealClient.tsx"
  - "frontend-dashboard/lib/gasto-presupuesto-real.ts"
  - "frontend-dashboard/lib/api.ts"
  - "lib/gasto-presupuesto-real.js"
  - "server.js"
  - "sql/20261208_gasto_presupuesto_real.sql"
  - "test/gasto-presupuesto-real.test.js"
  - "docs/dev-loop/reports/DASHBOARD-GASTO-PRESUPUESTO-REAL.md"
out_of_scope:
  - "Cambiar IGF, el flujo Subir Presupuesto actual, ARR, Compras, los contratos de Director IA o el pipeline IES."
  - "Modificar permisos existentes, credenciales, infraestructura o configuración de producción."
  - "Aplicar el SQL o publicar datos, servicios o código en producción."
contracts_in_force:
  - "docs/director-ia/DIRECTOR_IA_CONSTITUTION.md"
  - "docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md"
  - "docs/director-ia/FINANCIAL-ACTUAL-EVIDENCE-CONTRACT.md"
allowed_actions:
  - "Agregar en Usuarios una sección exclusiva de Gasto Presupuesto Real. Luis y Diana pueden otorgar o revocar acceso de lectura y elegir las plantas autorizadas por usuario, sin acceso a la administración general. Luis, Diana, Gabriel González y Alejandro Ruiz pueden consultar todas las plantas de Provincia; Gabriel y Alejandro no administran accesos. Cada GG ve solo su planta asignada. Otros usuarios no tienen acceso salvo asignación expresa. Verificar identidad y permisos en el servidor para consultas, detalles y descargas, y registrar quién otorgó o revocó cada acceso. Dar acceso de lectura no habilita cargas de revisión. No aplicar permisos ni publicar en producción."
  - "Implementar y probar fuera de producción en feat/gasto-presupuesto-real. Preparar migración aditiva para revisión, sin aplicarla en producción. Hacer commit solo en la rama y abrir PR en borrador."
  - "Añadir la página responsiva junto a Compras. Acapulco como primer corte, con E9/E10 separados y consolidado sin duplicados. Reusar la identidad y el alcance de planta del servidor sin ampliar permisos de otros módulos."
  - "Presentar filtros de empresa, mes, corte y revisión; gráficas mensuales y por variación; tablas por rubro, canal y punto de venta cuando haya datos. Mostrar Gastos Planta, Corporativo ZC-ZP y STAFF CD JUÁREZ separados; pasivos fuera del gasto."
  - "Implementar vista previa sin escritura: verificar empresa, mes, serie, fecha de vigencia, cobertura, partidas, montos, duplicados y diferencia contra la revisión previa."
  - "Probar sello de fecha y autor, historial inmutable, misma carga idempotente, revisión vigente a la fecha de corte, sincronización de cambios concurrentes, rechazo de otras plantas y exportación con revisión identificada."
  - "El gasto ejercido parcial, si se documenta, se etiqueta como parcial. Mostrar resultado financiero FINAL únicamente desde evidencia admitida por Finanzas, con permiso y procedencia, sin promover desde presupuesto, Folios o una carga operativa. Si falta dato, no inferir cero."
  - "Validar v1 para un corte anterior a la vigencia de v2, v2 desde su vigencia y caso mixto de pipa sin duplicar ventas, traspasos ni tarifa interna en el consolidado."
forbidden_actions:
  - "Escribir o modificar la autorización humana, aprobar gates, hacer push a main, fusionar, desplegar o ejecutar DDL/DML de producción."
  - "Cargar originales privados, nómina nominal, datos reales de prueba, secretos, tokens o credenciales en GitHub."
  - "Dar valores reales sin fuente, presentar un corte parcial como cierre, ocultar diferencias o extrapolar costos por punto donde falte respaldo."
max_attempts: 1
result_report_path: "docs/dev-loop/reports/DASHBOARD-GASTO-PRESUPUESTO-REAL.md"
