"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { GprAccessSection } from "@/components/UsuariosAdminModal";
import { apiFetch } from "@/lib/api";
import { getTokenFromStorage, parseTokenFromQuery } from "@/lib/auth";
import { type Access, type Report, type Series, type Coverage, type ReportState, fetchGprAccess, GPR_ENDPOINT, pesos, rubros, seriesLabels, coverageLabels } from "@/lib/gasto-presupuesto-real";

type Preview = { company: string; month: string; head: string | null; hash: string; version: number; duplicate: boolean; priorVersion: number | null; count: number; totalCents: string;
  changes: Array<{ key: string; concept: string; before: string | null; after: string | null }> };

const costPerKg = (data: { totalCents: string | null; budgetKg?: string | null }) =>
  data.totalCents != null && Number(data.budgetKg) > 0 ? Number(data.totalCents) / 100 / Number(data.budgetKg) : null;
const formatRate = (n: number | null) => n == null ? "Sin dato" : new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n) + "/kg";
const formatPercent = (x: number | null | undefined) => x == null ? "Sin dato" : new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2, signDisplay: "exceptZero" }).format(x) + "%";
const panels = ["Resumen", "Por canal", "Pasivos", "Historial"] as const;
const today = () => new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Mexico_City",
}).format(new Date());
const inputStyle = "min-w-0 rounded border border-slate-600 bg-slate-900 p-2 text-white";
const card = "rounded-lg border border-slate-700 bg-slate-900 p-4";

export function GastoPresupuestoRealClient() {
  const query = useSearchParams();
  const [token, setToken] = useState("");
  const [access, setAccess] = useState<Access | null>(null);
  const [company, setCompany] = useState("");
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [cut, setCut] = useState(today);
  const [version, setVersion] = useState("");
  const [series, setSeries] = useState<Series>("SOLICITADO");
  const [coverage, setCoverage] = useState<Coverage>("ORDINARIO");
  const [reportState, setReportState] = useState<ReportState>("ABIERTO");
  const [report, setReport] = useState<Report | null>(null);
  const [authError, setAuthError] = useState("");
  const [error, setError] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMonth, setUploadMonth] = useState("");
  const [effective, setEffective] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [reload, setReload] = useState(0);
  const [showAccess, setShowAccess] = useState(false);
  const [metric, setMetric] = useState<"pesos" | "kg">("pesos");
  const [trend, setTrend] = useState<Array<{ month: string; totalCents: string | null; budgetKg?: string | null }>>([]);
  const [panel, setPanel] = useState<(typeof panels)[number]>("Resumen");

  useEffect(() => {
    const t = parseTokenFromQuery(query) || getTokenFromStorage() || "";
    setToken(t);
    setAccess(null);
    if (!t) { setAuthError("Abre la página desde tu sesión del dashboard."); return; }
    const ctrl = new AbortController();
    fetchGprAccess(t, ctrl.signal).then((value) => {
      if (ctrl.signal.aborted) return;
      if (!value.companies.length) { setAuthError("No tienes acceso a Gasto Presupuesto Real."); return; }
      setAuthError("");
      setAccess(value);
      setCompany(value.companies[0].key);
    }).catch((e: Error) => { if (!ctrl.signal.aborted) setAuthError(e.message); });
    return () => ctrl.abort();
  }, [query]);

  useEffect(() => {
    setReport(null);
    setError("");
    if (!token || !(access?.companies.some((x) => x.key === company) || (access?.acapulco && company === "ACAPULCO")) || !month || !cut) return;
    const ctrl = new AbortController();
    apiFetch<Report>(GPR_ENDPOINT + "/report", { token, params: { company, month, cut, version, series, coverage }, cache: "no-store", signal: ctrl.signal })
      .then((value) => { if (!ctrl.signal.aborted) setReport(value); })
      .catch((e: Error) => { if (!ctrl.signal.aborted) setError(e.message); });
    return () => ctrl.abort();
  }, [token, access, company, month, cut, version, series, coverage, reload]);

  useEffect(() => {
    setTrend([]);
    if (!token || !(access?.companies.some((item) => item.key === company) || (access?.acapulco && company === "ACAPULCO")) || !month || !cut) return;
    const ctrl = new AbortController();
    apiFetch<Array<{ month: string; totalCents: string | null; budgetKg?: string | null }>>(GPR_ENDPOINT + "/trend", {
      token, params: { company, month, cut, series, coverage }, signal: ctrl.signal, cache: "no-store",
    }).then((data) => { if (!ctrl.signal.aborted) setTrend(data); }).catch(() => {});
    return () => ctrl.abort();
  }, [token, access, company, month, cut, series, coverage, reload]);

  async function upload(apply: boolean) {
    if (!file || !uploadMonth || !effective || file.size > 5_000_000) {
      setUploadError("Completa el mes, vigencia y archivo Excel de hasta 5 MB."); return;
    }
    if (apply && !preview) return;
    setBusy(true); setUploadError("");
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const body = JSON.stringify({ company, month: uploadMonth, effective, series, coverage, state: reportState, filename: file.name, base64, head: preview?.head, hash: preview?.hash });
      if (!apply) setPreview(await apiFetch<Preview>(GPR_ENDPOINT + "/preview", { token, method: "POST", body }));
      else {
        const saved = await apiFetch<{ version: number; duplicate: boolean }>(GPR_ENDPOINT + "/save", { token, method: "POST", body });
        setVersion(""); setMonth(uploadMonth); setCut((current) => current < effective ? effective : current);
        setUploadError(saved.duplicate ? `La revisión v${saved.version} ya existía.` : `Se guardó la revisión v${saved.version}.`);
        setPreview(null); setReload((n) => n + 1);
      }
    } catch (e) { setUploadError(e instanceof Error ? e.message : "No se pudo revisar el archivo."); }
    finally { setBusy(false); }
  }

  async function download() {
    try {
      const result = await apiFetch<{ filename: string; base64: string }>(GPR_ENDPOINT + "/export", {
        token, params: { company, month, cut, version, series, coverage }, cache: "no-store",
      });
      const bytes = Uint8Array.from(atob(result.base64), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a");
      link.href = url; link.download = result.filename; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo descargar el reporte."); }
  }

  const lines = report?.lines.filter((row) => panel === "Por canal" ? row.bucket === "CANAL" || row.bucket === "PUNTO_DE_VENTA" : true) || [];
  const debt = report?.liabilities;

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-slate-100">
      <div className="mx-auto max-w-5xl space-y-4">
        <Link href="/igf-forecast" className="text-cyan-300">← Volver al dashboard</Link>
        <h1 className="text-2xl font-bold md:text-4xl">Gasto Presupuesto Real</h1>
        <p className="text-sm text-slate-400">Registro de presupuesto y pasivos. El presupuesto no representa gasto ejercido.</p>
        {authError && <p role="alert" className={card}>{authError}</p>}
        {access && <>
          <section className={card + " grid gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
            <label className="grid gap-1">Empresa<select className={inputStyle} value={company} onChange={(e) => { setCompany(e.target.value); setVersion(""); setPreview(null); }}>
              {access.acapulco && <option value="ACAPULCO">Acapulco · Consolidado</option>}
              {access.companies.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select></label>
            <label className="grid gap-1">Mes<input className={inputStyle} type="month" value={month} onChange={(e) => { setMonth(e.target.value); setVersion(""); }} /></label>
            <label className="grid gap-1">Corte<input className={inputStyle} type="date" value={cut} onChange={(e) => { setCut(e.target.value); setVersion(""); }} /></label>
            <label className="grid gap-1">Serie<select className={inputStyle} value={series} onChange={(e) => { setSeries(e.target.value as Series); setVersion(""); setPreview(null); }}>
              {Object.entries(seriesLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label className="grid gap-1">Alcance<select className={inputStyle} value={coverage} onChange={(e) => { setCoverage(e.target.value as Coverage); setVersion(""); setPreview(null); }}>
              {Object.entries(coverageLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label className="grid gap-1">Revisión<select className={inputStyle} value={version} onChange={(e) => setVersion(e.target.value)}>
              <option value="">Vigente al corte</option>
              {report?.revisions.map((x) => <option key={x.version} value={x.version}>v{x.version} · {x.effective}</option>)}
            </select></label>
          </section>
          {access.manage && <section className={card}>
            <button type="button" className="text-cyan-300" aria-expanded={showAccess} onClick={() => setShowAccess(!showAccess)}>Usuarios del módulo</button>
            {showAccess && <GprAccessSection token={token} />}
          </section>}
          {access.upload && company !== "ACAPULCO" && <section className={card}>
            <button type="button" aria-expanded={uploadOpen} className="rounded bg-cyan-300 px-4 py-2 font-semibold text-slate-950"
              onClick={() => { setUploadOpen(!uploadOpen); setPreview(null); setUploadError(""); }}>Subir revisión</button>
            {uploadOpen && <fieldset disabled={busy} className="mt-3 grid gap-3">
              <legend>Selecciona el periodo antes de cargar</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="grid gap-1">Mes del reporte<input type="month" className={inputStyle} value={uploadMonth} onChange={(e) => { setUploadMonth(e.target.value); setPreview(null); }} /></label>
                <label className="grid gap-1">Estado<select className={inputStyle} value={reportState} onChange={(e) => { setReportState(e.target.value as ReportState); setPreview(null); }}><option value="ABIERTO">Abierto</option><option value="DOCUMENTADO">Documentado</option></select></label>
                <label className="grid gap-1">Vigente desde<input type="date" className={inputStyle} value={effective} onChange={(e) => { setEffective(e.target.value); setPreview(null); }} /></label>
              </div>
              <label className="grid gap-1">Excel · hoja REGISTRO_GPR<input type="file" accept=".xlsx" disabled={!uploadMonth || !effective}
                onChange={(e) => { setFile(e.target.files?.[0] || null); setPreview(null); }} /></label>
              <button type="button" className="justify-self-start rounded border border-cyan-600 px-3 py-2" disabled={!file} onClick={() => void upload(false)}>Revisar cambios</button>
              {preview && <div className="rounded border border-slate-700 p-3">
                <p>{preview.company} · {preview.month} · v{preview.version} · {preview.count} partidas · {pesos(preview.totalCents)} de presupuesto.</p>
                <p>Serie {seriesLabels[series]} · {coverageLabels[coverage]} · {preview.priorVersion ? "Comparado con v" + preview.priorVersion + " a la vigencia elegida" : "Sin revisión anterior a la vigencia elegida"}</p>
                <p>{preview.duplicate ? "Ya existe una revisión idéntica." : `${preview.changes.length} cambios de importe; la revisión anterior se conserva.`}</p>
                <ul className="my-2 max-h-60 overflow-auto text-sm">{preview.changes.map((x) => <li key={x.key}>{x.concept}: {pesos(x.before)} → {pesos(x.after)}</li>)}</ul>
                {!preview.duplicate && <button type="button" className="rounded bg-cyan-300 px-3 py-2 text-slate-950" onClick={() => void upload(true)}>Guardar revisión</button>}
              </div>}
              {uploadError && <p role="status">{uploadError}</p>}
            </fieldset>}
          </section>}
          <nav className="flex flex-wrap gap-2" aria-label="Secciones del reporte">
            {panels.map((tab) => <button key={tab} type="button" aria-pressed={tab === panel} onClick={() => setPanel(tab)}
              className={tab === panel ? "rounded bg-cyan-300 px-4 py-2 text-slate-950" : "rounded border border-slate-700 px-4 py-2"}>{tab}</button>)}
            {(report?.revision || debt) && <button type="button" className="rounded border border-cyan-600 px-4 py-2 text-cyan-200" onClick={download}>Descargar Excel</button>}
          </nav>
          {error && <p role="alert" className={card}>{error}</p>}
          {!error && !report && <p className="text-slate-400" aria-live="polite">Consultando…</p>}
          {panel === "Pasivos" && report && <section className={card}>
            <h2 className="mb-2 text-lg font-semibold">Pasivos · corte independiente</h2>
            {!debt ? <p>Sin corte validado. No significa que el saldo sea cero.</p> : <>
              <p>Corte {debt.cut} · <strong>{pesos(debt.totalCents)}</strong>{debt.zero ? " (cero documentado)" : ""}</p>
              {debt.cut.slice(0, 7) !== month && <p className="text-sm text-amber-300">El mes seleccionado no tiene un corte validado; se muestra el último disponible.</p>}
              <p className="text-sm">Pagable {pesos(debt.payableCents)} · No pagable {pesos(debt.nonpayableCents)} · Fuente: {debt.source}</p>
              {debt.lines.map((row) => <details key={row.key} className="border-b border-slate-700 py-2"><summary>{row.concept} · {pesos(row.amountCents)}</summary>
                <p>{row.payable.replaceAll("_", " ")} · Origen: {row.originMonth || "Sin dato"} · Fuente: {row.source}</p></details>)}
            </>}
          </section>}
          {panel !== "Pasivos" && report && !report.revision && <p className={card}>{report.incomplete ? "Falta la revisión de Gas Uribe o Hidrogás para calcular el consolidado." : "Sin revisión para este mes y corte."}</p>}
          {panel !== "Pasivos" && report?.revision && <>
            <p className="text-sm text-slate-300">{seriesLabels[series]} · {coverageLabels[coverage]} · {report.revision.state === "ABIERTO" ? "Mes abierto" : "Documentado, no implica gasto ejercido"}</p>
            {!!report.coverageIssues?.length && <p className={card + " text-amber-300"} role="status">
              Presupuesto incompleto. Faltan: {report.coverageIssues.join("; ")}. El detalle muestra solo lo registrado; no representa el total.
            </p>}
            {panel === "Resumen" && <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className={card}>Presupuesto al corte <strong className="block text-xl text-cyan-200">{pesos(report.totalCents)}</strong></div>
              <div className={card}>Cambio frente al mes anterior <strong className="block text-xl text-cyan-200">{pesos(report.monthly?.deltaCents)}</strong>
                <span className="text-sm text-slate-400">{report.monthly?.comparable ? report.monthly.month + " · " + pesos(report.monthly.baseline) + " · " + formatPercent(report.monthly.deltaPct)
                  : report.monthly ? "No comparable: faltan rubros o cambió la cobertura" : "Sin mes comparable"}</span>
              </div>
              <div className={card}>Cambio frente a la revisión anterior <strong className="block text-xl text-cyan-200">{pesos(report.varianceCents)}</strong></div>
              <div className={card}>Costo presupuestado por kilo <strong className="block text-xl text-cyan-200">{formatRate(costPerKg({ totalCents: report.totalCents, budgetKg: report.revision.budgetKg }))}</strong></div>
            </section>}
            {panel === "Resumen" && report.monthly && <section className={card}>
              <h2 className="mb-2 text-lg font-semibold">¿Qué cambió frente a {report.monthly.month}?</h2>
              <p className="text-sm text-slate-400">Misma serie y alcance. Las filas sin contrapartida no se presentan como ceros.</p>
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead><tr><th className="p-2 text-left">Rubro</th><th className="p-2 text-right">Anterior</th><th className="p-2 text-right">Seleccionado</th><th className="p-2 text-right">Cambio</th><th className="p-2 text-right">%</th></tr></thead>
                <tbody>{report.monthly.categories.map((row) => <tr key={row.category} className="border-t border-slate-700">
                  <th scope="row" className="p-2 text-left font-normal">{row.category}</th><td className="p-2 text-right">{pesos(row.before)}</td><td className="p-2 text-right">{pesos(row.after)}</td><td className="p-2 text-right">{pesos(row.deltaCents)}</td><td className="p-2 text-right">{formatPercent(row.deltaPct)}</td>
                </tr>)}</tbody>
              </table></div>
            </section>}
            {panel === "Resumen" && trend.length > 0 && <section className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Evolución mensual</h2>
                <div className="flex gap-2">
                  <button type="button" aria-pressed={metric === "pesos"} className="rounded border border-slate-600 px-2 py-1" onClick={() => setMetric("pesos")}>Pesos</button>
                  <button type="button" aria-pressed={metric === "kg"} className="rounded border border-slate-600 px-2 py-1" onClick={() => setMetric("kg")}>$/kg</button>
                </div>
              </div>
              <div role="list" className="mt-3 space-y-2">
                {trend.map((row) => {
                  const value = row.totalCents == null ? null : metric === "pesos" ? Number(row.totalCents) : costPerKg(row);
                  const max = Math.max(1, ...trend.map((item) => Math.abs(metric === "pesos" ? Number(item.totalCents) : costPerKg(item) ?? 0)));
                  return <div role="listitem" key={row.month} className="grid grid-cols-[5rem,1fr,auto] items-center gap-2 text-sm">
                    <span>{row.month}</span><div className="h-2 rounded bg-slate-800" aria-hidden="true">
                      <div className={(value ?? 0) >= 0 ? "h-2 rounded bg-cyan-400" : "h-2 rounded bg-amber-400"}
                        style={{ width: (Math.abs(value ?? 0) / max * 100) + "%" }} />
                    </div><span>{row.totalCents == null ? "Cobertura incompleta" : metric === "pesos" ? pesos(row.totalCents) : formatRate(value)}</span>
                  </div>;
                })}
              </div>

            </section>}
            {panel === "Historial" ? <section className={card}><h2 className="mb-2 text-xl font-semibold">Revisiones al corte</h2>
              <ul className="space-y-2">{report.revisions.map((r) => <li key={r.version}><button type="button" className="text-cyan-300" onClick={() => { setVersion(String(r.version)); setPanel("Resumen"); }}>v{r.version} · {r.effective}</button> <span className="text-slate-400">{r.source}</span></li>)}</ul>
            </section> : <section className={card}><h2 className="mb-2 text-xl font-semibold">Detalle · {report.revision.label || ("v" + report.revision.version)}</h2>
              {!lines.length && <p className="text-slate-400">Sin datos para esta sección.</p>}
              {lines.map((row) => <details key={row.key} className="border-b border-slate-700 py-3">
                <summary className="cursor-pointer">{rubros[row.bucket] || row.bucket} · {row.category} · {row.concept} · <strong>{pesos(row.amountCents)}</strong></summary>
                <dl className="mt-2 space-y-1 text-sm text-slate-300">
                  {row.channel && <div>Canal: {row.channel}{row.point ? " · " + row.point : ""}</div>}
                  <div>Revisión anterior: {pesos(row.priorCents)} · Cambio: {pesos(row.deltaCents)}</div>
                  <div>Procedencia: {row.source}</div><div>Motivo: {row.reason || "No documentado"}</div>
                </dl>
              </details>)}
              {panel === "Resumen" && !!report.removed?.length && <section className="mt-3"><h3>Partidas que ya no aparecen</h3>
                <ul>{report.removed.map((r) => <li key={r.key}>{r.concept} · anterior: {pesos(r.amountCents)}</li>)}</ul></section>}
            </section>}
          </>}
        </>}
      </div>
    </main>
  );
}
