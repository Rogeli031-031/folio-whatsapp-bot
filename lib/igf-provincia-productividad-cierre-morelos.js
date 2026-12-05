"use strict";
const {buildProductividadUnidad}=require("./igf-provincia-productividad-operativa");

function uniqueIndex(rows,allowed,daySet) {
  if (!Array.isArray(rows)) throw Error("Datos diarios no verificados");
  const index=new Map();
  for(const row of rows){
    if(!row||!allowed.has(row.unidad)||!daySet.has(row.fecha))throw Error("Unidad o fecha fuera de la revisión");
    const k=row.unidad+"|"+row.fecha;
    if(index.has(k))throw Error("Unidad y día repetidos en la fuente");
    index.set(k,row);
  }
  return index;
}

function buildVerifiedMorelosClose({arr,traspasos,disponibilidad,fechasTraspasosCertificadas}) {
  const desde="2026-11-01", corte="2026-11-30";
  if(arr?.planta!=="MORELOS"||arr.desde!==desde||arr.corte!==corte||arr.cobertura!=="ARR_PDV_CONCILIADO"
    ||traspasos?.fuente!=="MORELOS_TRASPASOS_CIERRE_2026_11"
    ||disponibilidad?.planta!=="MORELOS"||disponibilidad.periodo!=="2026-11"
    ||!Array.isArray(fechasTraspasosCertificadas))throw Error("Corte no verificado para Morelos");
  const dates=Array.from({length:30},(_,i)=>"2026-11-"+String(i+1).padStart(2,"0"));
  const daySet=new Set(dates);
  const sources=[traspasos.filas_por_revisar,traspasos.posibles_repeticiones,arr.kilos_sin_atribuir];
  if(sources.some(x=>!Array.isArray(x)))throw Error("La conciliación carece de registro de excepciones");
  const salesGap=new Set(arr.kilos_sin_atribuir.filter(x=>x.casa_kg_sin_atribuir!==0||x.comisionista_kg_sin_atribuir!==0).map(x=>x.fecha));
  const transferGap=new Set([...traspasos.filas_por_revisar,...traspasos.posibles_repeticiones].map(x=>x.fecha));
  const certified=new Set(fechasTraspasosCertificadas);
  if(certified.size!==fechasTraspasosCertificadas.length||[...certified].some(d=>!daySet.has(d)))
    throw Error("Las fechas certificadas de traspasos no corresponden al corte");
  const units=disponibilidad.unidades.map(x=>x.unidad), allowed=new Set(units);
  if(!allowed.size||allowed.size!==units.length)throw Error("El padrón no es inequívoco");
  const sales=uniqueIndex(arr.filas,allowed,daySet), transfer=uniqueIndex(traspasos.filas,allowed,daySet),
    workshop=uniqueIndex(disponibilidad.dias,allowed,daySet);
  return {
    planta:"MORELOS",desde,corte,
    fuente:"ARR por punto de venta y Sábana de traspasos con bitácora de disponibilidad",
    dias_venta_sin_atribucion:[...salesGap].sort(),
    dias_traspaso_por_conciliar:[...transferGap].sort(),
    filas:disponibilidad.unidades.map(meta=>{
      const u=meta.unidad;
      const dias=dates.map(fecha=>{
        const k=u+"|"+fecha, venta=sales.get(k), guia=transfer.get(k);
        return {fecha,
          casaL:salesGap.has(fecha)?null:(venta?venta.casaL:0),
          comisionistaL:salesGap.has(fecha)?null:(venta?venta.comisionistaL:0),
          internoL:!certified.has(fecha)||transferGap.has(fecha)?null:(guia?guia.internoL:0),
          taller:workshop.get(k)?.taller??"SIN_EVIDENCIA"};
      });
      return {asignacion:meta.asignacion,...buildProductividadUnidad({unidad:u,desde,corte,
        modo:"ARR_MAS_INTERNOS",calendario:disponibilidad.calendario,dias})};
    }),
  };
}
module.exports={buildVerifiedMorelosClose};
