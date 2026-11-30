# IGF-TALLER-MORELOS-CARGA

- Resultado: implementación lista para revisión, no habilitada en producción.
- Alcance: lector original de taller E15, vista previa, confirmación de la fecha impresa, historial aislado por fecha y revisión, y botón solo para Morelos en IGF Diario acumulado.
- Archivos: las 11 rutas de CURRENT_TASK, incluyendo este reporte. No se editaron otros cargadores, folios, ventas, contratos ni permisos existentes.
- Contratos consultados: DIRECTOR_IA_CONSTITUTION, DIRECTOR_IA_ARCHITECTURE_INDEX, AGENTS y LOOP_PROTOCOL. Contratos modificados: ninguno.
- El padrón no se cuenta como reparación. El lector conserva registros por fila, advierte económicos repetidos y conserva salidas anotadas aparte del estado efectivo. Una fecha posterior al corte se muestra como prevista. Una baja con datos se rechaza en vez de descartarse. No se automatiza la liberación ni el cruce con venta.
- Pruebas: TypeScript sin emisión, sintaxis del servidor y suite de lectores y guardado de talleres de cinco plantas. La suite pasó 33, con tres pruebas opcionales de archivos privados omitidas. El original E15 se probó por separado en PostgreSQL aislado, incluyendo cuentas permitidas/no permitidas, vista previa sin escritura, revisión con detalle y reenvío idempotente. El libro y sus datos no forman parte del PR.
- Chromium sobre la pantalla real IGF Forecast con API simulada: 1366 y 390 px con cuenta permitida (vista previa y guardado), 390 px sin permiso, y desaparición al seleccionar Puebla. Sin acceso a producción.
- Ambigüedades: la fecha de salida anotada no acredita liberación; se requiere respaldo operativo para esa conclusión. Los importes del archivo son de reparación, no acreditan pago.
- Desviaciones de CURRENT_TASK: ninguna. Ninguna credencial, dato operativo del Excel o archivo real añadido.
- Decisión humana posterior: revisar el diff y el PR, validar las dos cuentas en la base destino, y autorizar por separado la integración y la aplicación por responsable autorizado. La migración preparada crea tres tablas nuevas sin sembrar cuentas. Sin la lista E15 habilitada, el botón no está disponible; no se amplían permisos existentes.
- Verificación posterior a la activación: comprobar que solo las dos cuentas habilitadas vean la carga en Morelos, confirmar una primera revisión por fecha con su detalle y comprobar que el archivo repetido no sume filas. Ante bloqueo, deshabilitar únicamente la lista E15 con autorización y preservar el historial; no borrar tablas productivas como reversión rápida.
- Siguiente tarea propuesta: ninguna. Detenerse después del borrador.
