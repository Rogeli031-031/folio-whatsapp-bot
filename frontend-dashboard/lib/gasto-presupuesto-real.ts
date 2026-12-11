import { apiFetch, getApiUrl } from "@/lib/api";

const endpoint = "/api/dashboard/gasto-presupuesto-real";
export type Company = { key: string; label: string };
export type Filters = { company: string; month: string; cut: string };
type Revision = { company: string; effective: string; version: number; sourceHash: string };
export type Report = Filters & {
  label: string; previousMonth: string; series: "SOLICITADO"; coverage: "ORDINARIO";
  versions: Revision[]; priorVersions: Revision[]; missingCompanies: string[];
  totalCents: string | null; priorCents: string | null; deltaCents: string | null;
  rows: Array<{ label: string; amountCents: string | null; previousCents: string | null; deltaCents: string | null }>;
};

export function fetchGprAccess(token: string, signal?: AbortSignal) {
  return apiFetch<{ companies: Company[] }>(endpoint + "/access", { token, signal, cache: "no-store" });
}

export function fetchGprReport(token: string, params: Filters, signal: AbortSignal) {
  return apiFetch<Report>(endpoint + "/report", { token, params, signal, cache: "no-store" });
}

export async function downloadGprReport(token: string, filters: Filters) {
  const f = await fetch(getApiUrl(endpoint + "/export") + "?" + new URLSearchParams(filters), {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
  });
  if (!f.ok) {
    const result = await f.json().catch(() => null);
    throw new Error(result?.error || "No se pudo descargar el Excel.");
  }
  const url = URL.createObjectURL(await f.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = `gpr-${filters.company}-${filters.month}-${filters.cut}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const pesos = (cents: string | null) => cents == null ? "Sin dato" :
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(cents) / 100);
