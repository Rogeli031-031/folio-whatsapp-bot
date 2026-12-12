# DASHBOARD-HISTORICO-CIERRES-CONSULTA-2026

- **outcome:** DONE. Pendiente de revisión humana, no integrado ni publicado.
- **G1:** alcance firmado en `eafa4b9f05ac3ddb67b4105d12bedbf9edde907b`; la transición `579f6d3c3efd9bc9a29ce177c9216f094d592995` cambió solamente el estado.
- **Base revisada:** `f87be82ca6b1e1e971c8b4f09faa87b6bc47be89`.

## Entrega y alcance

- Consulta privada de solo lectura para los ocho pares empresa–mes de la primera carga cotejada de E7, E8 y E12. La API fija el lote, la serie, el rubro, el nivel, la revisión y el estado. No devuelve orígenes, referencias a documentos, detalles ni datos de otros lotes.
- Reutiliza la sesión verificada del Dashboard; requiere clave de firma explícita (no el respaldo compartido), el identificador exacto del titular configurado, y que siga activo y con función de Director ZP. Otro Director ZP, perfiles de planta y SEH no acceden. El menú solo muestra el enlace si el servidor lo autoriza; entrar por URL no da datos. Las respuestas no se almacenan en caché.
- Fecha de consulta en Ciudad de México. Se respeta tanto la vigencia de negocio como la existencia del registro al corte; la carga no sustituye la vigencia. Los valores nulos se ven como «Sin dato al corte» y no como cero. Cobertura del lote completo: 3/7, 2/7 y 3/7 entidades, no plantas físicas.
- Clasificación visible: controles de gasto reportado cotejado, **no** ACTUAL_FINANCIAL, FINAL, resultado financiero ni total de Provincia. No hay suma regional, presupuesto ni exportación.

### Archivos tocados

- `docs/dev-loop/CURRENT_TASK.md`, únicamente estado; este reporte.
- `server.js`, montaje del lector autenticado; `lib/gpr-historico-lectura.js`, lectura y autorización; `test/gpr-historico-lectura.test.js`, pruebas sintéticas.
- `frontend-dashboard/app/historico-cierres/page.tsx`, `frontend-dashboard/components/HistoricoCierresClient.tsx`, `frontend-dashboard/lib/gpr-historico-lectura.ts`.
- `frontend-dashboard/components/IgfForecastClient.tsx`, dos líneas: importación y enlace junto a Compras. Sin cambios de cálculo, consultas ni permisos de IGF o Compras.

### Archivos y sistemas no tocados

Contratos, SQL/migraciones, datos de cierre, usuarios, roles, credenciales, configuración, despliegues, IGF/ARR, Compras, SEH, Claude, Director IA y el PR #216. No se abordó ninguna tarea siguiente ni se activó integración automática.

## Pruebas fuera de producción

- **8/8 pruebas nuevas** con HTTP local y sesiones sintéticas: titular y revocación, acceso directo, tercero, alcance SEH, clave de respaldo, fechas, nulos/ceros y fallo técnico.
- SQL ejecutado en PostgreSQL embebido con el esquema del repositorio y filas ficticias: entran ocho filas; se excluyen una novena empresa–mes, revisión posterior, entidad ajena, presupuesto, renta de estación y nómina. Dos cortes distinguen vigencia y registro.
- Compilación y tipos de Next correctos. Navegador con build local y backend sintético: enlace solo titular junto a Compras, cifras y cobertura, cambio y reinicio del corte, retorno a IGF, denegación directa al tercero y al visitante. Sin pruebas contra producción.
- Regresión seleccionada, 64 comprobaciones: 61 pasan, una omitida, dos fallas que también se reproducen sin el cambio. Son la expectativa del botón Descargar Excel en la suite de Compras y la expectativa de contenido del forecast para GG. No se corrigen en esta tarea.
- El `npm ci` de backend del repositorio no es reproducible con el lock vigente (falta `sharp` en el lock); se usaron Express y JWT de las versiones fijadas, más el motor PostgreSQL embebido, en un entorno auxiliar para las pruebas. No se cambió el lock ni se ejecutó el servidor de producción. La compilación del frontend sí pasó.

## Gobernanza y revisión

- **contratos consultados:** Constitución, índice de arquitectura y FINANCIAL-ACTUAL-EVIDENCE-CONTRACT; además LOOP v0.3 y el esquema histórico existente.
- **contratos modificados:** ninguno.
- **contradicciones o ambigüedades:** ninguna para esta consulta de controles reportados. No se reivindica la clasificación de evidencia financiera oficial contemplada en los apartados 2, 13 y 15 del contrato.
- **desvíos de CURRENT_TASK:** ninguno. Los límites de prueba preexistentes quedan declarados arriba.
- **secrets_check:** código y pruebas sin datos reales, orígenes privados ni credenciales productivas; los tokens de ensayo se generan localmente.
- **human_decision_needed:** revisar este PR y decidir por separado si procede una publicación. Antes de habilitar, comprobar con el responsable productivo que el identificador configurado mediante `GPR_HISTORICO_TITULAR_ACTOR_ID` corresponde al titular activo, la firma de sesiones es explícita y el rol actual de la conexión ya tiene lectura de las columnas consultadas. No se concedieron permisos. Sin estas condiciones, negar acceso o reportar indisponibilidad sin cifras. No introducir el identificador real en Git.
- **plan de reversión (no ejecutado):** mantener el módulo deshabilitado (sin identidad habilitada). Si una versión se publicara, retirar la habilitación con el operador autorizado o revertir el cambio de Dashboard por revisión humana; no revertir la tabla ni borrar los ocho cierres. Ante falla de compilación o validación, no habilitar.
- **next_task_proposed:** ninguno. Detenerse tras entregar el borrador.
