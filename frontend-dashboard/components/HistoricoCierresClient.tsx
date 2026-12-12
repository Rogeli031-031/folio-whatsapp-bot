"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getRoleFromDashboardToken, getTokenFromStorage } from "@/lib/auth";
import {
  canVerHistorico, fetchHistorico, formatPesosHistoricos, HistoricoHttpError,
  type HistoricoCierres,
} from "@/lib/gpr-historico-lectura";

const LABELS = { E7: "Puebla", E8: "Tehuacán", E12: "Querétaro" };
const MONTHS: Record<string, string> = {
  "2026-09": "Septiembre 2026", "2026-10": "Octubre 2026", "2026-11": "Noviembre 2026",
};
const PAGE = "/historico-cierres";

export function HistoricoCierresLink({ token }: { token: string | null }) {
  const [allowedToken, setAllowedToken] = useState<string | null>(null);
  useEffect(() => {
    if (!token || getRoleFromDashboardToken(token) !== "ZP") return;
    const ctrl = new AbortController();
    void canVerHistorico(token, ctrl.signal).then(
      (allowed) => { if (!ctrl.signal.aborted) setAllowedToken(allowed ? token : null); },
      () => { if (!ctrl.signal.aborted) setAllowedToken(null); },
    );
    return () => ctrl.abort();
  }, [token]);

  if (!token || allowedToken !== token) return null;
  return (
    <Link href={PAGE} prefetch={false}
      className="inline-flex items-center rounded border border-emerald-500/80 bg-emerald-950/60 px-4 py-2 text-sm font-medium text-emerald-50 hover:bg-emerald-900/75">
      Histórico de cierres
    </Link>
  );
}

type Outcome =
  | { kind: "data"; value: HistoricoCierres }
  | { kind: "denied" | "unavailable" | "invalid" };

export function HistoricoCierresClient() {
  const [corte, setCorte] = useState("");
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{ corte: string; revision: number; outcome: Outcome } | null>(null);

  useEffect(() => {
    const token = getTokenFromStorage();
    const ctrl = new AbortController();
    const done = (outcome: Outcome) => {
      if (!ctrl.signal.aborted) setLoaded({ corte, revision, outcome });
    };
    if (!token) done({ kind: "denied" });
    else void fetchHistorico(token, corte, ctrl.signal).then(
      (value) => done({ kind: "data", value }),
      (error: unknown) => {
        const status = error instanceof HistoricoHttpError ? error.status : 0;
        done({ kind: status === 401 || status === 403 ? "denied" : status === 400 ? "invalid" : "unavailable" });
      },
    );
    return () => ctrl.abort();
  }, [corte, revision]);

  useEffect(() => {
    const revalidar = (e: PageTransitionEvent) => { if (e.persisted) setRevision((n) => n + 1); };
    window.addEventListener("pageshow", revalidar);
    return () => window.removeEventListener("pageshow", revalidar);
  }, []);

  const outcome = loaded?.corte === corte && loaded.revision === revision ? loaded.outcome : null;
  const snapshot = outcome?.kind === "data" ? outcome.value : null;
  const denied = outcome?.kind === "denied";

  return (
    <main className="mx-auto min-h-screen max-w-6xl p-4 sm:p-8">
      <Link href="/igf-forecast" prefetch={false} className="text-sm text-sky-300 hover:underline">
        ← Volver a IGF Forecast
      </Link>
      <header className="mt-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 sm:p-7">
        <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-emerald-300">Consulta privada · Solo lectura</p>
        <h1 className="text-2xl font-semibold text-white sm:text-3xl">Histórico de cierres</h1>
        {snapshot && (
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">
            Controles de gasto reportado cotejados. No son el cierre financiero oficial ni el total de Provincia.
          </p>
        )}
      </header>
      {!outcome && <p role="status" className="mt-5 text-slate-300">Consultando el histórico…</p>}
      {denied && <p role="alert" className="mt-5 text-amber-200">Esta vista requiere la sesión autorizada del Dashboard.</p>}
      {outcome?.kind === "unavailable" && <p role="alert" className="mt-5 text-amber-200">La consulta no está disponible por ahora. No se muestran cifras.</p>}
      {(snapshot || corte && !denied) && (
        <section aria-label="Fecha de consulta" className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-700 bg-slate-900 p-4">
          <label className="flex flex-col gap-1 text-sm text-slate-200">
            Fecha de consulta
            <input type="date" value={corte || snapshot?.corte || ""}
              onChange={(event) => setCorte(event.target.value)}
              className="rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-white" />
          </label>
          {corte && <button type="button" onClick={() => setCorte("")} className="px-2 py-2 text-sm text-sky-300 hover:underline">Volver al día de hoy</button>}
          <p className="grow text-xs text-slate-400">Solo se muestran cifras vigentes y ya registradas en esa fecha (hora de CDMX).</p>
        </section>
      )}
      {outcome?.kind === "invalid" && <p role="alert" className="mt-3 text-amber-200">Elige una fecha válida, no posterior a hoy.</p>}
      {snapshot && (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {snapshot.periodos.map(({ periodo, entidadesCotejadas, entidadesEnZona, empresas }) => (
            <section key={periodo} aria-label={MONTHS[periodo] ?? periodo} className="rounded-xl border border-slate-700 bg-slate-900 p-4">
              <h2 className="text-lg font-semibold text-white">{MONTHS[periodo] ?? periodo}</h2>
              <p className="mb-3 mt-1 text-xs text-emerald-200">{entidadesCotejadas}/{entidadesEnZona} entidades con dato al corte</p>
              <table className="w-full text-sm">
                <thead className="border-y border-slate-700 text-left text-xs text-slate-300">
                  <tr><th scope="col" className="py-2">Entidad</th><th scope="col" className="py-2 text-right">Gasto (MXN)</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {empresas.map(({ empresa, montoCentavos, vigencia }) => (
                    <tr key={empresa}>
                      <th scope="row" className="py-2 text-left font-medium text-slate-100">
                        {LABELS[empresa]} <span className="text-xs font-normal text-slate-400">{empresa}</span>
                      </th>
                      <td className="py-2 text-right tabular-nums">
                        {montoCentavos === null ? (
                          <span className="text-xs text-slate-400">Sin dato al corte</span>
                        ) : (
                          <>
                            <div className="font-semibold text-white">{formatPesosHistoricos(montoCentavos)}</div>
                            <div className="text-xs text-slate-400">Vigente desde {vigencia}</div>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
