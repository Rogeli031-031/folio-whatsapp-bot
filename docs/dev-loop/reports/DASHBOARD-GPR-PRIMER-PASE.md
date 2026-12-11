# DASHBOARD-GPR-PRIMER-PASE

Preparación de la primera revisión en el Dashboard. La rama se abrió desde `bee986cf5547274354c9d38562d385583fa5fba6`; no incorpora el borrador #213 ni modifica el piloto anterior. Autorización de implementación `d993b5fefb848ccef4d00d5d98d67a539ac4dcf5` en la propia rama. No se tomó ninguna decisión de integración o publicación.

## Alcance

- Botón **Gasto Presupuesto Real** junto a **Compras** solo cuando el API confirma la cuenta titular. El servidor requiere una sesión Dashboard normal, la identidad configurada, rol ZP y estado activo en el directorio. Una sesión SEH, otro ZP, administradores y gerentes no sustituyen a esa cuenta. Se exige un firmante configurado; el módulo falla cerrado sin configuración.
- Acapulco: Gas Uribe (E9) e Hidrogás (E10), separados y consolidados. Solo **presupuesto solicitado ordinario**, en MXN, con mes, corte, comparación y huella de las revisiones. Si falta una empresa no se construye un consolidado, ni se informa cero o cambio. No es gasto ejercido, pasivos ni resultado financiero FINAL.
- Una tabla nueva con siete importes agregados, sin campos de personal ni texto libre. Los endpoints son de lectura: acceso, consulta y Excel. Sin carga, edición ni administración de permisos. Sin datos ni claves en el repositorio. No se cambian el cálculo de IGF, sus rutas existentes, Compras, ARR ni Claude.

## Pruebas

- Nueve pruebas GPR pasaron en Node; incluyen middleware real con identidad y llave de ensayo, negación de otros usuarios, exportación e idempotencia sobre PostgreSQL embebido, versiones por fecha y ausencia de cobertura real.
- Recorrido móvil completo con Next standalone, Chromium y la API real del módulo sobre PostgreSQL aislado: IGF cargó el fixture, Compras siguió visible, el titular entró desde IGF, seleccionó E9/E10 y consolidado, cambió de corte y descargó el Excel consistente. Una identidad GG pudo ver su pantalla IGF de ensayo, pero no obtuvo botón ni abrió la página GPR por URL directa. No se usaron cuentas reales.
- TypeScript sin emisión y build de producción Next/standalone correctos. El build no fue publicado.
- Regresión acotada de IGF/Compras (71 pruebas): **68 correctas y las mismas tres fallas tanto en la base inalterada como en este candidato**. Son aserciones previas de descarga de Compras, respuesta de Forecast con GG y fórmula de importación de Tehuacán. No se atribuyen al cambio ni se corrigen en esta tarea. La comprobación aislada no sustituye verificar IGF con su conexión real antes de habilitar el módulo.
- Los dos servicios Render apuntan a `main` con publicación automática; no tienen previews de PR habilitados. No se desplegó código, aplicó SQL, configuró cuenta ni cargó dato en producción.

## Plan para revisión humana, no ejecutado

1. Verificar el PR y su commit final, la identidad activa del titular y los servicios de frontend y API; dejar deshabilitado el módulo hasta el cierre de este control. Identificar y conservar los dos despliegues actuales y un respaldo verificable de base. No cambiar la llave de firma ni ampliar permisos de otros módulos.
2. Revisar la migración aditiva y ensayarla en un PostgreSQL de la misma versión que producción, con la cuenta que aplicará DDL; comprobar permisos efectivos y tiempos. La migración no siembra cuentas ni importes. Aplicarla en producción solo tras revisión y autorización humana específicas.
3. Confirmar el origen, vigencia, cobertura y huellas de los agregados E9/E10 con la fuente responsable. Incorporarlos solo por el procedimiento de Finanzas aprobado y validado separadamente; sin ese paso el módulo informa que no hay presupuesto al corte. El módulo no ofrece un mecanismo de carga.
4. El responsable humano fusiona el commit revisado cuando se cumplan los controles de GitHub. Verificar ambos despliegues y abrir IGF y Compras. Activar únicamente el identificador comprobado del titular en `GPR_REVIEW_OWNER_ID`; conservar el firmante seguro existente. Probar después pantalla y Excel con el titular, ausencia del botón con otra cuenta y denegación de URL directa en consulta y exportación.
5. Si falla la verificación, deshabilitar el módulo retirando su configuración y publicar la configuración revisada; si se requiere, el responsable puede volver a los despliegues previamente registrados de los dos servicios. Verificar recuperación de IGF/Compras y que el API GPR ya no devuelve datos. Conservar la nueva tabla y los respaldos; **no borrar, truncar ni revertir datos históricos** como mecanismo de recuperación.

Pendiente de ese pase: cuenta real, respaldo, revisión de la migración y datos agregados autorizados. Este reporte no concede ni solicita un merge inmediato.

## Registro del resultado
```yaml
task_id: DASHBOARD-GPR-PRIMER-PASE
outcome: DONE
files_touched:
  - docs/dev-loop/CURRENT_TASK.md
  - docs/dev-loop/reports/DASHBOARD-GPR-PRIMER-PASE.md
  - frontend-dashboard/app/gasto-presupuesto-real/page.tsx
  - frontend-dashboard/components/GastoPresupuestoRealClient.tsx
  - frontend-dashboard/components/IgfForecastClient.tsx
  - frontend-dashboard/lib/gasto-presupuesto-real.ts
  - lib/gasto-presupuesto-real.js
  - server.js
  - sql/20261208_gasto_presupuesto_real.sql
  - test/gasto-presupuesto-real.test.js
files_not_touched: [contratos, cálculos existentes, rama main, despliegues, datos]
contracts_consulted: [DIRECTOR_IA_CONSTITUTION, DIRECTOR_IA_ARCHITECTURE_INDEX, FINANCIAL-ACTUAL-EVIDENCE-CONTRACT]
contracts_modified: []
ambiguities_or_contradictions: []
deviations_from_current_task: []
next_task_proposed: "Revisión humana de este candidato y plan de publicación; no ejecutada."
secrets_check: "none"
human_decision_needed: [revisión del PR definitivo, migración y respaldo, identificación de la cuenta, fuente de presupuesto, eventual fusión humana]
```
