# Rama propuesta: GPR-Provincia-Consulta-Detallada
# Repositorio: Rogeli031-031/folio-whatsapp-bot
# Borrador para revisión; no autoriza implementación ni publicación.
task_id: "DASHBOARD-GPR-PROVINCIA-LECTURA-DETALLE-2026"
status: DONE_PENDING_REVIEW
authorized_by: "HUMAN_APPROVER"
authorized_at: "2026-12-11T23:54:28-06:00"
human_authorization: "AUTHORIZED_BY_HUMAN: Luis Rogelio Zaragoza Alvarez 2026-12-11"

objective: "Preparar y probar fuera de producción la primera vista consultable de Gasto Presupuesto Real para las seis plantas de Provincia (siete empresas) con un lector privado común de presupuesto, cierre reportado y venta ARR por estación, listo para integración posterior con los chats."

in_scope:
  - "docs/dev-loop/CURRENT_TASK.md"
  - "docs/dev-loop/reports/DASHBOARD-GPR-PROVINCIA-LECTURA-DETALLE-2026.md"
  - "frontend-dashboard/app/gasto-presupuesto-real/page.tsx"
  - "frontend-dashboard/components/GastoPresupuestoRealClient.tsx"
  - "frontend-dashboard/components/IgfForecastClient.tsx"
  - "frontend-dashboard/lib/gpr-provincia-consulta.ts"
  - "lib/gpr-provincia-consulta.js"
  - "server.js"
  - "sql/20261212_gpr_provincia_consulta.sql"
  - "test/gpr-provincia-consulta.test.js"

out_of_scope:
  - "Módulo Histórico de cierres ya publicado; PR #213 y #216; cálculos o rutas vigentes de IGF, ARR, Compras, SEH y Director IA; contratos arquitectónicos e IES."
  - "Nómina individual, nombres de empleados, credenciales, PII, nuevos permisos productivos o acceso general de un rol por sí solo. No inferir atribución de rentas, diésel, kilos o ingresos a partir de agregados."
  - "Cambios directos en Reportes Provincia, instalaciones de conectores, nuevos callbacks OAuth, exposición a ChatGPT/Claude, pagadores, cambios de cuenta o uso de identidades reales en la prueba. La implementación de los adaptadores y su habilitación se revisan aparte."
  - "Modificaciones de producción: carga/extracción masiva de datos a GitHub, DDL/DML productivos, aplicar permisos, fusionar, hacer push a main, desplegar, cambiar secretos o contratar planes."

contracts_in_force:
  - "docs/director-ia/DIRECTOR_IA_CONSTITUTION.md"
  - "docs/director-ia/DIRECTOR_IA_ARCHITECTURE_INDEX.md"
  - "docs/director-ia/FINANCIAL-ACTUAL-EVIDENCE-CONTRACT.md"

allowed_actions:
  - "Desde main vigente, preparar solo en esta rama el esquema aditivo y aún no aplicado; validar datos sintéticos en PostgreSQL aislado. Conservar registros por empresa, estación, periodo, serie, revisión, vigencia, estado y fuente; distinguir presupuesto solicitado, autorizado cuando haya evidencia, gasto de control de cierre, pasivos y venta comercial. No etiquetar controles como resultado financiero FINAL ni gasto reportado como pago."
  - "Preparar la página privada junto a Compras basada en el diseño propuesto: filtros por planta o empresa, mes, corte y revisión; gráfica, diferencias y detalle navegable por rubro, canal, estación, pasivos e historial sujeto a cobertura. Considerar las siete empresas, separando E9 y E10; solo consolidar cuando la base sea comparable. Conservar revisiones anteriores. La primera vista no escribe ni carga datos."
  - "Preparar el mismo lector tipado para pantalla, Excel y una futura consulta autenticada desde ambos chats; sin SQL libre ni acceso a libros fuente completos. Para una estación y mes devolver cifras exactas y procedencia, incluyendo renta y otros rubros respaldados, volumen ARR y, solo si está cotejada, facturación. Dato faltante, no autorizado y cero documentado son estados distintos."
  - "Revalidar identidad activa en servidor y alcance por planta/empresa en cada lectura y exportación, sin confiar en un valor enviado por el cliente. Probar con cuentas ficticias equivalentes a titular de Zona Provincia, delegación explícita de Diana y GG de Acapulco. Ruiz Cortines es de Acapulco: titular, Diana y Sebastián únicamente. Otros GG acceden solo a sus plantas asignadas. Las identidades/plantas ajenas se deniegan incluso por URL directa; sin ampliación implícita por rol, sesión SEH, planta nula o nombre parecido. Probar con identidades distintas en las interfaces sin copiar datos reales."
  - "Para el detalle, preservar empresa que registra el gasto y punto de venta como claves distintas; aceptar alias solo con relación de catálogo verificada. Probar estación de Acapulco con grafías diferentes en control y ARR, un alias ambiguo, duplicado, cero real, ausencia de factura, rechazo de otra planta y estabilidad de IGF, Compras e Histórico. Usar solo casos y montos sintéticos en Git."
  - "Dejar documentados cobertura, QA, datos por cotejar, pruebas de acceso y procedimiento de revisión. Tras G1, hacer commit y push solo a la rama dedicada y abrir un PR en borrador; al finalizar dejar DONE_PENDING_REVIEW."

forbidden_actions:
  - "Firmar por el aprobador, alterar sus campos reservados, aprobar gates, fusionar, publicar ni automatizar tareas posteriores."
  - "Persistir originales, importes reales, credenciales, nombres o salarios individuales en Git; cambiar contratos, flujos operativos o permisos vigentes."
  - "Ejecutar migraciones o cargas en producción, brindar acceso a servicios externos, tratar la revisión como autorización de una publicación posterior ni hacer push a main."

max_attempts: 1
result_report_path: "docs/dev-loop/reports/DASHBOARD-GPR-PROVINCIA-LECTURA-DETALLE-2026.md"
