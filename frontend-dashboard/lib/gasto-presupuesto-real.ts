import { apiFetch } from "@/lib/api";

export const GPR_ENDPOINT = "/api/dashboard/gasto-presupuesto-real";
export type Company = { key: string; label: string; plantId: number };
export type Access = { companies: Company[]; manage: boolean; upload: boolean; acapulco?: boolean };
export const seriesLabels = { SOLICITADO: "Solicitado", AUTORIZADO: "Autorizado", REFERENCIA_AJUSTADA: "Referencia ajustada" } as const;
export const coverageLabels = { ORDINARIO: "Ordinario", COMPLETO: "Completo" } as const;
export type Series = keyof typeof seriesLabels;
export type Coverage = keyof typeof coverageLabels;
export type ReportState = "ABIERTO" | "DOCUMENTADO";
type Revision = { version: number; effective: string; createdAt: string; source: string; budgetKg?: string | null; label?: string; state: ReportState };
type Line = {
  key: string; bucket: string; channel: string | null; point: string | null;
  category: string; concept: string; amountCents: string; priorCents?: string | null; deltaCents?: string | null;
  source: string; reason: string | null;
};
export type Report = {
  revision: Revision | null; incomplete?: boolean; coverageIssues?: string[]; revisions: Revision[]; lines: Line[]; removed?: Line[];
  totalCents: string | null; varianceCents: string | null; series: Series; coverage: Coverage;
  monthly: null | { month: string; baseline: string | null; comparable: boolean; deltaCents: string | null; deltaPct: number | null; revision: Revision;
    categories: Array<{ category: string; before: string | null; after: string | null; deltaCents: string | null; deltaPct: number | null }> };
  liabilities: null | { cut: string; source: string; zero: boolean; totalCents: string;
    payableCents: string | null; nonpayableCents: string | null;
    lines: Array<{ key: string; concept: string; source: string; amountCents: string; payable: string; originMonth: string | null }> };
};

export function fetchGprAccess(token: string, signal?: AbortSignal) {
  return apiFetch<Access>(GPR_ENDPOINT + "/access", { token, signal, cache: "no-store" });
}

export const pesos = (cents: string | null | undefined) =>
  cents == null ? "Sin dato" : new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(cents) / 100);

export const rubros: Record<string, string> = {
  GASTOS_PLANTA: "Gastos Planta", CORPORATIVO_ZC_ZP: "Corporativo ZC-ZP",
  STAFF_CD_JUAREZ: "STAFF CD JUÁREZ", CANAL: "Canal",
  PUNTO_DE_VENTA: "Punto de venta", SIN_ASIGNAR: "Sin asignar",
};
