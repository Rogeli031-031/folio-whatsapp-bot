# PROVINCIA-VENTAS-PDV-OPERADOR

- Estado: `DONE_PENDING_REVIEW`
- Outcome: `DONE` (borrador del puente; sin publicar)
- Base revisada: `0b0ee71e2a1ebdc49bee5f3e076757820712733c`

## owner_chat_attestation

- method: verified_owner_chat
- approved_at: 2026-12-08T22:05:58.754539+00:00
- receipt_id: c44012b1-152c-4b87-a72a-88c13bc9867a
- scope_sha256: eeb4bff4d417eee819e3facdbbf17abf42412f1839a63e0db1d123fca7f489e5

## Resultado y límites

- `reportes-provincia-reader.js`: añade `ventas_pdv` al puente privado existente. Devuelve fecha, canal, subcanal, clave de punto, operador registrado, kilos y estados de cobertura. Conserva el mismo control de acceso al puente, parámetros de planta y fecha, transacción de solo lectura, paginación y límites.
- Concilia antes de mostrar el desglose por fecha, canal y subcanal. Si falta el detalle o no cuadra, muestra solo los kilos de ARR sin atribuir. Si falta ARR o el día no tiene datos, muestra estado y kilos nulos. No multiplica kilos ni da un cero por ausencia.
- Muestra claves registradas de forma explícita; no presenta etiquetas de texto no verificadas como si fueran un punto identificado. Expone solo el nombre operativo capturado, no nombre de cliente, sueldos, nómina, ni texto crudo del punto. No valida identidades.
- `reportes-provincia-reader.test.js`: seis pruebas pasan, tres previas y tres nuevas. Verifica campos, filtros de las seis plantas, ventana acotada, denegación anónima, transacción y cursor no intercambiable entre plantas, periodos ni reportes.
- Prueba adicional fuera de producción con PGlite/PostgreSQL y datos sintéticos, ejecutada vía el controlador: Puebla suma 109 kg con dos canales, agregación de filas, nombre faltante, fecha sin carga, cero real, discrepancia y datos fuera del rango. Tehuacán conserva sus 100 kg, sin cruzar operadores entre plantas. No se guardaron datos de la operación en el repositorio.
- No se tocaron `CURRENT_TASK.md`, nómina, migraciones, credenciales, configuración, permisos de usuario, datos, despliegues ni contratos. El alcance por usuario en Claude sigue verificándose en el conector existente. El nuevo reporte no queda anunciado a Claude por este PR y aún no se probó en una cuenta real.

## Gobernanza

- Referencias consultadas: `AGENTS.md`, `docs/dev-loop/LOOP_PROTOCOL.md` §§4 bis y 4 ter, `docs/dev-loop/CURRENT_TASK.md` y `docs/dev-loop/reports/README.md`; Constitución e Índice de Arquitectura de Director IA.
- Contratos modificados: ninguno. Sin contradicciones ni desvíos de alcance.
- Próximo paso propuesto, no autorizado por este reporte: revisión humana del PR exacto del puente y luego incorporación del reporte al conector de Claude, con su filtro por planta y una prueba desde una cuenta autorizada.
- secrets_check: sin credenciales, información personal real ni mensajes privados.
