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

## Seguimiento del piloto: bases de comparación y pasivos

Esta sección actualiza las limitaciones y el formato de carga indicados arriba. Estado: implementación fuera de producción; borrador para revisión.

- El historial identifica empresa, mes, serie, alcance, estado y vigencia. El reporte separa **cambio frente al mes anterior** (misma serie y alcance, ambos al corte consultado) de **cambio frente a la revisión anterior del mismo mes**. El historial, la gráfica y la descarga respetan serie y alcance; la versión elegida no habilita series ajenas. El porcentaje no se calcula si la base es cero, negativa o ausente. Dos empresas autorizadas y con cobertura son indispensables para el consolidado de Acapulco; no se registra una tercera empresa.
- Campos de `REGISTRO_GPR`: `EMPRESA, MES, SERIE, COBERTURA, ESTADO, CLAVE, RUBRO, CATEGORIA, CONCEPTO, CANAL, PUNTO, PESOS, FUENTE, MOTIVO`, con `KILOS_PRESUPUESTADOS` opcional solo del mismo mes y serie. `RUBRO` es el grupo de asignación; `CATEGORIA` es el rubro financiero estable. Si la fuente solo contiene total por rubro sin distribución, registrar una partida única en `SIN_ASIGNAR`. No duplicar un total y su desglose, ni transformar un blanco en cero.
- Serie de entrada: `SOLICITADO`, `AUTORIZADO` o `REFERENCIA_AJUSTADA`. Cobertura: `ORDINARIO` o `COMPLETO`. Estado: `ABIERTO` o `DOCUMENTADO`; documentado no significa ejercido. La vista previa valida esos campos en todas las filas. Su comparación usa la revisión vigente a la fecha indicada, mientras que el control de escritura usa la última revisión guardada de la misma serie y alcance.
- Pasivos: lectura de cortes verificados en tablas independientes. Cero certificado, corte anterior y ausencia de corte se distinguen. El origen puede ser desconocido. El presupuesto no crea ni borra un corte de pasivos. Un consolidado requiere dos cortes coincidentes. La vía de carga de actas firmadas aún se debe definir; no se habilitó escritura de pasivos desde esta pantalla.
- Pruebas de esta revisión: 14 pruebas Node, comprobación de tipos y prueba local con motor PostgreSQL embebido, Excel, versiones, comparación de series, separación de pasivos y denegación de otra planta. El mapeo de los rubros ordinarios de Acapulco se concilió en entorno aislado; los datos y archivos privados de la prueba no están en este repositorio. Las fechas de vigencia de la prueba son simuladas, no sellos históricos.
- Aún pendientes: respaldo de vigencias históricas, carga de cortes firmados, caso mixto de pipa con datos conciliados, cuenta piloto autenticada y revisión/decisión de producción. No se publicó en producción, no se asignaron permisos reales y este PR no habilita Claude.

## Resguardo de cobertura para el piloto ordinario

- La importación ordinaria requiere Nómina, Rentas, Servicios, Taller, Mantenimiento, Gastos generales e Impuestos planta en cada empresa y mes. Un cero con fuente cuenta como dato; un rubro omitido se rechaza en vista previa y al guardar. El catálogo ordinario no certifica el alcance Completo.
- Si ya existe una revisión ordinaria incompleta, se conservan sus renglones para revisión, pero no se presenta como total ni tendencia del mes. Se advierte qué rubro falta. Si cambia la combinación de empresas y rubros entre meses, no se publica cambio total ni porcentaje. La descarga usa la misma cobertura y deja esas cifras vacías con una explicación.
- Validación local: 17 pruebas Node, TypeScript y recorrido del importador y las consultas sobre PostgreSQL embebido. Se probó la omisión deliberada de un rubro en una sola empresa, tanto en una carga nueva como en una revisión de prueba preexistente. La pantalla móvil, tendencia y Excel no convierten el faltante en una baja. El caso completo y un cero de fuente conservan sus resultados. Datos y archivos privados excluidos del repositorio. Nada desplegado o cargado en producción.
