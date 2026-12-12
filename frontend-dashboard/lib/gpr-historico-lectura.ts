import { getApiUrl } from "@/lib/api";

const path = "/api/dashboard/historico-cierres";
export type EmpresaHistorica = "E7" | "E8" | "E12";
export type HistoricoCierres = {
  corte: string;
  periodos: Array<{
    periodo: string;
    entidadesCotejadas: number;
    entidadesEnZona: number;
    empresas: Array<{ empresa: EmpresaHistorica; montoCentavos: string | null; vigencia: string | null }>;
  }>;
};

export class HistoricoHttpError extends Error {
  constructor(public readonly status: number) {
    super("No se pudo consultar el histórico.");
  }
}

async function fromHistorico<T>(token: string, url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(getApiUrl(url), {
    headers: { Authorization: `Bearer ${token}` },
    signal, cache: "no-store", referrerPolicy: "no-referrer",
  });
  if (!res.ok) throw new HistoricoHttpError(res.status);
  return res.json() as Promise<T>;
}

export async function canVerHistorico(token: string, signal: AbortSignal) {
  const result = await fromHistorico<{ disponible: boolean }>(token, path + "/acceso", signal);
  return result.disponible === true;
}

export function fetchHistorico(token: string, corte: string, signal: AbortSignal) {
  return fromHistorico<HistoricoCierres>(
    token, path + (corte ? "?" + new URLSearchParams({ corte }) : ""), signal,
  );
}

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
export function formatPesosHistoricos(cents: string) {
  return currency.format(Number(cents) / 100);
}
