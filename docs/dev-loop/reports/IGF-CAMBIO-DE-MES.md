# IGF-CAMBIO-DE-MES

- task_id: IGF-CAMBIO-DE-MES
- outcome: DONE
- Estado: DONE_PENDING_REVIEW
- Rama: `fix/igf-cambio-de-mes`
- Base revisada: `8f77e016309c27ce9d6679bfe34e1c71c731117d`

## owner_chat_attestation

- method: verified_owner_chat
- approved_at: 2026-12-01T16:41:47.239579+00:00
- receipt_id: ae61483c-d535-4117-a3e3-60e92146a801
- scope_sha256: 74c572fa29a10085959502a7d20a4090f482def22fd3117fa3f7633a3f1f522e

## Resultado

- Compras entra al mes calendario de Ciudad de México. Conserva la última planta autorizada y permite consultar otros meses de forma manual.
- El acumulado del mes abierto estima HG únicamente para días proyectados sin dato disponible. La referencia usa HG y venta de fechas comparables de los últimos 14 días del mes anterior; un cero capturado no se trata como ausencia. Cuando falta presupuesto del mes, el último mes se identifica como referencia si contiene gastos; el presupuesto propio del mes tiene precedencia. No se modifica información registrada.
- Con el mes abierto, el Excel agrega una hoja por planta con fecha, estado, fuentes y resultado por día hasta fin de mes. Cifras no calculables permanecen en blanco. El reparto de gastos de la hoja de proyección se identifica como supuesto entre días hábiles y no cambia el libro oficial de cierres.
- La exportación de un mes cerrado incluye su último día con datos reales, sin sustituir capturas faltantes por pronósticos. No se modifica la plantilla histórica fuera de los bloques de venta y comisiones ni el flujo de publicación.

## Archivos tocados

- `frontend-dashboard/components/ComprasClient.tsx`
- `lib/dashboard-arr-forecast.js`
- `lib/igf-diario-grafica.js`
- `server.js`
- `test/igf-cambio-de-mes.test.js`
- `docs/dev-loop/reports/IGF-CAMBIO-DE-MES.md`
- `frontend-dashboard/components/IgfForecastClient.tsx`

## Verificación

- 91 pruebas de regresión pasaron, incluidas 6 para cambio de mes. Se validaron Excel serializado/reabierto, las 31 fechas, último día de noviembre, cobertura de HG, gastos de referencia, corte de fin de año y ausencias.
- TypeScript: `tsc --noEmit --incremental false` pasó. `node --check` y `git diff --check` pasaron.
- Navegador Chromium en servidor local, fuentes simuladas: abrió diciembre con noviembre guardado, conservó la planta y permitió noviembre manual; la pantalla IGF mostró HG estimado y gasto de referencia sin errores de ejecución.
- Por separado, una prueba existente de acceso GA falla de la misma forma en la base y esta rama porque su harness no define `igfAcapulcoWorkshopUpload`. No se cambió autorización ni la prueba. No se probó producción.
- La instalación raíz con npm ci no es compatible con el lockfile existente; se usó npm install sin editarlo, como la instalación de backend. El frontend sí instaló con npm ci.

Contratos consultados: Constitución e índice Director IA; se conservan la frontera entre datos operativos registrados, proyección y cierre oficialmente autorizado. Contratos modificados: ninguno.
Desvíos respecto al alcance / contradicciones: ninguno. Datos privados de aceptación fuera del repositorio.
secrets_check: ningún secreto, ficha, datos de producción ni identificador privado en el diff.
human_decision_needed: revisar este PR y autorizar expresamente su commit exacto antes de cualquier integración.
next_task_proposed: ninguno.
