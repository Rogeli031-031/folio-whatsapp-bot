# Primera carga del histórico de cierres de Provincia

Paquete privado preparado bajo la autorización registrada en `b52278c8b037679e5f1f2fd999b20121cc15ecb9`. No se aplicó la migración ni se escribieron datos en producción. No se fusionó ni desplegó nada.

- Sólo ocho controles reportados de planta, revisión 1, con las vigencias autorizadas. Se conservó la migración aditiva revisada del #217. Sin resultados FINAL, nómina individual, nuevos permisos, IGF, ARR, Dashboard, Claude ni #216.
- Ocho pruebas aisladas en PostgreSQL 18.7: rechazo de destino y rol incorrectos, revisión con reversión completa, aborto ante privilegio imprevisto, carga atómica de ocho filas, repetición exacta sin altas ni cambios, denegación a un rol ajeno y aborto ante discrepancia. Las fuentes, los importes y el paquete permanecen privados.
- La comprobación de catálogo en producción fue sólo de lectura: tabla de destino ausente y sin concesiones predeterminadas a otros roles observadas para el propietario. El archivo de revisión revierte toda su transacción; el de carga valida el lote antes de confirmar, y no sobrescribe.
- Decisión pendiente: el administrador revisa y ejecuta en pgAdmin sobre el destino aprobado, con el respaldo de Render vigente. Sólo después corresponde cotejar las ocho filas persistidas en solo lectura. No publicar lecturas ni habilitar permisos.

```yaml
task_id: HISTORICO-CIERRES-PROVINCIA-CARGA1-2026
outcome: DONE
files_touched:
  - docs/dev-loop/CURRENT_TASK.md
  - docs/dev-loop/reports/HISTORICO-CIERRES-PROVINCIA-CARGA1-2026.md
files_not_touched: [main, sql, producción, IGF, ARR, Dashboard, Claude, roles, PR-216]
contracts_consulted: [DIRECTOR_IA_CONSTITUTION, DIRECTOR_IA_ARCHITECTURE_INDEX, FINANCIAL-ACTUAL-EVIDENCE-CONTRACT]
contracts_modified: []
ambiguities_or_contradictions: []
deviations_from_current_task: []
next_task_proposed: "Revisión y ejecución del lote por el administrador; cotejo posterior en solo lectura."
secrets_check: none
human_decision_needed: [revisar_paquete, ejecutar_carga_en_pgadmin]
```
