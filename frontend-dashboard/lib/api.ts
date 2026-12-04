const getBaseUrl = () => {
  if (typeof window !== "undefined") {
    return "";
  }
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
};

export function getApiUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_API_URL || "";
  if (base) return `${base.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
  return `/api-backend${path.startsWith("/") ? path : `/${path}`}`;
}

export type IgfDiarioPlant = { id: number; name: string; code: string };

export async function fetchIgfDiarioPlants(token: string, year: number, month: number): Promise<{ plants: IgfDiarioPlant[]; global_scope: boolean }> {
  const response = await fetch(getApiUrl(`/api/dashboard/igf-diario-plantas?year=${year}&month=${month}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "No se pudieron cargar las plantas de IGF Diario.");
  return data;
}

/** Mes calendario siguiente a (year, month), para la hoja "Proy cat/sub mes" en el mismo Excel. */
function nextCalendarMonth(year: number, month: number): { y: number; m: number } {
  if (month === 12) return { y: year + 1, m: 1 };
  return { y: year, m: month + 1 };
}

/**
 * URL para descargar el Excel del Forecast (Provincia Venta/Comisiones + IGF + proyección siguiente mes por cat/sub).
 * Incluye proyeccion_anio/mes = mes siguiente al seleccionado (ej. marzo 2026 → abril 2026).
 */
export function getDashboardExcelDownloadUrl(
  token: string,
  year: number,
  month: number,
  uploadDay?: string | null,
  versionAsOfCorte?: boolean,
  plantCode?: string | null,
  requirePlant?: boolean,
  igfDiarioTodas?: boolean
): string {
  const base = getApiUrl("/api/arr/dashboard-excel");
  const next = nextCalendarMonth(year, month);
  const up = (uploadDay || "").trim();
  const isYmd = up && /^\d{4}-\d{2}-\d{2}$/.test(up);
  const hasta = isYmd ? `&proyeccion_hasta=${encodeURIComponent(up)}` : "";
  const upload = isYmd ? `&upload_day=${encodeURIComponent(up)}` : "";
  const asOf = versionAsOfCorte && isYmd ? `&version_as_of_corte=1` : "";
  const plant = (plantCode || "").trim();
  const plantQ = plant ? `&plant_code=${encodeURIComponent(plant)}` : "";
  const requireQ = requirePlant ? "&require_plant=1" : "";
  const todasQ = igfDiarioTodas ? "&igf_diario_todas=1" : "";
  return `${base}?year=${year}&month=${month}&proyeccion_anio=${next.y}&proyeccion_mes=${next.m}${hasta}${upload}${asOf}${plantQ}${requireQ}${todasQ}&t=${encodeURIComponent(token)}`;
}

export type IgfDiarioGraficaPoint = {
  fecha: string;
  resultado_mxn: number | null;
  resultado_per_kg: number | null;
  venta_kg: number | null;
  estado: "real" | "proyectado";
  complete: boolean;
  missing_components: string[];
  missing_plants: string[];
};

export type IgfDiarioGraficaResponse = {
  ok: boolean;
  scope: string;
  range: string;
  corte_ymd: string | null;
  points: IgfDiarioGraficaPoint[];
  weeks: Array<{
    label: string;
    fecha_desde: string;
    fecha_hasta: string;
    resultado_mxn: number | null;
    resultado_per_kg: number | null;
    complete: boolean;
    estado: "real" | "proyectado" | "mixto";
  }>;
  new_clients_chart: Array<{ label: string; tipo: "week" | "day"; count: number; kg: number }>;
  new_clients_top: Array<{
    planta: string | null;
    cliente: string;
    fecha_ingreso: string;
    kg: number;
    descuento_per_kg: number | null;
  }>;
  month_close?: {
    label: string;
    year: number;
    month: number;
    resultado_mxn: number | null;
    resultado_per_kg: number | null;
    venta_kg: number | null;
    real_mxn: number | null;
    projected_mxn: number | null;
    complete: boolean;
    missing_components: string[];
    has_projection: boolean;
  };
  acumulado?: {
    margen: number | null;
    y: number | null;
    hg: number | null;
  } | null;
};

export type IgfDiarioSemanalMetrics = {
  venta_kg: number | null;
  precio_kg: number | null;
  ingreso_mxn: number | null;
  costo_kg: number | null;
  flete_kg: number | null;
  margen_kg: number | null;
  gasto_corporativo_kg: number | null;
  inversiones_kg: number | null;
  impuestos_federales_kg: number | null;
  margen_neto_kg: number | null;
  presupuesto_nomina_gastos_kg: number | null;
  presupuesto_imss_sua_kg: number | null;
  extraordinarios_kg: number | null;
  provisiones_planta_kg: number | null;
  sobrante_antes_hg_kg: number | null;
  hg_mxn: number | null;
  hg_kg: number | null;
  sobrante_con_hg_kg: number | null;
  com_desc_kg: number | null;
  resultado_kg: number | null;
  resultado_mxn: number | null;
};

export type IgfDiarioSemanalCoverage = {
  kg_total: number | null;
  kg_covered: number;
  coverage_kg_pct: number | null;
  days_with_sales: number;
  days_covered: number;
  coverage_days_pct: number | null;
  covered_real_kg: number;
  covered_projected_kg: number;
};

export type IgfDiarioSemanalCoverageMap = {
  com_desc_kg?: IgfDiarioSemanalCoverage;
  resultado?: IgfDiarioSemanalCoverage;
};

export type IgfDiarioSemanalWeek = {
  week_year: number;
  week_number: number;
  fecha_desde: string;
  fecha_hasta: string;
  estado: "real" | "parcial" | "proyectada";
  complete?: boolean;
  missing_components?: string[];
  coverage?: IgfDiarioSemanalCoverageMap;
};

export type IgfDiarioSemanalDay = {
  fecha: string;
  weekday: string;
  estado: "real" | "parcial" | "proyectada";
  metrics: IgfDiarioSemanalMetrics;
  hg_kilos?: number | null;
  missing_components?: string[];
};

export type IgfDiarioSemanalNav = {
  prev_anchor: string;
  next_anchor: string;
  prev_enabled: boolean;
  next_enabled: boolean;
};

export type IgfDiarioSemanalResponse = {
  ok: boolean;
  scope?: "plant";
  year: number;
  month: number;
  plant_code: string;
  empresa: string;
  corte_ymd: string | null;
  week: IgfDiarioSemanalWeek;
  metrics: IgfDiarioSemanalMetrics;
  coverage?: IgfDiarioSemanalCoverageMap;
  days?: IgfDiarioSemanalDay[];
  nav: IgfDiarioSemanalNav;
  query_count?: number;
};

export type IgfDiarioSemanalPlantColumn = {
  plant_code: string;
  empresa: string;
  metrics: IgfDiarioSemanalMetrics;
  coverage?: IgfDiarioSemanalCoverageMap;
  complete: boolean;
  missing_components: string[];
};

export type IgfDiarioSemanalAllResponse = {
  ok: boolean;
  scope: "all";
  year: number;
  month: number;
  corte_ymd: string | null;
  week: IgfDiarioSemanalWeek;
  plants: IgfDiarioSemanalPlantColumn[];
  resumen?: {
    plant_code: string;
    empresa: string;
    metrics: IgfDiarioSemanalMetrics;
    coverage?: IgfDiarioSemanalCoverageMap;
    days?: IgfDiarioSemanalDay[];
  };
  nav: IgfDiarioSemanalNav;
  query_count?: number;
};

export async function fetchIgfDiarioSemanal(opts: {
  token: string;
  year: number;
  month: number;
  plantCode?: string;
  todas?: boolean;
  historicalNavigation?: boolean;
  weekAnchor?: string | null;
  uploadDay?: string | null;
  versionAsOfCorte?: boolean;
  view?: "week" | "series";
  range?: string;
  metric?: string;
}): Promise<(IgfDiarioSemanalResponse | IgfDiarioSemanalAllResponse) & { points?: IgfDiarioGraficaPoint[]; range?: string; metric?: string }> {
  const params = new URLSearchParams({
    year: String(opts.year),
    month: String(opts.month),
  });
  if (opts.todas) params.set("todas", "1");
  else if (opts.plantCode) params.set("plant_code", opts.plantCode);
  if (opts.historicalNavigation) params.set("historical_navigation", "1");
  const up = (opts.uploadDay || "").trim();
  const anchor = (opts.weekAnchor || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(up)) params.set("upload_day", up);
  if (/^\d{4}-\d{2}-\d{2}$/.test(anchor)) params.set("week_anchor", anchor);
  if (opts.versionAsOfCorte && /^\d{4}-\d{2}-\d{2}$/.test(up)) params.set("version_as_of_corte", "1");
  if (opts.view === "series") {
    params.set("view", "series");
    params.set("range", opts.range || "1m");
    if (opts.metric) params.set("metric", opts.metric);
  }
  const res = await fetch(getApiUrl(`/api/dashboard/igf-diario-semanal?${params.toString()}`), {
    headers: { Authorization: `Bearer ${opts.token}` },
  });
  const body = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as (IgfDiarioSemanalResponse | IgfDiarioSemanalAllResponse) & { points?: IgfDiarioGraficaPoint[]; range?: string; metric?: string };
}

export type IgfDiarioFolioDepositoItem = {
  id: number;
  folio: string;
  estado: string;
  importe: number | null;
  descripcion: string;
  threshold_date: string;
};

export type IgfDiarioFolioDepositoCell = {
  amount_total: number | null;
  folio_count: number;
  missing_amount_count: number;
  description_short?: string;
  folios?: IgfDiarioFolioDepositoItem[];
};

export type IgfDiarioFoliosDepositoResponse = {
  ok: boolean;
  year: number;
  month: number;
  corte_ymd: string;
  days: string[];
  plants: Array<{
    plant_code: string;
    empresa: string;
    days: Record<string, IgfDiarioFolioDepositoCell>;
    total_month: IgfDiarioFolioDepositoCell;
  }>;
  daily_totals: Record<string, IgfDiarioFolioDepositoCell>;
  grand_total: IgfDiarioFolioDepositoCell;
  query_count?: number;
  unclassified_count?: number;
};

export async function fetchIgfDiarioFoliosDeposito(opts: {
  token: string;
  uploadDay: string;
  versionAsOfCorte?: boolean;
}): Promise<IgfDiarioFoliosDepositoResponse> {
  const params = new URLSearchParams({ upload_day: opts.uploadDay });
  if (opts.versionAsOfCorte) params.set("version_as_of_corte", "1");
  const res = await fetch(getApiUrl(`/api/dashboard/igf-diario-folios-deposito?${params.toString()}`), {
    headers: { Authorization: `Bearer ${opts.token}` },
  });
  const body = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as IgfDiarioFoliosDepositoResponse;
}

export async function fetchIgfDiarioGrafica(opts: {
  token: string;
  year: number;
  month: number;
  range: string;
  uploadDay?: string | null;
  versionAsOfCorte?: boolean;
  plantCode?: string | null;
  todas?: boolean;
}): Promise<IgfDiarioGraficaResponse> {
  const up = (opts.uploadDay || "").trim();
  const params = new URLSearchParams({
    year: String(opts.year),
    month: String(opts.month),
    range: opts.range,
  });
  if (/^\d{4}-\d{2}-\d{2}$/.test(up)) params.set("upload_day", up);
  if (opts.versionAsOfCorte && /^\d{4}-\d{2}-\d{2}$/.test(up)) params.set("version_as_of_corte", "1");
  if (opts.todas) params.set("igf_diario_todas", "1");
  else if (opts.plantCode) params.set("plant_code", opts.plantCode);
  const res = await fetch(getApiUrl(`/api/dashboard/igf-diario-grafica?${params.toString()}`), {
    headers: { Authorization: `Bearer ${opts.token}` },
  });
  const body = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as IgfDiarioGraficaResponse;
}

export type IgfDiarioMonthlyFinancials = {
  contract: "066";
  ventaKg: number | null;
  ventaTon: number | null;
  costoKg: number | null;
  fleteKg: number | null;
  margenKg: number | null;
  comDescKg: number | null;
  hgKg: number | null;
  hgDollar: number | null;
  hgPct: number | null;
  operativosImporte: number | null;
  gastoCorporativoImporte: number | null;
  inversionesImporte: number | null;
  impuestosFederalesImporte: number | null;
  corporativosImporte: number | null;
  impuestoKg: number | null;
  gastoImporte: number | null;
};

export type IgfDiarioAcumuladoRow = {
  plant_code: string;
  empresa: string;
  canon?: string;
  igf_label?: string;
  margen: number | null;
  hg: number | null;
  financials?: IgfDiarioMonthlyFinancials | null;
  missing?: string[];
  missing_components?: { margen?: string[]; hg?: string[] };
};

export async function fetchIgfDiarioAcumulado(opts: {
  token: string;
  year: number;
  month: number;
  uploadDay?: string | null;
  versionAsOfCorte?: boolean;
}): Promise<{ ok: boolean; year: number; month: number; corte_ymd: string | null; rows: IgfDiarioAcumuladoRow[] }> {
  const up = (opts.uploadDay || "").trim();
  const params = new URLSearchParams({
    year: String(opts.year),
    month: String(opts.month),
  });
  if (/^\d{4}-\d{2}-\d{2}$/.test(up)) params.set("upload_day", up);
  if (opts.versionAsOfCorte && /^\d{4}-\d{2}-\d{2}$/.test(up)) params.set("version_as_of_corte", "1");
  const res = await fetch(getApiUrl(`/api/dashboard/igf-diario-acumulado?${params.toString()}`), {
    headers: { Authorization: `Bearer ${opts.token}` },
  });
  const body = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as { ok: boolean; year: number; month: number; corte_ymd: string | null; rows: IgfDiarioAcumuladoRow[] };
}

export type IgfDiarioGastoManual = {
  plant_code: string;
  year: number;
  month: number;
  operativos: number | null;
  corporativos: number | null;
  updated_at?: string | null;
  updated_by?: string | null;
};

export async function fetchIgfDiarioGastosManuales(opts: {
  token: string;
  year: number;
  month: number;
}): Promise<{ ok: boolean; year: number; month: number; rows: IgfDiarioGastoManual[] }> {
  const params = new URLSearchParams({
    year: String(opts.year),
    month: String(opts.month),
  });
  const res = await fetch(getApiUrl(`/api/dashboard/igf-diario-gastos-manuales?${params.toString()}`), {
    headers: { Authorization: `Bearer ${opts.token}` },
  });
  const body = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as { ok: boolean; year: number; month: number; rows: IgfDiarioGastoManual[] };
}

export async function patchIgfDiarioGastosManuales(
  token: string,
  body: {
    year: number;
    month: number;
    plant_code: string;
    operativos?: number | null;
    corporativos?: number | null;
  }
): Promise<{ ok: boolean; deleted: boolean; row: IgfDiarioGastoManual | null; plant_code: string }> {
  const payload: {
    year: number;
    month: number;
    plant_code: string;
    operativos?: number | null;
    corporativos?: number | null;
  } = {
    year: body.year,
    month: body.month,
    plant_code: body.plant_code,
  };
  if (body.operativos !== undefined) payload.operativos = body.operativos;
  if (body.corporativos !== undefined) payload.corporativos = body.corporativos;
  const res = await fetch(getApiUrl("/api/dashboard/igf-diario-gastos-manuales"), {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const parsed = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((parsed as { error?: string }).error || `HTTP ${res.status}`);
  return parsed as { ok: boolean; deleted: boolean; row: IgfDiarioGastoManual | null; plant_code: string };
}

export type IgfDiarioGastoDesgloseComponentes = {
  gasto_corporativo: number | null;
  inversiones: number | null;
  impuestos_federales: number | null;
  presupuesto_nomina_gastos: number | null;
  presupuesto_imss_sua: number | null;
  extraordinarios: number | null;
  provisiones_planta: number | null;
};

export type PresupuestoImportPreview = {
  ok: boolean; plant_code: string; desde: string; hasta: string; dias: number; preview_token: string;
  months: { year: number; month: number; concepts: { key: string; label: string; anterior_ventana: number | null; nuevo_ventana: number; mensual_anterior: number | null; mensual_nuevo: number }[] }[];
  days: { fecha: string; values: Record<string, number> }[];
};

export async function importIgfPresupuesto(token: string, body: {
  action: "preview" | "save"; plant_code: string; desde: string; hasta: string; file_base64: string; preview_token?: string;
}): Promise<PresupuestoImportPreview> {
  const response = await fetch(getApiUrl("/api/dashboard/igf-presupuesto-import"), {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const parsed = await response.json().catch(() => ({ error: response.statusText }));
  if (!response.ok) throw new Error(parsed.error || "No se pudo importar el presupuesto");
  return parsed;
}

export type IgfDiarioGastoDesglose = {
  plant_code: string;
  year: number;
  month: number;
  componentes: IgfDiarioGastoDesgloseComponentes;
  corporativos_desglosados: boolean;
  operativos_desglosados: boolean;
  corporativos_total_desglose: number | null;
  operativos_total_desglose: number | null;
};

export async function fetchIgfDiarioGastosDesglose(opts: {
  token: string;
  year: number;
  month: number;
}): Promise<{ ok: boolean; year: number; month: number; rows: IgfDiarioGastoDesglose[] }> {
  const params = new URLSearchParams({
    year: String(opts.year),
    month: String(opts.month),
  });
  const res = await fetch(getApiUrl(`/api/dashboard/igf-diario-gastos-desglose?${params.toString()}`), {
    headers: { Authorization: `Bearer ${opts.token}` },
  });
  const body = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as { ok: boolean; year: number; month: number; rows: IgfDiarioGastoDesglose[] };
}

export async function patchIgfDiarioGastosDesglose(
  token: string,
  body: {
    year: number;
    month: number;
    plant_code: string;
    group: "corporativos" | "operativos";
    gasto_corporativo?: number;
    inversiones?: number;
    impuestos_federales?: number;
    presupuesto_nomina_gastos?: number;
    presupuesto_imss_sua?: number;
    extraordinarios?: number;
    provisiones_planta?: number;
  }
): Promise<{ ok: boolean; plant_code: string; row: IgfDiarioGastoDesglose }> {
  const res = await fetch(getApiUrl("/api/dashboard/igf-diario-gastos-desglose"), {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const parsed = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((parsed as { error?: string }).error || `HTTP ${res.status}`);
  return parsed as { ok: boolean; plant_code: string; row: IgfDiarioGastoDesglose };
}

export type IgfDiarioGastoDistribucionDia = {
  fecha: string;
  habil: boolean;
  importe_asignado: number;
  manual: boolean;
  editable: boolean;
};

export type IgfDiarioGastoDistribucion = {
  ok: boolean;
  error: string | null;
  year: number;
  month: number;
  plant_code: string;
  concepto: string;
  monthly_amount: number;
  business_days: number;
  manual_assigned: number;
  remaining_amount: number;
  remaining_business_days: number;
  remaining_average: number | null;
  initial_average: number | null;
  days: IgfDiarioGastoDistribucionDia[];
};

export async function fetchIgfDiarioGastosDistribucion(opts: {
  token: string;
  year: number;
  month: number;
  plant_code: string;
  concepto: string;
}): Promise<IgfDiarioGastoDistribucion> {
  const params = new URLSearchParams({
    year: String(opts.year),
    month: String(opts.month),
    plant_code: opts.plant_code,
    concepto: opts.concepto,
  });
  const res = await fetch(getApiUrl(`/api/dashboard/igf-diario-gastos-distribucion?${params.toString()}`), {
    headers: { Authorization: `Bearer ${opts.token}` },
  });
  const body = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as IgfDiarioGastoDistribucion;
}

export async function patchIgfDiarioGastosDistribucion(
  token: string,
  body: {
    year: number;
    month: number;
    plant_code: string;
    concepto: string;
    fecha: string;
    importe: number | null;
  }
): Promise<IgfDiarioGastoDistribucion> {
  const res = await fetch(getApiUrl("/api/dashboard/igf-diario-gastos-distribucion"), {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const parsed = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((parsed as { error?: string }).error || `HTTP ${res.status}`);
  return parsed as IgfDiarioGastoDistribucion;
}

export type IgfDiarioMargenDia = {
  fecha: string;
  precio: number | null;
  precio_automatico: number | null;
  precio_manual: boolean;
  costo_kg: number | null;
  costo_automatico: number | null;
  costo_manual: boolean;
  flete_kg: number | null;
  flete_automatico: number | null;
  flete_manual: boolean;
  margen_bruto: number | null;
  editable: boolean;
};

export type IgfDiarioMargenDetalle = {
  ok: boolean;
  year: number;
  month: number;
  plant_code: string;
  corte: string;
  days: IgfDiarioMargenDia[];
};

export async function fetchIgfDiarioMargenDiario(opts: {
  token: string;
  year: number;
  month: number;
  plant_code: string;
  upload_day: string;
  version_as_of_corte?: boolean;
}): Promise<IgfDiarioMargenDetalle> {
  const params = new URLSearchParams({
    year: String(opts.year),
    month: String(opts.month),
    plant_code: opts.plant_code,
    upload_day: opts.upload_day,
  });
  if (opts.version_as_of_corte) params.set("version_as_of_corte", "1");
  const res = await fetch(getApiUrl(`/api/dashboard/igf-diario-margen-diario?${params.toString()}`), {
    headers: { Authorization: `Bearer ${opts.token}` },
  });
  const body = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as IgfDiarioMargenDetalle;
}

export async function patchIgfDiarioMargenDiario(
  token: string,
  body: {
    year: number;
    month: number;
    plant_code: string;
    upload_day: string;
    changes: Array<{ fecha: string; precio?: number | null; costo_kg?: number | null; flete_kg?: number | null }>;
  }
): Promise<{ ok: boolean; plant_code: string }> {
  const res = await fetch(getApiUrl("/api/dashboard/igf-diario-margen-diario"), {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const parsed = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error((parsed as { error?: string }).error || `HTTP ${res.status}`);
  return parsed as { ok: boolean; plant_code: string };
}

/** Descarga Excel Clasificación de apoyos (hoja COMPARATIVOS). */
export async function downloadClasificacionApoyosExcel(
  token: string,
  mesA: string,
  mesB: string,
  plantaId?: number | null,
  privClave?: string | null
): Promise<void> {
  const base = getApiUrl("/api/dashboard/clasificacion-apoyos-excel");
  const plantaQ =
    plantaId != null && Number.isFinite(plantaId) ? `&planta_id=${encodeURIComponent(String(plantaId))}` : "";
  const privQ =
    privClave && String(privClave).trim() !== ""
      ? `&priv_clave=${encodeURIComponent(String(privClave).trim())}`
      : "";
  const url = `${base}?mes_a=${encodeURIComponent(mesA)}&mes_b=${encodeURIComponent(mesB)}${plantaQ}${privQ}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") || "";
  const m = /filename="?([^"]+)"?/i.exec(cd);
  const filename = m?.[1] || `Clasificacion_Apoyos_${mesA}_vs_${mesB}.xlsx`;
  const a = document.createElement("a");
  const href = URL.createObjectURL(blob);
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

/** Descarga Excel Taller por AT. priv_clave opcional (Tomza-Priv) → incluye privados. */
export async function downloadTallerAtExcel(
  token: string,
  mesDesde: string,
  mesHasta: string,
  plantaId?: number | null,
  privClave?: string | null
): Promise<void> {
  const base = getApiUrl("/api/dashboard/taller-at-excel");
  const plantaQ =
    plantaId != null && Number.isFinite(plantaId) ? `&planta_id=${encodeURIComponent(String(plantaId))}` : "";
  const privQ =
    privClave && String(privClave).trim() !== ""
      ? `&priv_clave=${encodeURIComponent(String(privClave).trim())}`
      : "";
  const url = `${base}?mes_desde=${encodeURIComponent(mesDesde)}&mes_hasta=${encodeURIComponent(mesHasta)}${plantaQ}${privQ}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") || "";
  const m = /filename="?([^"]+)"?/i.exec(cd);
  const filename = m?.[1] || `Taller_AT_${mesDesde}_${mesHasta}.xlsx`;
  const a = document.createElement("a");
  const href = URL.createObjectURL(blob);
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export type CategoriaRangoExcel = "GASTOS" | "INVERSIONES";

/** Descarga Excel GASTOS/INVERSIONES. priv_clave opcional (Tomza-Priv) → incluye privados. */
export async function downloadCategoriaRangoExcel(
  token: string,
  categoria: CategoriaRangoExcel,
  mesDesde: string,
  mesHasta: string,
  plantaId?: number | null,
  privClave?: string | null
): Promise<void> {
  const base = getApiUrl("/api/dashboard/categoria-rango-excel");
  const plantaQ =
    plantaId != null && Number.isFinite(plantaId) ? `&planta_id=${encodeURIComponent(String(plantaId))}` : "";
  const privQ =
    privClave && String(privClave).trim() !== ""
      ? `&priv_clave=${encodeURIComponent(String(privClave).trim())}`
      : "";
  const url = `${base}?categoria=${encodeURIComponent(categoria)}&mes_desde=${encodeURIComponent(mesDesde)}&mes_hasta=${encodeURIComponent(mesHasta)}${plantaQ}${privQ}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") || "";
  const m = /filename="?([^"]+)"?/i.exec(cd);
  const filename = m?.[1] || `${categoria}_${mesDesde}_${mesHasta}.xlsx`;
  const a = document.createElement("a");
  const href = URL.createObjectURL(blob);
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export type ClasificacionColumnMap = {
  concepto: string;
  importe: string;
  unidad: string;
  beneficiario: string;
  mayor: string;
  preventivo: string;
  pasivo: string;
  fecha: string;
  banco: string;
  cuenta_bancaria: string;
};

export type ClasificacionSheetInspect = {
  sheetName: string;
  titleHint: string | null;
  listadoHint: string | null;
  suggestedCategoria: string | null;
  suggestedPlantaId: number | null;
  suggestedPlantaClave: string | null;
  suggestedPlantaTitle: string | null;
  headerRow: number | null;
  headers: Array<{ col: string; index: number; label: string; field: string | null }>;
  suggestedColumns: ClasificacionColumnMap;
};

export type ClasificacionPlantaOption = {
  clave: string;
  title: string;
  id: number;
  ids: number[];
};

export type ClasificacionInspectResult = {
  ok: boolean;
  sheets: ClasificacionSheetInspect[];
  plantas: ClasificacionPlantaOption[];
};

export type ClasificacionSheetConfig = {
  sheetName: string;
  enabled: boolean;
  planta_id: number | null;
  categoria: string;
  columns: ClasificacionColumnMap;
};

export type ClasificacionCompararItem = {
  source?: string;
  sheet?: string;
  categoria?: string;
  planta_clave?: string | null;
  planta_title?: string | null;
  planta_id?: number | null;
  planta_ids?: number[];
  concepto?: string;
  importe?: number | null;
  unidad?: string | null;
  beneficiario?: string | null;
  banco?: string | null;
  cuenta_bancaria?: string | null;
  subcategoria?: string | null;
  folio_id?: number | null;
  numero_folio?: string | null;
  estatus?: string | null;
  match_key?: string;
  row_excel?: number;
  motivo?: string;
  importe_dashboard?: number | null;
  ambiguous?: boolean;
};

export type ClasificacionPosibleDuplicado = {
  score: number;
  categoria?: string;
  planta_clave?: string | null;
  planta_id?: number | null;
  unidad?: string | null;
  concepto_excel?: string;
  concepto_dashboard?: string;
  importe_excel?: number | null;
  importe_dashboard?: number | null;
  folio_id?: number | null;
  numero_folio?: string | null;
  estatus?: string | null;
  sheet?: string;
  row_excel?: number;
  subcategoria?: string | null;
  beneficiario?: string | null;
  banco?: string | null;
  cuenta_bancaria?: string | null;
  motivo?: string;
  excel?: ClasificacionCompararItem;
  dashboard?: ClasificacionCompararItem;
};

export type ClasificacionCompararResult = {
  ok: boolean;
  mes_cargo: string;
  sheets: string[];
  excel_count: number;
  excel_rechazos_count?: number;
  dashboard_count: number;
  matched_count: number;
  missing_in_dashboard: ClasificacionCompararItem[];
  missing_in_excel: ClasificacionCompararItem[];
  posibles_duplicados: ClasificacionPosibleDuplicado[];
  rechazos_cdjz: ClasificacionCompararItem[];
  warnings?: string[];
};

/** Inspecciona hojas del Excel y sugiere planta / categoría / columnas. */
export async function postClasificacionCompararInspeccionar(
  token: string,
  params: { fileBase64: string }
): Promise<ClasificacionInspectResult> {
  return apiFetch("/api/dashboard/clasificacion-comparar/inspeccionar", {
    method: "POST",
    token,
    body: JSON.stringify({ fileBase64: params.fileBase64 }),
  });
}

/** Analiza Excel vs dashboard del mes usando configuración explícita por hoja. */
export async function postClasificacionComparar(
  token: string,
  params: {
    fileBase64: string;
    mes_cargo: string;
    sheetConfigs: ClasificacionSheetConfig[];
  }
): Promise<ClasificacionCompararResult> {
  return apiFetch("/api/dashboard/clasificacion-comparar", {
    method: "POST",
    token,
    body: JSON.stringify({
      fileBase64: params.fileBase64,
      mes_cargo: params.mes_cargo,
      sheetConfigs: params.sheetConfigs,
    }),
  });
}

export async function postClasificacionCompararAgregar(
  token: string,
  params: { mes_cargo: string; item: ClasificacionCompararItem }
): Promise<{ ok: boolean; id: number; numero_folio: string; mes_cargo: string }> {
  return apiFetch("/api/dashboard/clasificacion-comparar/agregar", {
    method: "POST",
    token,
    body: JSON.stringify({
      mes_cargo: params.mes_cargo,
      item: {
        planta_id: params.item.planta_id,
        categoria: params.item.categoria,
        concepto: params.item.concepto,
        importe: params.item.importe,
        unidad: params.item.unidad,
        subcategoria: params.item.subcategoria,
        beneficiario: params.item.beneficiario,
      },
    }),
  });
}

export async function postClasificacionCompararRechazar(
  token: string,
  folioId: number,
  motivo?: string | null
): Promise<{ ok: boolean; folio_id: number; mes_cargo: null }> {
  return apiFetch("/api/dashboard/clasificacion-comparar/rechazar", {
    method: "POST",
    token,
    body: JSON.stringify({ folio_id: folioId, motivo: motivo || null }),
  });
}

/** Confirma «es el mismo»: asegura mes_cargo y mueve a Carro si está antes de Depósito y cierre. */
export async function postClasificacionCompararConfirmarMismo(
  token: string,
  params: { folio_id: number; mes_cargo: string }
): Promise<{
  ok: boolean;
  folio_id: number;
  numero_folio?: string;
  mes_cargo: string;
  estatus: string;
  movido_a_carro: boolean;
  etapa?: string;
}> {
  return apiFetch("/api/dashboard/clasificacion-comparar/confirmar-mismo", {
    method: "POST",
    token,
    body: JSON.stringify({
      folio_id: params.folio_id,
      mes_cargo: params.mes_cargo,
    }),
  });
}

/** «Son distintos»: crea folio nuevo en Carro de compra con datos del Excel. */
export async function postClasificacionCompararSonDistintos(
  token: string,
  params: { mes_cargo: string; item: ClasificacionCompararItem }
): Promise<{
  ok: boolean;
  id: number;
  numero_folio: string;
  mes_cargo: string;
  estatus: string;
}> {
  return apiFetch("/api/dashboard/clasificacion-comparar/son-distintos", {
    method: "POST",
    token,
    body: JSON.stringify({
      mes_cargo: params.mes_cargo,
      item: {
        planta_id: params.item.planta_id,
        categoria: params.item.categoria,
        concepto: params.item.concepto,
        importe: params.item.importe,
        unidad: params.item.unidad,
        subcategoria: params.item.subcategoria,
        beneficiario: params.item.beneficiario,
        banco: params.item.banco,
        cuenta_bancaria: params.item.cuenta_bancaria,
      },
    }),
  });
}

export type ClasificacionCatKey = "gastos" | "inversiones" | "taller" | "total";

export type ClasificacionPlantaRow = {
  key: string;
  label: string;
  ids: number[];
  a: { gastos: number; inversiones: number; taller: number; total: number };
  b: { gastos: number; inversiones: number; taller: number; total: number };
  diff: number;
};

export type ClasificacionApoyosData = {
  ok: boolean;
  mes_a: string;
  mes_b: string;
  mes_a_label: string;
  mes_b_label: string;
  vs_label: string;
  plantas: ClasificacionPlantaRow[];
  totales: {
    a: { gastos: number; inversiones: number; taller: number; total: number };
    b: { gastos: number; inversiones: number; taller: number; total: number };
    diff: number;
  };
  diffs_categoria: { gastos: number; inversiones: number; taller: number; total: number };
};

export function fetchClasificacionApoyos(
  token: string,
  mesA: string,
  mesB: string,
  plantaId?: number | null,
  privClave?: string | null
): Promise<ClasificacionApoyosData> {
  const params: Record<string, string> = { mes_a: mesA, mes_b: mesB };
  if (plantaId != null && Number.isFinite(plantaId)) params.planta_id = String(plantaId);
  if (privClave && String(privClave).trim() !== "") params.priv_clave = String(privClave).trim();
  return apiFetch("/api/dashboard/clasificacion-apoyos", {
    token,
    params,
    cache: "no-store",
  });
}

export type ClasificacionDetalleFolio = {
  id: number;
  numero_folio: string;
  folio_codigo: string;
  importe: number | null;
  estatus: string | null;
  mes_cargo: string | null;
  categoria: string | null;
  categoria_norm: string | null;
  subcategoria: string | null;
  beneficiario: string | null;
  concepto: string | null;
  planta_nombre: string | null;
};

export function fetchClasificacionApoyosDetalle(
  token: string,
  params: {
    mes: string;
    planta: string;
    categoria: "GASTOS" | "INVERSIONES" | "TALLER" | "TOTAL";
    privClave?: string | null;
  }
): Promise<{
  ok: boolean;
  mes: string;
  mes_label: string;
  planta: string;
  categoria: string;
  count: number;
  total: number;
  folios: ClasificacionDetalleFolio[];
}> {
  const q: Record<string, string> = {
    mes: params.mes,
    planta: params.planta,
    categoria: params.categoria,
  };
  if (params.privClave && String(params.privClave).trim() !== "") {
    q.priv_clave = String(params.privClave).trim();
  }
  return apiFetch("/api/dashboard/clasificacion-apoyos/detalle", {
    token,
    params: q,
    cache: "no-store",
  });
}

export type IgfMetaVersionItem = {
  id: number;
  version_number: number;
  is_current: boolean;
  created_at?: string;
};

export function fetchIgfMetaVersions(
  token: string,
  year: number,
  month: number
): Promise<{ ok: boolean; year: number; month: number; versions: IgfMetaVersionItem[] }> {
  return apiFetch("/api/dashboard/igf-meta-versions", {
    token,
    params: { year: String(year), month: String(month) },
    cache: "no-store",
  });
}

/** Descarga Excel IGF META (hoja META) para año/mes/versión indicados. */
export function getIgfMetaExcelDownloadUrl(
  token: string,
  year: number,
  month: number,
  versionNumber: number
): string {
  const base = getApiUrl("/api/dashboard/igf-meta-excel");
  return `${base}?year=${year}&month=${month}&version_number=${versionNumber}&t=${encodeURIComponent(token)}`;
}

/** Buffer .xlsx IGF META + EVALUACION (mismo archivo que el botón Evaluacion). */
export async function fetchIgfMetaExcelBuffer(
  token: string,
  year: number,
  month: number,
  versionNumber: number
): Promise<ArrayBuffer> {
  const url = getIgfMetaExcelDownloadUrl(token, year, month, versionNumber);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok || ct.includes("application/json")) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || res.statusText || "Error META Excel");
  }
  return res.arrayBuffer();
}

export type IgfMetahgLine = {
  categoria: string;
  prom: number | null;
  kilos: number | null;
  comision: number | null;
  total: number | null;
  pct: number | null;
  kilos_h: number | null;
  is_total_row: boolean;
};

export type IgfMetahgResponse = {
  ok: boolean;
  plant_code: string;
  empresa_label: string | null;
  year: number;
  month: number;
  version_number: number | null;
  lines: IgfMetahgLine[];
};

export function fetchIgfMetahg(
  token: string,
  empresa: string,
  year: number,
  month: number
): Promise<IgfMetahgResponse> {
  return apiFetch<IgfMetahgResponse>("/api/dashboard/igf-metahg", {
    token,
    params: {
      empresa,
      year: String(year),
      month: String(month),
    },
    cache: "no-store",
  });
}

/** Versión META a usar en export combinado: actual o la más reciente. */
export function pickIgfMetaVersionNumber(versions: IgfMetaVersionItem[]): number | null {
  if (!versions.length) return null;
  const cur = versions.find((v) => v.is_current);
  if (cur) return cur.version_number;
  return versions.reduce((max, v) => Math.max(max, v.version_number), versions[0].version_number);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string; params?: Record<string, string> } = {}
): Promise<T> {
  const { token, params, ...init } = options;
  let url = getApiUrl(path);
  const q = new URLSearchParams(params).toString();
  if (q) url += (url.includes("?") ? "&" : "?") + q;
  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string>),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

// ===========================
// Action Register (Acciones)
// ===========================

export type ActionRegisterTema =
  | "Contrataciones"
  | "Mantenimiento"
  | "General"
  | "Clientes"
  | "Apoyos"
  | "Licencias"
  | "Taller"
  | "Oficinas"
  | "Sistema vs Incendio"
  | "ERP"
  | "Imagen Corporativa";

/** Catálogo canónico (alineado con lib/action-register-temas.js). */
export const ACTION_REGISTER_TEMAS: readonly ActionRegisterTema[] = [
  "Contrataciones",
  "Mantenimiento",
  "General",
  "Clientes",
  "Apoyos",
  "Licencias",
  "Taller",
  "Oficinas",
  "Sistema vs Incendio",
  "ERP",
  "Imagen Corporativa",
];

export interface ActionRegisterRevision {
  id: number;
  revision_date: string; // YYYY-MM-DD
}

export interface ActionRegisterItem {
  id: number;
  tema: ActionRegisterTema;
  parent_id: number | null;
  title: string;
  responsable: string;
  responsable_usuario_id?: number | null;
  due_date: string | null; // YYYY-MM-DD
  closed: boolean;
  position: number;
  attachments_count?: number;
  /** Indica que este item es una acción DICF inyectada (solo lectura). */
  dicf?: boolean;
  dicf_id?: number;
  dicf_public_code?: string;
  /** sin_compromiso | pendiente | vencido | compromiso_atrasado | hecho */
  dicf_estado?: string;
  dicf_grupo_tipo?: string;
  dicf_canal?: string;
  dicf_subcanal?: string;
  dicf_cliente_nombre?: string;
  dicf_planta_label?: string;
  dicf_compromiso_tarde?: boolean;
  dicf_resultado_cierre?: string | null;
}

export interface ActionRegisterAttachment {
  id: number;
  item_id: number;
  file_name: string;
  content_type: string;
  file_size_bytes: number;
  created_at: string;
}

export interface ActionRegisterRevisionNote {
  id: number;
  revision_id: number;
  body: string;
  author_name: string;
  created_at: string;
  attachments_count?: number;
}

export interface ActionRegisterNoteAttachment {
  id: number;
  note_id: number;
  file_name: string;
  content_type: string;
  file_size_bytes: number;
  created_at: string;
}

export interface ActionRegisterBoardResponse {
  temas: ActionRegisterTema[];
  revisions: ActionRegisterRevision[];
  /** cells[revisionId][tema] = items (incluye subacciones con parent_id) */
  cells: Record<string, Record<string, ActionRegisterItem[]>>;
  /** notes[revisionId] = comentarios del día de esa revisión */
  notes?: Record<string, ActionRegisterRevisionNote[]>;
}

export function fetchActionRegisterResponsables(
  token: string,
  planta_id: number
): Promise<{ usuarios: { id: number; nombre: string; puesto_nombre?: string | null; nombre_persona?: string | null; telefono?: string | null; rol_clave?: string; planta_id?: number | null }[] }> {
  return apiFetch("/api/action-register/responsables", { token, params: { planta_id: String(planta_id) } });
}

export function getActionRegisterExportUrl(token: string, planta_id: number): string {
  const base = getApiUrl("/api/action-register/export");
  return `${base}?planta_id=${encodeURIComponent(String(planta_id))}&t=${encodeURIComponent(token)}`;
}

export function getActionRegisterEvidenciasExportUrl(
  token: string,
  planta_id: number,
  year: number,
  month: number
): string {
  const base = getApiUrl("/api/action-register/export-evidencias");
  return `${base}?planta_id=${encodeURIComponent(String(planta_id))}&year=${year}&month=${month}&t=${encodeURIComponent(token)}`;
}

export function getActionRegisterEvidenciasProvinciaExportUrl(
  token: string,
  fechaInicio: string,
  fechaFin: string
): string {
  const base = getApiUrl("/api/action-register/export-evidencias-provincia");
  return `${base}?fecha_inicio=${encodeURIComponent(fechaInicio)}&fecha_fin=${encodeURIComponent(fechaFin)}&t=${encodeURIComponent(token)}`;
}

/** Buffer .xlsx EVIDENCIAS: una hoja por planta (provincia), rango de fechas. */
export async function fetchActionRegisterEvidenciasProvinciaBuffer(
  token: string,
  fechaInicio: string,
  fechaFin: string
): Promise<ArrayBuffer> {
  const url = getActionRegisterEvidenciasProvinciaExportUrl(token, fechaInicio, fechaFin);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok || ct.includes("application/json")) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || res.statusText || "Error EVIDENCIAS provincia");
  }
  return res.arrayBuffer();
}

/** Buffer .xlsx con hoja EVIDENCIAS del Action Register (solo mes calendario). */
export async function fetchActionRegisterEvidenciasBuffer(
  token: string,
  planta_id: number,
  year: number,
  month: number
): Promise<ArrayBuffer> {
  const url = getActionRegisterEvidenciasExportUrl(token, planta_id, year, month);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok || ct.includes("application/json")) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || res.statusText || "Error EVIDENCIAS Excel");
  }
  return res.arrayBuffer();
}

export function getActionRegisterDailyPdfUrl(token: string, planta_id: number, revision_id: number): string {
  const base = getApiUrl("/api/action-register/export-day-pdf");
  return `${base}?planta_id=${encodeURIComponent(String(planta_id))}&revision_id=${encodeURIComponent(String(revision_id))}&t=${encodeURIComponent(token)}`;
}

export function fetchActionRegisterBoard(token: string, planta_id: number): Promise<ActionRegisterBoardResponse> {
  return apiFetch<ActionRegisterBoardResponse>("/api/action-register/board", { token, params: { planta_id: String(planta_id) } });
}

export function fetchActionRegisterRevisions(token: string, planta_id: number): Promise<{ revisions: ActionRegisterRevision[] }> {
  return apiFetch<{ revisions: ActionRegisterRevision[] }>("/api/action-register/revisions", { token, params: { planta_id: String(planta_id) } });
}

export function createActionRegisterRevision(token: string, planta_id: number, revision_date: string): Promise<{ revision: ActionRegisterRevision }> {
  return apiFetch<{ revision: ActionRegisterRevision }>("/api/action-register/revisions", {
    token,
    method: "POST",
    body: JSON.stringify({ planta_id, revision_date }),
  });
}

export function createActionRegisterItem(
  token: string,
  input: {
    planta_id: number;
    revision_id: number;
    tema: ActionRegisterTema;
    parent_id?: number | null;
    title: string;
    responsable?: string;
    responsable_usuario_id?: number | null;
    due_date?: string | null;
  }
): Promise<{ item: ActionRegisterItem; notificacion?: { ok: boolean; error?: string } | null }> {
  return apiFetch<{ item: ActionRegisterItem; notificacion?: { ok: boolean; error?: string } | null }>("/api/action-register/items", {
    token,
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function addActionRegisterEntry(token: string, revision_id: number, item_id: number): Promise<{ ok: true; position: number }> {
  return apiFetch<{ ok: true; position: number }>("/api/action-register/entries", {
    token,
    method: "POST",
    body: JSON.stringify({ revision_id, item_id }),
  });
}

export function patchActionRegisterItem(
  token: string,
  id: number,
  patch: Partial<Pick<ActionRegisterItem, "title" | "responsable" | "responsable_usuario_id" | "due_date" | "closed">>
): Promise<{ item: Omit<ActionRegisterItem, "position"> & { position?: number } }> {
  return apiFetch<{ item: Omit<ActionRegisterItem, "position"> & { position?: number } }>(`/api/action-register/items/${id}`, {
    token,
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function fetchActionRegisterAttachments(
  token: string,
  itemId: number
): Promise<{ attachments: ActionRegisterAttachment[] }> {
  return apiFetch<{ attachments: ActionRegisterAttachment[] }>(`/api/action-register/items/${itemId}/attachments`, { token });
}

export function uploadActionRegisterAttachment(
  token: string,
  itemId: number,
  body: { fileBase64: string; fileName: string; contentType: string }
): Promise<{ attachment: ActionRegisterAttachment }> {
  return apiFetch<{ attachment: ActionRegisterAttachment }>(`/api/action-register/items/${itemId}/attachments`, {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deleteActionRegisterAttachment(
  token: string,
  attachmentId: number
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/api/action-register/attachments/${attachmentId}`, {
    token,
    method: "DELETE",
  });
}

export function getActionRegisterAttachmentUrl(token: string, attachmentId: number): string {
  const base = getApiUrl(`/api/action-register/attachments/${attachmentId}`);
  return `${base}?t=${encodeURIComponent(token)}`;
}

export function fetchActionRegisterRevisionNotes(
  token: string,
  revisionId: number
): Promise<{ notes: ActionRegisterRevisionNote[] }> {
  return apiFetch<{ notes: ActionRegisterRevisionNote[] }>(`/api/action-register/revisions/${revisionId}/notes`, { token });
}

export function createActionRegisterRevisionNote(
  token: string,
  revisionId: number,
  body: string
): Promise<{ note: ActionRegisterRevisionNote }> {
  return apiFetch<{ note: ActionRegisterRevisionNote }>(`/api/action-register/revisions/${revisionId}/notes`, {
    token,
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export function deleteActionRegisterRevisionNote(
  token: string,
  noteId: number
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/api/action-register/notes/${noteId}`, {
    token,
    method: "DELETE",
  });
}

export function patchActionRegisterRevisionNote(
  token: string,
  noteId: number,
  body: string
): Promise<{ note: ActionRegisterRevisionNote }> {
  return apiFetch<{ note: ActionRegisterRevisionNote }>(`/api/action-register/notes/${noteId}`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ body }),
  });
}

// ===========================
// Fotos de acciones DICF
// ===========================

export interface DicfAttachment {
  id: number;
  dicf_accion_id: number;
  file_name: string;
  content_type: string;
  file_size_bytes: number;
  created_at: string;
}

export function fetchDicfAttachments(
  token: string,
  dicfAccionId: number
): Promise<{ attachments: DicfAttachment[] }> {
  return apiFetch<{ attachments: DicfAttachment[] }>(`/api/dicf-acciones/${dicfAccionId}/attachments`, { token });
}

export function uploadDicfAttachment(
  token: string,
  dicfAccionId: number,
  body: { fileBase64: string; fileName: string; contentType: string }
): Promise<{ attachment: DicfAttachment }> {
  return apiFetch<{ attachment: DicfAttachment }>(`/api/dicf-acciones/${dicfAccionId}/attachments`, {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deleteDicfAttachment(
  token: string,
  attachmentId: number
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/api/dicf-attachments/${attachmentId}`, {
    token,
    method: "DELETE",
  });
}

export function getDicfAttachmentUrl(token: string, attachmentId: number): string {
  const base = getApiUrl(`/api/dicf-attachments/${attachmentId}`);
  return `${base}?t=${encodeURIComponent(token)}`;
}

// ===========================
// Fotos de comentarios del día (notas por revisión)
// ===========================

export function fetchActionRegisterNoteAttachments(
  token: string,
  noteId: number
): Promise<{ attachments: ActionRegisterNoteAttachment[] }> {
  return apiFetch<{ attachments: ActionRegisterNoteAttachment[] }>(`/api/action-register/notes/${noteId}/attachments`, { token });
}

export function uploadActionRegisterNoteAttachment(
  token: string,
  noteId: number,
  body: { fileBase64: string; fileName: string; contentType: string }
): Promise<{ attachment: ActionRegisterNoteAttachment }> {
  return apiFetch<{ attachment: ActionRegisterNoteAttachment }>(`/api/action-register/notes/${noteId}/attachments`, {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deleteActionRegisterNoteAttachment(
  token: string,
  attachmentId: number
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/api/action-register/note-attachments/${attachmentId}`, {
    token,
    method: "DELETE",
  });
}

export function getActionRegisterNoteAttachmentUrl(token: string, attachmentId: number): string {
  const base = getApiUrl(`/api/action-register/note-attachments/${attachmentId}`);
  return `${base}?t=${encodeURIComponent(token)}`;
}

export interface KanbanBoard {
  meta: { filters: unknown; role: string };
  etapas: string[];
  categorias: string[];
  board: {
    etapa: string;
    etapa_label?: string;
    etapa_icon?: string;
    stats: { count: number; total_mxn: number | null; avg_aging: number | null };
    plantas: {
      planta_id: number;
      planta_nombre: string;
      stats: { count: number; total_mxn: number; avg_aging: number | null };
      porCategoria: Record<string, FolioCard[]>;
    }[];
  }[];
}

export interface FolioCard {
  id: number;
  numero_folio: string;
  folio_codigo: string;
  planta_id: number | null;
  planta_nombre: string | null;
  beneficiario?: string | null;
  categoria: string | null;
  subcategoria: string | null;
  unidad: string | null;
  importe: number | null;
  estatus: string | null;
  descripcion: string;
  creado_en: string | null;
  aging: number | null;
  tiene_cotizacion?: boolean;
  solo_zp_ad?: boolean;
  por_recuperar?: boolean;
  prioridad?: string | null;
  mes_cargo?: string | null;
  proyecto_id?: number | null;
  proyecto_codigo?: string | null;
  proyecto_nombre?: string | null;
  prestamo_a_planta?: string | null;
  prestamo_siguiente_mes?: boolean;
  /** Suma de montos de facturas adjuntas (comprobado). */
  monto_comprobado?: number | null;
  /** Número de cheque (póliza / pago). */
  numero_cheque?: string | null;
  /** Etapa visual del kanban (ej. "Pendiente aprobación planta"). Solo en datos aplanados del resumen. */
  etapa_label?: string | null;
}

export interface Kpis {
  total_activos: number;
  total_mxn: number | null;
  pendientes_zp: number;
  avg_aging: number | null;
  top_planta: { nombre: string; count: number; total_mxn: number | null } | null;
  top_categoria: { nombre: string; count: number; total_mxn: number | null } | null;
  oldest: { folio_codigo: string; aging: number; etapa: string; planta: string | null } | null;
}

export interface DashboardFilters {
  plantas?: string;
  categorias?: string;
  etapas?: string;
  solo_activos?: string;
  mi_semana?: string;
  fecha_desde?: string;
  fecha_hasta?: string;
  /** Rango sobre folios.aprobado_en */
  fecha_aprob_desde?: string;
  fecha_aprob_hasta?: string;
  mes?: string;
  /** Meses YYYY-MM extra (csv) para ampliar ventana reciente (mes_cargo o creados). */
  meses_extra?: string;
  /** "1" = ventana reciente on (default); "0" = desactivada */
  ventana?: string;
}

export function fetchKanban(token: string, filters: DashboardFilters = {}): Promise<KanbanBoard> {
  const params: Record<string, string> = {};
  if (filters.plantas) params.planta_id = filters.plantas;
  if (filters.categorias) params.categoria = filters.categorias;
  if (filters.etapas) params.etapa = filters.etapas;
  if (filters.solo_activos === "1") params.solo_activos = "true";
  if (filters.mi_semana === "1") params.mi_semana = "true";
  if (filters.fecha_desde) params.fecha_desde = filters.fecha_desde;
  if (filters.fecha_hasta) params.fecha_hasta = filters.fecha_hasta;
  if (filters.fecha_aprob_desde) params.fecha_aprob_desde = filters.fecha_aprob_desde;
  if (filters.fecha_aprob_hasta) params.fecha_aprob_hasta = filters.fecha_aprob_hasta;
  if (filters.mes) params.mes = filters.mes;
  if (filters.meses_extra) params.meses_extra = filters.meses_extra;
  if (filters.ventana === "0") params.ventana = "0";
  else params.ventana = "1";
  return apiFetch<KanbanBoard>("/api/dashboard/kanban", { token, params });
}

export function fetchPlantas(token: string): Promise<{ plantas: { id: number; nombre: string }[] }> {
  return apiFetch<{ plantas: { id: number; nombre: string }[] }>("/api/dashboard/plantas", { token });
}

export type SehCategoria = "PLANTA" | "PIPAS" | "ESTACIONES" | "SISTEMA CONTRA INCENDIO";

export type SehComponente = "EXTINTOR" | "VALVULA" | "MANGUERA";

export interface SehItem {
  id?: number;
  planta_id?: number;
  categoria: SehCategoria | string;
  /** PLANTA / PIPAS / ESTACIONES */
  locacion?: string;
  descripcion?: string;
  componente?: SehComponente | string;
  /** Solo SISTEMA CONTRA INCENDIO */
  nombre?: string;
  vence: string | null;
  sort_order: number;
  has_foto?: boolean;
  foto_file_name?: string | null;
  /** Solo en PUT: imagen nueva en base64 (sin data: prefix o con él). */
  foto_base64?: string;
  foto_file_name_upload?: string;
  foto_content_type?: string;
  /** Solo en PUT: elimina la foto guardada del renglón. */
  clear_foto?: boolean;
}

export interface SehUltimaEdicion {
  updated_at?: string | null;
  updated_at_local?: string | null;
  updated_by: string;
  actor_id?: number | null;
}

export interface SehBoardResponse {
  planta_id: number;
  categorias: string[];
  componentes?: string[];
  items: SehItem[];
  ok?: boolean;
  ultima_edicion?: SehUltimaEdicion | null;
}

export function fetchSehBoard(token: string, plantaId: number): Promise<SehBoardResponse> {
  return apiFetch<SehBoardResponse>("/api/seh", {
    token,
    params: { planta_id: String(plantaId) },
  });
}

export function putSehBoard(
  token: string,
  plantaId: number,
  items: SehItem[],
  categorias?: string[]
): Promise<SehBoardResponse> {
  return apiFetch<SehBoardResponse>("/api/seh", {
    token,
    method: "PUT",
    body: JSON.stringify({
      planta_id: plantaId,
      items: items.map((it) => ({
        id: it.id,
        categoria: it.categoria,
        locacion: it.locacion,
        descripcion: it.descripcion,
        componente: it.componente,
        nombre: it.nombre,
        vence: it.vence,
        sort_order: it.sort_order,
        ...(it.foto_base64
          ? {
              foto_base64: it.foto_base64,
              foto_file_name: it.foto_file_name_upload || it.foto_file_name || "foto.jpg",
              foto_content_type: it.foto_content_type || "image/jpeg",
            }
          : it.clear_foto
            ? { clear_foto: true }
            : {}),
      })),
      ...(categorias && categorias.length > 0 ? { categorias } : {}),
    }),
  });
}

export function getSehEquipoFotoUrl(token: string, equipoId: number): string {
  const base = getApiUrl("/api/seh/foto");
  return `${base}?id=${encodeURIComponent(String(equipoId))}&t=${encodeURIComponent(token)}`;
}

// ===========================
// SEH · Carpetas legales
// ===========================

export type SehCarpetasLegalesEstatus = "vigente" | "en_tramite" | "na";

export interface SehCarpetasLegalesRowState {
  planta_id: number;
  doc_no: string;
  estatus: SehCarpetasLegalesEstatus | null;
  comentario: string;
  vencimiento: string | null;
  vencimiento_na: boolean;
  has_archivo: boolean;
  file_name: string | null;
  content_type: string | null;
  file_size_bytes: number | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

export function fetchSehCarpetasLegales(
  token: string,
  plantaId: number
): Promise<{ planta_id: number; rows: SehCarpetasLegalesRowState[] }> {
  return apiFetch("/api/seh/carpetas-legales", {
    token,
    params: { planta_id: String(plantaId) },
  });
}

export function putSehCarpetasLegalesEstatus(
  token: string,
  body: {
    planta_id: number;
    doc_no: string;
    estatus?: SehCarpetasLegalesEstatus | null;
    comentario?: string;
  }
): Promise<{ ok: boolean; row: SehCarpetasLegalesRowState }> {
  return apiFetch("/api/seh/carpetas-legales/estatus", {
    token,
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function putSehCarpetasLegalesVencimiento(
  token: string,
  body: {
    planta_id: number;
    doc_no: string;
    vencimiento?: string | null;
    vencimiento_na?: boolean;
  }
): Promise<{ ok: boolean; row: SehCarpetasLegalesRowState }> {
  return apiFetch("/api/seh/carpetas-legales/vencimiento", {
    token,
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function uploadSehCarpetasLegalesArchivo(
  token: string,
  body: {
    planta_id: number;
    doc_no: string;
    fileBase64: string;
    fileName: string;
    contentType?: string;
  }
): Promise<{ ok: boolean; row: SehCarpetasLegalesRowState }> {
  return apiFetch("/api/seh/carpetas-legales/archivo", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getSehCarpetasLegalesArchivoUrl(
  token: string,
  plantaId: number,
  docNo: string
): string {
  const base = getApiUrl("/api/seh/carpetas-legales/archivo");
  return `${base}?planta_id=${encodeURIComponent(String(plantaId))}&doc_no=${encodeURIComponent(docNo)}&t=${encodeURIComponent(token)}`;
}

export interface SehCumplimientoParte {
  complying: number;
  total: number;
  pct: number;
}

export interface SehCumplimientoAmbito {
  ambito: string;
  complying: number;
  total: number;
  pct: number;
  /** Puntos de OPERACIÓN (equipos con vencimiento vigente). */
  operacion?: SehCumplimientoParte;
  /** Puntos de REGULACIÓN (carpetas legales; solo aplica a PLANTA). */
  regulacion?: SehCumplimientoParte;
}

export interface SehCumplimientoResponse {
  planta_id: number | null;
  plantas_count: number;
  regulacion_catalog_total: number;
  ambitos: {
    planta: SehCumplimientoAmbito;
    estacion: SehCumplimientoAmbito;
    autotanque: SehCumplimientoAmbito;
  };
}

export function fetchSehCumplimiento(
  token: string,
  plantaId?: number
): Promise<SehCumplimientoResponse> {
  const params: Record<string, string> = {};
  if (plantaId != null) params.planta_id = String(plantaId);
  return apiFetch<SehCumplimientoResponse>("/api/seh/cumplimiento", { token, params });
}

export interface IgfForecastRow {
  empresa: string;
  venta_ton: number | null;
  margen_kg: number | null;
  com_desc_kg: number | null;
  gasto_kg: number | null;
  impuesto_kg: number | null;
  presupuesto_kg?: number | null;
  folios_aprob_zp_kg?: number | null;
  folios_carro_kg?: number | null;
  hg_pct?: number | null;
  hg_kg?: number | null;
  bancos_planta_kg?: number | null;
  provision_planta_kg?: number | null;
  deposito_cierre_kg?: number | null;
  util_oper_kg?: number | null;
  util_oper_importe?: number | null;
  gtos_apoyos_corp_kg?: number | null;
  bancos_corp_kg?: number | null;
  otros_programas_kg?: number | null;
  inversiones_kg?: number | null;
  resultado_final_kg?: number | null;
  resultado_final_importe?: number | null;
  /** Valores IGF crudos (última versión cargada) antes del recálculo en servidor; usados en comparación "mes anterior". */
  util_oper_kg_igf?: number | null;
  util_oper_importe_igf?: number | null;
  resultado_final_kg_igf?: number | null;
  resultado_final_importe_igf?: number | null;
  gasto_kg_igf?: number | null;
  [k: string]: string | number | null | undefined;
}

export interface IgfForecastResponse {
  year: number;
  month: number;
  version_id: number | null;
  version_number: number | null;
  /** true si se resolvió la versión con created_at ≤ fecha de corte. */
  version_as_of_corte?: boolean;
  /** Fecha (CDMX) de creación/carga de la versión usada. */
  version_created_at?: string | null;
  rows: IgfForecastRow[];
  totales: Record<string, number | null> | null;
  /** Si se pidió `include_mini=1` en GET /api/dashboard/igf-forecast (evita segunda petición al mini). */
  mini?: IgfForecastMiniResponse;
}

export interface PresupuestoDetalleItem {
  categoria: string;
  subcategoria: string;
  monto_aprobado: number;
}

export interface PresupuestoDetalleResponse {
  planta: string;
  periodo: string;
  detalle: PresupuestoDetalleItem[];
}

export function fetchPresupuestoDetalle(
  token: string,
  planta: string,
  periodo: string
): Promise<PresupuestoDetalleResponse> {
  return apiFetch<PresupuestoDetalleResponse>("/api/dashboard/presupuesto-detalle", {
    token,
    params: { planta, periodo },
  });
}

export type IgfFolioDetalleTipo = "aprob_zp" | "carro" | "deposito_cierre" | "inversiones";

export interface IgfFolioDetalleItem {
  id: number;
  numero_folio: string | null;
  folio_codigo: string | null;
  planta_id: number | null;
  planta_nombre: string | null;
  importe: number | null;
  estatus: string | null;
  categoria: string | null;
  subcategoria: string | null;
  descripcion: string;
  mes_cargo: string | null;
}

export interface IgfFolioDetalleResponse {
  empresa: string;
  periodo: string;
  tipo: IgfFolioDetalleTipo;
  folios: IgfFolioDetalleItem[];
}

export interface IgfForecastMiniRow {
  empresa: string;
  /** Código provincia (hoja Pronostico); null en fila Zona. */
  plant_code?: string | null;
  ventaTon: number | null;
  margen: number | null;
  comDesc: number | null;
  impuestos: number | null;
  hgKg: number | null;
  hgPct?: number | null;
  hgDollar?: number | null;
  octoberContract?: boolean;
  ingreso: number | null;
  operativos: number | null;
  corporativos: number | null;
  gasto: number | null;
  utilOperImporte: number | null;
  resultadoFinalImporte: number | null;
  operativosManual?: boolean;
  corporativosManual?: boolean;
}

export interface IgfForecastMiniResponse {
  ok: boolean;
  year: number;
  month: number;
  upload_day: string | null;
  rows: IgfForecastMiniRow[];
  zona: IgfForecastMiniRow | null;
}

export interface PronosticoDetalleDay {
  fecha: string;
  venta_ton: number | null;
  desc_ratio: number | null;
  selected: boolean;
}

/** Misma forma que la tabla «venta (ton)» de la hoja Pronostico en Excel. */
export interface PronosticoVentaSheetWeek {
  label: string;
  dow: (number | string | null)[];
  total_semana: number | string | null;
  /** Por columna DOW: hist | lookback | pending | "" (misma semántica que Excel amarillo/azul). */
  cell_bg?: ("hist" | "lookback" | "pending" | "")[];
  /** Días que entran en el cálculo del PROM (borde rojo). */
  prom_highlight?: boolean[];
  /** YYYY-MM-DD por columna (para clic = alternar inclusión en PROM). */
  cell_fecha?: (string | "")[];
}

export interface PronosticoVentaSheet {
  title: string;
  year_month: string;
  columns: string[];
  weeks: PronosticoVentaSheetWeek[];
  prom_mes_dow: (number | string)[];
  prom_mes_total: number;
  total_mes_dow: number[];
  total_mes_sum: number;
  por_comprar_dow: (number | string)[];
  por_comprar_sum: number;
  proy_dow: number[];
  proy_total_ton: number;
}

export interface PronosticoDetalleResponse {
  ok: boolean;
  plant_code: string;
  year: number;
  month: number;
  corte_day: string;
  lookback_start: string | null;
  lookback_end: string | null;
  /** Lunes ISO de la semana del inicio del lookback (celdas amarillas desde aquí hasta lookback_end). */
  lookback_visual_start?: string | null;
  days: PronosticoDetalleDay[];
  venta_sheet?: PronosticoVentaSheet;
  proy_venta_ton: number | null;
  proy_desc_kg: number | null;
  dow_headers?: string[];
}

export function fetchPronosticoDetalle(
  token: string,
  params: { year: number; month: number; plant_code: string; upload_day?: string }
): Promise<PronosticoDetalleResponse> {
  const p: Record<string, string> = {
    year: String(params.year),
    month: String(params.month),
    plant_code: params.plant_code,
  };
  if (params.upload_day) p.upload_day = params.upload_day;
  return apiFetch<PronosticoDetalleResponse>("/api/dashboard/pronostico-detalle", {
    token,
    params: p,
    cache: "no-store",
  });
}

export function postPronosticoDias(
  token: string,
  body: {
    year: number;
    month: number;
    plant_code: string;
    upload_day?: string;
    days: { fecha: string; selected: boolean }[];
  }
): Promise<{ ok: boolean; year: number; month: number; plant_code: string; corte_day: string }> {
  return apiFetch("/api/dashboard/pronostico-dias", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchIgfFoliosDetalle(
  token: string,
  params: { year: number; month: number; empresa: string; tipo: IgfFolioDetalleTipo }
): Promise<IgfFolioDetalleResponse> {
  return apiFetch<IgfFolioDetalleResponse>("/api/dashboard/igf-folios-detalle", {
    token,
    params: {
      year: String(params.year),
      month: String(params.month),
      empresa: params.empresa,
      tipo: params.tipo,
    },
    cache: "no-store",
  });
}

export function fetchIgfForecast(
  token: string,
  params?: {
    year?: number;
    month?: number;
    upload_day?: string;
    include_mini?: boolean;
    version_as_of_corte?: boolean;
  }
): Promise<IgfForecastResponse> {
  const p: Record<string, string> = {};
  if (params?.year != null) p.year = String(params.year);
  if (params?.month != null) p.month = String(params.month);
  if (params?.upload_day) p.upload_day = params.upload_day;
  if (params?.include_mini) p.include_mini = "1";
  if (params?.version_as_of_corte) p.version_as_of_corte = "1";
  return apiFetch<IgfForecastResponse>("/api/dashboard/igf-forecast", {
    token,
    params: Object.keys(p).length ? p : undefined,
    cache: "no-store",
  });
}

export function fetchIgfForecastMini(
  token: string,
  params?: { year?: number; month?: number; upload_day?: string; version_as_of_corte?: boolean },
  init?: { signal?: AbortSignal }
): Promise<IgfForecastMiniResponse> {
  const p: Record<string, string> = {};
  if (params?.year != null) p.year = String(params.year);
  if (params?.month != null) p.month = String(params.month);
  if (params?.upload_day) p.upload_day = params.upload_day;
  if (params?.version_as_of_corte) p.version_as_of_corte = "1";
  return apiFetch<IgfForecastMiniResponse>("/api/dashboard/igf-forecast-mini", {
    token,
    params: Object.keys(p).length ? p : undefined,
    cache: "no-store",
    signal: init?.signal,
  });
}

export function fetchArrLastUploadDay(
  token: string,
  params: { year: number; month: number }
): Promise<{ ok: boolean; year: number; month: number; upload_day: string | null }> {
  return apiFetch("/api/arr/last-upload-day", {
    token,
    params: { year: String(params.year), month: String(params.month) },
    cache: "no-store",
  });
}

export type ArrVentaSerieRange = "1d" | "5d" | "1m" | "3m" | "ytd" | "1a" | "5a" | "todo";
export type ArrVentaSerieCanal = "casa" | "comisionista" | "ambos";

export interface ArrVentaSeriePoint {
  fecha: string;
  venta_ton: number;
  descuento_mxn?: number;
  descuento_kg?: number | null;
  casa_ton?: number;
  comisionista_ton?: number;
  casa_descuento?: number;
  comisionista_descuento?: number;
}

export type ArrVentaClienteTopTipo = "nuevo" | "perdido" | "aumento" | "disminucion" | "sin_cambio";

export interface ArrVentaClienteComentario {
  body: string;
  author_name?: string;
  created_at?: string;
}

export interface ArrVentaClienteTop {
  cliente: string;
  venta_ton_actual: number;
  venta_ton_prev: number;
  delta_ton: number;
  tipo: ArrVentaClienteTopTipo | string;
  comentarios?: ArrVentaClienteComentario[];
}

export interface ArrVentaSerieResponse {
  ok: boolean;
  empresa: string;
  plant_code: string;
  range: ArrVentaSerieRange | string;
  canal: ArrVentaSerieCanal | string;
  fecha_desde?: string;
  fecha_hasta?: string;
  fecha_prev_desde?: string;
  fecha_prev_hasta?: string;
  points: ArrVentaSeriePoint[];
  clientes_top?: ArrVentaClienteTop[];
  top_limit?: number;
  cliente_norm?: string | null;
}

export function fetchArrVentaSerie(
  token: string,
  params: {
    empresa: string;
    range: ArrVentaSerieRange;
    canal?: ArrVentaSerieCanal;
    cliente_norm?: string | null;
    provincia?: boolean;
    top_limit?: 6 | 15;
  },
  init?: { signal?: AbortSignal }
): Promise<ArrVentaSerieResponse> {
  const q: Record<string, string> = {
    empresa: params.empresa,
    range: params.range,
    canal: params.canal || "ambos",
  };
  if (params.cliente_norm) q.cliente_norm = params.cliente_norm;
  if (params.provincia) q.provincia = "1";
  if (params.top_limit) q.top_limit = String(params.top_limit);
  return apiFetch<ArrVentaSerieResponse>("/api/arr/venta-serie", {
    token,
    params: q,
    cache: "no-store",
    signal: init?.signal,
  });
}

export interface ArrClienteMesRow {
  planta: string;
  cliente: string;
  categoria: string;
  subcategoria: string;
  kg_real: number;
  kg_proyectado: number | null;
  descuento_mxn: number;
  descuento_kg: number | null;
  estatus: string;
  /** Acciones DICF abiertas (no cerradas / no hecho) asociadas al cliente. */
  acciones_abiertas?: number;
}

export interface ArrClientesMesResponse {
  ok: boolean;
  year: number;
  month: number;
  empresa: string;
  planta: string;
  historico: boolean;
  rows: ArrClienteMesRow[];
}

export type ArrAnnualCategoryClientRow = {
  last_purchase?: string | null;
  frequency_days?: number | null;
  client_state?: string | null;
  month_discount_kg?: number | null;
  last_purchase_discount_kg?: number | null;
  cutoff?: string;
  planta: string;
  subcategoria: string;
  cliente: string;
  ytd_prev_ton: number;
  ytd_curr_ton: number;
  delta_ton: number;
  movimiento: string;
  contribucion: number | null;
  comment: string;
};

export type ArrAnnualCategoryPayload = {
  ok: boolean;
  period_label: string;
  casa: {
    matrix: Array<{ planta: string; autotanque: number; portatil: number; carburacion: number; total: number }>;
    total: { planta: string; autotanque: number; portatil: number; carburacion: number; total: number };
    negative: ArrAnnualCategoryClientRow[];
    positive: ArrAnnualCategoryClientRow[];
  };
  comisionista: ArrAnnualCategoryPayload["casa"];
};

export function fetchArrAnnualCategoryAnalysis(
  token: string,
  year: number,
  month: number
): Promise<ArrAnnualCategoryPayload> {
  return apiFetch<ArrAnnualCategoryPayload>("/api/arr/annual-category-analysis", {
    token,
    params: { year: String(year), month: String(month) },
  });
}

/** Lista de clientes (kg, descuento, estatus) para una empresa/mes — fuente: hoja "Clientes desc mes" del Excel ARR Forecast. */
export function fetchArrClientesMes(
  token: string,
  params: { year: number; month: number; empresa: string; target_kg?: number },
  init?: { signal?: AbortSignal }
): Promise<ArrClientesMesResponse> {
  const q: Record<string, string> = {
    year: String(params.year),
    month: String(params.month),
    empresa: params.empresa,
  };
  if (params.target_kg != null && Number.isFinite(params.target_kg) && params.target_kg > 0) {
    q.target_kg = String(params.target_kg);
  }
  return apiFetch<ArrClientesMesResponse>("/api/dashboard/arr-clientes-mes", {
    token,
    params: q,
    cache: "no-store",
    signal: init?.signal,
  });
}

/** Escribe arr.forecast_mensual para todas las plantas provincia (mismo mes). Luego vuelve a cargar IGF con fetchIgfForecast. */
export function postForecastProvincia(
  token: string,
  payload: { year: number; month: number }
): Promise<{
  ok: boolean;
  year: number;
  month: number;
  plants: number;
  results: Array<{ plant_code: string; ok: boolean; error?: string }>;
}> {
  return apiFetch("/api/arr/forecast-provincia", {
    token,
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function patchIgfForecastHg(
  token: string,
  payload: {
    year: number;
    month: number;
    empresa: string;
    hg_pct?: number | null;
    hg_kg?: number | null;
    /** Mismo corte que GET / recalcular ARR; sin esto el servidor recalcula util con otro contexto de venta. */
    upload_day?: string | null;
    /** Usar última versión IGF con created_at ≤ upload_day. */
    version_as_of_corte?: boolean;
  }
): Promise<{ ok: boolean; empresa: string; year: number; month: number }> {
  return apiFetch<{ ok: boolean; empresa: string; year: number; month: number }>("/api/dashboard/igf-forecast", {
    token,
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export interface FolioLineaPayload {
  beneficiario?: string;
  concepto: string;
  importe: number;
}

export interface CrearFolioPayload {
  planta_id: number;
  proyecto_id?: number | null;
  /** Preferido: varias solicitudes; el importe del folio = suma. */
  lineas?: FolioLineaPayload[];
  beneficiario?: string;
  concepto?: string;
  importe?: number;
  categoria: string;
  subcategoria?: string;
  prioridad?: string;
  unidad?: string;
  estacion?: string;
  banco?: string;
  cuenta_bancaria?: string;
  /** Si true, el folio solo es visible para Director ZP y Asistente de Dirección; no se envían notificaciones Twilio excepto a ZP. */
  solo_zp_ad?: boolean;
  /** Opcional: asignar mes de cargo al crear (p. ej. desde COMPARAR/ACTUALIZAR). */
  mes_cargo?: string | null;
}

export type CrearFolioInitialValues = {
  beneficiario?: string | null;
  concepto?: string | null;
  importe?: number | string | null;
  categoria?: string | null;
  subcategoria?: string | null;
  unidad?: string | null;
  banco?: string | null;
  cuenta_bancaria?: string | null;
  mes_cargo?: string | null;
  planta_id?: number | null;
  planta_nombre?: string | null;
};

export function fetchProyectosPorPlanta(token: string, plantaId: number): Promise<{ proyectos: { id: number; codigo: string; nombre: string }[] }> {
  return apiFetch<{ proyectos: { id: number; codigo: string; nombre: string }[] }>("/api/dashboard/proyectos", {
    token,
    params: { planta_id: String(plantaId) },
  });
}

export interface CrearProyectoPayload {
  planta_id: number;
  nombre: string;
  descripcion?: string;
  fecha_inicio?: string;
  fecha_cierre_estimada?: string;
}

export function postCrearProyecto(token: string, payload: CrearProyectoPayload): Promise<{ id: number; codigo: string; planta_id: number; nombre: string }> {
  return apiFetch<{ id: number; codigo: string; planta_id: number; nombre: string }>("/api/proyectos", {
    token,
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postCrearFolio(token: string, payload: CrearFolioPayload): Promise<{ id: number; numero_folio: string; folio_codigo: string; planta_id: number }> {
  return apiFetch<{ id: number; numero_folio: string; folio_codigo: string; planta_id: number }>("/api/folios", {
    token,
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type DuplicadoCandidate = {
  id: number;
  numero_folio: string;
  folio_codigo: string;
  concepto: string;
  importe: number | null;
  estatus: string | null;
  mes_cargo: string | null;
  creado_en: string | null;
  score: number;
};

export type DuplicadoPair = {
  score: number;
  importe: number | null;
  a: Omit<DuplicadoCandidate, "importe" | "score"> & { importe?: number | null };
  b: Omit<DuplicadoCandidate, "importe" | "score"> & { importe?: number | null };
};

/** Alarma al crear: posibles duplicados mismo importe + concepto similar. */
export function postCheckDuplicadosFolio(
  token: string,
  payload: { planta_id: number; concepto: string; importe: number; meses?: number; umbral?: number }
): Promise<{ ok: boolean; alert: boolean; candidates: DuplicadoCandidate[]; umbral: number; meses: number; desde: string }> {
  return apiFetch("/api/folios/duplicados/check", {
    token,
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Cancelar folio → CANCELADO (p.ej. desde análisis de duplicados). */
export function postCancelarFolio(
  token: string,
  id: number,
  motivo?: string
): Promise<{ ok: boolean; estatus: string; already?: boolean }> {
  return apiFetch<{ ok: boolean; estatus: string; already?: boolean }>(`/api/folios/${id}/cancelar`, {
    token,
    method: "POST",
    body: JSON.stringify({ motivo: motivo || "Cancelado desde análisis de duplicados (dashboard)" }),
  });
}

/** Análisis de duplicados existentes por planta y rango de fechas de creación. */
export function fetchAnalisisDuplicados(
  token: string,
  params: { planta_id: number; meses?: number; desde?: string; hasta?: string; umbral?: number }
): Promise<{
  ok: boolean;
  planta_id: number;
  planta_nombre: string;
  desde: string;
  hasta: string | null;
  umbral: number;
  scanned: number;
  pairs_count: number;
  truncated: boolean;
  pairs: DuplicadoPair[];
}> {
  const q: Record<string, string> = { planta_id: String(params.planta_id) };
  if (params.meses != null) q.meses = String(params.meses);
  if (params.desde) q.desde = params.desde;
  if (params.hasta) q.hasta = params.hasta;
  if (params.umbral != null) q.umbral = String(params.umbral);
  return apiFetch("/api/folios/duplicados/analisis", { token, params: q });
}

export function fetchKpis(token: string, filters: DashboardFilters = {}): Promise<Kpis> {
  const params: Record<string, string> = {};
  if (filters.plantas) params.planta_id = filters.plantas;
  if (filters.solo_activos === "1") params.solo_activos = "true";
  if (filters.mi_semana === "1") params.mi_semana = "true";
  if (filters.fecha_desde) params.fecha_desde = filters.fecha_desde;
  if (filters.fecha_hasta) params.fecha_hasta = filters.fecha_hasta;
  if (filters.fecha_aprob_desde) params.fecha_aprob_desde = filters.fecha_aprob_desde;
  if (filters.fecha_aprob_hasta) params.fecha_aprob_hasta = filters.fecha_aprob_hasta;
  if (filters.mes) params.mes = filters.mes;
  if (filters.meses_extra) params.meses_extra = filters.meses_extra;
  if (filters.ventana === "0") params.ventana = "0";
  else params.ventana = "1";
  return apiFetch<Kpis>("/api/dashboard/kpis", { token, params });
}

export function fetchFolio(token: string, id: number): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>(`/api/folios/${id}`, { token });
}

export function postAprobarFolio(token: string, id: number): Promise<{ ok: boolean; estatus: string }> {
  return apiFetch<{ ok: boolean; estatus: string }>(`/api/folios/${id}/aprobar`, { token, method: "POST" });
}

/** Aprobar etapa Comprobaciones → Evidencias. */
export function postAprobarComprobaciones(
  token: string,
  id: number
): Promise<{ ok: boolean; estatus: string }> {
  return apiFetch<{ ok: boolean; estatus: string }>(`/api/folios/${id}/aprobar-comprobaciones`, {
    token,
    method: "POST",
  });
}

/** Avanzar folio: Carro → Cuenta de fondos → Cheque Generado. */
export function postAvanzarEtapaFolio(
  token: string,
  id: number,
  destino: "CUENTA_FONDOS" | "CHEQUE_GENERADO"
): Promise<{ ok: boolean; estatus: string }> {
  return apiFetch<{ ok: boolean; estatus: string }>(`/api/folios/${id}/avanzar-etapa`, {
    token,
    method: "POST",
    body: JSON.stringify({ destino }),
  });
}

/** Arrastrar folio a cualquier etapa visual (solo AD / ZP). */
export function postMoverEtapaFolio(
  token: string,
  id: number,
  etapa: string
): Promise<{ ok: boolean; estatus: string; etapa: string; unchanged?: boolean }> {
  return apiFetch<{ ok: boolean; estatus: string; etapa: string; unchanged?: boolean }>(
    `/api/folios/${id}/mover-etapa`,
    {
      token,
      method: "POST",
      body: JSON.stringify({ etapa }),
    }
  );
}

export function postRegresarFolioAZp(token: string, id: number): Promise<{ ok: boolean; estatus: string }> {
  return apiFetch<{ ok: boolean; estatus: string }>(`/api/folios/${id}/regresar-zp`, { token, method: "POST" });
}

export function fetchTimeline(token: string, id: number): Promise<{ events: { estatus: string; comentario: string; actor_telefono: string | null; actor_rol: string | null; creado_en: string }[] }> {
  return apiFetch(`/api/folios/${id}/timeline`, { token });
}

export type FolioComentario = {
  id: number;
  folio_id: number;
  numero_folio: string;
  body: string;
  actor_telefono: string;
  actor_rol: string;
  created_at: string;
};

export function fetchFolioComentarios(
  token: string,
  id: number
): Promise<{ folio_id: number; numero_folio: string; comentarios: FolioComentario[] }> {
  return apiFetch(`/api/folios/${id}/comentarios`, { token });
}

export function postFolioComentario(
  token: string,
  id: number,
  body: string
): Promise<{ ok: boolean; folio_id: number; numero_folio: string; body: string }> {
  return apiFetch(`/api/folios/${id}/comentarios`, {
    token,
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export function fetchMedia(token: string, id: number): Promise<{ items: { id: number; tipo: string; status: string; file_name: string | null; subido_en: string; monto?: number | null }[] }> {
  return apiFetch(`/api/folios/${id}/media`, { token });
}

export function fetchMediaUrl(token: string, folioId: number, mediaId: number): Promise<{ url: string }> {
  return apiFetch(`/api/folios/${folioId}/media/${mediaId}/url`, { token });
}

export function fetchFinanzas(token: string, id: number): Promise<{ status: string; monto_mxn?: number | null }> {
  return apiFetch(`/api/folios/${id}/finanzas`, { token });
}

export interface IgfPeriodo {
  year: number;
  month: number;
  versiones: number[];
}

export function fetchIgfVersiones(token: string): Promise<{ periodos: IgfPeriodo[] }> {
  return apiFetch<{ periodos: IgfPeriodo[] }>("/api/dashboard/igf-versiones", { token });
}

export function fetchIgfEmpresas(token: string): Promise<{ empresas: string[] }> {
  return apiFetch<{ empresas: string[] }>("/api/dashboard/igf-empresas", { token });
}

export function patchFolioPrestamoAPlanta(
  token: string,
  folioId: number,
  prestamoAPlanta: string | null
): Promise<{ ok: boolean; prestamo_a_planta: string | null }> {
  return apiFetch<{ ok: boolean; prestamo_a_planta: string | null }>(`/api/folios/${folioId}/prestamo-a-planta`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ prestamo_a_planta: prestamoAPlanta }),
  });
}

export function patchFolioPrestamoSiguienteMes(
  token: string,
  folioId: number,
  prestamoSiguienteMes: boolean
): Promise<{ ok: boolean; prestamo_siguiente_mes: boolean; mes_cargo: string | null }> {
  return apiFetch<{ ok: boolean; prestamo_siguiente_mes: boolean; mes_cargo: string | null }>(
    `/api/folios/${folioId}/prestamo-siguiente-mes`,
    {
      token,
      method: "PATCH",
      body: JSON.stringify({ prestamo_siguiente_mes: prestamoSiguienteMes }),
    }
  );
}

export function postIgfComoCambioToken(
  token: string,
  body: { planta: string; yearA: number; monthA: number; versionA: number; yearB: number; monthB: number; versionB: number }
): Promise<{ url: string }> {
  return apiFetch<{ url: string }>("/api/dashboard/igf-como-cambio-token", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface IgfDeltaItem {
  label?: string;
  dir?: string;
  deltaStr?: string;
  deltaMxn?: string | number | null;
  tipo?: string;
  valorA?: string;
  valorB?: string;
}

export function postIgfComoCambioDatos(
  token: string,
  body: { planta: string; yearA: number; monthA: number; versionA: number; yearB: number; monthB: number; versionB: number }
): Promise<{ cabecera: string | null; deltas: IgfDeltaItem[]; deltaCargo: number | null; deltaCorp: number | null; sinDatos: boolean; url: string; versionALabel?: string; versionBLabel?: string }> {
  return apiFetch("/api/dashboard/igf-como-cambio-datos", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface PresupuestoCompararItem {
  categoria: string;
  montoA: number;
  montoB: number;
  delta: number;
}

export interface PresupuestoCompararResult {
  totalA: number;
  totalB: number;
  delta: number;
  porCategoria: PresupuestoCompararItem[];
  porSubcategoria: { categoria: string; subcategoria: string; montoA: number; montoB: number; delta: number }[];
}

export function postPresupuestoComparar(
  token: string,
  body: { planta: string; periodoA: string; periodoB: string }
): Promise<PresupuestoCompararResult> {
  return apiFetch<PresupuestoCompararResult>("/api/dashboard/presupuesto-comparar", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface DeltaVentaCliente {
  cliente: string;
  kgA: number;
  kgB: number;
  deltaKg: number;
  kgAStr: string;
  kgBStr: string;
  deltaKgStr: string;
}

export interface DeltaVentaOpcion {
  totalDeltaKg: number;
  totalDeltaKgStr: string;
  signPositive: boolean;
  clientes: DeltaVentaCliente[];
}

export interface DeltaVentaDatosResult {
  planta: string;
  periodoA: string;
  periodoB: string;
  dejaron: DeltaVentaOpcion;
  mas: DeltaVentaOpcion;
  disminuyeron: DeltaVentaOpcion;
}

export function fetchDeltaVentaPeriodos(token: string, planta: string): Promise<{ periodos: string[] }> {
  return apiFetch<{ periodos: string[] }>("/api/dashboard/delta-venta-periodos", {
    token,
    params: { planta },
  });
}

export function postDeltaVentaDatos(
  token: string,
  body: { planta: string; periodoA: string; periodoB: string }
): Promise<DeltaVentaDatosResult> {
  return apiFetch<DeltaVentaDatosResult>("/api/dashboard/delta-venta-datos", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface DeltaDescuentoCliente {
  cliente: string;
  ratioA: number;
  ratioB: number;
  deltaRatio: number;
  ratioAStr: string;
  ratioBStr: string;
  deltaRatioStr: string;
}

export interface DeltaDescuentoOpcion {
  totalDeltaRatio: number;
  totalDeltaRatioStr: string;
  signPositive: boolean;
  clientes: DeltaDescuentoCliente[];
}

export interface DeltaDescuentoDatosResult {
  planta: string;
  periodoA: string;
  periodoB: string;
  dejaron: DeltaDescuentoOpcion;
  mas: DeltaDescuentoOpcion;
  disminuyeron: DeltaDescuentoOpcion;
}

export function fetchDeltaDescuentoPeriodos(token: string, planta: string): Promise<{ periodos: string[] }> {
  return apiFetch<{ periodos: string[] }>("/api/dashboard/delta-descuento-periodos", {
    token,
    params: { planta },
  });
}

export function postDeltaDescuentoDatos(
  token: string,
  body: { planta: string; periodoA: string; periodoB: string }
): Promise<DeltaDescuentoDatosResult> {
  return apiFetch<DeltaDescuentoDatosResult>("/api/dashboard/delta-descuento-datos", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface WeeklyDiscountImpactCliente {
  cliente: string | null;
  impacto_estimado: number | null;
  razon: string | null;
}

export interface WeeklyDiscountLecturaResult {
  planta: string;
  fecha_corte: string;
  mes_anterior?: string;
  mes_actual?: string;
  error?: string;
  insuficiente_datos?: boolean;
  descuento_kg_mes_anterior?: number | null;
  descuento_kg_actual?: number | null;
  descuento_kg_proyectado?: number | null;
  descuento_total_mes_anterior?: number;
  descuento_total_actual?: number;
  descuento_total_proyectado?: number;
  venta_kg_mes_anterior?: number;
  venta_kg_actual?: number;
  venta_kg_proyectada?: number;
  cliente_mayor_impacto_negativo?: WeeklyDiscountImpactCliente;
  cliente_mayor_impacto_positivo?: WeeklyDiscountImpactCliente;
  factores_principales?: string[];
  detalle_clientes_relevantes?: Array<Record<string, unknown>>;
  narrativa_whatsapp: string;
}

export function postWeeklyDiscountLectura(
  token: string,
  body: { planta: string; fecha_corte?: string }
): Promise<WeeklyDiscountLecturaResult> {
  return apiFetch<WeeklyDiscountLecturaResult>("/api/dashboard/weekly-discount-lectura", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface DeltaIngresoCliente {
  cliente: string;
  ingresoA: number;
  ingresoB: number;
  deltaIngreso: number;
  ingresoAStr: string;
  ingresoBStr: string;
  deltaIngresoStr: string;
  kgA?: number;
  kgB?: number;
  kgAStr?: string;
  kgBStr?: string;
  descKgAStr?: string;
  descKgBStr?: string;
  margenAStr?: string;
  margenBStr?: string;
}

export interface DeltaIngresoOpcion {
  totalDeltaIngreso: number;
  totalDeltaIngresoStr: string;
  signPositive: boolean;
  clientes: DeltaIngresoCliente[];
  totalTonA?: number;
  totalTonB?: number;
  totalTonAStr?: string;
  totalTonBStr?: string;
}

export interface DeltaIngresoDatosResult {
  planta: string;
  periodoA: string;
  periodoB: string;
  margenAStr?: string;
  margenBStr?: string;
  totalTonAGeneralStr?: string;
  totalTonBGeneralStr?: string;
  dejaron: DeltaIngresoOpcion;
  mas: DeltaIngresoOpcion;
  disminuyeron: DeltaIngresoOpcion;
  clientesNuevos: DeltaIngresoOpcion;
  otrosClientes: DeltaIngresoOpcion;
}

export function fetchDeltaIngresoPeriodos(token: string, planta: string): Promise<{ periodos: string[] }> {
  return apiFetch<{ periodos: string[] }>("/api/dashboard/delta-ingreso-periodos", {
    token,
    params: { planta },
  });
}

export function postDeltaIngresoDatos(
  token: string,
  body: { planta: string; periodoA: string; periodoB: string; sinRegla8020?: boolean }
): Promise<DeltaIngresoDatosResult> {
  return apiFetch<DeltaIngresoDatosResult>("/api/dashboard/delta-ingreso-datos", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface DeltaIngresoForecastCliente extends DeltaIngresoCliente {
  canal?: string;
  subcanal?: string;
  estado?: string;
  acciones_abiertas?: number;
  freqDays?: number;
  daysSinceLast?: number;
  lastPurchaseDate?: string | null;
  daysSinceLastReal?: number | null;
  /** Compras diarias con kg > 0; backend envía hasta 56 días (8 semanas). */
  historyLast4Weeks?: { fecha: string; kg: number }[];
  kgAStr?: string;
  kgBStr?: string;
  deltaKgStr?: string;
}

export interface DeltaIngresoForecastCategoria {
  canal: string;
  subcanal: string;
  dejaron: { count: number; totalDeltaIngresoStr: string; totalDeltaKgStr?: string };
  nuevos: { count: number; totalDeltaIngresoStr: string; totalDeltaKgStr?: string };
  aumentaron: { count: number; totalDeltaIngresoStr: string; totalDeltaKgStr?: string };
  disminuyeron: { count: number; totalDeltaIngresoStr: string; totalDeltaKgStr?: string };
}

export interface DeltaIngresoForecastResult {
  planta: string;
  periodoA: string;
  periodoB: string;
  margenAStr?: string;
  margenBStr?: string;
  dejaron: { totalDeltaIngresoStr: string; clientes: DeltaIngresoForecastCliente[] };
  nuevos: { totalDeltaIngresoStr: string; clientes: DeltaIngresoForecastCliente[] };
  aumentaron: { totalDeltaIngresoStr: string; clientes: DeltaIngresoForecastCliente[] };
  disminuyeron: { totalDeltaIngresoStr: string; clientes: DeltaIngresoForecastCliente[] };
  byCategoria: DeltaIngresoForecastCategoria[];
}

export function postDeltaIngresoForecastDatos(
  token: string,
  body: { planta: string; periodoA: string; periodoB: string }
): Promise<DeltaIngresoForecastResult> {
  return apiFetch<DeltaIngresoForecastResult>("/api/dashboard/delta-ingreso-forecast-datos", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getDeltaIngresoForecastExcelUrl(
  token: string,
  planta: string,
  periodoA: string,
  periodoB: string
): string {
  const base = getApiUrl("/api/dashboard/delta-ingreso-forecast-excel");
  return `${base}?planta=${encodeURIComponent(planta)}&periodoA=${encodeURIComponent(periodoA)}&periodoB=${encodeURIComponent(periodoB)}&t=${encodeURIComponent(token)}`;
}

/** Delta Ingreso Cliente Forecast: solo planta, 60 días historial, proyección a cierre del mes (sin periodo A/B). */
export interface DicfResult {
  planta: string;
  last_date: string | null;
  window_days: number;
  periodoMes: string | null;
  margenStr?: string;
  dejaron: { totalDeltaIngresoStr: string; totalDeltaKgStr?: string; clientes: DeltaIngresoForecastCliente[] };
  nuevos: { totalDeltaIngresoStr: string; totalDeltaKgStr?: string; clientes: DeltaIngresoForecastCliente[] };
  aumentaron: { totalDeltaIngresoStr: string; totalDeltaKgStr?: string; clientes: DeltaIngresoForecastCliente[] };
  disminuyeron: { totalDeltaIngresoStr: string; totalDeltaKgStr?: string; clientes: DeltaIngresoForecastCliente[] };
  byCategoria: DeltaIngresoForecastCategoria[];
  excelData?: {
    dates: string[];
    margen: number;
    clientes: {
      cliente: string;
      estado?: string;
      canal?: string;
      subcanal?: string;
      kgLast30?: number[];
      descKgLast30?: (number | null)[];
      ventaPorMes?: number[];
      descuentoPorMes?: number[];
      kg_mes_real?: number;
      kg_mes_forecast?: number;
      desc_kg_hist?: number;
    }[];
    meses?: { year: number; month: number; label: string }[];
    margenPorMes?: number[];
  };
}

export function postDicfDatos(
  token: string,
  body: { planta: string }
): Promise<DicfResult> {
  return apiFetch<DicfResult>("/api/dashboard/dicf-datos", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** URL para descargar Excel de Delta Ingreso Cliente Forecast (3 hojas: venta Ton, desc $/kg, margen). Si se pasa filter, el Excel solo incluye clientes de ese canal/subcanal/tipo. */
export function getDicfExcelUrl(
  token: string,
  planta: string,
  filter?: { tipo: "dejaron" | "nuevos" | "aumentaron" | "disminuyeron"; canal: string; subcanal: string } | null
): string {
  const base = getApiUrl("/api/dashboard/dicf-excel");
  let url = `${base}?planta=${encodeURIComponent(planta)}&t=${encodeURIComponent(token)}`;
  if (filter?.canal != null && filter?.subcanal != null && filter?.tipo) {
    url += `&canal=${encodeURIComponent(filter.canal)}&subcanal=${encodeURIComponent(filter.subcanal)}&tipo=${encodeURIComponent(filter.tipo)}`;
  }
  return url;
}

export interface DicfConfig {
  planta: string;
  year: number;
  month: number;
  window_days: number;
  tolerancia_dias: number;
  umbral_mxn: number;
  umbral_pct_neg: number;
  umbral_pct_pos: number;
  min_kg_hist: number;
}

export function fetchDicfConfig(
  token: string,
  planta: string,
  year: number,
  month: number
): Promise<DicfConfig> {
  return apiFetch<DicfConfig>("/api/dashboard/dicf-config", {
    token,
    params: { planta, year: String(year), month: String(month) },
  });
}

export function postDicfConfig(
  token: string,
  body: { planta: string; year: number; month: number; window_days?: number; tolerancia_dias?: number; umbral_mxn?: number; umbral_pct_neg?: number; umbral_pct_pos?: number; min_kg_hist?: number }
): Promise<{ ok: boolean; planta: string; year: number; month: number; window_days: number }> {
  return apiFetch("/api/dashboard/dicf-config", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** Registro de acciones DICF (ZP / GG / GV). */
export interface DicfAccionRow {
  id: number;
  public_code: string;
  planta_id: number;
  planta_label: string;
  grupo_tipo: string;
  canal: string;
  subcanal: string;
  cliente_nombre: string;
  cliente_key: string;
  descripcion: string;
  responsable_usuario_id: number;
  creado_por_usuario_id: number;
  estado: string;
  compromiso_deadline_at: string;
  fecha_compromiso: string | null;
  compromiso_tarde: boolean;
  cerrado_at: string | null;
  resultado_cierre?: string | null;
  responsable_nombre?: string | null;
  creador_nombre?: string | null;
  cerrado_por_nombre?: string | null;
  created_at?: string;
}

export function postDicfAccionesClienteKey(
  token: string,
  body: { planta: string; grupo_tipo: string; canal?: string; subcanal?: string; cliente_nombre: string }
): Promise<{ cliente_key: string }> {
  return apiFetch("/api/dashboard/dicf-acciones/cliente-key", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchDicfAccionesAsignables(
  token: string,
  planta: string
): Promise<{ usuarios: { id: number; nombre: string; nombre_persona?: string | null; puesto_nombre?: string | null; telefono?: string; rol_clave: string }[] }> {
  return apiFetch("/api/dashboard/dicf-acciones/asignables", { token, params: { planta } });
}

export function fetchDicfAccionLookup(
  token: string,
  publicCode: string
): Promise<{ accion: DicfAccionRow }> {
  return apiFetch("/api/dashboard/dicf-acciones/lookup", {
    token,
    params: { public_code: publicCode.trim() },
  });
}

export function fetchDicfAccionesList(
  token: string,
  params: { planta?: string; cliente_key?: string }
): Promise<{ acciones: DicfAccionRow[] }> {
  const p: Record<string, string> = {};
  if (params.planta) p.planta = params.planta;
  if (params.cliente_key) p.cliente_key = params.cliente_key;
  return apiFetch("/api/dashboard/dicf-acciones", { token, params: p });
}

export function postDicfAccionCreate(
  token: string,
  body: {
    planta: string;
    grupo_tipo: string;
    canal?: string;
    subcanal?: string;
    cliente_nombre: string;
    descripcion: string;
    responsable_usuario_id: number;
  }
): Promise<{ accion: DicfAccionRow; notificacion?: { ok: boolean; error?: string } }> {
  return apiFetch("/api/dashboard/dicf-acciones", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchDicfAccionHistorial(
  token: string,
  accionId: number
): Promise<{ historial: { id: number; evento: string; detalle: unknown; creado_en: string; actor_nombre?: string }[] }> {
  return apiFetch(`/api/dashboard/dicf-acciones/${accionId}/historial`, { token });
}

export function patchDicfAccionCompromiso(
  token: string,
  accionId: number,
  fecha_compromiso: string
): Promise<{ ok?: boolean; accion?: DicfAccionRow; error?: string }> {
  return apiFetch(`/api/dashboard/dicf-acciones/${accionId}/compromiso`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ fecha_compromiso }),
  });
}

export function patchDicfAccionCerrar(
  token: string,
  accionId: number,
  resultado: string
): Promise<{ ok?: boolean; error?: string; accion?: DicfAccionRow }> {
  return apiFetch(`/api/dashboard/dicf-acciones/${accionId}/cerrar`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ resultado: resultado.trim() }),
  });
}

export function getDicfAccionesExcelUrl(token: string, planta?: string): string {
  const base = getApiUrl("/api/dashboard/dicf-acciones-excel");
  let url = `${base}?t=${encodeURIComponent(token)}`;
  if (planta) url += `&planta=${encodeURIComponent(planta)}`;
  return url;
}

export type ClienteComentario = {
  id: number;
  planta_id: number | null;
  cliente_key: string | null;
  cliente_nombre: string;
  canal: string;
  subcanal: string;
  body: string;
  author_name: string;
  created_by_usuario_id: number | null;
  created_at: string;
};

export function fetchClienteComentarios(
  token: string,
  params: {
    planta: string;
    cliente_key?: string;
    cliente_nombre?: string;
    canal?: string;
    subcanal?: string;
  }
): Promise<{ comentarios: ClienteComentario[] }> {
  const p: Record<string, string> = { planta: params.planta };
  if (params.cliente_key) p.cliente_key = params.cliente_key;
  if (params.cliente_nombre) p.cliente_nombre = params.cliente_nombre;
  if (params.canal) p.canal = params.canal;
  if (params.subcanal) p.subcanal = params.subcanal;
  return apiFetch("/api/dashboard/cliente-comentarios", { token, params: p });
}

export function postClienteComentario(
  token: string,
  body: {
    planta: string;
    body: string;
    cliente_nombre: string;
    cliente_key?: string | null;
    grupo_tipo?: string;
    canal?: string;
    subcanal?: string;
  }
): Promise<{ comentario: ClienteComentario }> {
  return apiFetch("/api/dashboard/cliente-comentarios", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export type ClienteContacto = {
  id: number | null;
  planta_id: number | null;
  cliente_nombre: string;
  canal: string;
  subcanal: string;
  nombre_contacto: string;
  telefono: string;
  correo: string;
  updated_by_usuario_id: number | null;
  updated_at: string | null;
};

export function fetchClienteContacto(
  token: string,
  params: { planta: string; cliente_nombre: string }
): Promise<{ contacto: ClienteContacto }> {
  return apiFetch("/api/dashboard/cliente-contacto", {
    token,
    params: { planta: params.planta, cliente_nombre: params.cliente_nombre },
  });
}

export function putClienteContacto(
  token: string,
  body: {
    planta: string;
    cliente_nombre: string;
    canal?: string;
    subcanal?: string;
    nombre_contacto?: string;
    telefono?: string;
    correo?: string;
  }
): Promise<{ contacto: ClienteContacto }> {
  return apiFetch("/api/dashboard/cliente-contacto", {
    token,
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function postFolioPoliza(
  token: string,
  folioId: number,
  body: { fileBase64: string; fileName?: string; mes_cargo?: string }
): Promise<{ ok: boolean; estatus: string; mes_cargo: string }> {
  return apiFetch(`/api/folios/${folioId}/poliza`, {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function postFolioCotizacion(
  token: string,
  folioId: number,
  body: { fileBase64: string; fileName?: string }
): Promise<{ ok: boolean }> {
  return apiFetch(`/api/folios/${folioId}/cotizacion`, {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deleteFolioMedia(
  token: string,
  folioId: number,
  mediaId: number
): Promise<{ ok: boolean; tipo?: string; estatus?: string }> {
  return apiFetch(`/api/folios/${folioId}/media/${mediaId}`, {
    token,
    method: "DELETE",
  });
}

export function postFolioFactura(
  token: string,
  folioId: number,
  body: { fileBase64: string; fileName?: string; monto: number | string }
): Promise<{ ok: boolean; monto?: number; archivo_id?: number }> {
  return apiFetch(`/api/folios/${folioId}/factura`, {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function patchFolioNumeroCheque(
  token: string,
  folioId: number,
  numero_cheque: string | null
): Promise<{ ok: boolean; numero_cheque: string | null }> {
  return apiFetch(`/api/folios/${folioId}/numero-cheque`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ numero_cheque }),
  });
}

export function patchFolioMesCargo(
  token: string,
  folioId: number,
  mes_cargo: string | null
): Promise<{ ok: boolean; mes_cargo: string | null }> {
  return apiFetch(`/api/folios/${folioId}`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ mes_cargo }),
  });
}

export function patchFolioRechazoCdjz(
  token: string,
  folioId: number
): Promise<{ ok: boolean; mes_cargo: null; rechazo_cdjz: boolean }> {
  return apiFetch(`/api/folios/${folioId}/rechazo-cdjz`, {
    token,
    method: "PATCH",
    body: JSON.stringify({}),
  });
}

export function patchFolioSoloZpAd(
  token: string,
  folioId: number,
  solo_zp_ad: boolean
): Promise<{ ok: boolean; solo_zp_ad: boolean }> {
  return apiFetch(`/api/folios/${folioId}/solo-zp-ad`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ solo_zp_ad }),
  });
}

export function patchFolioPrioridad(
  token: string,
  folioId: number,
  prioridad: string | null
): Promise<{ ok: boolean; prioridad: string | null }> {
  return apiFetch(`/api/folios/${folioId}/prioridad`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ prioridad }),
  });
}

export function patchFolioPorRecuperar(
  token: string,
  folioId: number,
  por_recuperar: boolean
): Promise<{ ok: boolean; por_recuperar: boolean }> {
  return apiFetch(`/api/folios/${folioId}/por-recuperar`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ por_recuperar }),
  });
}

export function patchFolioEditar(
  token: string,
  folioId: number,
  payload: {
    beneficiario?: string | null;
    concepto?: string | null;
    descripcion?: string | null;
    importe?: number | null;
    categoria?: string | null;
    subcategoria?: string | null;
    estacion?: string | null;
    unidad?: string | null;
    prioridad?: string | null;
    mes_cargo?: string | null;
    banco?: string | null;
    cuenta_bancaria?: string | null;
    proyecto_id?: number | null;
  }
): Promise<{ ok: boolean; changed?: boolean }> {
  return apiFetch(`/api/folios/${folioId}/editar`, {
    token,
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function postSolicitarPorRecuperar(token: string, folioId: number): Promise<{ ok: boolean }> {
  return apiFetch(`/api/folios/${folioId}/solicitar-por-recuperar`, {
    token,
    method: "POST",
  });
}

export async function fetchDocumentoGastosHtml(token: string, folioId: number): Promise<string> {
  const url = getApiUrl(`/api/folios/${folioId}/documento-gastos?format=html`);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await res.text().catch(() => res.statusText));
  return res.text();
}

export async function fetchDocumentoGastosPdf(
  token: string,
  folioId: number,
  includeCotizacion: boolean
): Promise<Blob> {
  const url = getApiUrl(`/api/folios/${folioId}/documento-gastos?format=pdf&include_cotizacion=${includeCotizacion ? "1" : "0"}`);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await res.text().catch(() => res.statusText));
  return res.blob();
}

/** Descarga solo la cotización adjunta del folio (PDF). */
export async function fetchCotizacionPdf(token: string, folioId: number): Promise<Blob> {
  const url = getApiUrl(`/api/folios/${folioId}/cotizacion`);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await res.text().catch(() => res.statusText));
  return res.blob();
}

/** Descarga todas las facturas adjuntas del folio unidas en un PDF. */
export async function fetchFacturasPdf(token: string, folioId: number): Promise<Blob> {
  const url = getApiUrl(`/api/folios/${folioId}/facturas`);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const t = await res.text();
      try {
        const j = JSON.parse(t);
        if (j && j.error) msg = j.error;
        else if (t) msg = t;
      } catch {
        if (t) msg = t;
      }
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return res.blob();
}

/** Descarga el PDF "Solo formato del folio" (usa plantilla S3 FOLIO_TEMPLATE_S3_KEY si está configurada). */
export async function fetchDocumentoFolioPdf(token: string, folioId: number): Promise<Blob> {
  const url = getApiUrl(`/api/folios/${folioId}/documento-folio`);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await res.text().catch(() => res.statusText));
  return res.blob();
}

/** Descarga el PDF del documento Póliza Cheque (formato oficial con datos del folio). */
export async function fetchDocumentoPolizaPdf(token: string, folioId: number): Promise<Blob> {
  const url = getApiUrl(`/api/folios/${folioId}/poliza/documento?format=pdf`);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await res.text().catch(() => res.statusText));
  return res.blob();
}

/** Descarga el PDF documento completo: Póliza (con datos) + Folio (gastos) + Cotización. cuenta y numero_cheque opcionales (para póliza en etapa Director ZP). */
export async function fetchDocumentoCompletoPdf(
  token: string,
  folioId: number,
  opts?: { cuenta?: string; numero_cheque?: string }
): Promise<Blob> {
  let url = getApiUrl(`/api/folios/${folioId}/documento-completo?format=pdf`);
  if (opts?.cuenta?.trim()) url += `&cuenta=${encodeURIComponent(opts.cuenta.trim())}`;
  if (opts?.numero_cheque?.trim()) url += `&numero_cheque=${encodeURIComponent(opts.numero_cheque.trim())}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await res.text().catch(() => res.statusText));
  return res.blob();
}

// ===========================
// Admin Usuarios (IGF · clave Tomza-Priv)
// ===========================

export type UsuarioPermisoDef = { clave: string; etiqueta: string };

export type UsuarioAdmin = {
  id: number;
  telefono: string;
  email: string;
  nombre: string;
  nombre_persona: string;
  activo: boolean;
  planta_id: number | null;
  planta_nombre: string;
  rol_id: number | null;
  rol_nombre: string;
  rol_clave: string;
  permisos_personalizados: boolean;
  permisos: Record<string, boolean>;
};

export type UsuariosAdminPorPlanta = {
  planta_id: number | null;
  planta_nombre: string;
  usuarios: UsuarioAdmin[];
};

export type UsuarioAdminMeta = {
  plantas: { id: number; nombre: string }[];
  roles: {
    id: number;
    nombre: string;
    clave: string;
    nivel: number;
    permisos_default: Record<string, boolean>;
  }[];
  catalogo_permisos: UsuarioPermisoDef[];
};

function usuariosAdminHeaders(token: string, clave: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "X-Usuarios-Admin-Clave": clave,
  };
}

export async function unlockUsuariosAdmin(
  token: string,
  clave: string
): Promise<{ ok: boolean; catalogo_permisos: UsuarioPermisoDef[] }> {
  return apiFetch("/api/usuarios-admin/unlock", {
    method: "POST",
    token,
    body: JSON.stringify({ clave }),
  });
}

export async function fetchUsuariosAdminMeta(token: string, clave: string): Promise<UsuarioAdminMeta> {
  const url = getApiUrl("/api/usuarios-admin/meta");
  const res = await fetch(`${url}?clave=${encodeURIComponent(clave)}`, {
    headers: usuariosAdminHeaders(token, clave),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function fetchUsuariosAdmin(
  token: string,
  clave: string,
  includeInactivos = false
): Promise<{
  usuarios: UsuarioAdmin[];
  por_planta: UsuariosAdminPorPlanta[];
  catalogo_permisos: UsuarioPermisoDef[];
  total: number;
}> {
  const url = getApiUrl("/api/usuarios-admin");
  const q = new URLSearchParams({
    clave,
    include_inactivos: includeInactivos ? "1" : "0",
  });
  const res = await fetch(`${url}?${q}`, { headers: usuariosAdminHeaders(token, clave) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function downloadUsuariosAdminExcel(
  token: string,
  clave: string,
  includeInactivos = false
): Promise<void> {
  const url = getApiUrl("/api/usuarios-admin/excel");
  const q = new URLSearchParams({
    clave,
    include_inactivos: includeInactivos ? "1" : "0",
  });
  const res = await fetch(`${url}?${q}`, { headers: usuariosAdminHeaders(token, clave) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") || "";
  const m = /filename="?([^"]+)"?/i.exec(cd);
  const filename = m?.[1] || `Usuarios_Permisos.xlsx`;
  const a = document.createElement("a");
  const href = URL.createObjectURL(blob);
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export async function createUsuariosAdmin(
  token: string,
  clave: string,
  body: {
    telefono: string;
    email?: string;
    nombre?: string;
    nombre_persona?: string;
    planta_id?: number | null;
    rol_id?: number | null;
    permisos?: Record<string, boolean>;
  }
): Promise<{ usuario: UsuarioAdmin }> {
  const url = getApiUrl("/api/usuarios-admin");
  const res = await fetch(url, {
    method: "POST",
    headers: usuariosAdminHeaders(token, clave),
    body: JSON.stringify({ ...body, clave }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function patchUsuariosAdmin(
  token: string,
  clave: string,
  id: number,
  body: {
    telefono?: string;
    email?: string;
    nombre?: string;
    nombre_persona?: string;
    planta_id?: number | null;
    rol_id?: number | null;
    activo?: boolean;
    permisos?: Record<string, boolean> | null;
    reset_permisos?: boolean;
  }
): Promise<{ usuario: UsuarioAdmin }> {
  const url = getApiUrl(`/api/usuarios-admin/${id}`);
  const res = await fetch(url, {
    method: "PATCH",
    headers: usuariosAdminHeaders(token, clave),
    body: JSON.stringify({ ...body, clave }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function deleteUsuariosAdmin(
  token: string,
  clave: string,
  id: number,
  hard = false
): Promise<{ ok: boolean }> {
  const url = getApiUrl(`/api/usuarios-admin/${id}`);
  const q = new URLSearchParams({ clave, hard: hard ? "1" : "0" });
  const res = await fetch(`${url}?${q}`, {
    method: "DELETE",
    headers: usuariosAdminHeaders(token, clave),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.json();
}

export type PlanMaestroDocument = {
  slug: string;
  title: string;
  expected_size_label: string;
  uploaded: boolean;
  file_name: string | null;
  content_type: string | null;
  file_size_bytes: number | null;
  uploaded_by: string | null;
  uploaded_at: string | null;
};

export type PlanMaestroNote = {
  id: number;
  usuario_nombre: string;
  comentario: string;
  created_at: string;
};

export type PlanMaestroChatMessage = {
  id: number;
  usuario_nombre: string;
  role: "user" | "assistant" | string;
  message: string;
  created_at: string;
};

export type PlanMaestroPayload = {
  ok: boolean;
  documents: PlanMaestroDocument[];
  notes: PlanMaestroNote[];
  chat: PlanMaestroChatMessage[];
  can_upload: boolean;
  me: string;
};

export function fetchPlanMaestro(token: string): Promise<PlanMaestroPayload> {
  return apiFetch<PlanMaestroPayload>("/api/dashboard/plan-maestro", { token });
}

export async function uploadPlanMaestroFile(
  token: string,
  slug: string,
  file: File
): Promise<{ ok: boolean; document: PlanMaestroDocument }> {
  const fileBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No pude leer el archivo"));
    reader.readAsDataURL(file);
  });
  return apiFetch(`/api/dashboard/plan-maestro/${encodeURIComponent(slug)}/upload`, {
    token,
    method: "POST",
    body: JSON.stringify({
      fileBase64,
      fileName: file.name,
      contentType: file.type || "application/pdf",
    }),
  });
}

export function planMaestroFileUrl(
  token: string,
  slug: string,
  disposition: "inline" | "attachment"
): string {
  const base = getApiUrl(`/api/dashboard/plan-maestro/${encodeURIComponent(slug)}/file`);
  return `${base}?disposition=${disposition}&t=${encodeURIComponent(token)}`;
}

export async function fetchPlanMaestroFileBlob(token: string, slug: string): Promise<Blob> {
  const url = getApiUrl(`/api/dashboard/plan-maestro/${encodeURIComponent(slug)}/file`);
  const res = await fetch(`${url}?disposition=inline`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.blob();
}

export function postPlanMaestroNota(
  token: string,
  comentario: string
): Promise<{ ok: boolean; note: PlanMaestroNote }> {
  return apiFetch("/api/dashboard/plan-maestro/notas", {
    token,
    method: "POST",
    body: JSON.stringify({ comentario }),
  });
}

export function postPlanMaestroChat(
  token: string,
  body: { question: string; slug?: string | null; page?: number | null; page_text?: string | null }
): Promise<{ ok: boolean; message: PlanMaestroChatMessage }> {
  return apiFetch("/api/dashboard/plan-maestro/chat", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

// ===========================
// Compras (dashboard)
// ===========================

export type ComprasProvider = {
  id: number;
  planta_id: number;
  nombre: string;
  activo: boolean;
  orden: number;
};

export type ComprasPurchase = {
  id: number;
  planta_id: number;
  proveedor_id: number;
  fecha: string;
  kg: number;
  importe: number;
  captured_kg?: number;
  captured_importe?: number;
  effective_kg?: number;
  effective_importe?: number;
  reconciled?: boolean;
  discrepant?: boolean;
  historical_discrepant?: boolean;
  excel_only?: boolean;
  provenance?: "CAPTURED" | "EXCEL_ONLY" | null;
  created_by_usuario_id: number | null;
  updated_by_usuario_id: number | null;
  created_at?: string;
  updated_at?: string;
};

export type ComprasDocument = {
  id: number;
  compra_id: number;
  nombre_archivo: string;
  mime_type: string;
  size_bytes: number;
  created_at?: string;
};

export type ComprasCell = {
  kg: number;
  importe: number;
  costo_kg: number | null;
  count: number;
  ids: number[];
};

export type ComprasMonthResponse = {
  import_ready?: boolean;
  reconcile_ready?: boolean;
  plant: { id: number };
  year: number;
  month: number;
  providers: ComprasProvider[];
  all_providers: ComprasProvider[];
  purchases: ComprasPurchase[];
  documents: ComprasDocument[];
  grid: {
    rows: Array<
      | { type: "day"; ymd: string; day: number; dow: number }
      | { type: "week"; week: number; ymds: string[] }
    >;
    days: Array<{
      ymd: string;
      captured: boolean;
      fecha_discrepante?: boolean;
      cells: Record<string, ComprasCell>;
      consolidado: { kg: number; importe: number; costo_kg: number | null };
      hg_kilos: number | null;
      hg_costo_efectivo?: number | null;
      hg_importe_efectivo?: number | null;
      flete?: {
        providers: Record<string, { kg: number; tarifa: number | null; importe: number | null }>;
        consolidado: { kg: number; tarifa: number | null; importe: number | null };
      };
    }>;
    weeks: Array<{
      week: number;
      ymds: string[];
      providers: Record<string, { kg: number; importe: number; costo_kg: number | null }>;
      consolidado: { kg: number; importe: number; costo_kg: number | null };
      hg_kilos: number | null;
      flete?: {
        providers: Record<string, { kg: number; tarifa: number | null; importe: number | null }>;
        consolidado: { kg: number; tarifa: number | null; importe: number | null };
      };
    }>;
    month: {
      providers: Record<string, { kg: number; importe: number; costo_kg: number | null }>;
      consolidado: { kg: number; importe: number; costo_kg: number | null };
      hg_kilos: number | null;
      flete?: {
        providers: Record<string, { kg: number; tarifa: number | null; importe: number | null }>;
        consolidado: { kg: number; tarifa: number | null; importe: number | null };
      };
    };
    captured_dates: string[];
  };
  hg: Array<{
    id: number;
    planta_id: number;
    fecha: string;
    hg_kilos: number;
  }>;
  tarifas_flete?: Array<{
    id: number;
    planta_id: number;
    proveedor_id: number;
    year: number;
    month: number;
    tarifa: number;
  }>;
  fletes_diarios?: Array<{ proveedor_id: number; fecha: string; tarifa: number }>;
};

export function upsertComprasFleteDiario(token: string, plantaId: number, body: { proveedor_id: number; fecha: string; tarifa: number | null }): Promise<{ ok: boolean }> {
  return apiFetch("/api/compras/flete-diario", { token, method: "POST", body: JSON.stringify({ planta_id: plantaId, ...body }) });
}

export type ComprasFleteExcelPreview = {
  ok: boolean; preview_token?: string; updated?: number;
  rows: { proveedor_id: number; proveedor?: string; fecha: string; actual?: number | null; nuevo?: number; origen?: string; tarifa?: number }[];
};
export function importComprasFleteExcel(token: string, plantaId: number, body: {
  proveedor_id: number; desde: string; hasta: string; file_base64: string; action: "preview" | "save"; preview_token?: string;
}): Promise<ComprasFleteExcelPreview> {
  return apiFetch("/api/compras/flete-excel-import", { token, method: "POST", body: JSON.stringify({ planta_id: plantaId, ...body }) });
}

export function upsertComprasFleteTarifa(
  token: string,
  plantaId: number,
  body: { proveedor_id: number; year: number; month: number; tarifa: number | null }
): Promise<{ ok: boolean; tarifa?: { id: number; proveedor_id: number; tarifa: number }; deleted?: boolean }> {
  return apiFetch("/api/compras/flete-tarifa", {
    token,
    method: "POST",
    body: JSON.stringify({ planta_id: plantaId, ...body }),
  });
}

export function fetchComprasMonth(
  token: string,
  plantaId: number,
  year: number,
  month: number
): Promise<ComprasMonthResponse> {
  return apiFetch<ComprasMonthResponse>("/api/compras", {
    token,
    params: { planta_id: String(plantaId), year: String(year), month: String(month) },
  });
}

export function fetchComprasProveedores(
  token: string,
  plantaId: number
): Promise<{ providers: ComprasProvider[] }> {
  return apiFetch<{ providers: ComprasProvider[] }>("/api/compras/proveedores", {
    token,
    params: { planta_id: String(plantaId) },
  });
}

export function createComprasProveedor(
  token: string,
  plantaId: number,
  body: { nombre: string; orden?: number }
): Promise<{ ok: boolean; provider: ComprasProvider }> {
  return apiFetch("/api/compras/proveedores", {
    token,
    method: "POST",
    body: JSON.stringify({ planta_id: plantaId, ...body }),
  });
}

export function patchComprasProveedor(
  token: string,
  plantaId: number,
  id: number,
  body: { nombre?: string; activo?: boolean; orden?: number }
): Promise<{ ok: boolean; provider: ComprasProvider }> {
  return apiFetch(`/api/compras/proveedores/${id}`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ planta_id: plantaId, ...body }),
  });
}

export function upsertComprasHg(
  token: string,
  plantaId: number,
  body: { fecha: string; hg_kilos: number | null }
): Promise<{ ok: boolean; hg?: { id: number; fecha: string; hg_kilos: number }; deleted?: boolean }> {
  return apiFetch("/api/compras/hg", {
    token,
    method: "POST",
    body: JSON.stringify({ planta_id: plantaId, ...body }),
  });
}

export function deleteComprasHg(token: string, plantaId: number, fecha: string): Promise<{ ok: true; deleted: boolean }> {
  return apiFetch(`/api/compras/hg?planta_id=${encodeURIComponent(String(plantaId))}&fecha=${encodeURIComponent(fecha)}`, {
    token,
    method: "DELETE",
  });
}

export function createComprasPurchase(
  token: string,
  plantaId: number,
  body: { proveedor_id: number; fecha: string; kg: number; importe: number }
): Promise<{ ok: boolean; purchase: ComprasPurchase }> {
  return apiFetch("/api/compras", {
    token,
    method: "POST",
    body: JSON.stringify({ planta_id: plantaId, ...body }),
  });
}

export function patchComprasPurchase(
  token: string,
  plantaId: number,
  id: number,
  body: { proveedor_id?: number; fecha?: string; kg?: number; importe?: number }
): Promise<{ ok: boolean; purchase: ComprasPurchase }> {
  return apiFetch(`/api/compras/${id}?planta_id=${encodeURIComponent(String(plantaId))}`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ planta_id: plantaId, ...body }),
  });
}

export function deleteComprasPurchase(token: string, plantaId: number, id: number): Promise<{ ok: true }> {
  return apiFetch(`/api/compras/${id}?planta_id=${encodeURIComponent(String(plantaId))}`, {
    token,
    method: "DELETE",
  });
}

export function uploadComprasFactura(
  token: string,
  plantaId: number,
  compraId: number,
  body: { fileBase64: string; file_name: string }
): Promise<{ ok: boolean; document: ComprasDocument }> {
  return apiFetch(`/api/compras/${compraId}/factura`, {
    token,
    method: "POST",
    body: JSON.stringify({ planta_id: plantaId, ...body }),
  });
}

export function deleteComprasFactura(
  token: string,
  plantaId: number,
  compraId: number,
  documentoId: number
): Promise<{ ok: true }> {
  return apiFetch(
    `/api/compras/${compraId}/factura/${documentoId}?planta_id=${encodeURIComponent(String(plantaId))}`,
    { token, method: "DELETE" }
  );
}

export function getComprasFacturaDownloadUrl(
  token: string,
  plantaId: number,
  compraId: number,
  documentoId: number
): string {
  const base = getApiUrl(`/api/compras/${compraId}/factura/${documentoId}/download`);
  return `${base}?planta_id=${encodeURIComponent(String(plantaId))}&t=${encodeURIComponent(token)}`;
}

export async function downloadComprasFacturaBlob(
  token: string,
  plantaId: number,
  compraId: number,
  documentoId: number
): Promise<Blob> {
  const url = getComprasFacturaDownloadUrl(token, plantaId, compraId, documentoId);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  return res.blob();
}

export function previewComprasExcelImport(
  token: string,
  body: { planta_id: number; desde: string; hasta: string; file_name: string; fileBase64: string }
): Promise<import("./compras-import").ComprasExcelPreview> {
  return apiFetch("/api/compras/import/preview", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function commitComprasExcelImport(
  token: string,
  body: { planta_id: number; desde: string; hasta: string; file_name: string; fileBase64: string; request_id: string }
): Promise<{ ok: boolean; idempotent?: boolean; inserted?: number; deleted?: number; error?: string; hg_notice?: string }> {
  return apiFetch("/api/compras/import/commit", {
    token,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function downloadComprasExcel(
  token: string,
  plantaId: number,
  year: number,
  month: number
): Promise<void> {
  const base = getApiUrl("/api/compras/excel");
  const url = `${base}?planta_id=${encodeURIComponent(String(plantaId))}&year=${year}&month=${month}&t=${encodeURIComponent(token)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") || "";
  const m = /filename="?([^"]+)"?/i.exec(cd);
  const filename = m?.[1] || `control-compras-${plantaId}-${year}-${String(month).padStart(2, "0")}.xlsx`;
  const a = document.createElement("a");
  const href = URL.createObjectURL(blob);
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export type IgfAcapulcoTallerPreview = { company: "E9" | "E10"; date: string; availableDates?: string[]; rowCount: number; excluded: number; units: {eco: string; section: string}[]; confirm: string; };
export async function requestIgfAcapulcoTaller<T>(token: string, step: "acceso" | "preview" | "confirm", body?: {xlsx: string; confirm?: string; reportDate?: string}): Promise<T> {
  const response = await fetch(getApiUrl("/api/dashboard/igf-diario-taller/" + step), {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, ...(body ? {"Content-Type":"application/json"} : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Carga de taller no disponible.");
  return data;
}

export type IgfPueblaTallerPreview = {
  sourceDate: string | null;
  tabDate: string | null;
  rowCount: number;
  unitCount: number;
  warnings: { row: number | null; unit: string | null; code: string }[];
  records: { sourceRow: number; unit: string; kind: string; section: string; fault: string | null; repairCost: number | null }[];
  confirm: string;
};
export async function requestIgfPueblaTaller<T>(
  token: string, step: "acceso" | "preview" | "confirm",
  body?: {xlsx: string; confirm?: string; reportDate?: string; dateConfirmed?: boolean}
): Promise<T> {
  const response = await fetch(getApiUrl("/api/dashboard/igf-diario-taller-puebla/" + step), {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, ...(body ? {"Content-Type":"application/json"} : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Carga de taller de Puebla no disponible.");
  return data;
}

export type IgfQueretaroTallerPreview = {
  period: string;
  rowCount: number;
  cuts: {date:string; rowCount:number; unitCount:number; warnings:{sourceRow:number; unit:string; code:string}[]}[];
  confirm: string;
};
export async function requestIgfQueretaroTaller<T>(
  token:string, step:"acceso"|"preview"|"confirm",
  body?:{xlsx:string; period:string; confirm?:string; periodConfirmed?:boolean}
):Promise<T> {
  const response=await fetch(getApiUrl("/api/dashboard/igf-diario-taller-queretaro/"+step),{
    method:body?"POST":"GET",cache:"no-store",
    headers:{Authorization:`Bearer ${token}`,...(body?{"Content-Type":"application/json"}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  });
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Carga de taller de Querétaro no disponible.");
  return data;
}

export type IgfTehuacanTallerPreview = {
  sourceDate: string | null;
  latestEntry: string | null;
  rowCount: number;
  unitCount: number;
  warnings: { row: number | null; unit: string | null; code: string }[];
  records: { sourceRow: number; unit: string; kind: string; section: string; fault: string | null; repairCost: number | null; exitAsReported: string | null }[];
  confirm: string;
};
export async function requestIgfTehuacanTaller<T>(
  token: string, step: "acceso" | "preview" | "confirm",
  body?: {xlsx: string; confirm?: string; reportDate?: string; dateConfirmed?: boolean}
): Promise<T> {
  const response = await fetch(getApiUrl("/api/dashboard/igf-diario-taller-tehuacan/" + step), {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, ...(body ? {"Content-Type":"application/json"} : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Carga de taller de Tehuacán no disponible.");
  return data;
}

export type IgfMorelosTallerPreview = {
  sourceDate: string | null;
  latestEntry: string | null;
  rowCount: number;
  unitCount: number;
  warnings: { row: number | null; unit: string | null; code: string }[];
  records: { sourceRow: number; unit: string; kind: string; section: string; fault: string | null; repairCost: number | null; exitAsReported: string | null; exitTiming: "posterior_al_corte" | "anotada_al_corte" | "no_interpretada" | null }[];
  confirm: string;
};
export async function requestIgfMorelosTaller<T>(
  token: string, step: "acceso" | "preview" | "confirm",
  body?: {xlsx: string; confirm?: string; reportDate?: string; dateConfirmed?: boolean}
): Promise<T> {
  const response = await fetch(getApiUrl("/api/dashboard/igf-diario-taller-morelos/" + step), {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, ...(body ? {"Content-Type":"application/json"} : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Carga de taller de Morelos no disponible.");
  return data;
}

export type IgfSanLuisTallerPreview = {
  sourceDate: string | null;
  latestEntry: string | null;
  printedTotal: number | null;
  calculatedTotal: number;
  rowCount: number;
  unitCount: number;
  warnings: { row: number | null; unit: string | null; code: string }[];
  records: { sourceRow: number; unit: string; kind: string; section: string; fault: string | null; repairCost: number | null; exitAsReported: string | null; exitTiming: "posterior_al_corte" | "anotada_al_corte" | "no_interpretada" | null }[];
  confirm: string;
};
export async function requestIgfSanLuisTaller<T>(
  token: string, step: "acceso" | "preview" | "confirm",
  body?: {xlsx: string; confirm?: string; reportDate?: string; dateConfirmed?: boolean}
): Promise<T> {
  const response = await fetch(getApiUrl("/api/dashboard/igf-diario-taller-san-luis/" + step), {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, ...(body ? {"Content-Type":"application/json"} : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Carga de taller de San Luis Potosí no disponible.");
  return data;
}
