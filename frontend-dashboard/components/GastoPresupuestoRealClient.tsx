"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getTokenFromStorage } from "@/lib/auth";
import { downloadGprReport, fetchGprAccess, fetchGprReport, pesos, type Company, type Filters, type Report } from "@/lib/gasto-presupuesto-real";

const today = () => new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Mexico_City",
}).format(new Date());
const field = "w-full rounded-md border border-slate-600 bg-slate-900 p-2 text-white";
const panel = "rounded-lg border border-slate-700 bg-slate-900 p-4";

export function GastoPresupuestoRealClient() {
  const [token, setToken] = useState("");
  const [companies, setCompanies] = useState<Company[]>([]);
  const [authError, setAuthError] = useState("");
  const [company, setCompany] = useState("ACAPULCO");
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [cut, setCut] = useState(today);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const stored = getTokenFromStorage();
    if (!stored) { setAuthError("Abre esta página desde tu sesión del Dashboard."); return; }
    const ctrl = new AbortController();
    fetchGprAccess(stored, ctrl.signal).then((access) => {
      if (!ctrl.signal.aborted) { setToken(stored); setCompanies(access.companies); }
    }).catch((e: Error) => { if (!ctrl.signal.aborted) setAuthError(e.message); });
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    setReport(null);
    setError("");
    setDownloadError("");
    if (!token || !companies.some((c) => c.key === company) || !month || !cut) return;
    const ctrl = new AbortController();
    fetchGprReport(token, { company, month, cut }, ctrl.signal)
      .then((value) => { if (!ctrl.signal.aborted) setReport(value); })
      .catch((e: Error) => { if (!ctrl.signal.aborted) setError(e.message); });
    return () => ctrl.abort();
  }, [token, companies, company, month, cut]);

  const viewed = report?.company === company && report.month === month && report.cut === cut ? report : null;
  async function exportReport(filters: Filters) {
    setBusy(true);
    setDownloadError("");
    try { await downloadGprReport(token, filters); }
    catch (e) { setDownloadError(e instanceof Error ? e.message : "No se pudo descargar el Excel."); }
    finally { setBusy(false); }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 text-slate-100 sm:p-8">
      <div className="space-y-2">
        <Link href="/igf-forecast" className="text-sm text-cyan-300 hover:underline">← Volver a IGF Forecast</Link>
        <h1 className="text-2xl font-semibold sm:text-3xl">Gasto Presupuesto Real</h1>
        <p className="text-sm text-slate-300">Revisión privada de Acapulco · Solo lectura</p>
      </div>
      {authError ? <p role="alert" className={panel}>{authError}</p> : !token ?
        <p role="status">Verificando acceso…</p> : (
        <>
          <div className={`${panel} grid grid-cols-1 gap-4 sm:grid-cols-3`}>
            <label className="block text-sm">Empresa
              <select className={field} value={company} onChange={(e) => setCompany(e.target.value)}>
                {companies.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
            <label className="block text-sm">Mes
              <input className={field} type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
            </label>
            <label className="block text-sm">Fecha de corte
              <input className={field} type="date" value={cut} onChange={(e) => setCut(e.target.value)} />
            </label>
          </div>
          {error ? <p role="alert" className={panel}>{error}</p> : !viewed ?
            <p role="status">{month && cut ? "Consultando presupuesto…" : "Selecciona el mes y la fecha de corte."}</p> : (
            <>
              <section className={panel}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-semibold">{viewed.label} · Presupuesto solicitado ordinario</h2>
                    <p className="text-sm text-slate-300">Importes en MXN. No son gasto ejercido ni incluyen pasivos.</p>
                  </div>
                  <button type="button" className="rounded bg-cyan-800 px-3 py-2 text-sm disabled:opacity-50"
                    disabled={busy || viewed.totalCents == null} onClick={() => exportReport({ company, month, cut })}>
                    {busy ? "Descargando…" : "Descargar Excel"}
                  </button>
                </div>
                {downloadError && <p role="alert" className="mt-2 text-amber-200">{downloadError}</p>}
                {viewed.missingCompanies.length > 0 && <p role="status" className="mt-3 text-amber-200">
                  Sin presupuesto completo para este corte. Falta {viewed.missingCompanies.join(" y ")}.
                </p>}
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div><span className="block text-sm text-slate-300">Total ordinario</span><strong>{pesos(viewed.totalCents)}</strong></div>
                  <div><span className="block text-sm text-slate-300">Mes anterior · {viewed.previousMonth}</span><strong>{pesos(viewed.priorCents)}</strong></div>
                  <div><span className="block text-sm text-slate-300">Variación mensual</span><strong>{pesos(viewed.deltaCents)}</strong></div>
                </div>
              </section>
              <div className={`${panel} overflow-x-auto`}>
                <table className="w-full min-w-[34rem] text-sm">
                  <caption className="mb-2 text-left font-semibold">Desglose ordinario por rubro</caption>
                  <thead><tr className="text-slate-300">
                    <th scope="col" className="text-left">Rubro</th>
                    <th scope="col" className="text-right">Mes</th>
                    <th scope="col" className="text-right">Anterior</th>
                    <th scope="col" className="text-right">Variación</th>
                  </tr></thead>
                  <tbody>{viewed.rows.map((row) => (
                    <tr key={row.label} className="border-t border-slate-700">
                      <th scope="row" className="py-2 text-left font-normal">{row.label}</th>
                      <td className="text-right">{pesos(row.amountCents)}</td>
                      <td className="text-right">{pesos(row.previousCents)}</td>
                      <td className="text-right">{pesos(row.deltaCents)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <section className={panel}>
                <h2 className="font-semibold">Revisiones vigentes al corte</h2>
                {!viewed.versions.length ? <p>Sin revisión completa.</p> :
                  <ul className="text-sm text-slate-300">{viewed.versions.map((v) =>
                    <li key={v.company}>{v.company} · v{v.version} · desde {v.effective}</li>
                  )}</ul>}
              </section>
            </>
          )}
        </>
      )}
    </main>
  );
}
