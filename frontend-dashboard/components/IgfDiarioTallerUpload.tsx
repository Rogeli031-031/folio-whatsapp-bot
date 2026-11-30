"use client";
import { useEffect, useState } from "react";
import { requestIgfSanLuisTaller, type IgfSanLuisTallerPreview, requestIgfAcapulcoTaller, requestIgfPueblaTaller, requestIgfQueretaroTaller, requestIgfTehuacanTaller, requestIgfMorelosTaller, type IgfMorelosTallerPreview, type IgfTehuacanTallerPreview, type IgfQueretaroTallerPreview, type IgfAcapulcoTallerPreview, type IgfPueblaTallerPreview } from "@/lib/api";

export default function IgfDiarioTallerUpload({ token, compact = false }: { token: string; compact?: boolean }) {
  const [allowed, setAllowed] = useState(false), [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [state,setState] = useState<{xlsx: string; data: IgfAcapulcoTallerPreview} | null>(null);
  const [message,setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setAllowed(false); setState(null); setOpen(false); setMessage("");
    requestIgfAcapulcoTaller<{allowed: boolean}>(token, "acceso").then(r => { if (active) setAllowed(r.allowed === true); }).catch(() => {});
    return () => { active = false; };
  }, [token]);
  if (!allowed) return null;
  const attempt = async (fn: () => Promise<void>) => {
    setBusy(true); setMessage("");
    try { await fn(); } catch (e) { setMessage(e instanceof Error ? e.message : "No se pudo completar."); }
    finally { setBusy(false); }
  };
  return <section className={compact ? "contents" : "my-4 rounded border border-slate-600 p-3"}>
    <button type="button" disabled={busy} aria-expanded={open}
      className={compact ? "inline-flex items-center rounded bg-sky-700 px-2 py-1 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50" : undefined}
      onClick={() => {setOpen(!open);setState(null);setMessage("");}}>Reporte diario de taller</button>
    {open && <div className={compact ? "grid min-w-0 basis-full gap-2 rounded border border-slate-600 p-3" : "mt-2 grid gap-2"}>
      <label>Selecciona un XLSX de Uribe o HidroGas
      <input className={compact ? "block w-full min-w-0" : "block"} disabled={busy} type="file" accept=".xlsx" onChange={ev => {
        const f=ev.currentTarget.files?.[0]; ev.currentTarget.value="";
        if (!f) return; setState(null);
        void attempt(async () => {
          if (f.size>2000000 || !f.name.toLowerCase().endsWith(".xlsx")) throw new Error("Selecciona un archivo XLSX de hasta 2 MB.");
          const xlsx=await new Promise<string>((resolve,reject)=>{
            const r=new FileReader();
            r.onload=()=>resolve(String(r.result).split(",")[1] || "");
            r.onerror=()=>reject(new Error("No se pudo leer el archivo."));
            r.readAsDataURL(f);
          });
          const data=await requestIgfAcapulcoTaller<IgfAcapulcoTallerPreview>(token,"preview",{xlsx});
          setState({xlsx,data});
        });
      }} /></label>
      {state && <div>
        {(state.data.availableDates?.length ?? 0) > 1 && <label>Fecha del reporte
          <select className="ml-2 rounded bg-slate-800 p-1 text-white" value={state.data.date} disabled={busy} onChange={ev=>{
            const reportDate=ev.currentTarget.value, xlsx=state.xlsx;
            setState(null);
            void attempt(async ()=>{
              const data=await requestIgfAcapulcoTaller<IgfAcapulcoTallerPreview>(token,"preview",{xlsx,reportDate});
              setState({xlsx,data});
            });
          }}>
            {state.data.availableDates?.map(date=><option key={date} value={date}>{date}</option>)}
          </select>
        </label>}
        <p>Empresa {state.data.company}, fecha {state.data.date}. {state.data.rowCount} pipas; {state.data.excluded} unidades de otro tipo excluidas.</p>
        <ul className="max-h-24 overflow-auto">{state.data.units.map(u=><li key={u.eco}>{u.eco} ({u.section})</li>)}</ul>
        <p>Solo se guarda la fecha mostrada. Si ya existe un archivo distinto para esa fecha, se guarda como una nueva revisión.</p>
        <button type="button" disabled={busy} onClick={()=>void attempt(async ()=>{
          const r=await requestIgfAcapulcoTaller<{revision:number;duplicate:boolean}>(token,"confirm",{xlsx:state.xlsx,confirm:state.data.confirm,reportDate:state.data.date});
          setState(null);
          setMessage(r.duplicate ? "Este archivo ya está guardado." : "Reporte guardado. Revisión "+r.revision+".");
        })}>Confirmar y guardar</button>
      </div>}
      {message && <p role="status">{message}</p>}
    </div>}
  </section>;
}

const pueblaWarningText: Record<string, string> = {
  MISSING_REGISTRY: "REG. viene vacío; se conserva el renglón sin inventar un consecutivo.",
  MISSING_ENTRY_DATE: "Falta la fecha de ingreso; no se cuentan días en taller.",
  INVALID_ENTRY_DATE: "Fecha de ingreso no válida.",
  INVALID_ADVANCE_DATE: "Fecha de avance no válida.",
  INVALID_EXIT_DATE: "Fecha de salida no válida.",
  CONFLICTING_UNIT_DATES: "El avance o la salida figura antes del ingreso.",
  UNCONFIRMED_EXIT: "Las observaciones mencionan salida, pero no hay fecha de salida.",
  MISSING_SOURCE_DATE: "No se encontró una fecha válida en la hoja.",
  REPORT_DATE_CONFLICT: "La fecha de la hoja y la del nombre de la pestaña no coinciden.",
};

export function IgfPueblaTallerUpload({ token }: { token: string }) {
  const [allowed,setAllowed] = useState(false), [open,setOpen] = useState(false), [busy,setBusy] = useState(false);
  const [state,setState] = useState<{xlsx:string; data:IgfPueblaTallerPreview} | null>(null);
  const [message,setMessage] = useState("");
  const [reportDate,setReportDate] = useState(""), [dateConfirmed,setDateConfirmed] = useState(false);
  useEffect(() => {
    let active = true;
    setAllowed(false);
    requestIgfPueblaTaller<{allowed:boolean}>(token,"acceso").then(r=>{if(active)setAllowed(r.allowed===true);}).catch(()=>{});
    return ()=>{active=false;};
  },[token]);
  if(!allowed)return null;
  const attempt=async (fn:()=>Promise<void>)=>{
    setBusy(true);setMessage("");
    try{await fn();}catch(e){setMessage(e instanceof Error?e.message:"No se pudo completar.");}
    finally{setBusy(false);}
  };
  return <section className="contents">
    <button type="button" disabled={busy} aria-expanded={open}
      className="inline-flex items-center rounded bg-sky-700 px-2 py-1 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
      onClick={()=>{setOpen(!open);setState(null);setMessage("");}}>Reporte diario de taller</button>
    {open && <div className="grid min-w-0 basis-full gap-2 rounded border border-slate-600 p-3">
      <label>Selecciona el XLSX original de Puebla
        <input className="block w-full min-w-0" disabled={busy} type="file" accept=".xlsx" onChange={event=>{
          const file=event.currentTarget.files?.[0];event.currentTarget.value="";
          if(!file)return;
          setState(null);setReportDate("");setDateConfirmed(false);
          void attempt(async()=>{
            if(file.size>2000000||!file.name.toLowerCase().endsWith(".xlsx"))throw new Error("Selecciona un archivo XLSX de hasta 2 MB.");
            const xlsx=await new Promise<string>((resolve,reject)=>{
              const reader=new FileReader();
              reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");
              reader.onerror=()=>reject(new Error("No se pudo leer el archivo."));
              reader.readAsDataURL(file);
            });
            const data=await requestIgfPueblaTaller<IgfPueblaTallerPreview>(token,"preview",{xlsx});
            setReportDate(data.sourceDate&&(!data.tabDate||data.tabDate===data.sourceDate)?data.sourceDate:"");
            setState({xlsx,data});
          });
        }}/>
      </label>
      {state && <div className="grid gap-2">
        <p>Puebla: {state.data.rowCount} registros de {state.data.unitCount} unidades.</p>
        <p>Fecha en la hoja: {state.data.sourceDate??"no encontrada"}. Fecha en el nombre de la pestaña: {state.data.tabDate??"no encontrada"}.</p>
        {state.data.warnings.length>0 && <ul className="max-h-32 overflow-auto text-amber-300" aria-label="Avisos del reporte">
          {state.data.warnings.map((w,i)=><li key={i}>{w.unit?`${w.unit} (fila ${w.row}): `:""}{pueblaWarningText[w.code]??"Revisa los datos del reporte."}</li>)}
        </ul>}
        <ul className="max-h-40 overflow-auto" aria-label="Reparaciones del reporte">
          {state.data.records.map(r=><li key={r.sourceRow}>{r.unit} ({r.kind}, taller {r.section.toLowerCase()}): {r.fault??"sin falla indicada"}{r.repairCost!==null?` · ${new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format(r.repairCost)}`:""}</li>)}
        </ul>
        <label>Fecha efectiva del reporte <input className="rounded bg-slate-800 p-1 text-white" type="date" disabled={busy} value={reportDate}
          onChange={e=>{setReportDate(e.target.value);setDateConfirmed(false);}} /></label>
        <label><input type="checkbox" disabled={busy||!reportDate} checked={dateConfirmed}
          onChange={e=>setDateConfirmed(e.target.checked)} /> Confirmo la fecha efectiva para el historial de Puebla.</label>
        <button className="justify-self-start rounded bg-sky-700 px-2 py-1 text-white disabled:opacity-50" type="button" disabled={busy||!reportDate||!dateConfirmed}
          onClick={()=>void attempt(async()=>{
            const r=await requestIgfPueblaTaller<{revision:number;duplicate:boolean}>(token,"confirm",{
              xlsx:state.xlsx,confirm:state.data.confirm,reportDate,dateConfirmed
            });
            setState(null);setReportDate("");setDateConfirmed(false);
            setMessage(r.duplicate?"Este archivo ya está guardado para esa fecha.":`Reporte de Puebla guardado. Revisión ${r.revision}.`);
          })}>Confirmar y guardar</button>
      </div>}
      {message && <p role="status">{message}</p>}
    </div>}
  </section>;
}

const queretaroMonths="ENERO FEBRERO MARZO ABRIL MAYO JUNIO JULIO AGOSTO SEPTIEMBRE OCTUBRE NOVIEMBRE DICIEMBRE".split(" ");
function queretaroMonthFromName(name:string){
  const m=/\b([A-Z]+)[ _-]+(20\d{2})\b/.exec(name.toUpperCase());
  const n=m?queretaroMonths.indexOf(m[1])+1:0;
  return n&&m?m[2]+"-"+String(n).padStart(2,"0"):"";
}
const queretaroWarnings:Record<string,string> = {
  ...pueblaWarningText,
  AFTER_CUT_ENTRY_DATE:"El ingreso figura después del corte; verifica la fecha.",
  AFTER_CUT_ADVANCE_DATE:"El avance figura después del corte.",
  AFTER_CUT_EXIT_DATE:"La salida figura después del corte.",
  DAYS_DIFFER_FROM_CALENDAR:"Los días informados no coinciden con los días corridos; se conserva el dato original.",
};

export function IgfQueretaroTallerUpload({ token }:{token:string}){
  const [allowed,setAllowed]=useState(false),[open,setOpen]=useState(false),[busy,setBusy]=useState(false);
  const [file,setFile]=useState<File|null>(null),[period,setPeriod]=useState(""),[confirmed,setConfirmed]=useState(false);
  const [preview,setPreview]=useState<{xlsx:string;data:IgfQueretaroTallerPreview}|null>(null),[message,setMessage]=useState("");
  useEffect(()=>{
    let active=true;
    requestIgfQueretaroTaller<{allowed:boolean}>(token,"acceso").then(r=>{if(active)setAllowed(r.allowed===true);}).catch(()=>{});
    return ()=>{active=false;};
  },[token]);
  if(!allowed)return null;
  async function attempt(fn:()=>Promise<void>){
    setBusy(true);setMessage("");
    try{await fn();}catch(e){setMessage(e instanceof Error?e.message:"No se pudo completar.");}
    finally{setBusy(false);}
  }
  const clearPreview=()=>{setPreview(null);setConfirmed(false);setMessage("");};
  return <section className="contents">
    <button type="button" disabled={busy} aria-expanded={open}
      className="inline-flex items-center rounded bg-sky-700 px-2 py-1 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
      onClick={()=>{setOpen(!open);setFile(null);setPeriod("");clearPreview();}}>Reporte diario de taller</button>
    {open&&<div className="grid min-w-0 basis-full gap-2 rounded border border-slate-600 p-3">
      <label>Selecciona el XLSX mensual original de Querétaro
        <input className="block w-full min-w-0" type="file" accept=".xlsx" disabled={busy} onChange={e=>{
          const next=e.currentTarget.files?.[0]??null;e.currentTarget.value="";
          setFile(next);setPeriod(next?queretaroMonthFromName(next.name):"");clearPreview();
        }} />
      </label>
      {file&&<p>{file.name}</p>}
      <label>Mes y año de los cortes <input className="rounded bg-slate-800 p-1 text-white" type="month" value={period} disabled={busy}
        onChange={e=>{setPeriod(e.target.value);clearPreview();}} /></label>
      <button type="button" disabled={busy||!file||!/^20\d\d-(0[1-9]|1[0-2])$/.test(period)}
        className="justify-self-start rounded bg-sky-700 px-2 py-1 text-white disabled:opacity-50" onClick={()=>void attempt(async()=>{
          if(!file)return;
          clearPreview();
          if(file.size>2000000||!file.name.toLowerCase().endsWith(".xlsx"))throw new Error("Selecciona un archivo XLSX de hasta 2 MB.");
          const xlsx=await new Promise<string>((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");
            reader.onerror=()=>reject(new Error("No se pudo leer el archivo."));
            reader.readAsDataURL(file);
          });
          const data=await requestIgfQueretaroTaller<IgfQueretaroTallerPreview>(token,"preview",{xlsx,period});
          setPreview({xlsx,data});
        })}>Ver cortes</button>
      {preview&&<div className="grid gap-2">
        <p>Querétaro: {preview.data.cuts.length} cortes, {preview.data.rowCount} registros históricos.</p>
        <p>Solo se guardan las fechas del listado; no se agregan días faltantes.</p>
        <ul className="max-h-56 overflow-auto" aria-label="Cortes del reporte">
          {preview.data.cuts.map(c=><li key={c.date}><details>
            <summary>{c.date}: {c.rowCount} registros de {c.unitCount} unidades; {c.warnings.length} avisos.</summary>
            <ul className="pl-3 text-amber-300">{c.warnings.map((w,i)=><li key={i}>{w.unit} (fila {w.sourceRow}): {queretaroWarnings[w.code]??"Revisa la fecha."}</li>)}</ul>
          </details></li>)}
        </ul>
        <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo el mes y año de los cortes de Querétaro.</label>
        <button type="button" disabled={busy||!confirmed} className="justify-self-start rounded bg-sky-700 px-2 py-1 text-white disabled:opacity-50"
          onClick={()=>void attempt(async()=>{
            const r=await requestIgfQueretaroTaller<{inserted:number;duplicates:number}>(token,"confirm",{
              xlsx:preview.xlsx,period:preview.data.period,confirm:preview.data.confirm,periodConfirmed:confirmed
            });
            clearPreview();setFile(null);
            setMessage(`Querétaro: ${r.inserted} cortes guardados o revisados; ${r.duplicates} ya estaban guardados.`);
          })}>Confirmar y guardar historial</button>
      </div>}
      {message&&<p role="status">{message}</p>}
    </div>}
  </section>;
}

const tehuacanWarningText: Record<string,string> = {
  ...pueblaWarningText,
  ENTRY_AFTER_HEADER: "El ingreso es posterior a la fecha escrita en la hoja.",
  EXIT_NOT_VERIFIED: "La salida indicada no está confirmada; puede ser un plazo.",
  UNIT_UNMATCHED: "El económico no tiene coincidencia inequívoca en el padrón adjunto.",
  UNIT_TYPE_CONFLICT: "El tipo de unidad no coincide con el padrón.",
};

export function IgfTehuacanTallerUpload({ token }: { token: string }) {
  const [allowed,setAllowed] = useState(false), [open,setOpen] = useState(false), [busy,setBusy] = useState(false);
  const [state,setState] = useState<{xlsx:string; data:IgfTehuacanTallerPreview} | null>(null);
  const [message,setMessage] = useState("");
  const [reportDate,setReportDate] = useState(""), [dateConfirmed,setDateConfirmed] = useState(false);
  useEffect(() => {
    let active = true;
    setAllowed(false);
    requestIgfTehuacanTaller<{allowed:boolean}>(token,"acceso").then(r=>{if(active)setAllowed(r.allowed===true);}).catch(()=>{});
    return ()=>{active=false;};
  },[token]);
  if(!allowed)return null;
  const attempt=async (fn:()=>Promise<void>)=>{
    setBusy(true);setMessage("");
    try{await fn();}catch(e){setMessage(e instanceof Error?e.message:"No se pudo completar.");}
    finally{setBusy(false);}
  };
  return <section className="contents">
    <button type="button" disabled={busy} aria-expanded={open}
      className="inline-flex items-center rounded bg-sky-700 px-2 py-1 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
      onClick={()=>{setOpen(!open);setState(null);setMessage("");}}>Reporte diario de taller</button>
    {open && <div className="grid min-w-0 basis-full gap-2 rounded border border-slate-600 p-3">
      <label>Selecciona el XLSX original de Tehuacán
        <input className="block w-full min-w-0" disabled={busy} type="file" accept=".xlsx" onChange={event=>{
          const file=event.currentTarget.files?.[0];event.currentTarget.value="";
          if(!file)return;
          setState(null);setReportDate("");setDateConfirmed(false);
          void attempt(async()=>{
            if(file.size>2000000||!file.name.toLowerCase().endsWith(".xlsx"))throw new Error("Selecciona un archivo XLSX de hasta 2 MB.");
            const xlsx=await new Promise<string>((resolve,reject)=>{
              const reader=new FileReader();
              reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");
              reader.onerror=()=>reject(new Error("No se pudo leer el archivo."));
              reader.readAsDataURL(file);
            });
            const data=await requestIgfTehuacanTaller<IgfTehuacanTallerPreview>(token,"preview",{xlsx});
            setReportDate("");
            setState({xlsx,data});
          });
        }}/>
      </label>
      {state && <div className="grid gap-2">
        <p>Tehuacán: {state.data.rowCount} registros de {state.data.unitCount} unidades.</p>
        <p>Fecha escrita en la hoja: {state.data.sourceDate??"no encontrada"}. Último ingreso fechado: {state.data.latestEntry??"no encontrado"}. Verifica la fecha real del corte.</p>
        {state.data.warnings.length>0 && <ul className="max-h-32 overflow-auto text-amber-300" aria-label="Avisos del reporte">
          {state.data.warnings.map((w,i)=><li key={i}>{w.unit?`${w.unit} (fila ${w.row}): `:""}{tehuacanWarningText[w.code]??"Revisa los datos del reporte."}</li>)}
        </ul>}
        <ul className="max-h-40 overflow-auto" aria-label="Reparaciones del reporte">
          {state.data.records.map(r=><li key={r.sourceRow}>{r.unit} ({r.kind}, taller {r.section.toLowerCase()}): {r.fault??"sin falla indicada"}{r.exitAsReported? ` · Salida indicada, no confirmada: ${r.exitAsReported}`:""}{r.repairCost!==null?` · ${new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format(r.repairCost)}`:""}</li>)}
        </ul>
        <label>Fecha efectiva del reporte <input className="rounded bg-slate-800 p-1 text-white" type="date" min={state.data.latestEntry??undefined} disabled={busy} value={reportDate}
          onChange={e=>{setReportDate(e.target.value);setDateConfirmed(false);}} /></label>
        <label><input type="checkbox" disabled={busy||!reportDate} checked={dateConfirmed}
          onChange={e=>setDateConfirmed(e.target.checked)} /> Confirmo la fecha efectiva para el historial de Tehuacán.</label>
        <button className="justify-self-start rounded bg-sky-700 px-2 py-1 text-white disabled:opacity-50" type="button" disabled={busy||!reportDate||!dateConfirmed}
          onClick={()=>void attempt(async()=>{
            const r=await requestIgfTehuacanTaller<{revision:number;duplicate:boolean}>(token,"confirm",{
              xlsx:state.xlsx,confirm:state.data.confirm,reportDate,dateConfirmed
            });
            setState(null);setReportDate("");setDateConfirmed(false);
            setMessage(r.duplicate?"Este archivo ya está guardado para esa fecha.":`Reporte de Tehuacán guardado. Revisión ${r.revision}.`);
          })}>Confirmar y guardar</button>
      </div>}
      {message && <p role="status">{message}</p>}
    </div>}
  </section>;
}

const morelosWarningText: Record<string,string> = {
  MISSING_ENTRY_DATE: "Falta la fecha de ingreso.",
  INVALID_ENTRY_DATE: "La fecha de ingreso no es válida.",
  EXIT_NOT_VERIFIED: "La salida anotada no acredita liberación.",
  EXIT_AFTER_CUTOFF: "Fecha de salida posterior al corte; se conserva como prevista.",
  EXIT_BEFORE_ENTRY: "La salida anotada es anterior al ingreso.",
  DUPLICATE_UNIT: "Unidad repetida; se conservan los renglones por separado.",
};
export function IgfMorelosTallerUpload({ token }: { token: string }) {
  const [allowed,setAllowed] = useState(false), [open,setOpen] = useState(false), [busy,setBusy] = useState(false);
  const [state,setState] = useState<{xlsx:string; data:IgfMorelosTallerPreview} | null>(null);
  const [message,setMessage] = useState("");
  const [reportDate,setReportDate] = useState(""), [dateConfirmed,setDateConfirmed] = useState(false);
  useEffect(() => {
    let active = true;
    setAllowed(false);
    requestIgfMorelosTaller<{allowed:boolean}>(token,"acceso").then(r=>{if(active)setAllowed(r.allowed===true);}).catch(()=>{});
    return ()=>{active=false;};
  },[token]);
  if(!allowed)return null;
  const attempt=async (fn:()=>Promise<void>)=>{
    setBusy(true);setMessage("");
    try{await fn();}catch(e){setMessage(e instanceof Error?e.message:"No se pudo completar.");}
    finally{setBusy(false);}
  };
  return <section className="contents">
    <button type="button" disabled={busy} aria-expanded={open}
      className="inline-flex items-center rounded bg-sky-700 px-2 py-1 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
      onClick={()=>{setOpen(!open);setState(null);setMessage("");}}>Reporte diario de taller</button>
    {open && <div className="grid min-w-0 basis-full gap-2 rounded border border-slate-600 p-3">
      <label>Selecciona el XLSX original de Morelos
        <input className="block w-full min-w-0" disabled={busy} type="file" accept=".xlsx" onChange={event=>{
          const file=event.currentTarget.files?.[0];event.currentTarget.value="";
          if(!file)return;
          setState(null);setReportDate("");setDateConfirmed(false);
          void attempt(async()=>{
            if(file.size>2000000||!file.name.toLowerCase().endsWith(".xlsx"))throw new Error("Selecciona un archivo XLSX de hasta 2 MB.");
            const xlsx=await new Promise<string>((resolve,reject)=>{
              const reader=new FileReader();
              reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");
              reader.onerror=()=>reject(new Error("No se pudo leer el archivo."));
              reader.readAsDataURL(file);
            });
            const data=await requestIgfMorelosTaller<IgfMorelosTallerPreview>(token,"preview",{xlsx});
            setReportDate(data.sourceDate??"");
            setState({xlsx,data});
          });
        }}/>
      </label>
      {state && <div className="grid gap-2">
        <p>Morelos: {state.data.rowCount} registros de {state.data.unitCount} unidades.</p>
        <p>Fecha escrita en la hoja: {state.data.sourceDate??"no encontrada"}. Último ingreso fechado: {state.data.latestEntry??"no encontrado"}. Verifica la fecha real del corte.</p>
        {state.data.warnings.length>0 && <ul className="max-h-32 overflow-auto text-amber-300" aria-label="Avisos del reporte">
          {state.data.warnings.map((w,i)=><li key={i}>{w.unit?`${w.unit} (fila ${w.row}): `:""}{morelosWarningText[w.code]??"Revisa los datos del reporte."}</li>)}
        </ul>}
        <ul className="max-h-40 overflow-auto" aria-label="Reparaciones del reporte">
          {state.data.records.map(r=><li key={r.sourceRow}>{r.unit} ({r.kind}, taller {r.section.toLowerCase()}): {r.fault??"sin falla indicada"}{r.exitAsReported? ` · ${r.exitTiming==='posterior_al_corte'?'Salida prevista al corte':'Salida anotada, no verificada'}: ${r.exitAsReported}`:""}{r.repairCost!==null?` · ${new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format(r.repairCost)}`:""}</li>)}
        </ul>
        <label>Fecha efectiva del reporte <input className="rounded bg-slate-800 p-1 text-white" type="date" min={state.data.sourceDate??undefined} max={state.data.sourceDate??undefined} disabled={busy} value={reportDate}
          onChange={e=>{setReportDate(e.target.value);setDateConfirmed(false);}} /></label>
        <label><input type="checkbox" disabled={busy||!reportDate} checked={dateConfirmed}
          onChange={e=>setDateConfirmed(e.target.checked)} /> Confirmo la fecha efectiva para el historial de Morelos.</label>
        <button className="justify-self-start rounded bg-sky-700 px-2 py-1 text-white disabled:opacity-50" type="button" disabled={busy||!reportDate||!dateConfirmed}
          onClick={()=>void attempt(async()=>{
            const r=await requestIgfMorelosTaller<{revision:number;duplicate:boolean}>(token,"confirm",{
              xlsx:state.xlsx,confirm:state.data.confirm,reportDate,dateConfirmed
            });
            setState(null);setReportDate("");setDateConfirmed(false);
            setMessage(r.duplicate?"Este archivo ya está guardado para esa fecha.":`Reporte de Morelos guardado. Revisión ${r.revision}.`);
          })}>Confirmar y guardar</button>
      </div>}
      {message && <p role="status">{message}</p>}
    </div>}
  </section>;
}

const sanLuisWarningText: Record<string,string> = {
  REPAIR_TOTAL_MISMATCH: "El total impreso en Excel no coincide con sus renglones de reparación.",
  REPAIR_COST_PENDING: "Importe de reparación pendiente; no se toma como cero.",
  INVALID_REPORTED_DAYS: "Días en taller inválidos en el archivo; no se usan para medir disponibilidad.",
  MISSING_ENTRY_DATE: "Falta la fecha de ingreso.",
  INVALID_ENTRY_DATE: "La fecha de ingreso no es válida.",
  EXIT_NOT_VERIFIED: "La salida anotada no acredita liberación.",
  EXIT_AFTER_CUTOFF: "Fecha de salida posterior al corte; se conserva como prevista.",
  EXIT_BEFORE_ENTRY: "La salida anotada es anterior al ingreso.",
  DUPLICATE_UNIT: "Unidad repetida; se conservan los renglones por separado.",
};
export function IgfSanLuisTallerUpload({ token }: { token: string }) {
  const [allowed,setAllowed] = useState(false), [open,setOpen] = useState(false), [busy,setBusy] = useState(false);
  const [state,setState] = useState<{xlsx:string; data:IgfSanLuisTallerPreview} | null>(null);
  const [message,setMessage] = useState("");
  const [reportDate,setReportDate] = useState(""), [dateConfirmed,setDateConfirmed] = useState(false);
  useEffect(() => {
    let active = true;
    setAllowed(false);
    requestIgfSanLuisTaller<{allowed:boolean}>(token,"acceso").then(r=>{if(active)setAllowed(r.allowed===true);}).catch(()=>{});
    return ()=>{active=false;};
  },[token]);
  if(!allowed)return null;
  const attempt=async (fn:()=>Promise<void>)=>{
    setBusy(true);setMessage("");
    try{await fn();}catch(e){setMessage(e instanceof Error?e.message:"No se pudo completar.");}
    finally{setBusy(false);}
  };
  const mxn=(amount:number)=>new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format(amount);
  return <section className="contents">
    <button type="button" disabled={busy} aria-expanded={open}
      className="inline-flex items-center rounded bg-sky-700 px-2 py-1 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
      onClick={()=>{setOpen(!open);setState(null);setMessage("");}}>Reporte diario de taller</button>
    {open && <div className="grid min-w-0 basis-full gap-2 rounded border border-slate-600 p-3">
      <label>Selecciona el XLSX original de San Luis Potosí
        <input className="block w-full min-w-0" disabled={busy} type="file" accept=".xlsx" onChange={event=>{
          const file=event.currentTarget.files?.[0];event.currentTarget.value="";
          if(!file)return;
          setState(null);setReportDate("");setDateConfirmed(false);
          void attempt(async()=>{
            if(file.size>2000000||!file.name.toLowerCase().endsWith(".xlsx"))throw new Error("Selecciona un archivo XLSX de hasta 2 MB.");
            const xlsx=await new Promise<string>((resolve,reject)=>{
              const reader=new FileReader();
              reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");
              reader.onerror=()=>reject(new Error("No se pudo leer el archivo."));
              reader.readAsDataURL(file);
            });
            const data=await requestIgfSanLuisTaller<IgfSanLuisTallerPreview>(token,"preview",{xlsx});
            setReportDate(data.sourceDate??"");
            setState({xlsx,data});
          });
        }}/>
      </label>
      {state && <div className="grid gap-2">
        <p>San Luis Potosí: {state.data.rowCount} registros de {state.data.unitCount} unidades.</p>
        <p>Suma de importes capturados: {mxn(state.data.calculatedTotal)}.{state.data.printedTotal!==null? ` Total impreso: ${mxn(state.data.printedTotal)}.`:""}</p>
        <p>Fecha escrita en la hoja: {state.data.sourceDate??"no encontrada"}. Último ingreso fechado: {state.data.latestEntry??"no encontrado"}. Verifica la fecha real del corte.</p>
        {state.data.warnings.length>0 && <ul className="max-h-32 overflow-auto text-amber-300" aria-label="Avisos del reporte">
          {state.data.warnings.map((w,i)=><li key={i}>{w.unit?`${w.unit} (fila ${w.row}): `:""}{sanLuisWarningText[w.code]??"Revisa los datos del reporte."}</li>)}
        </ul>}
        <ul className="max-h-40 overflow-auto" aria-label="Reparaciones del reporte">
          {state.data.records.map(r=><li key={r.sourceRow}>{r.unit} ({r.kind}, taller {r.section.toLowerCase()}): {r.fault??"sin falla indicada"}{r.exitAsReported? ` · ${r.exitTiming==='posterior_al_corte'?'Salida prevista al corte':'Salida anotada, no verificada'}: ${r.exitAsReported}`:""}{r.repairCost!==null?` · ${new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format(r.repairCost)}`:""}</li>)}
        </ul>
        <label>Fecha efectiva del reporte <input className="rounded bg-slate-800 p-1 text-white" type="date" min={state.data.sourceDate??undefined} max={state.data.sourceDate??undefined} disabled={busy} value={reportDate}
          onChange={e=>{setReportDate(e.target.value);setDateConfirmed(false);}} /></label>
        <label><input type="checkbox" disabled={busy||!reportDate} checked={dateConfirmed}
          onChange={e=>setDateConfirmed(e.target.checked)} /> Confirmo la fecha efectiva para el historial de San Luis Potosí.</label>
        <button className="justify-self-start rounded bg-sky-700 px-2 py-1 text-white disabled:opacity-50" type="button" disabled={busy||!reportDate||!dateConfirmed}
          onClick={()=>void attempt(async()=>{
            const r=await requestIgfSanLuisTaller<{revision:number;duplicate:boolean}>(token,"confirm",{
              xlsx:state.xlsx,confirm:state.data.confirm,reportDate,dateConfirmed
            });
            setState(null);setReportDate("");setDateConfirmed(false);
            setMessage(r.duplicate?"Este archivo ya está guardado para esa fecha.":`Reporte de San Luis Potosí guardado. Revisión ${r.revision}.`);
          })}>Confirmar y guardar</button>
      </div>}
      {message && <p role="status">{message}</p>}
    </div>}
  </section>;
}
