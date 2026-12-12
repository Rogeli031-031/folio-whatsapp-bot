# Gasto Presupuesto Real | Validación aislada de acceso delegado

**Resultado:** implementado en rama dedicada y listo para revisión. No publicado.

El candidato anterior rechazaba una sesión emitida con el perfil AD cuando el directorio activo seguía indicando GA. Se reproduce el caso con identidad ficticia. Se conserva GA en directorio y se aceptan las dos formas de sesión únicamente para el identificador delegado ya exigido por la configuración. La lista efectiva sigue siendo la lista explícita del servidor; no se usa el nombre, una planta del token o un permiso de SEH. La identidad activa se vuelve a consultar en acceso, consulta y Excel. Otros AD/GA siguen sin acceso; Gerencia General conserva exclusivamente su planta y Acapulco exige la identidad GG designada.

## Evidencia fuera de producción
- La nueva prueba dio negativo antes de aplicar el ajuste y pasó después.
- Node: 25 pruebas pasaron, 0 fallaron. Una prueba independiente de migración del Histórico en PostgreSQL nativo no se ejecutó porque no se instaló ese binario. Sí se ejecutó la integración del módulo GPR en PostgreSQL embebido y Express.
- El botón usa el endpoint de acceso que se probó; no se modificó el frontend ni se probó una sesión auténtica o la página visual en producción.
- Casos comprobados: delegada con sesión AD y GA de directorio; la delegación solo alcanza las plantas configuradas, incluidas las seis únicamente si se enumeran; denegación a otros AD/GA, sesión inválida y SEH, identidad inactiva, planta ajena y planta forzada por token. La estación protegida se probó con alias y montos ficticios, con acceso para titular, delegada y GG designado en consulta y descarga. El Excel generado se abrió y se verificó su contenido. Se mantuvo la distinción entre cero, sin dato y denegación.
- Regresión: controles históricos por serie y firma/alcance de rutas existentes. No se consultaron registros operativos, nómina ni sesiones reales para la prueba.

## Registro de tarea
- task_id: DASHBOARD-GPR-PROVINCIA-ACCESO-DELEGADO-2026
- outcome: DONE
- base del candidato revisada: eb4ad91cc05c755a3fe9f7099a30107550999d34.
- archivos tocados: CURRENT_TASK en su estado implementador, módulo GPR, pruebas GPR y este reporte, según el alcance firmado.
- no tocados: main, rama del #220, contratos, código de firma, roles y datos productivos, migraciones, IGF, ARR, Compras, SEH, Histórico, Director IA y conectores.
- contratos consultados: DIRECTOR_IA_CONSTITUTION, DIRECTOR_IA_ARCHITECTURE_INDEX, FINANCIAL-ACTUAL-EVIDENCE-CONTRACT. Modificados: ninguno.
- contradicciones o ambigüedades: la equivalencia de sesión es local y condicionada a la cuenta y rol de directorio verificados. No cambia permisos efectivos ni implica certeza contable sobre los datos consultados. No se acepta un AD de directorio como equivalente.
- desvíos respecto a CURRENT_TASK: ninguno; se probó la API que consume la pantalla y su Excel, sin activar clientes ni un despliegue visual.
- next_task_proposed: revisar el candidato corregido y preparar por separado la validación del cruce histórico de gastos y ventas por estación y la cobertura antes de autorizar cualquier publicación.
- secrets_check: ninguno; solo valores ficticios ya usados en las pruebas aisladas.
- human_decision_needed: revisar el candidato; este reporte no autoriza otra tarea, merge, migración/carga ni publicación.
