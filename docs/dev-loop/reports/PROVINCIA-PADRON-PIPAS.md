# PROVINCIA-PADRON-PIPAS

- outcome: DONE
- state: DONE_PENDING_REVIEW
- base revisada: `b15c2d083eefa582b31d4db4df216daf6f7c1e1d`
- rama: `feat/provincia-padron-pipas`

## owner_chat_attestation

- method: verified_owner_chat
- approved_at: 2026-12-09T00:50:54.469540+00:00
- receipt_id: 361eabec-cb58-41de-8f27-c916e348bb9b
- scope_sha256: 690e30ccb4244d573c604a520500222a13d0df0a9f08c38dea874393a3aaa049

## Implementación

- Se añade únicamente el reporte enumerado `padron_pipas` al puente existente. Una planta por consulta, hasta 31 días inclusivos, en la misma transacción de solo lectura y con la misma paginación. No se cambia el resultado de `ventas_pdv`.
- Devuelve cobertura de padrón, renglones de registro, últimos partes de taller al corte y ventas ARR conciliadas. Asigna por económico normalizado en su ámbito, no por nombre del operador. Reporta sin unidad, unidad fuera del padrón registrado o fuente sin cobertura sin imputar kilos. Un cero proveniente de la fuente es distinto de un nulo. En Acapulco no asigna venta a una empresa si ARR no la identifica.
- Usa el padrón nominal de Puebla con la dimensión de plantas de Gas Uber, sin inferir vigencia ni disponibilidad. Reutiliza el padrón E9 ya versionado para el corte documentado de diciembre, sin proyectarlo a meses distintos ni a E10. Para plantas aún sin padrón conectado, no usa entradas de prueba ni reportes de ventas o taller como total de flota.
- Rutas tocadas: `reportes-provincia-reader.js`, `reportes-provincia-reader.test.js` y este reporte. Sin cambios en `CURRENT_TASK.md`, rutas preexistentes de otras aplicaciones, contratos, integraciones Python, cuentas, configuración o datos.

## Verificación y límites

- `node --test reportes-provincia-reader.test.js`: 9 de 9. Incluye aislamiento de claves de planta, ventana y vigencia E9, corte de taller, continuidad y rechazo a consulta sin autorización.
- Motor PostgreSQL aislado con datos sintéticos: ejecutó el SQL de las seis plantas. Verificó cruce dentro de la planta, códigos equivalentes, totales por categoría, discrepancias ARR, separación de kilos sin unidad, ceros y faltantes, último parte, duplicado de trabajos, colisión E9/E10 y ausencia de datos personales. `git diff --check` limpio.
- Aún no hay prueba en un chat real para este reporte. Este PR no cambia la lista de herramientas del conector Claude.
- Contratos consultados: Constitución, índice de arquitectura, AGENTS.md, LOOP_PROTOCOL.md, CURRENT_TASK.md y convención de reportes. Contratos modificados: ninguno. Contradicciones: ninguna. Desvíos: ninguno.
- secrets_check: sin credenciales, chats privados, filas de negocio ni identificadores de personas. No se cambió el nivel de acceso ni se alteró ninguna base.
- human_decision_needed: revisión y decisión sobre el PR. Sin merge ni despliegue en esta tarea.
- next_task_proposed: con el puente integrado, revisión separada para dar visibilidad a `padron_pipas` en el mismo conector con los permisos existentes. Publicación y validación de padrones adicionales por el cauce de origen, sin copiar sus archivos al repo.
