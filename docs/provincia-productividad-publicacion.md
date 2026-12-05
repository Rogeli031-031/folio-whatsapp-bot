# Publicación privada de productividad de Provincia

Este despliegue amplía `consulta_provincia` en el mismo conector. No utiliza
la base operativa como respaldo y no incorpora archivos, contraseñas ni filas
de negocio al repositorio.

1. En la base existente de reportes, no en el Dashboard operativo, confirmar la
   conexión por red interna. Mantener cerrado el acceso de red externo.
2. Con la cuenta propietaria ejecutar, en este orden,
   `sql/provincia_productividad_cortes_privados.sql` y
   `sql/provincia_productividad_roles_privados.sql`. Ambos abortan si el
   nombre de base no corresponde. Provisionar dos identidades de inicio de
   sesión distintas y de alcance limitado; agruparlas por lector y publicador.
   No reutilizar la cuenta propietaria en la aplicación. Mantener el secreto
   del publicador fuera del servidor de consulta.
3. Desde el entorno privado de publicación, confrontar origen y totales contra
   el control independiente y ejecutar `scripts/publicar-productividad-e9-202611.js`
   una sola vez. Lee el JSON normalizado y el control desde archivos privados;
   no publica documentos, clientes, choferes ni filas de Excel. Registrar
   únicamente conteo, sumas agregadas y fecha de cierre. Validar que la fuente
   quedó publicada y las 27 filas pertenecen a Gas Uribe (E9), no a HidroGas.
4. Desplegar el backend con la bandera apagada. Configurar
   `PROVINCIA_PRODUCTIVIDAD_READ_DATABASE_URL` usando solo la cuenta lectora
   de la base de reportes. Después habilitar `PROVINCIA_PRODUCTIVIDAD_ENABLED=1`
   en el backend y, por último, en el conector existente. No modificar OAuth,
   disco, cuotas, contraseña de la cuenta propietaria o acceso a los reportes ya activos.
5. Consulta de mes natural completo por código oficial de planta. Un corte sin
   filas no está publicado. Un campo nulo no equivale a cero. El primer corte
   E9 incluye litros movidos; no acredita el desglose Casa/Comisionistas ni
   jornadas de taller que falten por conciliar.
6. Si falla la disponibilidad, apagar primero la bandera del conector y luego
   la del backend. Mantener los cortes privados y no tocar ARR, IGF ni Taller.
   No pedir que la persona usuaria vuelva a conectar ni iniciar sesión con su cuenta.
