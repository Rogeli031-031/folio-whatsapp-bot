# Entrega de adjuntos privados desde Reportes Provincia

Estado: diseño de entrega; no habilitar la ruta experimental de PDF en producción
como sustituto de una descarga. El conector personalizado no ofrece transferencia
nativa de archivos en Claude, según
[la ayuda de Anthropic](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).
Que MCP pueda devolver un recurso incrustado no confirma que Claude lo muestre como
documento para abrir, descargar o analizar.

## Entrega recomendada

- Devolver un enlace a un visor autenticado desde el conector existente, no
  instalar otro plugin. El enlace identifica el registro, pero nunca autoriza
  por sí solo. No usar URL pública ni presignar el objeto privado.
- El visor reutiliza la misma identidad Google vista por el conector: emisor,
  audiencia, correo verificado y sujeto fijado en el servidor deben coincidir.
  Si el navegador aún no tiene sesión, iniciar una sesión breve de visor mediante
  OIDC con estado de un solo uso, nonce y PKCE, sin reusar el token de Claude.
  La sesión debe usar cookie Secure, HttpOnly, SameSite y revocación por servidor.
  Una redirección de entrada no puede apuntar a destinos de terceros.
- Volver a consultar el alcance, la planta, el folio, la referencia exacta del
  archivo y la exclusión de reservados en cada lectura (incluidas descargas
  parciales), no solo al crear el enlace. Los permisos nacen de la cuenta, nunca
  de parámetros del modelo, del identificador del enlace ni del navegador.
- La vista de documentos debe enumerar solo los registros autorizados y etiquetar
  como no disponibles los que no tengan origen verificable o formato permitido.
  Mantener los depósitos existentes privados. No devolver rutas internas, llaves
  de almacenamiento, credenciales, diagnósticos detallados ni contenido al log.
- Servir tipos aprobados con longitud y firma congruentes, techo por formato y
  streaming acotado; no convertir, descomprimir ni renderizar contenido ejecutable
  del usuario en el origen del visor. Usar attachment para formatos no seguros,
  Cache-Control private/no-store, Referrer-Policy no-referrer, nosniff y una CSP
  restrictiva. Evitar listados de S3, tiempos sin límite y consultas arbitrarias.
- Analizar texto en Claude es una función distinta de abrir o descargar:
  si se añade, devolver texto extraído bajo demanda con límite por páginas,
  mantener datos incrustados como contenido no confiable y no presentar texto
  parcial como documento completo. No convertirlo en acceso general a archivos.

Antes de habilitar el enlace, cerrar la cobertura de formatos y tamaños,
incorporar el callback web al mismo proyecto de identidad y verificar el control
de acceso sin usar la cuenta de Diana ni adjuntos reales para diagnósticos.
Activar mediante bandera independiente; no cambiar sesiones OAuth ni los reportes
que están en producción. La ruta de PDF incrustado permanece apagada.
