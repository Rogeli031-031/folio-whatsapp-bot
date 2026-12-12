import { getApiUrl } from "@/lib/api";
export const SERIES = ["SOLICITADO","AUTORIZADO_DOCUMENTADO","GASTO_REPORTADO","PASIVO_REPORTADO","FACTURACION_COTEJADA"] as const;
export type Serie=typeof SERIES[number];
export type Outcome={estado:"COTEJADO"|"SIN_DATO"|"NO_COMPARABLE";centavos:string|null;};
export type Planta={id:string;label:string;empresas:string[]};
export type Estacion={codigo:string;etiqueta:string;};
export type Linea=Outcome & {empresa:string; periodo:string; serie:Serie; revision:number; vigencia:string;nivel:"RUBRO"|"PLANTA"|"CANAL"|"ESTACION"; rubro:string;detalle:string; fuente:string;referencia:string;revisionAnterior:number|null;cambioRevision:Outcome;};
export type GprData={
  planta:string;empresas:string[];mes:string;corte:string;revision:number|null;versiones:number[];historial:Array<{empresa:string;serie:Serie;revision:number;vigencia:string;fuente:string}>;
  estaciones:Estacion[];estacion:string|null;rentaPorLitro:string|null;
  rentaReportada:Outcome|null;ventaFacturada:Outcome|null;
  venta:null|{estado:Outcome["estado"];kilos:string|null;litros:string|null;fuente?:string;ultimaFecha:string|null;
    canales:Array<{canal:string|null;subcanal:string|null;kilos:string;litros:string}>};
  comparacionEstacion:null|{estado:Outcome["estado"];motivos:string[];empresaRenta:string|null;empresaFacturacion:string|null;
    empresaVendedoraArr:string|null;pagoComprobado:"SIN_DATO";corteDentroDelMes:boolean;ultimoDiaMes:string};
  coberturaEmpresa:Array<{periodo:string;empresa:string;presupuesto:Outcome["estado"];gastoReportado:Outcome["estado"]}>;
  rows:Linea[];totals:Array<Outcome&{periodo:string;serie:Serie}>;
  deltas:Array<Outcome&{serie:Serie}>;gastoPresupuesto:Outcome;
};
export type Filters={planta:string;empresa:string;mes:string;corte:string;revision:string;estacion:string;};
const api="/api/dashboard/gasto-presupuesto-real";
const pesos=new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"});
const units=new Intl.NumberFormat("es-MX",{maximumFractionDigits:2});
export const dinero=(centavos:string)=>pesos.format(Number(centavos)/100);
export const cantidad=(v:string)=>units.format(Number(v));
export class GprError extends Error {
  constructor(public readonly status:number){super("No se pudo consultar Gasto Presupuesto Real.");}
}
async function r(token:string,path:string,signal:AbortSignal) {
  const res=await fetch(getApiUrl(api+path),{headers:{Authorization:"Bearer "+token},signal,cache:"no-store",referrerPolicy:"no-referrer"});
  if(!res.ok)throw new GprError(res.status);
  return res;
}
function qs(filters:Filters) {
  return "?"+new URLSearchParams(Object.entries(filters).filter(([,v])=>v!==""));
}
export async function acceso(token:string,signal:AbortSignal){
  return (await r(token,"/acceso",signal)).json() as Promise<{disponible:boolean;plantas:Planta[]}>;
}
export async function consulta(token:string,filters:Filters,signal:AbortSignal){
  return (await r(token,qs(filters),signal)).json() as Promise<GprData>;
}
export async function descarga(token:string,filters:Filters,signal:AbortSignal){
  const res=await r(token,"/excel"+qs(filters),signal);
  return res.blob();
}
