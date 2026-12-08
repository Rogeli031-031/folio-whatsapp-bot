import { apiFetch } from "@/lib/api";

export const GPR_ENDPOINT = "/api/dashboard/gasto-presupuesto-real";
export type Company = { key: string; label: string; plantId: number };
export type Access = { companies: Company[]; manage: boolean; upload: boolean; acapulco?: boolean };
type Revision = { version: number; effective: string; createdAt: string; source: string; budgetKg?: string | null; label?: string };
type Line = {
  key: string; bucket: string; channel: string | null; point: string | null;
  concept: string; amountCents: string; priorCents?: string | null; deltaCents?: string | null;
  source: string; reason: string | null; originMonth: string | null;
};
export type Report = {
  revision: Revision | null; incomplete?: boolean; revisions: Revision[]; lines: Line[]; removed?: Line[];
  totalCents: string | null; varianceCents: string | null;
};

export function fetchGprAccess(token: string, signal?: AbortSignal) {
  return apiFetch<Access>(GPR_ENDPOINT + "/access", { token, signal, cache: "no-store" });
}

export const pesos = (cents: string | null | undefined) =>
  cents == null ? "Sin dato" : new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(cents) / 100);

export const rubros: Record<string, string> = {
  GASTOS_PLANTA: "Gastos Planta", CORPORATIVO_ZC_ZP: "Corporativo ZC-ZP",
  STAFF_CD_JUAREZ: "STAFF CD JUÁREZ", CANAL: "Canal",
  PUNTO_DE_VENTA: "Punto de venta", PASIVO: "Pasivo",
};
