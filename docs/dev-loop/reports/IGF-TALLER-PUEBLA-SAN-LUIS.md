# IGF-TALLER-PUEBLA-SAN-LUIS

## Resultado para revisión humana

- Puebla E7: REG. vacío queda nulo y se advierte en la vista previa. Siguen obligatorios el encabezado, la unidad y la sección válidos. No se inventa numeración y se conservan trabajos distintos de una misma unidad.
- San Luis Potosí E13: carga en IGF Diario acumulado para dos cuentas activas previamente designadas; si faltan tablas o cuentas, no se muestra el botón. Tablas separadas de operador, revisiones y detalle. La migración no concede acceso ni carga registros.
- Se importa solo REPORTE TALLER y se conserva la evidencia de la hoja. No se importan el padrón ni calendarios ni se dan por verificadas salidas, días en taller o pagos. Se muestran aparte costos pendientes, total impreso y suma de renglones. En el original privado el subtotal de taller mayor omite el primer renglón de esa sección; no se reescribe el Excel.
- No se cambian otras plantas, historiales, ventas, folios, exportaciones ni permisos existentes.

## Pruebas fuera de producción

Node.js y TypeScript sin errores. Suite de lectores y cargas: 29 pasaron y 3 muestras opcionales omitidas. Archivos originales leídos en privado: Puebla 9 renglones / 8 unidades y dos incidencias de una sola unidad; San Luis 11 / 11 (4 pipas, 7 cilindreras). En PostgreSQL aislado con los dos originales, la vista previa no escribió; confirmar creó una revisión con sus renglones, repetir igual no duplicó; las cuentas inactivas u otras se rechazaron. Se probó el Dashboard local a 1366 y 390 px con API simulada: botón solo para planta y cuenta permitidas, vista previa y confirmación. Archivos originales no se subieron al repositorio.

## STOP

La fusión requiere revisión humana y la activación de esquema y cuentas es independiente. No se fusionó, desplegó, aplicó SQL ni guardaron datos en producción. No se debe volver a cargar Puebla del 30 meramente por el cambio de formato si ese corte ya quedó guardado.
