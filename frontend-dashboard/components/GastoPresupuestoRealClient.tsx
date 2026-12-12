"use client";
import Link from "next/link";
import { useEffect,useRef,useState } from "react";
import { getTokenFromStorage } from "@/lib/auth";
import { acceso,cantidad,consulta,descarga,dinero,GprError,SERIES,type Filters,type GprData,type Outcome,type Planta,type Serie } from "@/lib/gpr-provincia-consulta";

const PAGE="/gasto-presupuesto-real";
const labels:Record<Serie,string>={
  SOLICITADO:"Presupuesto solicitado",AUTORIZADO_DOCUMENTADO:"Autorizado documentado",GASTO_REPORTADO:"Gasto reportado",
  PASIVO_REPORTADO:"Pasivos por separado",FACTURACION_COTEJADA:"Facturación cotejada",
};
const companyNames:Record<string,string>={E9:"Gas Uribe E9",E10:"Hidrogás E10"};
const empresaNombre=(code:string|null|undefined)=>code?(companyNames[code]??code):"No identificada";
const statusText=(estado:Outcome["estado"])=>estado==="COTEJADO"?"Dato cotejado":estado==="NO_COMPARABLE"?"No comparable":"Sin dato al corte";
const field="rounded border border-slate-600 bg-slate-950 px-2 py-2 text-white";
const pane="rounded-xl border border-slate-700 bg-slate-900 p-4 sm:p-6";
const baseFilter:Filters={planta:"",empresa:"",mes:"",corte:"",revision:"",estacion:""};
type Tab="RUBRO"|"CANAL"|"ESTACION"|"PASIVOS"|"HISTORIAL";
const tabName:Record<Tab,string>={RUBRO:"Por rubro",CANAL:"Por canal",ESTACION:"Por estación",PASIVOS:"Pasivos",HISTORIAL:"Historial"};
function display(o:Outcome|undefined){
  if(o?.estado==="NO_COMPARABLE")return "No comparable";
  return o?.estado==="COTEJADO"&&o.centavos!==null?dinero(o.centavos):"Sin dato al corte";
}
const rubroText=(val:string)=>val.toLowerCase().replaceAll("_"," ").replace(/^./,m=>m.toUpperCase());

export function GastoPresupuestoRealLink({token}:{token:string|null}) {
  const [allowed,setAllowed]=useState<string|null>(null);
  useEffect(()=>{
    if(!token)return;
    const ctrl=new AbortController();
    void acceso(token,ctrl.signal).then(r=>{if(!ctrl.signal.aborted)setAllowed(r.disponible?token:null);},()=>{if(!ctrl.signal.aborted)setAllowed(null);});
    return ()=>ctrl.abort();
  },[token]);
  if(!token||allowed!==token)return null;
  return <Link href={PAGE} prefetch={false} className="inline-flex rounded border border-sky-500/80 bg-sky-950 px-4 py-2 text-sm font-semibold text-sky-100 hover:bg-sky-900">Gasto Presupuesto Real</Link>;
}
function Trend({data,serie}:{data:GprData;serie:Serie}) {
  const rows=data.totals.filter(r=>r.serie===serie);
  const values=rows.map(r=>r.estado==="COTEJADO"&&r.centavos!==null?Number(r.centavos):null);
  const known=values.filter((x):x is number=>x!==null);
  const max=Math.max(0,...known),min=Math.min(0,...known),span=max-min||1;
  const points=values.map((v,i)=>v===null?null:[62+i*108,150-118*(v-min)/span] as const);
  return <section className={pane} aria-label="Evolución del presupuesto o gasto mensual">
    <h2 className="text-lg font-semibold">Evolución mensual · {labels[serie]} (MXN)</h2>
    {!known.length?<p className="mt-4 text-slate-300">No hay totales comparables para los meses seleccionados.</p>:
    <svg className="mt-2 h-44 w-full" viewBox="0 0 446 181" role="img" aria-label="Gráfica mensual; los meses sin datos quedan en blanco">
      <path d="M 35 150 H 417" className="stroke-slate-600" />
      {points.map((p,i)=>p&&i>0&&points[i-1]&&<line key={"l"+i} x1={points[i-1]![0]} y1={points[i-1]![1]} x2={p[0]} y2={p[1]} className="stroke-sky-400" strokeWidth="3"/>)}
      {points.map((p,i)=>p&&<circle key={"p"+i} cx={p[0]} cy={p[1]} r="5" className="fill-sky-300"/>)}
      {rows.map((r,i)=><text key={r.periodo} x={62+i*108} y="170" textAnchor="middle" className="fill-slate-200" fontSize="13">{r.periodo}</text>)}
    </svg>}
    <ul className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
      {rows.map(r=><li key={r.periodo} className="rounded bg-slate-800 p-2"><span className="block text-xs text-slate-300">{r.periodo}</span>{display(r)}</li>)}
    </ul>
  </section>;
}

export function GastoPresupuestoRealClient(){
  const [filters,setFilters]=useState<Filters>(baseFilter),[scope,setScope]=useState<Planta[]>([]);
  const [data,setData]=useState<GprData|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  const [chart,setChart]=useState<Serie>("SOLICITADO"),[tab,setTab]=useState<Tab>("RUBRO"),[epoch,setEpoch]=useState(0);
  const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState("");
  const activeDownload=useRef<AbortController|null>(null);
  useEffect(()=>{
    const ctrl=new AbortController(),token=getTokenFromStorage();
    if(!token){setError("Abre tu enlace autorizado del Dashboard.");setLoading(false);return;}
    void acceso(token,ctrl.signal).then(
      d=>{if(!ctrl.signal.aborted){setScope(d.plantas);setFilters(f=>({...f,planta:d.plantas.some(p=>p.id===f.planta)?f.planta:d.plantas[0]?.id||""}));}},
      ()=>{if(!ctrl.signal.aborted){setScope([]);setData(null);setError("Esta vista no está habilitada para tu cuenta.");setLoading(false);}},
    );
    return ()=>ctrl.abort();
  },[epoch]);
  useEffect(()=>{
    const saved=(ev:PageTransitionEvent)=>{if(ev.persisted){setData(null);setEpoch(e=>e+1);}};
    window.addEventListener("pageshow",saved);return ()=>window.removeEventListener("pageshow",saved);
  },[]);
  useEffect(()=>{
    if(!filters.planta)return;
    const ctrl=new AbortController(),token=getTokenFromStorage();
    if(!token){setData(null);setLoading(false);setError("Abre tu enlace autorizado del Dashboard.");return;}
    setData(null);setLoading(true);setError("");setExportError("");
    void consulta(token,filters,ctrl.signal).then(
      d=>{if(!ctrl.signal.aborted){setData(d);setLoading(false);}},
      e=>{if(!ctrl.signal.aborted){setLoading(false);setError(e instanceof GprError&&e.status===403?"No tienes permiso para esa planta.":e instanceof GprError&&e.status===400?"Revisa el mes, corte o revisión.":"No se pudo cargar la consulta.");}},
    );
    return ()=>{ctrl.abort();activeDownload.current?.abort();};
  },[filters,epoch]);
  function set(key:keyof Filters,val:string){
    setData(null);setFilters(v=>({...v,...(key==="planta"?{empresa:"",estacion:"",revision:""}:{}),...(key==="mes"||key==="corte"||key==="empresa"?{revision:""}:{}),[key]:val}));
    if(key==="estacion")setTab(val?"ESTACION":"RUBRO");
  }
  async function exporta(){
    const token=getTokenFromStorage();
    if(!token||!data||exporting)return;
    const ctrl=new AbortController();activeDownload.current=ctrl;setExporting(true);setExportError("");
    try{
      const file=await descarga(token,filters,ctrl.signal);
      if(ctrl.signal.aborted)return;
      const id=URL.createObjectURL(file),a=document.createElement("a");
      a.href=id;a.download="Gasto_Presupuesto_Real_"+data.planta+"_"+data.mes+".xlsx";a.click();setTimeout(()=>URL.revokeObjectURL(id),2500);
    }catch{if(!ctrl.signal.aborted)setExportError("No se pudo descargar el Excel de este corte.");}
    finally{setExporting(false);activeDownload.current=null;}
  }
  const companies=scope.find(p=>p.id===filters.planta)?.empresas??[];
  const rows=data?.rows.filter(r=>tab==="PASIVOS"?r.serie==="PASIVO_REPORTADO":r.serie!=="PASIVO_REPORTADO"&&(tab==="RUBRO"?r.nivel==="RUBRO"||r.nivel==="PLANTA":r.nivel===tab))??[];
  const stations=data?.estaciones??[];
  const totals=data?.totals.filter(r=>r.periodo===data.mes)??[];
  return <main className="mx-auto min-h-screen max-w-7xl space-y-4 px-4 py-5 text-slate-100 sm:px-7">
    <Link href="/igf-forecast" prefetch={false} className="text-sm text-sky-300">← Volver a IGF Forecast</Link>
    <header className={pane}>
      <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-sky-300">Consulta privada · Solo lectura</p>
      <h1 className="text-3xl font-bold">Gasto Presupuesto Real</h1>
      <p className="mt-2 text-sm text-slate-300">Distingue presupuesto, gasto reportado, pasivos y venta. El gasto reportado no acredita pago ni resultado financiero oficial.</p>
    </header>
    {!!scope.length&&<section className={pane} aria-label="Filtros de la consulta">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className="grid text-sm">Planta<select className={field} value={filters.planta} onChange={e=>set("planta",e.target.value)}>{scope.map(p=><option value={p.id} key={p.id}>{p.label}</option>)}</select></label>
        <label className="grid text-sm">Empresa<select className={field} value={filters.empresa} onChange={e=>set("empresa",e.target.value)}><option value="">{companies.length>1?"Vista de ambas":"De la planta"}</option>{companies.map(e=><option value={e} key={e}>{companyNames[e]??e}</option>)}</select></label>
        <label className="grid text-sm">Mes<input className={field} type="month" value={filters.mes||data?.mes||""} onChange={e=>set("mes",e.target.value)}/></label>
        <label className="grid text-sm">Corte CDMX<input className={field} type="date" value={filters.corte||data?.corte||""} onChange={e=>set("corte",e.target.value)}/></label>
        <label className="grid text-sm">Revisión<select className={field} value={filters.revision} onChange={e=>set("revision",e.target.value)}><option value="">Vigente al corte</option>{data?.versiones.map(v=><option key={v} value={v}>v{v}</option>)}</select></label>
        <label className="grid text-sm">Estación<select className={field} value={filters.estacion} onChange={e=>set("estacion",e.target.value)}><option value="">Sin filtro</option>{stations.map(s=><option value={s.codigo} key={s.codigo}>{s.etiqueta}</option>)}</select></label>
      </div>
      <button type="button" disabled={!data||exporting} onClick={()=>void exporta()} className="mt-3 rounded bg-sky-800 px-3 py-2 text-sm font-semibold disabled:opacity-50">{exporting?"Descargando…":"Descargar Excel"}</button>
      {exportError&&<p role="alert" className="mt-2 text-sm text-amber-200">{exportError}</p>}
    </section>}
    {loading&&<p role="status">Consultando datos al corte…</p>}
    {error&&<p role="alert" className="text-amber-200">{error}</p>}
    {data&&<>
      {data.estacion?<section className={pane}>
        <h2 className="text-lg font-semibold">Venta ARR · {stations.find(s=>s.codigo===data.estacion)?.etiqueta}</h2>
        <p>{data.venta?.kilos!==null&&data.venta?.kilos!=null?cantidad(data.venta.kilos)+" kg":"Sin volumen cotejado"}{data.venta?.litros?" · "+cantidad(data.venta.litros)+" L estimados":""}</p>
        <p className="text-sm text-slate-300">Mes {data.mes} · Corte {data.corte}{data.venta?.ultimaFecha?" · Última venta visible "+data.venta.ultimaFecha:""}</p>
        <p>Renta reportada: <strong>{display(data.rentaReportada??undefined)}</strong>{data.comparacionEstacion?.empresaRenta?" · "+empresaNombre(data.comparacionEstacion.empresaRenta):""}. Pago no comprobado en esta fuente.</p>
        <p>Facturación cotejada: <strong>{display(data.ventaFacturada??undefined)}</strong>{data.comparacionEstacion?.empresaFacturacion?" · "+empresaNombre(data.comparacionEstacion.empresaFacturacion):""}.</p>
        <p>Empresa vendedora en el volumen ARR: {empresaNombre(data.comparacionEstacion?.empresaVendedoraArr)}. El filtro de empresa aplica al gasto y a la facturación, no atribuye ventas.</p>
        <p>Renta reportada por litro: {data.rentaPorLitro===null?"No calculable con la evidencia disponible":"$"+data.rentaPorLitro+" MXN/L"}</p>
        {!!data.comparacionEstacion?.motivos.length&&<ul className="list-disc space-y-1 pl-5 text-sm text-amber-200">{data.comparacionEstacion.motivos.map(m=><li key={m}>{m}</li>)}</ul>}
        {!!data.venta?.canales?.length&&<ul aria-label="Volumen por canal" className="my-2 space-y-1 text-sm">{data.venta.canales.map(c=><li key={JSON.stringify([c.canal,c.subcanal])}>{c.canal??"Sin canal"} · {c.subcanal??"Sin subcanal"}: <strong>{cantidad(c.kilos)} kg</strong> · {cantidad(c.litros)} L estimados</li>)}</ul>}
        <p className="text-sm text-slate-300">{data.venta?.fuente??"La serie de venta puede faltar o tener un alias ambiguo. No se usa como facturación."}</p>
      </section>:<>
        <div className="grid gap-3 sm:grid-cols-3">
          {(["SOLICITADO","GASTO_REPORTADO"] as const).map(s=><section className={pane} key={s}><div className="text-sm text-slate-300">{labels[s]}</div><div className="mt-1 text-2xl font-bold">{display(totals.find(t=>t.serie===s))}</div></section>)}
          <section className={pane}><div className="text-sm text-slate-300">Gasto menos solicitado</div><div className="mt-1 text-2xl font-bold">{display(data.gastoPresupuesto)}</div></section>
        </div>
        <label className="flex items-center gap-2 text-sm">Serie de gráfica<select className={field} value={chart} onChange={e=>setChart(e.target.value as Serie)}>{SERIES.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label>
        <Trend data={data} serie={chart}/>
        {!!data.coberturaEmpresa?.length&&<section className={pane} aria-label="Cobertura por empresa">
          <h2 className="font-semibold">Cobertura por empresa y periodo</h2>
          <div className="mt-2 overflow-x-auto"><table className="min-w-[26rem] text-left text-sm">
            <thead><tr>{["Mes","Empresa","Presupuesto solicitado","Gasto reportado"].map(k=><th className="px-2 py-1" key={k} scope="col">{k}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-700">{data.coberturaEmpresa.map(r=><tr key={r.periodo+"|"+r.empresa}>
              <td className="px-2 py-1">{r.periodo}</td><th scope="row" className="px-2 py-1">{empresaNombre(r.empresa)}</th>
              <td className="px-2 py-1">{statusText(r.presupuesto)}</td><td className="px-2 py-1">{statusText(r.gastoReportado)}</td>
            </tr>)}</tbody>
          </table></div>
        </section>}
        <section className={pane}><h2 className="font-semibold">Qué cambió contra el mes anterior</h2><ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">{data.deltas.map(v=><li key={v.serie}>{labels[v.serie]}: <b>{display(v)}</b></li>)}</ul></section>
      </>}
      <section className={pane} aria-label="Detalle consultado">
        <div className="flex flex-wrap gap-2" aria-label="Vistas del detalle">{(Object.keys(tabName) as Tab[]).map(t=><button type="button" aria-pressed={tab===t} key={t} onClick={()=>setTab(t)} className={"rounded px-3 py-2 text-sm font-semibold "+(tab===t?"bg-sky-800":"bg-slate-800")}>{tabName[t]}</button>)}</div>
        {tab==="HISTORIAL"?<ul className="mt-3 space-y-1 text-sm">{data.historial.map(r=><li key={r.empresa+"|"+r.serie+"|"+r.revision}>{companyNames[r.empresa]??r.empresa} · {labels[r.serie]} · v{r.revision} · vigente desde {r.vigencia} · {r.fuente}</li>)}{!data.historial.length&&<li>Sin revisiones cotejadas para los filtros.</li>}</ul>:
        rows.length?<div className="mt-3 overflow-x-auto"><table className="w-full min-w-[38rem] text-left text-sm">
          <thead className="bg-slate-800"><tr>{["Empresa","Partida","Serie","Importe MXN","Cambio de revisión","Versión y fuente"].map(t=><th scope="col" className="px-3 py-2" key={t}>{t}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-700">{rows.map(r=><tr key={[r.empresa,r.serie,r.nivel,r.rubro,r.detalle].join("|")}><td className="p-3">{companyNames[r.empresa]??r.empresa}</td><th scope="row" className="p-3">{rubroText(r.rubro)}{r.detalle&&r.nivel!=="ESTACION"?" · "+rubroText(r.detalle):""}</th><td className="p-3">{labels[r.serie]}</td><td className="p-3 tabular-nums">{display(r)}</td><td className="p-3 text-xs">{r.revisionAnterior===null?"Sin revisión previa":display(r.cambioRevision)+" vs. v"+r.revisionAnterior}</td><td className="p-3 text-xs text-slate-300">v{r.revision} · {r.vigencia} · {r.fuente}, {r.referencia}</td></tr>)}</tbody>
        </table></div>:<p className="mt-3 text-slate-300">{tab==="ESTACION"&&!filters.estacion?"Selecciona una estación para consultar su detalle.":"Sin detalle cotejado al corte. No equivale a cero."}</p>}
      </section>
    </>}
  </main>;
}
