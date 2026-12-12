# Gasto Presupuesto Real | Validación aislada del cruce por estación

## Resultado
La vista y el Excel conservan por separado renta reportada, facturación con respaldo y venta ARR, con periodo, corte y fuente. La empresa del renglón de renta y la del renglón de facturación se identifican únicamente cuando hay una partida singular y cotejada. La empresa vendedora del volumen permanece sin identificar: la fuente por PDV no contiene ese vínculo ni constancia de completitud del mes. No se asigna a partir del filtro contable, el nombre ni el prefijo de un alias. Por ello, el indicador de renta por litro no se calcula con esa fuente. No se deduce facturación, pago, margen ni resultado financiero a partir del volumen. Las cifras se quedan separadas si las bases difieren, el alias es dudoso o el periodo está incompleto.

El volumen se desglosa por canal y subcanal, preservando el dato faltante y el cero documentado. La fecha de última venta visible no prueba el cierre de la carga; la pantalla y el Excel explican que ARR se recalcula con la carga vigente. La cobertura por empresa y periodo conserva las categorías de cotejado, sin dato y no comparable, sin convertir una falta en cero. En estación, la autorización por planta y por actor no cambió.

## Pruebas
- 25 pruebas pasaron, ninguna falló; una prueba histórica independiente de PostgreSQL nativo quedó omitida por falta de ese binario. Sí se ejecutó el recorrido completo del candidato con PostgreSQL embebido, sesiones sintéticas, API y apertura del Excel.
- Casos: reportante de renta distinto del reportante de facturación, volumen sin empresa vendedora acreditada, canales distintos, alias ambiguo, duplicados de alias que no duplican litros, mes parcial, recarga posterior, factura ausente, cero y acceso por cuenta/planta.
- Next construyó con validación de tipos. En prueba local respondieron 200 Gasto Presupuesto Real, IGF Forecast, Compras, Histórico y SEH. No se conectó la vista de prueba a un entorno productivo, ni se probaron cuentas auténticas en el Dashboard.
- Se cotejó en privado el caso de aceptación y se preparó la matriz por empresa/mes con presupuesto, controles y causas de falta. La evidencia y los importes reales quedan fuera de Git.

## Registro
- task_id: DASHBOARD-GPR-PROVINCIA-CRUCE-ESTACION-2026
- outcome: DONE
- base de revisión: cb038953db0626b21252f2cf44e6afac60cb76f3.
- archivos tocados: las seis rutas autorizadas; el estado de CURRENT_TASK cambió sin modificar los campos humanos.
- archivos no tocados: migraciones, roles, permisos y datos productivos, ARR fuente, IGF, Compras, Histórico, SEH, Director IA, conectores, main y ramas de #220/#221.
- contratos consultados: DIRECTOR_IA_CONSTITUTION, DIRECTOR_IA_ARCHITECTURE_INDEX y FINANCIAL-ACTUAL-EVIDENCE-CONTRACT. Contratos modificados: ninguno.
- contradicciones o ambigüedades: ni una coincidencia nominal ni la presencia de ventas en el último día acreditan un enlace de empresa o una carga completa.
- desvíos respecto a CURRENT_TASK: ninguno.
- next_task_proposed: revisión humana y validación documental de enlace catálogo/empresa vendedora y cobertura antes de autorizar una carga o publicación.
- secrets_check: no hay claves ni datos reales en los cambios.
- human_decision_needed: revisar el candidato. No autoriza migrar, fusionar ni publicar.
