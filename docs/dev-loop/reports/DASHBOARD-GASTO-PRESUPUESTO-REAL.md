# DASHBOARD-GASTO-PRESUPUESTO-REAL

Reporte preliminar para revisión fuera de producción. Estado de la implementación: en curso.

## Alcance y validación

- Página responsiva, acceso desde IGF Forecast y acceso directo para cuentas autorizadas. Consulta de mes, corte, revisión, rubro, canal, punto de venta, pasivos e historial. Exportación Excel comprobada contra el mismo control de empresa que la consulta.
- Presupuesto y pasivos no se confunden con gasto real. Gastos Planta, ZC-ZP y STAFF CD JUÁREZ son grupos separados. Acapulco muestra E9/E10 separados y consolida solo cuando ambos tienen revisión al corte y el usuario puede consultar ambas. Los kilos y los importes del consolidado se suman antes de dividir; si faltan kilos no se muestra una tasa.
- Carga separada del IGF. Vista previa y guardado idempotente de una nueva revisión; bloqueo por empresa/mes y comparación de revisión de referencia antes de guardar.
- Permisos de lectura y administración separados de la administración general y de la carga de revisiones. El servicio falla cerrado si no hay configuración ni identidad válida; los gerentes no pueden cruzar a otra planta. La gestión de lectores registra actor, alcance y acción.
- Pruebas locales: Node en el módulo, TypeScript sin emisión, compilación local de Next y recorrido sintético en base PostgreSQL local embebida (PGlite), incluida vista previa, versiones, corte, Excel, alta/baja de acceso y bitácora. No se usaron registros reales.

## Instrucciones para datos y pendientes

- La carga espera una hoja `REGISTRO_GPR` de valores fijos: `EMPRESA, MES, CLAVE, RUBRO, CONCEPTO, CANAL, PUNTO, PESOS, FUENTE, MOTIVO, MES_ORIGEN`; `KILOS_PRESUPUESTADOS` es opcional y, si se incluye, documenta el total del mes/empresa. Solo partidas atómicas; no incluir subtotales junto con sus componentes, ni tarifas internas o transferencias como venta o como gasto nuevo. Los pasivos requieren periodo original.
- Pendiente validar el mapeo del Excel real al formato de carga, el reparto de una pipa con movimientos mixtos y la conciliación de gastos entre Uribe e Hidrogás. No se infieren kilos, importes, reparto no documentado ni un resultado financiero FINAL.
- Antes de la publicación se requiere confirmar el catálogo de empresas y las identidades autorizadas, ensayo del flujo completo con una cuenta piloto fuera de producción y revisión de la migración. Sin migración, permisos ni publicación en producción.

Contratos consultados: Constitución, índice de arquitectura y Financial Actual Evidence Contract. No se modificó ningún contrato, ni el cálculo IGF, ni los permisos de otros módulos.
