# DASHBOARD-ROTACION-FIRMA-SIN-CORTE-2026

- **outcome:** DONE, pendiente de revisión humana. Pruebas aisladas; no integrado ni publicado.
- **G1:** dd71b92789a166c3ccfe91e9babfe9803503df2a. Inicio: f79e28723c31341b16a11c919b3301f8ebfefef9, solo el estado.
- **Base revisada:** f87be82ca6b1e1e971c8b4f09faa87b6bc47be89.

## Resultado

La verificación de dos claves está desactivada por defecto. Con la nueva clave válida en espera, el backend aprende a validarla sin dejar de firmar con la anterior. El corte explícito cambia solo la emisión nueva; los enlaces anteriores conservan su vencimiento original. Se rechazan emisiones con la clave anterior a partir del corte, y su verificación se retira como máximo al final de la vigencia de cada uso (sesión Dashboard: 20 h; descarga de IGF «Cómo cambió»: 15 min). No se habilita acceso al histórico.

No se acepta una clave de reemplazo corta, repetida o de respaldo. Durante la transición las claves de verificación provienen exclusivamente de configuración y se exige el algoritmo usado por las dos emisiones existentes, HS256. La descarga de IGF no sustituye una sesión del Dashboard ni viceversa. Se conserva el alcance SEH, la representación de enlaces en WhatsApp y el alcance de roles. No hay endpoint de diagnóstico: el estado local solo expone fase, origen lógico de emisión y horas, nunca claves o tokens.

### Archivos tocados / no tocados

- `lib/dashboard-auth.js`: usa el firmante común en las dos funciones de emisión y verificación.
- `lib/dashboard-signing-rotation.js`: fases, corte, límites de expiración y diagnóstico local sin secretos.
- `test/dashboard-signing-rotation.test.js`: reloj controlado y claves generadas únicamente para ensayo; además prueba HTTP del autenticador existente.
- `docs/dev-loop/CURRENT_TASK.md`: solo estado; y este informe.
- **Sin cambios:** `server.js`, frontend, contratos, dependencias, matriz de permisos, roles, lógica IGF/ARR, almacenamiento, data, Reportes Provincia, configuración productiva, Render, #216 y #218.

## Pruebas

- **10/10 nuevas pruebas pasan:** emisión/expiración por tipo, dos instancias preparadas, corte exacto, retiro, continuidad al promover la clave nueva a principal y eliminar la transición, emisor antiguo desactualizado, firma alterada, precarga mal configurada, fallo cerrado y ausencia de valores en diagnóstico.
- El ensayo HTTP local usa el middleware real y rutas/identidades ficticias. Verifica enlaces de Dashboard y Compras, perfil de planta, alcance SEH, enlaces con el formato de WhatsApp y separación de «Cómo cambió». No es una prueba en Render ni una ejecución productiva.
- Regresión seleccionada: 72/73 pasan. La expectativa de suma Casa + Comisionista de Tehuacán falla igualmente en la base sin este código (62/63); no se corrige fuera del alcance. Se usaron dependencias en un directorio aislado; no se alteró el lock del repo.
- Comprobación sintáctica y revisión de las cinco rutas autorizadas; no hay datos o credenciales productivos.

## Plan de publicación (propuesta para revisión humana; no ejecutado)

1. **Desplegar solo el código con la función apagada**, si se aprueba ese despliegue. Verificar que los enlaces existentes funcionen. Identificar todas las instancias que emiten o verifican estos enlaces; no incluir otros servicios sin verificar que pertenezcan a este flujo.
2. **Precargar, sin fijar aún la hora de corte.** La nueva clave aleatoria se guarda directamente mediante la gestión autorizada de secretos, nunca en Git o chat. Configurar únicamente el espacio de clave siguiente (`DASHBOARD_JWT_NEXT_SECRET`), conservando la principal actual. Comprobar en todas las instancias el estado `standby`, que siguen emitiendo con la anterior y que ya verifican la nueva mediante una prueba controlada de uso autorizado. No iniciar el corte si queda una instancia antigua, falla un flujo o no se puede confirmar el estado.
3. **Aprobar la hora por separado.** Fijar `DASHBOARD_JWT_ROTATE_AT_UTC` en UTC con segundos y confirmar que todas las instancias recibieron la configuración antes de ese momento. Solo a partir de esa hora emite con la nueva. Validar un enlace anterior vigente y uno nuevo, incluidas las rutas SEH y de descarga. No aumentar vigencias ni cambiar la fecha si no se ha reproducido la prueba con la configuración aprobada.
4. **Retirar la anterior.** Tras el vencimiento máximo de los enlaces antiguos (hasta 20 h desde el corte), promover la misma clave nueva a `DASHBOARD_JWT_SECRET` y retirar ambas variables temporales en un único cambio de configuración. Probar que la clave nueva se mantiene, no se aceptan enlaces antiguos y el servicio sigue sano.
5. **Revisar el histórico por separado.** Mantener #218 en borrador durante toda la coexistencia. Una vez retirada la firma anterior, volver a verificar base, sesión del titular y condición de habilitación; no integrar ni habilitar por esta tarea.

**Condiciones de detención y reversión:** configuración parcial de un corte bloquea en vez de volver a emitir silenciosamente con la clave antigua. Antes del corte se puede cancelar y volver a la configuración de una sola clave revisada. Después de emitir con la nueva, no regresar a un binario que solo verifica la anterior: usar una versión compatible ya verificada y mantener los límites de expiración. Si hay evidencia de compromiso de la clave previa, no conservar el periodo de gracia. No desactivar protecciones ni lanzar despliegues sin aprobación humana independiente.

## Gobernanza

- **contratos consultados:** DIRECTOR_IA_CONSTITUTION, DIRECTOR_IA_ARCHITECTURE_INDEX, LOOP_PROTOCOL y REGISTRO de la tarea.
- **contratos modificados:** ninguno.
- **contradicciones o ambigüedades:** ninguna para el ensayo acotado; esta rama no autoriza cambios en el pipeline ni en la evidencia del Director IA.
- **desvíos respecto a CURRENT_TASK:** ninguno. La falla previa de la regresión queda declarada.
- **secrets_check:** solo claves generadas en pruebas, sin valores reales, sin tokens guardados ni identificadores de sesiones reales.
- **human_decision_needed:** revisar este PR de autenticación; cualquier fusión, despliegue o cambio de claves en Render requiere aprobación separada. Un merge a main puede producir auto-deploy; no confundir la aprobación del ensayo con autorización operativa.
- **next_task_proposed:** ninguno. Detenerse a la entrega del PR.
