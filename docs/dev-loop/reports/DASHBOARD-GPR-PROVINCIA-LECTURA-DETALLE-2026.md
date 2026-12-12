# Gasto Presupuesto Real — consulta de Provincia, revisión aislada

## Resultado y alcance
- Página de solo lectura **Gasto Presupuesto Real** junto a Compras, separada del Histórico publicado. Filtros de planta, empresa, mes, corte de CDMX, revisión y estación. Seis plantas, siete empresas; Acapulco mantiene E9 y E10 separados y solo muestra suma si hay cobertura y base comparables. Gráfica de cuatro meses, cambios mensuales y entre revisiones, rubros, canal, estación, pasivos, fuentes y Excel. No hay una opción de carga activa.
- Lector tipado compartido por pantalla y Excel, con forma estable para que un adaptador futuro autenticado pueda consultarlo. Se requiere identidad vigente del Dashboard, roles verificados contra su directorio, y permiso efectivo por planta en cada lectura y exportación. Delegación regional explícita y GG de Acapulco designado; otro GG queda limitado a su asignación y no obtiene Acapulco automáticamente. No hay extensión del token SEH, consulta a través de URL con token, datos nominales, SQL libre ni acceso al archivo fuente íntegro.
- PostgreSQL: cuatro tablas nuevas de revisión, detalle, estación y alias ARR. La migración aditiva no ejecuta escrituras de negocio, semillas, permisos ni cambios a tablas existentes. Los centavos y el origen siguen separados por serie y corte. Cero cotejado, falta de dato y no comparable son estados separados. La serie de gasto reportado no se etiqueta como pago ni resultado financiero FINAL. Al cruzar venta, el alias se exige exacto y temporal; se impiden dobles sumas y cruce ambiguo. Litros derivados de kilos ARR se etiquetan como estimados; facturación solo de evidencia cotejada, nunca precio de lista por volumen.
- El servidor del módulo rechaza consultas por defecto: no hay configuración ni permisos de producción en este PR. No se cambió la firma, Compras, IGF, ARR, Histórico, SEH, Director IA, Reportes Provincia o los clientes de ChatGPT/Claude.

## Validación fuera de producción
- 25 / 25 en Node: 7 del módulo nuevo (incluye PostgreSQL embebido con migración aplicada y reaplicada sobre base aislada, autenticación real con sesiones sintéticas, vista de API/Excel, separación de roles, datos tardíos, vigencia, revisión anterior, alias ambiguo y fuente faltante), 8 del Histórico y 10 de firma y rutas de alcance. La prueba de Excel abrió el archivo generado.
- Next.js compiló con validación de tipos y salida standalone. Smoke local HTTP: nueva página, IGF Forecast, Compras, Histórico y SEH devolvieron 200. El HTML inicial de la nueva página no contiene cifras ni estaciones de ensayo. No se comprobó una sesión real en producción ni el recorrido visual completo en varios dispositivos. Lint omitido según la configuración existente del proyecto.
- Se usaron datos, alias, identidades y clave de ensayo; no hay estados de cuenta, nómina nominal, archivos fuente, datos operativos ni credenciales reales en este PR.

## Revisión humana pendiente
1. Revisar el candidato integrado y verificar la UX móvil en un entorno autorizado, fuera de producción. Comparar contra diseño y comprobar selección de corte, empresa, revisión, rubro y estación.
2. Cotejar cobertura, vigencia y bases de los datos por planta y periodo. Los cierres reportados requieren respaldo, conciliación y revisión independientes antes de su carga. El código no habilita carga y la migración está **sin aplicar** en producción. Revisar muestra de estaciones con alias autorizado, omisiones, renta vs venta, y ausencia de facturación. Reservar nómina individual fuera de este producto.
3. Aprobar por separado migración/carga y publicación. Mantener el nuevo módulo deshabilitado hasta verificar identidad y alcance real; revisión del servidor y del Excel para los tres perfiles autorizados y rechazo a planta ajena, aun por URL directa. No reutilizar permisos de SEH ni confiar en el nombre del usuario o en una planta enviada por el cliente.
4. Si posteriormente falla la validación, mantener o volver a dejar la función deshabilitada; conservar datos y respaldo. No efectuar rollback destructivo, eliminación de tablas ni cambios a otros permisos.
5. Adaptadores a Reportes Provincia y ChatGPT/Claude son una tarea aparte. Cada asistente debe autenticar a su propio usuario y recibir exactamente los datos permitidos por el servidor, sin exponer SQL, libros privados ni tokens. La elegibilidad y el flujo de conexión del cliente se prueban antes de afirmar disponibilidad. Este PR no instala ni activa conectores.

## Registro
task_id: DASHBOARD-GPR-PROVINCIA-LECTURA-DETALLE-2026  
outcome: DONE (implementación y pruebas aisladas; no producción)  
files_touched: las diez rutas enumeradas en la tarea autorizada.  
files_not_touched: contratos, fuentes, permisos existentes, Histórico, IGF, ARR, Compras, SEH, Director IA, conectores y configuración productiva.  
contracts_consulted: DIRECTOR_IA_CONSTITUTION, DIRECTOR_IA_ARCHITECTURE_INDEX y FINANCIAL-ACTUAL-EVIDENCE-CONTRACT.  
contracts_modified: ninguno.  
ambiguities_or_contradictions: no se eleva control de gasto a cierre oficial ni venta ARR a facturación. Parte de los cierres y alias no estaban conciliados; queda fuera de esta implementación.  
deviations_from_current_task: ninguna.  
next_task_proposed: revisión humana del candidato, cotejo privado de fuentes y decisión específica de publicación; integración de clientes requiere alcance separado.  
secrets_check: ninguno; solo secreto ficticio explícito de prueba sin uso operativo.  
human_decision_needed: aceptar el candidato, validar la cobertura y el plan de publicación antes de cualquier cambio operativo.
