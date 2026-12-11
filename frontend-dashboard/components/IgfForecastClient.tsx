"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  parseTokenFromQuery,
  getTokenFromStorage,
  setTokenInStorage,
  getRoleFromDashboardToken,
  tokenCanAccessCompras,
  tokenHasGlobalPlantScope,
} from "@/lib/auth";
import { buildIgfForecastAccionesHref } from "@/lib/igf-to-acciones-href";
import { sumMoneyCents, usesDetailedExpenseLayout } from "@/lib/igf-expense-layout";
import {
  acceptPeriodLoad,
  canLeaveExpenseModal,
  canSaveDesglose,
  createExpenseSaveController,
  draftsDirty,
  draftsForGroup,
  monthLabel,
  performGuardedSave,
  samePeriod,
  shiftMonth,
} from "@/lib/igf-gastos-month-nav";
import {
  applyFinancialsToMiniRow,
  closeResultadoFinal,
  expenseInputsFromComponentes,
  zonaFromPlantRows,
} from "@/lib/igf-october-mini";
import IgfDiarioGraficaModal from "@/components/IgfDiarioGraficaModal";
import IgfDiarioTallerUpload, { IgfPueblaTallerUpload, IgfQueretaroTallerUpload, IgfTehuacanTallerUpload, IgfMorelosTallerUpload, IgfSanLuisTallerUpload } from "@/components/IgfDiarioTallerUpload";
import IgfSimulationModal from "@/components/IgfSimulationModal";
import IgfPresupuestoUpload from "@/components/IgfPresupuestoUpload";
import IgfDiarioWeeklyPlantPanel from "@/components/IgfDiarioWeeklyPlantPanel";
import IgfDiarioWeeklyAllPlantsPanel from "@/components/IgfDiarioWeeklyAllPlantsPanel";
import IgfDiarioFoliosDepositoMatrix from "@/components/IgfDiarioFoliosDepositoMatrix";
import {
  fetchIgfForecast,
  fetchIgfForecastMini,
  fetchIgfDiarioAcumulado,
  fetchIgfDiarioGastosManuales,
  patchIgfDiarioGastosManuales,
  fetchIgfDiarioGastosDesglose,
  patchIgfDiarioGastosDesglose,
  fetchIgfDiarioGastosDistribucion,
  patchIgfDiarioGastosDistribucion,
  fetchIgfDiarioMargenDiario,
  patchIgfDiarioMargenDiario,
  fetchArrLastUploadDay,
  postForecastProvincia,
  patchIgfForecastHg,
  getDashboardExcelDownloadUrl,
  fetchActionRegisterEvidenciasProvinciaBuffer,
  fetchPresupuestoDetalle,
  fetchIgfFoliosDetalle,
  fetchPronosticoDetalle,
  postPronosticoDias,
  fetchArrClientesMes,
  type IgfForecastResponse,
  type IgfForecastRow,
  type IgfForecastMiniResponse,
  type IgfForecastMiniRow,
  type IgfDiarioAcumuladoRow,
  type IgfDiarioGastoManual,
  type IgfDiarioGastoDesglose,
  type IgfDiarioGastoDistribucion,
  type IgfDiarioMargenDia,
  type PronosticoDetalleResponse,
  type IgfFolioDetalleItem,
  type IgfFolioDetalleTipo,
  type PresupuestoDetalleItem,
} from "@/lib/api";
import {
  MESES,
  ORDEN_PROVINCIA,
  COLS_EXTRA,
  fmtNum,
  normalizeEmpresa,
  presupuestoGendKey,
  gastoKgFromFour,
  findRowByPlanta,
  PRESUPUESTO_GEND_STORAGE_KEY,
  INVERSION_CDJZ_STORAGE_KEY,
} from "@/lib/igf-kpi-ui";
import { mergeVentaSheetHighlights, recomputeVentaSheetFromDays } from "@/lib/pronostico-local-recalc";
import { applyDraftField, formatManualDisplay } from "@/lib/igf-margen-rangos";
import {
  canOpenPronosticoMiniRow,
  decideOpenPronosticoFromQuery,
  findPronosticoMiniRow,
  forecastRowsForRender,
  pronosticoDaysKey,
} from "@/lib/igf-open-pronostico";

function lastYmdOfMonth(year: number, month: number): string {
  const last = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}

function isImmediateNextMonth(y: number, m: number, y2: number, m2: number): boolean {
  if (m === 12) return y2 === y + 1 && m2 === 1;
  return y2 === y && m2 === m + 1;
}

/**
 * Resuelve year/month del IGF según la fecha de corte:
 * - Corte dentro del mes → ese mes (abierto, se proyecta el día de corte).
 * - Primera vez que el corte pasa al mes siguiente → se queda en el mes anterior (cerrado).
 * - Si el mes ya estaba cerrado y el corte sigue en el siguiente → avanza a ese mes.
 */
function resolveIgfYearMonthFromCorte(
  uploadYmd: string,
  prev: { year: number; month: number } | null,
  prevUploadYmd: string
): { year: number; month: number; closed: boolean } {
  const uy = Number(uploadYmd.slice(0, 4));
  const um = Number(uploadYmd.slice(5, 7));
  if (!prev?.year || !prev?.month) {
    return { year: uy, month: um, closed: false };
  }
  const last = lastYmdOfMonth(prev.year, prev.month);
  if (uploadYmd > last && isImmediateNextMonth(prev.year, prev.month, uy, um)) {
    const alreadyClosed = Boolean(prevUploadYmd && /^\d{4}-\d{2}-\d{2}$/.test(prevUploadYmd) && prevUploadYmd > last);
    if (!alreadyClosed) {
      return { year: prev.year, month: prev.month, closed: true };
    }
  }
  return { year: uy, month: um, closed: uploadYmd > lastYmdOfMonth(uy, um) };
}
import { UsuariosAdminModal } from "@/components/UsuariosAdminModal";
import { fetchGprAccess } from "@/lib/gasto-presupuesto-real";
import { PlanMaestroModal } from "@/components/PlanMaestroModal";
import { DirectorIaChatModal } from "@/modules/director-ia/components/DirectorIaChatModal";
import ArrDicfCategoriaBucketsModal from "@/components/ArrDicfCategoriaBucketsModal";
import DeltaIngresoClienteForecastModal from "@/components/DeltaIngresoClienteForecastModal";
import {
  buildCategoryCommissionFromArrRows,
  toModalResumenRows,
} from "@/lib/arr-categoria-commission";

type AcumuladoPlantHit = {
  margen: number | null;
  hg: number | null;
  financials?: IgfDiarioAcumuladoRow["financials"];
  missing?: string[];
  missing_components?: { margen?: string[]; hg?: string[] };
  hg_reference?: { desde: string; hasta: string; dias: number; dias_proyectados: number };
  expense_reference?: string;
};

function acumuladoLookup(
  row: IgfForecastMiniRow,
  byPlant: Record<string, AcumuladoPlantHit | null>
): AcumuladoPlantHit | null {
  const code = String(row.plant_code || "").trim();
  const name = String(row.empresa || "").trim();
  return (code && byPlant[code]) || (name && byPlant[name]) || null;
}

function acumuladoHit(
  row: IgfForecastMiniRow,
  byPlant: Record<string, AcumuladoPlantHit | null>
): { margen: number; hg: number; financials: AcumuladoPlantHit["financials"] } | null {
  const hit = acumuladoLookup(row, byPlant);
  if (!hit || !Number.isFinite(hit.margen) || !Number.isFinite(hit.hg)) return null;
  return { margen: Number(hit.margen), hg: Number(hit.hg), financials: hit.financials || null };
}

function formatAcumuladoGap(row: IgfForecastMiniRow, byPlant: Record<string, AcumuladoPlantHit | null>): string {
  const label = String(row.empresa || row.plant_code || "planta").trim() || "planta";
  const hit = acumuladoLookup(row, byPlant);
  const missing = (hit && hit.missing) || [];
  if (!missing.length) return label;
  const parts = missing.map((metric) => {
    const key = metric === "HG" ? "hg" : "margen";
    const components = (hit && hit.missing_components && hit.missing_components[key]) || [];
    return components.length ? `${metric} (${components.join(", ")})` : metric;
  });
  return `${label} — falta ${parts.join(", ")}`;
}

function missingAcumuladoPlants(
  rows: IgfForecastMiniRow[],
  byPlant: Record<string, AcumuladoPlantHit | null>
): string[] {
  const missing: string[] = [];
  for (const row of rows || []) {
    if (acumuladoHit(row, byPlant)) continue;
    missing.push(formatAcumuladoGap(row, byPlant));
  }
  return missing;
}

function applyIgfDiarioAcumuladoMini(
  mini: IgfForecastMiniResponse,
  byPlant: Record<string, AcumuladoPlantHit | null>
): IgfForecastMiniResponse | null {
  const rows = (mini.rows || []).map((row) => {
    const hit: AcumuladoPlantHit = acumuladoLookup(row, byPlant) || { margen: null, hg: null };
    if (hit?.financials && hit.financials.contract === "066") {
      return applyFinancialsToMiniRow(row, hit.financials);
    }
    const margen = hit.margen;
    const hgKg = hit.hg;
    const venta = Number(row.ventaTon) || 0;
    const com = Number(row.comDesc) || 0;
    const ingreso = margen != null && hgKg != null ? Math.round((margen + com - hgKg) * venta * 1000) : null;
    const operativos = Math.round(Number(row.operativos) || 0);
    const corporativos = Math.round(Number(row.corporativos) || 0);
    const gasto = operativos + corporativos;
    const utilOperImporte = ingreso != null ? ingreso - operativos : null;
    const resultadoFinalImporte = utilOperImporte != null ? utilOperImporte - corporativos : null;
    return {
      ...row,
      margen,
      hgKg,
      ingreso,
      operativos,
      corporativos,
      gasto,
      utilOperImporte,
      resultadoFinalImporte,
    };
  });
  const ready = rows as IgfForecastMiniRow[];
  return { ...mini, rows: ready, zona: zonaWithCompleteMetrics(ready) };
}

function zonaWithCompleteMetrics(rows: IgfForecastMiniRow[]) {
  const zona = zonaFromPlantRows(rows);
  for (const key of ["margen", "hgKg", "comDesc", "impuestos"] as const) {
    if (rows.some(row => row.ventaTon == null || (row.ventaTon > 0 && row[key] == null))) zona[key] = null;
  }
  return zona;
}

function foldPlantKey(value: string | null | undefined): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function manualForPlant(overrides: IgfDiarioGastoManual[], row: IgfForecastMiniRow): IgfDiarioGastoManual | null {
  const code = foldPlantKey(row.plant_code);
  const name = foldPlantKey(row.empresa);
  return (
    overrides.find((item) => {
      const key = foldPlantKey(item.plant_code);
      return (code && key === code) || (name && key === name);
    }) || null
  );
}

function manualAmount(manual: number | null | undefined, automatic: number | null): number {
  if (manual != null) {
    const n = Number(manual);
    if (Number.isFinite(n)) return Math.round(n);
  }
  return Math.round(Number(automatic) || 0);
}

function applyManualGastosToAcumulado(
  mini: IgfForecastMiniResponse | null,
  overrides: IgfDiarioGastoManual[]
): IgfForecastMiniResponse | null {
  if (!mini) return null;
  const rows = (mini.rows || []).map((row) => {
    if (row.octoberContract) {
      return {
        ...row,
        operativosManual: false,
        corporativosManual: false,
      };
    }
    const hit = manualForPlant(overrides, row);
    const manualOperativos = hit ? hit.operativos : null;
    const manualCorporativos = hit ? hit.corporativos : null;
    const operativos = manualAmount(manualOperativos, row.operativos);
    const corporativos = manualAmount(manualCorporativos, row.corporativos);
    const ingreso = row.ingreso;
    const gasto = Number(operativos) + Number(corporativos);
    const utilOperImporte = ingreso != null ? ingreso - Number(operativos) : null;
    const resultadoFinalImporte = utilOperImporte != null ? utilOperImporte - Number(corporativos) : null;
    return {
      ...row,
      ingreso,
      operativos,
      corporativos,
      gasto,
      utilOperImporte,
      resultadoFinalImporte,
      operativosManual: manualOperativos != null,
      corporativosManual: manualCorporativos != null,
    };
  });
  return { ...mini, rows, zona: zonaWithCompleteMetrics(rows) };
}

const CORP_MODAL_FIELDS = [
  { key: "gasto_corporativo" as const, label: "Gasto Corporativo" },
  { key: "inversiones" as const, label: "Inversiones" },
  { key: "impuestos_federales" as const, label: "Impuestos Federales" },
];

const OPER_MODAL_FIELDS = [
  { key: "presupuesto_nomina_gastos" as const, label: "Presupuesto Nómina/Gastos" },
  { key: "presupuesto_imss_sua" as const, label: "Presupuesto IMSS/SUA" },
  { key: "extraordinarios" as const, label: "Extraordinarios" },
  { key: "provisiones_planta" as const, label: "Provisiones de la Planta" },
];

function desgloseForPlant(rows: IgfDiarioGastoDesglose[], row: IgfForecastMiniRow): IgfDiarioGastoDesglose | null {
  const code = foldPlantKey(row.plant_code);
  const name = foldPlantKey(row.empresa);
  return (
    rows.find((item) => {
      const key = foldPlantKey(item.plant_code);
      return (code && key === code) || (name && key === name);
    }) || null
  );
}

function applyDesgloseTotals(
  mini: IgfForecastMiniResponse | null,
  rows: IgfDiarioGastoDesglose[],
  year: number,
  month: number
): IgfForecastMiniResponse | null {
  if (!mini || !usesDetailedExpenseLayout(year, month)) return mini;
  const nextRows = (mini.rows || []).map((row) => {
    const hit = desgloseForPlant(rows, row);
    const classified = expenseInputsFromComponentes(hit && hit.componentes, row.ventaTon);
    if (!classified) return { ...row };
    const operativos = classified.operativos;
    const corporativos = classified.corporativos;
    const gasto = classified.gasto;
    const ingreso = row.ingreso;
    const utilOperImporte = ingreso != null && operativos != null ? ingreso - operativos : null;
    const resultadoFinalImporte = closeResultadoFinal(ingreso, operativos, corporativos, classified.impuestosFederales);
    return {
      ...row,
      octoberContract: true,
      operativos,
      corporativos,
      gasto,
      impuestos: classified.impuestos,
      utilOperImporte,
      resultadoFinalImporte,
    };
  });
  return {
    ...mini,
    rows: nextRows,
    zona: zonaWithCompleteMetrics(nextRows),
  };
}

function margenBrutoLocal(precio: number | null, costo: number | null, flete: number | null): number | null {
  if (precio == null || costo == null || flete == null) return null;
  if (!Number.isFinite(precio) || !Number.isFinite(costo) || !Number.isFinite(flete)) return null;
  return precio - costo - flete;
}

function margenHistorialPeriodo(year: number, month: number) {
  const first = Date.UTC(year, month - 1, 1);
  const fechas = [4, 3, 2, 1].map((offset) =>
    new Date(first - offset * 86_400_000).toISOString().slice(0, 10)
  );
  return {
    year: month === 1 ? year - 1 : year,
    month: month === 1 ? 12 : month - 1,
    fechas,
  };
}

function margenHistorialFilas(fechas: string[], days: IgfDiarioMargenDia[]) {
  const byDate = new Map(days.map((day) => [day.fecha, day]));
  return fechas.map((fecha) => {
    const day = byDate.get(fecha);
    return {
      fecha,
      precio: day?.precio ?? null,
      costo: day?.costo_kg ?? null,
      flete: day?.flete_kg ?? null,
      margen: day?.margen_bruto ?? null,
    };
  });
}

function emptyMargenRanges() {
  return {
    precio: { desde: "", hasta: "", valor: "" },
    costo_kg: { desde: "", hasta: "", valor: "" },
    flete_kg: { desde: "", hasta: "", valor: "" },
  };
}

function margenDraft(day: IgfDiarioMargenDia) {
  return {
    fecha: day.fecha,
    precio: day.precio,
    costo: day.costo_kg,
    flete: day.flete_kg,
    precioText: formatManualDisplay(day.precio),
    costoText: formatManualDisplay(day.costo_kg),
    fleteText: formatManualDisplay(day.flete_kg),
    precioRestore: false,
    costoRestore: false,
    fleteRestore: false,
    editable: day.editable,
    precioAutomatico: day.precio_automatico,
    costoAutomatico: day.costo_automatico,
    fleteAutomatico: day.flete_automatico,
    originalPrecio: day.precio,
    originalCosto: day.costo_kg,
    originalFlete: day.flete_kg,
  };
}

export function IgfForecastContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const lastIgfFetchKeyRef = useRef<string>("");
  const acumuladoCacheRef = useRef<{ key: string; byPlant: Record<string, AcumuladoPlantHit> } | null>(null);
  const igfForecastRef = useRef<IgfForecastResponse | null>(null);
  const prevUploadDayRef = useRef<string>("");
  const UPLOAD_DAY_STORAGE_KEY = "Diana";
  const VERSION_AS_OF_CORTE_KEY = "igf-forecast-version-as-of-corte";
  const [token, setToken] = useState<string | null>(null);
  const [gprToken, setGprToken] = useState<string | null>(null);
  useEffect(() => {
    setGprToken(null);
    if (!token) return;
    const ctrl = new AbortController();
    fetchGprAccess(token, ctrl.signal).then((access) => {
      if (!ctrl.signal.aborted && access.companies.length > 0) setGprToken(token);
    }).catch(() => {});
    return () => ctrl.abort();
  }, [token]);
  const [unauthorized, setUnauthorized] = useState(false);
  const [igfForecast, setIgfForecast] = useState<IgfForecastResponse | null>(null);
  const [igfMini, setIgfMini] = useState<IgfForecastMiniResponse | null>(null);
  const [igfMiniLoading, setIgfMiniLoading] = useState(false);
  const [igfMiniError, setIgfMiniError] = useState<string | null>(null);
  const [igfLoading, setIgfLoading] = useState(false);
  const [igfError, setIgfError] = useState<string | null>(null);
  const [hgSaving, setHgSaving] = useState<string | null>(null);
  const [plantaFilter, setPlantaFilter] = useState<string>("");
  const [forecastExcelMsg, setForecastExcelMsg] = useState<string | null>(null);
  const [igfGraficaOpen, setIgfGraficaOpen] = useState(false);
  const [simulationRow, setSimulationRow] = useState<IgfForecastMiniRow | null>(null);
  const [igfTableMode, setIgfTableMode] = useState<"forecast" | "igf_diario">("igf_diario");
  const [acumuladoByPlant, setAcumuladoByPlant] = useState<Record<string, AcumuladoPlantHit> | null>(null);
  const [acumuladoNonce, setAcumuladoNonce] = useState(0);
  const [acumuladoMissing, setAcumuladoMissing] = useState<string[]>([]);
  const [acumuladoLoading, setAcumuladoLoading] = useState(false);
  const [acumuladoError, setAcumuladoError] = useState<string | null>(null);
  const [gastosManuales, setGastosManuales] = useState<IgfDiarioGastoManual[]>([]);
  const [gastosDesglose, setGastosDesglose] = useState<IgfDiarioGastoDesglose[]>([]);
  const [presupuestoNonce, setPresupuestoNonce] = useState(0);
  const [desgloseModal, setDesgloseModal] = useState<{
    plant: string;
    plantLabel: string;
    group: "corporativos" | "operativos";
    year: number;
    month: number;
    requestId: number;
    drafts: Record<string, string>;
    baseline: Record<string, string>;
    agregado: number | null;
    hasBreakdown: boolean;
    loading: boolean;
    loadError: string | null;
    contractOk: boolean;
  } | null>(null);
  const desgloseRequestRef = useRef(0);
  const expenseSaveRef = useRef(createExpenseSaveController());
  const desgloseModalRef = useRef(desgloseModal);
  desgloseModalRef.current = desgloseModal;
  const [gastoEdit, setGastoEdit] = useState<{ plant: string; field: "operativos" | "corporativos"; draft: string } | null>(null);
  const [gastoSaving, setGastoSaving] = useState(false);
  const [gastoEditError, setGastoEditError] = useState<string | null>(null);
  const margenRequestRef = useRef(0);
  const [margenModal, setMargenModal] = useState<{
    plant: string;
    label: string;
    corte: string;
    requestId: number;
    history: ReturnType<typeof margenHistorialFilas>;
    historyStatus: "loading" | "loaded" | "error";
    days: ReturnType<typeof margenDraft>[];
    ranges: ReturnType<typeof emptyMargenRanges>;
    error: string | null;
  } | null>(null);
  const [distribucionModal, setDistribucionModal] = useState<{
    plant: string;
    concepto: string;
    label: string;
    year: number;
    month: number;
    requestId: number;
    loading: boolean;
    schedule: IgfDiarioGastoDistribucion | null;
    editing: string | null;
    draft: string;
    error: string | null;
  } | null>(null);
  const distribucionRequestRef = useRef(0);
  const distribucionModalRef = useRef(distribucionModal);
  distribucionModalRef.current = distribucionModal;
  const [igfExcelUrl, setIgfExcelUrl] = useState("");
  const [uploadDay, setUploadDay] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      const v = localStorage.getItem(UPLOAD_DAY_STORAGE_KEY);
      return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
    } catch {
      return "";
    }
  }); // YYYY-MM-DD (corte real/proyección)
  const [versionAsOfCorte, setVersionAsOfCorte] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(VERSION_AS_OF_CORTE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [uploadDayHint, setUploadDayHint] = useState<string | null>(null);
  const [presupuestoGendByEmpresa, setPresupuestoGendByEmpresa] = useState<Record<string, number>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const s = localStorage.getItem(PRESUPUESTO_GEND_STORAGE_KEY);
      if (!s) return {};
      const parsed = JSON.parse(s) as Record<string, number>;
      if (typeof parsed !== "object" || parsed === null) return {};
      const normalized: Record<string, number> = {};
      for (const [key, val] of Object.entries(parsed)) {
        const nKey = presupuestoGendKey(key);
        if (nKey && typeof val === "number" && !Number.isNaN(val)) normalized[nKey] = val;
      }
      return normalized;
    } catch {
      return {};
    }
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(PRESUPUESTO_GEND_STORAGE_KEY, JSON.stringify(presupuestoGendByEmpresa));
    } catch {
      // ignore
    }
  }, [presupuestoGendByEmpresa]);
  const [inversionCdjzByEmpresa, setInversionCdjzByEmpresa] = useState<Record<string, number>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const s = localStorage.getItem(INVERSION_CDJZ_STORAGE_KEY);
      if (!s) return {};
      const parsed = JSON.parse(s) as Record<string, number>;
      if (typeof parsed !== "object" || parsed === null) return {};
      const normalized: Record<string, number> = {};
      for (const [key, val] of Object.entries(parsed)) {
        const nKey = presupuestoGendKey(key);
        if (nKey && typeof val === "number" && !Number.isNaN(val)) normalized[nKey] = val;
      }
      return normalized;
    } catch {
      return {};
    }
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(INVERSION_CDJZ_STORAGE_KEY, JSON.stringify(inversionCdjzByEmpresa));
    } catch {
      // ignore
    }
  }, [inversionCdjzByEmpresa]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const up = uploadDay.trim();
    try {
      if (up && /^\d{4}-\d{2}-\d{2}$/.test(up)) {
        localStorage.setItem(UPLOAD_DAY_STORAGE_KEY, up);
      } else {
        localStorage.removeItem(UPLOAD_DAY_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [uploadDay]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(VERSION_AS_OF_CORTE_KEY, versionAsOfCorte ? "1" : "0");
    } catch {
      // ignore
    }
  }, [versionAsOfCorte]);

  useEffect(() => {
    if (igfTableMode !== "igf_diario" || !token || !igfForecast || !igfMini) return;
    const up = uploadDay.trim();
    const cacheKey = `${token}|${igfForecast.year}|${igfForecast.month}|${up}|${versionAsOfCorte ? "1" : "0"}|${acumuladoNonce}`;
    const cached = acumuladoCacheRef.current;
    if (cached && cached.key === cacheKey) {
      const cachedMissing = missingAcumuladoPlants(igfMini.rows || [], cached.byPlant);
      setAcumuladoMissing(cachedMissing);
      setAcumuladoByPlant(cached.byPlant);
      setAcumuladoError(null);
      setAcumuladoLoading(false);
      return;
    }
    let cancel = false;
    setAcumuladoByPlant(null);
    setAcumuladoMissing([]);
    setAcumuladoError(null);
    setAcumuladoLoading(true);
    void (async () => {
      try {
        const data = await fetchIgfDiarioAcumulado({
          token,
          year: igfForecast.year,
          month: igfForecast.month,
          uploadDay: up,
          versionAsOfCorte,
        });
        if (cancel) return;
        const next: Record<string, AcumuladoPlantHit> = {};
        for (const item of data.rows || []) {
          const row = item as typeof item & Pick<AcumuladoPlantHit, "hg_reference" | "expense_reference">;
          const hit = {
            margen: row.margen,
            hg: row.hg,
            financials: row.financials,
            missing: row.missing,
            missing_components: row.missing_components,
            hg_reference: row.hg_reference,
            expense_reference: row.expense_reference,
          };
          for (const key of [row.plant_code, row.empresa, row.canon, row.igf_label]) {
            const text = String(key || "").trim();
            if (text) next[text] = hit;
          }
        }
        acumuladoCacheRef.current = { key: cacheKey, byPlant: next };
        const missing = missingAcumuladoPlants(igfMini.rows || [], next);
        setAcumuladoMissing(missing);
        setAcumuladoByPlant(next);
      } catch (error: unknown) {
        if (!cancel) {
          setAcumuladoByPlant(null);
          setAcumuladoMissing([]);
          setAcumuladoError(error instanceof Error ? error.message : "No se pudo cargar el IGF Diario acumulado");
        }
      } finally {
        if (!cancel) setAcumuladoLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [igfTableMode, token, igfForecast, igfMini, uploadDay, versionAsOfCorte, acumuladoNonce]);

  useEffect(() => {
    if (igfTableMode !== "igf_diario" || !token || !igfForecast) return;
    let cancel = false;
    setGastosManuales([]);
    setGastoEdit(null);
    void fetchIgfDiarioGastosManuales({
      token,
      year: igfForecast.year,
      month: igfForecast.month,
    })
      .then((data) => {
        if (!cancel) setGastosManuales(data.rows || []);
      })
      .catch((error: unknown) => {
        if (!cancel) {
          setGastoEditError(error instanceof Error ? error.message : "No se pudieron cargar los gastos manuales");
        }
      });
    return () => {
      cancel = true;
    };
  }, [igfTableMode, token, igfForecast?.year, igfForecast?.month, presupuestoNonce]);

  useEffect(() => {
    if (igfTableMode !== "igf_diario" || !token || !igfForecast) return;
    if (!usesDetailedExpenseLayout(igfForecast.year, igfForecast.month)) {
      setGastosDesglose([]);
      setDesgloseModal(null);
      return;
    }
    let cancel = false;
    void fetchIgfDiarioGastosDesglose({
      token,
      year: igfForecast.year,
      month: igfForecast.month,
    })
      .then((data) => {
        if (!cancel) setGastosDesglose(data.rows || []);
      })
      .catch((error: unknown) => {
        if (!cancel) {
          setGastoEditError(error instanceof Error ? error.message : "No se pudo cargar el desglose");
        }
      });
    return () => {
      cancel = true;
    };
  }, [igfTableMode, token, igfForecast?.year, igfForecast?.month, presupuestoNonce]);

  const saveGastoManual = async (
    plantCode: string,
    field: "operativos" | "corporativos",
    value: number | null
  ) => {
    if (!token || !igfForecast || !plantCode || gastoSaving) return;
    setGastoSaving(true);
    setGastoEditError(null);
    try {
      const saved = await patchIgfDiarioGastosManuales(token, {
        year: igfForecast.year,
        month: igfForecast.month,
        plant_code: plantCode,
        [field]: value,
      });
      setGastosManuales((prev) => {
        const rest = prev.filter((row) => foldPlantKey(row.plant_code) !== foldPlantKey(saved.plant_code));
        if (saved.deleted || !saved.row) return rest;
        return [...rest, saved.row];
      });
      setGastoEdit(null);
    } catch (error: unknown) {
      setGastoEditError(error instanceof Error ? error.message : "No se pudo guardar el gasto manual");
    } finally {
      setGastoSaving(false);
    }
  };

  const loadDesglosePeriod = async (next: {
    plant: string;
    plantLabel: string;
    group: "corporativos" | "operativos";
    year: number;
    month: number;
    agregado: number | null;
  }) => {
    const requestId = desgloseRequestRef.current + 1;
    desgloseRequestRef.current = requestId;
    const contractOk = usesDetailedExpenseLayout(next.year, next.month);
    setDistribucionModal(null);
    setGastoEditError(null);
    setDesgloseModal({
      ...next,
      requestId,
      contractOk,
      loading: Boolean(contractOk && token),
      loadError: contractOk ? null : "Este mes conserva el contrato anterior y no usa el desglose detallado.",
      drafts: {},
      baseline: {},
      hasBreakdown: false,
    });
    if (!contractOk || !token) return;
    try {
      const data = await fetchIgfDiarioGastosDesglose({ token, year: next.year, month: next.month });
      const fields = next.group === "corporativos" ? CORP_MODAL_FIELDS : OPER_MODAL_FIELDS;
      setDesgloseModal((prev) => {
        if (!prev || !acceptPeriodLoad(prev, { ...next, requestId })) return prev;
        if (!samePeriod(data.year, data.month, next.year, next.month)) return prev;
        const hit = desgloseForPlant(data.rows || [], {
          plant_code: next.plant,
          empresa: next.plantLabel,
        } as IgfForecastMiniRow);
        const built = draftsForGroup(hit, next.group, fields) as { drafts: Record<string, string>; hasBreakdown: boolean };
        return {
          ...prev,
          loading: false,
          loadError: null,
          drafts: built.drafts,
          baseline: { ...built.drafts },
          hasBreakdown: built.hasBreakdown,
        };
      });
    } catch (error: unknown) {
      setDesgloseModal((prev) => {
        if (!prev || prev.requestId !== requestId) return prev;
        return {
          ...prev,
          loading: false,
          loadError: error instanceof Error ? error.message : "No se pudo cargar el desglose",
          drafts: {},
          baseline: {},
          hasBreakdown: false,
        };
      });
    }
  };

  const changeDesgloseMonth = (delta: number) => {
    if (!desgloseModal) return;
    const allowed = canLeaveExpenseModal(
      expenseSaveRef.current,
      draftsDirty(desgloseModal.drafts, desgloseModal.baseline),
      () => window.confirm("Hay cambios sin guardar. Si cambias de mes, se descartan.")
    );
    if (!allowed) return;
    const next = shiftMonth(desgloseModal.year, desgloseModal.month, delta);
    void loadDesglosePeriod({
      plant: desgloseModal.plant,
      plantLabel: desgloseModal.plantLabel,
      group: desgloseModal.group,
      year: next.year,
      month: next.month,
      agregado: null,
    });
  };

  const closeDesglose = () => {
    const allowed = canLeaveExpenseModal(
      expenseSaveRef.current,
      Boolean(desgloseModal && draftsDirty(desgloseModal.drafts, desgloseModal.baseline)),
      () => window.confirm("Hay cambios sin guardar. ¿Cerrar sin guardar?")
    );
    if (!allowed) return;
    setDesgloseModal(null);
    setDistribucionModal(null);
  };

  const saveDesglose = async () => {
    if (!token || !igfForecast || !canSaveDesglose(desgloseModal, false) || !desgloseModal) return;
    const fields = desgloseModal.group === "corporativos" ? CORP_MODAL_FIELDS : OPER_MODAL_FIELDS;
    const numbers: Record<string, number> = {};
    for (const field of fields) {
      const raw = String(desgloseModal.drafts[field.key] || "").trim().replace(/,/g, "");
      const n = Number(raw);
      if (raw === "" || !Number.isFinite(n)) {
        setGastoEditError("Captura todos los conceptos. 0 es válido.");
        return;
      }
      numbers[field.key] = Math.round(n * 100) / 100;
    }
    const total = sumMoneyCents(fields.map((field) => numbers[field.key]));
    if (total == null) {
      setGastoEditError("Captura todos los conceptos. 0 es válido.");
      return;
    }
    const modalAtStart = desgloseModal;
    await performGuardedSave(expenseSaveRef.current, {
      identity: {
        requestId: modalAtStart.requestId,
        plant: modalAtStart.plant,
        group: modalAtStart.group,
        year: modalAtStart.year,
        month: modalAtStart.month,
      },
      execute: (operation) => patchIgfDiarioGastosDesglose(token, {
        year: operation.year,
        month: operation.month,
        plant_code: operation.plant,
        group: operation.group as "corporativos" | "operativos",
        ...numbers,
      }),
      readVisible: () => desgloseModalRef.current,
      readDashboard: () => igfForecastRef.current,
      matches: (operation, visible) => expenseSaveRef.current.matchesDesglose(operation, visible),
      onLock: () => {
        setGastoSaving(true);
        setGastoEditError(null);
      },
      onCache: (saved, operation) => {
        setGastosDesglose((prev) => {
          const rest = prev.filter((row) => foldPlantKey(row.plant_code) !== foldPlantKey(saved.plant_code));
          return [...rest, saved.row];
        });
        setGastosManuales((prev) => {
          const key = foldPlantKey(saved.plant_code);
          const current = prev.find((row) => foldPlantKey(row.plant_code) === key);
          const next = {
            plant_code: saved.plant_code,
            year: operation.year,
            month: operation.month,
            operativos: operation.group === "operativos" ? total : (current ? current.operativos : null),
            corporativos: operation.group === "corporativos" ? total : (current ? current.corporativos : null),
          };
          return [...prev.filter((row) => foldPlantKey(row.plant_code) !== key), next];
        });
      },
      onSuccess: (_saved, operation) => {
        setDesgloseModal((prev) => (
          expenseSaveRef.current.matchesDesglose(operation, prev) ? null : prev
        ));
      },
      onError: (error) => {
        setGastoEditError(error instanceof Error ? error.message : "No se pudo guardar el desglose");
      },
      onUnlock: () => setGastoSaving(false),
    });
  };

  const openMargenDiario = async (row: IgfForecastMiniRow) => {
    if (!token || !igfForecast) return;
    const plant = String(row.plant_code || row.empresa || "").trim();
    const label = String(row.empresa || plant);
    const { year, month } = igfForecast;
    const previous = margenHistorialPeriodo(year, month);
    const requestId = ++margenRequestRef.current;
    const request = { token, plant_code: plant, upload_day: uploadDay.trim(), version_as_of_corte: versionAsOfCorte };
    setMargenModal({
      plant,
      label,
      corte: request.upload_day,
      requestId,
      days: [],
      history: margenHistorialFilas(previous.fechas, []),
      historyStatus: "loading",
      ranges: emptyMargenRanges(),
      error: null,
    });

    // El histórico es de consulta. No se mezcla con los borradores editables.
    void fetchIgfDiarioMargenDiario({ ...request, year: previous.year, month: previous.month })
      .then((detail) => {
        setMargenModal((prev) => prev?.requestId === requestId
          ? { ...prev, history: margenHistorialFilas(previous.fechas, detail.days || []), historyStatus: "loaded" }
          : prev);
      })
      .catch(() => {
        setMargenModal((prev) => prev?.requestId === requestId ? { ...prev, historyStatus: "error" } : prev);
      });

    try {
      const detail = await fetchIgfDiarioMargenDiario({ ...request, year, month });
      setMargenModal((prev) => prev?.requestId === requestId
        ? { ...prev, corte: detail.corte, days: (detail.days || []).map(margenDraft) }
        : prev);
    } catch (error: unknown) {
      setMargenModal((prev) => prev?.requestId === requestId
        ? { ...prev, error: error instanceof Error ? error.message : "No se pudo cargar el margen diario" }
        : prev);
    }
  };

  const saveMargenDiario = async () => {
    if (!token || !igfForecast || !margenModal || gastoSaving) return;
    const changes: Array<{ fecha: string; precio?: number | null; costo_kg?: number | null; flete_kg?: number | null }> = [];
    for (const day of margenModal.days) {
      if (!day.editable) continue;
      const change: { fecha: string; precio?: number | null; costo_kg?: number | null; flete_kg?: number | null } = { fecha: day.fecha };
      let touched = false;
      const fields = [
        ["precio", "precioRestore", "originalPrecio", "Precio"] as const,
        ["costo", "costoRestore", "originalCosto", "Costo KG"] as const,
        ["flete", "fleteRestore", "originalFlete", "Flete KG"] as const,
      ];
      for (const [valueKey, restoreKey, originalKey, label] of fields) {
        const apiKey = valueKey === "precio" ? "precio" : valueKey === "costo" ? "costo_kg" : "flete_kg";
        if (day[restoreKey]) {
          change[apiKey] = null;
          touched = true;
        } else if (day[valueKey] !== day[originalKey]) {
          if (day[valueKey] == null || !Number.isFinite(day[valueKey])) {
            setMargenModal((prev) => (prev ? { ...prev, error: `${label} debe ser numérico. 0 es válido.` } : prev));
            return;
          }
          change[apiKey] = day[valueKey];
          touched = true;
        }
      }
      if (touched) changes.push(change);
    }
    if (!changes.length) {
      setMargenModal(null);
      return;
    }
    setGastoSaving(true);
    try {
      await patchIgfDiarioMargenDiario(token, {
        year: igfForecast.year,
        month: igfForecast.month,
        plant_code: margenModal.plant,
        upload_day: uploadDay.trim(),
        changes,
      });
      const detail = await fetchIgfDiarioMargenDiario({
        token,
        year: igfForecast.year,
        month: igfForecast.month,
        plant_code: margenModal.plant,
        upload_day: uploadDay.trim(),
        version_as_of_corte: versionAsOfCorte,
      });
      setMargenModal((prev) => (
        prev ? { ...prev, corte: detail.corte, days: (detail.days || []).map(margenDraft), error: null } : prev
      ));
      acumuladoCacheRef.current = null;
      setAcumuladoNonce((value) => value + 1);
    } catch (error: unknown) {
      setMargenModal((prev) => (
        prev ? { ...prev, error: error instanceof Error ? error.message : "No se pudo guardar el margen diario" } : prev
      ));
    } finally {
      setGastoSaving(false);
    }
  };

  const applyMargenRange = (field: "precio" | "costo_kg" | "flete_kg", restore: boolean) => {
    if (!igfForecast) return;
    setMargenModal((prev) => {
      if (!prev) return prev;
      const box = prev.ranges[field];
      const result = applyDraftField(prev.days, {
        field,
        desde: box.desde,
        hasta: box.hasta,
        corte: prev.corte,
        year: igfForecast.year,
        month: igfForecast.month,
        value: box.valor,
        restore,
      }) as { ok: boolean; error?: string; days: ReturnType<typeof margenDraft>[] };
      if (!result.ok) return { ...prev, error: result.error || "Rango inválido" };
      return { ...prev, days: result.days, error: null };
    });
  };

  const openDistribucion = async (concepto: string, label: string) => {
    if (!token || !desgloseModal || !canSaveDesglose(desgloseModal, false)) return;
    if (expenseSaveRef.current.isSaving()) return;
    const plant = desgloseModal.plant;
    const year = desgloseModal.year;
    const month = desgloseModal.month;
    const requestId = distribucionRequestRef.current + 1;
    distribucionRequestRef.current = requestId;
    setDistribucionModal({
      plant,
      concepto,
      label,
      year,
      month,
      requestId,
      loading: true,
      schedule: null,
      editing: null,
      draft: "",
      error: null,
    });
    try {
      const schedule = await fetchIgfDiarioGastosDistribucion({
        token,
        year,
        month,
        plant_code: plant,
        concepto,
      });
      setDistribucionModal((prev) => (
        prev && prev.requestId === requestId && prev.concepto === concepto && samePeriod(prev.year, prev.month, year, month)
          ? { ...prev, loading: false, schedule, error: schedule.error }
          : prev
      ));
    } catch (error: unknown) {
      setDistribucionModal((prev) => (
        prev && prev.requestId === requestId
          ? { ...prev, loading: false, error: error instanceof Error ? error.message : "No se pudo cargar la distribución" }
          : prev
      ));
    }
  };

  const closeDistribucion = () => {
    if (!canLeaveExpenseModal(expenseSaveRef.current, false, () => true)) return;
    setDistribucionModal(null);
  };

  const saveDistribucionDia = async (fecha: string, importe: number | null) => {
    const visible = distribucionModalRef.current;
    if (!token || !visible || visible.loading || gastoSaving) return;
    await performGuardedSave(expenseSaveRef.current, {
      identity: {
        requestId: visible.requestId,
        plant: visible.plant,
        year: visible.year,
        month: visible.month,
        concepto: visible.concepto,
      },
      execute: (operation) => patchIgfDiarioGastosDistribucion(token, {
        year: operation.year,
        month: operation.month,
        plant_code: operation.plant,
        concepto: String(operation.concepto),
        fecha,
        importe,
      }),
      readVisible: () => distribucionModalRef.current,
      matches: (operation, current) => expenseSaveRef.current.matchesDistribution(operation, current),
      onLock: () => setGastoSaving(true),
      onSuccess: (schedule, operation) => {
        setDistribucionModal((prev) => {
          if (!prev || !expenseSaveRef.current.matchesDistribution(operation, prev)) return prev;
          return {
            ...prev,
            schedule,
            editing: null,
            draft: "",
            error: typeof schedule.error === "string" ? schedule.error : null,
          };
        });
      },
      onError: (error, operation) => {
        setDistribucionModal((prev) => {
          if (!prev || !expenseSaveRef.current.matchesDistribution(operation, prev)) return prev;
          return { ...prev, error: error instanceof Error ? error.message : "No se pudo guardar el día" };
        });
      },
      onUnlock: () => setGastoSaving(false),
    });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea !== localStorage) return;
      if (e.key !== UPLOAD_DAY_STORAGE_KEY) return;
      const next = e.newValue && /^\d{4}-\d{2}-\d{2}$/.test(e.newValue) ? e.newValue : "";
      setUploadDay((prev) => (prev === next ? prev : next));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const [presupuestoDetalle, setPresupuestoDetalle] = useState<IgfForecastRow | null>(null);
  const [presupuestoDetalleItems, setPresupuestoDetalleItems] = useState<PresupuestoDetalleItem[] | null>(null);
  const [presupuestoDetalleLoading, setPresupuestoDetalleLoading] = useState(false);
  const [presupuestoDetalleError, setPresupuestoDetalleError] = useState<string | null>(null);
  const [presupuestoDetalleCategoriaSel, setPresupuestoDetalleCategoriaSel] = useState<string | null>(null);
  const [igfFoliosModal, setIgfFoliosModal] = useState<{ empresa: string; label: string; tipo: IgfFolioDetalleTipo } | null>(null);
  const [igfFoliosItems, setIgfFoliosItems] = useState<IgfFolioDetalleItem[] | null>(null);
  const [igfFoliosLoading, setIgfFoliosLoading] = useState(false);
  const [igfFoliosError, setIgfFoliosError] = useState<string | null>(null);
  const [inversionCdjzDraft, setInversionCdjzDraft] = useState<string>("");
  const [inversionCdjzSaved, setInversionCdjzSaved] = useState(false);
  const [igfMesAnterior, setIgfMesAnterior] = useState<IgfForecastResponse | null>(null);
  const [igfMesAnteriorLoading, setIgfMesAnteriorLoading] = useState(false);
  const [forecastRecalcLoading, setForecastRecalcLoading] = useState(false);
  const [forecastRecalcMsg, setForecastRecalcMsg] = useState<string | null>(null);
  const [evidenciasModalOpen, setEvidenciasModalOpen] = useState(false);
  const [usuariosModalOpen, setUsuariosModalOpen] = useState(false);
  const [planMaestroOpen, setPlanMaestroOpen] = useState(false);
  const [directorIaChatOpen, setDirectorIaChatOpen] = useState(false);
  const [categoryMovementModal, setCategoryMovementModal] = useState<{
    open: boolean;
    category: "CASA" | "COMISIONISTA";
    plant: string;
  } | null>(null);
  const [dicfModalCliente, setDicfModalCliente] = useState<string | null>(null);
  const [dicfModalPlant, setDicfModalPlant] = useState<string>("");
  const [categoryMovementResumen, setCategoryMovementResumen] = useState<{
    casa: ReturnType<typeof toModalResumenRows>;
    comisionista: ReturnType<typeof toModalResumenRows>;
  } | null>(null);
  const [evidenciasFechaInicio, setEvidenciasFechaInicio] = useState("");
  const [evidenciasFechaFin, setEvidenciasFechaFin] = useState("");
  const [evidenciasExportLoading, setEvidenciasExportLoading] = useState(false);
  const [evidenciasError, setEvidenciasError] = useState<string | null>(null);
  const [pronosticoModal, setPronosticoModal] = useState<{ empresa: string; plant_code: string } | null>(null);
  const [pronosticoDetail, setPronosticoDetail] = useState<PronosticoDetalleResponse | null>(null);
  const [pronosticoLoading, setPronosticoLoading] = useState(false);
  const [pronosticoError, setPronosticoError] = useState<string | null>(null);
  const [pronosticoSaving, setPronosticoSaving] = useState(false);
  const pronosticoSaveRef = useRef(false);
  const pronosticoSavedDaysRef = useRef("");
  const openedPronosticoFromQueryRef = useRef(false);

  const pronosticoSheetDisplay = useMemo(() => {
    if (!pronosticoDetail?.venta_sheet) return null;
    const rec = recomputeVentaSheetFromDays(pronosticoDetail);
    const base = rec ?? pronosticoDetail.venta_sheet;
    return mergeVentaSheetHighlights(base, pronosticoDetail);
  }, [pronosticoDetail]);

  const arrPageHref = useMemo(() => {
    if (!token) return "/arr";
    const q = new URLSearchParams();
    q.set("t", token);
    q.set("back", "1");
    const up = uploadDay.trim();
    if (up && /^\d{4}-\d{2}-\d{2}$/.test(up)) q.set("upload_day", up);
    return `/arr?${q.toString()}`;
  }, [token, uploadDay]);

  /** Misma vista ARR con caches React separados (`wsPlan` en ArrClient) para escenarios manuales. */
  const arrPlanPageHref = useMemo(() => {
    if (!token) return "/arr?arr_plan=1";
    const q = new URLSearchParams();
    q.set("t", token);
    q.set("back", "1");
    q.set("arr_plan", "1");
    const up = uploadDay.trim();
    if (up && /^\d{4}-\d{2}-\d{2}$/.test(up)) q.set("upload_day", up);
    return `/arr?${q.toString()}`;
  }, [token, uploadDay]);

  const accionesPageHref = useMemo(
    () => buildIgfForecastAccionesHref({ token, upload_day: uploadDay }),
    [token, uploadDay]
  );

  const comprasPageHref = useMemo(() => {
    if (!token) return "/compras";
    const q = new URLSearchParams();
    q.set("t", token);
    return `/compras?${q.toString()}`;
  }, [token]);

  /** Consola Gas Uber (HTML estático en backend-api). Sobrescribir con NEXT_PUBLIC_GAS_UBER_CONSOLA_URL si cambia el host. */
  const gasUberConsolaUrl =
    typeof process.env.NEXT_PUBLIC_GAS_UBER_CONSOLA_URL === "string" &&
    process.env.NEXT_PUBLIC_GAS_UBER_CONSOLA_URL.trim()
      ? process.env.NEXT_PUBLIC_GAS_UBER_CONSOLA_URL.trim()
      : "https://gasuber-backend-api.onrender.com/consola/";

  const isGAPageBlocked = token ? getRoleFromDashboardToken(token) === "GA" : false;
  const isGVPageBlocked = token ? getRoleFromDashboardToken(token) === "GV" : false;

  useEffect(() => {
    if (!token || !isGAPageBlocked) return;
    router.replace(`/dashboard?t=${encodeURIComponent(token)}`);
  }, [token, isGAPageBlocked, router]);

  useEffect(() => {
    if (!token || !isGVPageBlocked) return;
    router.replace(`/?t=${encodeURIComponent(token)}`);
  }, [token, isGVPageBlocked, router]);


  useEffect(() => {
    const t = parseTokenFromQuery(searchParams) || getTokenFromStorage();
    if (t) {
      setTokenInStorage(t);
      setToken(t);
      setUnauthorized(false);
    } else {
      setToken(null);
      setUnauthorized(true);
    }
  }, [searchParams]);

  useEffect(() => {
    lastIgfFetchKeyRef.current = "";
    igfForecastRef.current = null;
    acumuladoCacheRef.current = null;
    setIgfForecast(null);
    setIgfMini(null);
    setAcumuladoByPlant(null);
    setAcumuladoMissing([]);
    setPlantaFilter("");
  }, [token]);

  const pad2 = (n: number) => String(n).padStart(2, "0");

  const openEvidenciasModal = () => {
    if (igfForecast) {
      const y = igfForecast.year;
      const m = igfForecast.month;
      const last = new Date(y, m, 0).getDate();
      setEvidenciasFechaInicio(`${y}-${pad2(m)}-01`);
      setEvidenciasFechaFin(`${y}-${pad2(m)}-${pad2(last)}`);
    } else {
      const now = new Date();
      const y = now.getFullYear();
      const m = now.getMonth() + 1;
      const last = new Date(y, m, 0).getDate();
      setEvidenciasFechaInicio(`${y}-${pad2(m)}-01`);
      setEvidenciasFechaFin(`${y}-${pad2(m)}-${pad2(last)}`);
    }
    setEvidenciasError(null);
    setEvidenciasModalOpen(true);
  };

  const handleExportEvidenciasProvincia = () => {
    const t = token?.trim();
    if (!t) return;
    const ini = evidenciasFechaInicio.trim();
    const fin = evidenciasFechaFin.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ini) || !/^\d{4}-\d{2}-\d{2}$/.test(fin)) {
      setEvidenciasError("Indica fecha inicio y fecha fin válidas.");
      return;
    }
    if (ini > fin) {
      setEvidenciasError("La fecha inicio no puede ser posterior a la fecha fin.");
      return;
    }
    setEvidenciasExportLoading(true);
    setEvidenciasError(null);
    void (async () => {
      try {
        const buf = await fetchActionRegisterEvidenciasProvinciaBuffer(t, ini, fin);
        const blob = new Blob([buf], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `EVIDENCIAS_Provincia_${ini}_${fin}.xlsx`;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(a.href);
        setEvidenciasModalOpen(false);
      } catch (e: unknown) {
        setEvidenciasError(e instanceof Error ? e.message : "No se pudo generar el Excel de evidencias");
      } finally {
        setEvidenciasExportLoading(false);
      }
    })();
  };

  useEffect(() => {
    igfForecastRef.current = igfForecast;
  }, [igfForecast]);

  useEffect(() => {
    if (!token || !igfForecast || tokenHasGlobalPlantScope(token)) return;
    // Rows have already been scoped by the server to this authenticated session.
    const plants = igfForecast.rows.map((row) => String(row.empresa || "").trim()).filter(Boolean);
    setPlantaFilter((current) => plants.includes(current) ? current : plants[0] || "");
  }, [token, igfForecast]);

  useEffect(() => {
    if (!token || isGAPageBlocked || isGVPageBlocked) return;

    let cancelled = false;
    let fetching = false;

    const load = async () => {
      if (fetching || !token || cancelled) return;
      fetching = true;
      if (!igfForecastRef.current) setIgfLoading(true);
      setIgfError(null);
      try {
        let up = uploadDay.trim();
        // Una sola petición coherente con el corte ARR: si el usuario no eligió fecha, usar última carga del mes en curso (evita parpadeo venta/desc vs segunda petición).
        if (!up) {
          try {
            const now = new Date();
            const r = await fetchArrLastUploadDay(token, { year: now.getFullYear(), month: now.getMonth() + 1 });
            if (r?.upload_day && /^\d{4}-\d{2}-\d{2}$/.test(r.upload_day)) {
              up = r.upload_day;
            }
          } catch {
            /* ignore */
          }
        }
        let params: {
          year?: number;
          month?: number;
          upload_day?: string;
          include_mini?: boolean;
          version_as_of_corte?: boolean;
        };
        if (up && /^\d{4}-\d{2}-\d{2}$/.test(up)) {
          const prev = igfForecastRef.current;
          const resolved = resolveIgfYearMonthFromCorte(
            up,
            prev?.year && prev?.month ? { year: prev.year, month: prev.month } : null,
            prevUploadDayRef.current
          );
          params = {
            year: resolved.year,
            month: resolved.month,
            upload_day: up,
            include_mini: true,
            ...(versionAsOfCorte ? { version_as_of_corte: true } : {}),
          };
          if (resolved.closed) {
            setUploadDayHint(
              `Mes cerrado (corte ${up} posterior a ${lastYmdOfMonth(resolved.year, resolved.month)}): venta real`
            );
          } else {
            setUploadDayHint((h) => (h && h.startsWith("Mes cerrado") ? null : h));
          }
        } else {
          params = { include_mini: true };
        }
        const fetchKey = `${token}|${JSON.stringify(params)}`;
        if (lastIgfFetchKeyRef.current === fetchKey) {
          fetching = false;
          return;
        }
        lastIgfFetchKeyRef.current = fetchKey;
        const data = await fetchIgfForecast(token, params);
        if (!cancelled) {
          setIgfForecast(data);
          igfForecastRef.current = data;
          if (up && /^\d{4}-\d{2}-\d{2}$/.test(up)) prevUploadDayRef.current = up;
          if (data.mini) {
            setIgfMini(data.mini);
            setIgfMiniLoading(false);
            setIgfMiniError(null);
          }
          if (!uploadDay.trim() && up && /^\d{4}-\d{2}-\d{2}$/.test(up)) {
            setUploadDay(up);
            setUploadDayHint(`Última carga detectada: ${up}`);
          }
        }
      } catch (e: any) {
        if (!cancelled) {
          setIgfError(e?.message || "Error al cargar IGF Forecast");
        }
      } finally {
        fetching = false;
        if (!cancelled) {
          setIgfLoading(false);
        }
      }
    };

    void load();
    const id = setInterval(() => void load(), 60000);

    return () => {
      cancelled = true;
      clearInterval(id);
    };
    // No incluir igfForecast: cada setState del forecast re-disparaba el efecto y una segunda petición (parpadeo entre dos tablas).
  }, [token, isGAPageBlocked, isGVPageBlocked, uploadDay, versionAsOfCorte, presupuestoNonce]);

  useEffect(() => {
    if (!token || isGAPageBlocked || isGVPageBlocked || !igfForecast) return;
    if (igfForecast.mini) {
      setIgfMini(igfForecast.mini);
      setIgfMiniLoading(false);
      setIgfMiniError(null);
      return;
    }
    let cancelled = false;
    const ac = new AbortController();
    const timeoutMs = 120000;
    const tid = setTimeout(() => ac.abort(), timeoutMs);
    setIgfMiniLoading(true);
    setIgfMiniError(null);
    const up = uploadDay.trim();
    const params =
      up && /^\d{4}-\d{2}-\d{2}$/.test(up)
        ? {
            year: igfForecast.year,
            month: igfForecast.month,
            upload_day: up,
            ...(versionAsOfCorte ? { version_as_of_corte: true } : {}),
          }
        : { year: igfForecast.year, month: igfForecast.month };
    fetchIgfForecastMini(token, params, { signal: ac.signal })
      .then((data) => {
        if (!cancelled) setIgfMini(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : "Error al cargar mini-resumen";
          const isAbort =
            (e instanceof Error && e.name === "AbortError") || (typeof msg === "string" && /aborted|abort/i.test(msg));
          setIgfMiniError(
            isAbort
              ? `Tiempo de espera agotado (${timeoutMs / 1000}s). El servidor puede estar ocupado o frío (p. ej. Render); reintente. Tras descargar el Excel al menos una vez, el mini-resumen suele ser más rápido (snapshot PROY).`
              : msg
          );
        }
      })
      .finally(() => {
        clearTimeout(tid);
        if (!cancelled) setIgfMiniLoading(false);
      });
    return () => {
      cancelled = true;
      clearTimeout(tid);
      ac.abort();
    };
  }, [token, isGAPageBlocked, isGVPageBlocked, igfForecast, uploadDay, versionAsOfCorte]);

  useEffect(() => {
    if (!token || isGAPageBlocked || isGVPageBlocked || !igfForecast) return;
    if (uploadDay.trim()) return;
    let cancelled = false;
    fetchArrLastUploadDay(token, { year: igfForecast.year, month: igfForecast.month })
      .then((r) => {
        if (cancelled) return;
        if (r?.upload_day) {
          setUploadDayHint(`Última carga detectada: ${r.upload_day}`);
        } else {
          setUploadDayHint("No hay fecha de carga registrada (se usa la fecha de hoy).");
        }
      })
      .catch(() => {
        if (!cancelled) setUploadDayHint(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, igfForecast?.year, igfForecast?.month, isGAPageBlocked, isGVPageBlocked, uploadDay]);

  useEffect(() => {
    if (!token || isGAPageBlocked || isGVPageBlocked || !igfForecast || !plantaFilter || igfTableMode === "igf_diario") {
      setIgfMesAnterior(null);
      setIgfMesAnteriorLoading(false);
      return;
    }
    const y = igfForecast.year;
    const m = igfForecast.month;
    const prevMonth = m === 1 ? 12 : m - 1;
    const prevYear = m === 1 ? y - 1 : y;
    setIgfMesAnteriorLoading(true);
    fetchIgfForecast(token, { year: prevYear, month: prevMonth })
      .then(setIgfMesAnterior)
      .catch(() => setIgfMesAnterior(null))
      .finally(() => setIgfMesAnteriorLoading(false));
  }, [token, plantaFilter, igfTableMode, igfForecast?.year, igfForecast?.month, isGAPageBlocked, isGVPageBlocked]);

  const openPronosticoMiniRow = async (row: IgfForecastMiniRow) => {
    const forecast = igfForecast;
    const authToken = token;
    if (!forecast || !authToken) return;
    if (!canOpenPronosticoMiniRow(row, authToken, forecast)) return;
    const pc = String(row.plant_code || "").trim();
    setPronosticoModal({ empresa: row.empresa || "", plant_code: pc });
    setPronosticoDetail(null);
    setPronosticoError(null);
    setPronosticoLoading(true);
    try {
      const up = uploadDay.trim();
      const data = await fetchPronosticoDetalle(authToken, {
        year: forecast.year,
        month: forecast.month,
        plant_code: pc,
        ...(up && /^\d{4}-\d{2}-\d{2}$/.test(up) ? { upload_day: up } : {}),
      });
      setPronosticoDetail(data);
      pronosticoSavedDaysRef.current = pronosticoDaysKey(data.days);
    } catch (e: unknown) {
      setPronosticoError(e instanceof Error ? e.message : "Error al cargar pronóstico");
    } finally {
      setPronosticoLoading(false);
    }
  };

  useEffect(() => {
    const decision = decideOpenPronosticoFromQuery({
      alreadyOpened: openedPronosticoFromQueryRef.current,
      openFlag: searchParams.get("open_pronostico"),
      token,
      igfForecast,
      igfMini,
      plantHint: searchParams.get("empresa"),
    });
    if (decision.action === "wait" || decision.action === "skip") return;
    openedPronosticoFromQueryRef.current = true;
    if (decision.action === "open" && decision.row) {
      void openPronosticoMiniRow(decision.row);
    }
  }, [igfMini, igfForecast, token, searchParams]);

  useEffect(() => {
    if (!categoryMovementModal?.open || !token || !categoryMovementModal.plant || !igfForecast) {
      return;
    }
    let cancelled = false;
    void fetchArrClientesMes(token, {
      year: igfForecast.year,
      month: igfForecast.month,
      empresa: categoryMovementModal.plant,
    })
      .then((resp) => {
        if (cancelled) return;
        setCategoryMovementResumen({
          casa: toModalResumenRows(buildCategoryCommissionFromArrRows(resp.rows, "CASA")),
          comisionista: toModalResumenRows(buildCategoryCommissionFromArrRows(resp.rows, "COMISIONISTA")),
        });
      })
      .catch(() => {
        if (!cancelled) setCategoryMovementResumen(null);
      });
    return () => {
      cancelled = true;
    };
  }, [categoryMovementModal, token, igfForecast]);

  if (unauthorized) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="rounded-lg border border-slate-700 bg-slate-800 p-6 text-center">
          <h1 className="text-lg font-semibold text-white">Acceso no autorizado</h1>
          <p className="mt-2 text-sm text-slate-400">
            Abre el enlace que recibiste por WhatsApp (válido 20 horas) o escribe &quot;dashboard&quot; en el bot.
          </p>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <p className="text-slate-400">Cargando…</p>
      </div>
    );
  }

  if (isGAPageBlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <p className="text-slate-400">Redirigiendo al dashboard…</p>
      </div>
    );
  }

  if (isGVPageBlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <p className="text-slate-400">Redirigiendo a Delta ingreso Forecast…</p>
      </div>
    );
  }

  const getPresupuestoKgWithGend = (row: IgfForecastRow): number | null => {
    const base = row.presupuesto_kg != null && !Number.isNaN(Number(row.presupuesto_kg)) ? Number(row.presupuesto_kg) : null;
    const extraMxn = presupuestoGendByEmpresa[presupuestoGendKey(row.empresa || "")] ?? 0;
    const ventaTon = row.venta_ton != null && !Number.isNaN(Number(row.venta_ton)) ? Number(row.venta_ton) : 0;
    const ventaKg = ventaTon * 1000;
    if (!ventaKg || !extraMxn) return base;
    const deltaKg = -(Math.abs(extraMxn) / ventaKg);
    return (base ?? 0) + deltaKg;
  };

  /** Folios/API suelen traer inversión como magnitud positiva ($/kg); en UI es costo → mismo criterio que el modal (valor negativo). */
  const inversionesKgParaVista = (raw: number | null | undefined): number | null => {
    if (raw == null || Number.isNaN(Number(raw))) return null;
    const x = Number(raw);
    if (x === 0) return 0;
    return x > 0 ? -x : x;
  };

  const getInversionesKgWithCdjz = (row: IgfForecastRow): number | null => {
    const base = row.inversiones_kg != null && !Number.isNaN(Number(row.inversiones_kg)) ? Number(row.inversiones_kg) : null;
    const extraMxn = inversionCdjzByEmpresa[presupuestoGendKey(row.empresa || "")] ?? 0;
    const ventaTon = row.venta_ton != null && !Number.isNaN(Number(row.venta_ton)) ? Number(row.venta_ton) : 0;
    const ventaKg = ventaTon * 1000;
    if (!ventaKg || !extraMxn) return inversionesKgParaVista(base);
    const baseMxn = Math.abs(base ?? 0) * ventaKg;
    const totalMxn = baseMxn + Math.abs(extraMxn);
    return totalMxn > 0 ? -(Math.round((totalMxn / ventaKg) * 100) / 100) : inversionesKgParaVista(base);
  };

  const getResultadoFinalImporteWithCdjz = (row: IgfForecastRow): number => {
    const n = (x: unknown): number => (x != null && !Number.isNaN(Number(x)) ? Number(x) : 0);
    const ventaKg = n(row.venta_ton) * 1000;
    return getResultadoFinalKgFromDisplayedValues(row) * ventaKg;
  };

  const getUtilOperKgFromDisplayedValues = (row: IgfForecastRow): number => {
    const n = (x: unknown): number => (x != null && !Number.isNaN(Number(x)) ? Number(x) : 0);
    // Verdes: Margen + Com.Desc + Depósito y cierre (tal cual el signo en pantalla).
    // Rojos: Presupuesto, Folios ZP, Folios carro, Impuesto, HG, Bancos, Prov. (tal cual).
    return (
      n(row.margen_kg) +
      n(row.com_desc_kg) +
      n(row.deposito_cierre_kg) -
      n(getPresupuestoKgWithGend(row)) -
      n(row.folios_aprob_zp_kg) -
      n(row.folios_carro_kg) -
      n(row.impuesto_kg) -
      n(row.hg_kg) -
      n(row.bancos_planta_kg) -
      n(row.provision_planta_kg)
    );
  };

  const getUtilOperImporteFromDisplayedValues = (row: IgfForecastRow): number => {
    const n = (x: unknown): number => (x != null && !Number.isNaN(Number(x)) ? Number(x) : 0);
    return getUtilOperKgFromDisplayedValues(row) * (n(row.venta_ton) * 1000);
  };

  const getResultadoFinalKgFromDisplayedValues = (row: IgfForecastRow): number => {
    const n = (x: unknown): number => (x != null && !Number.isNaN(Number(x)) ? Number(x) : 0);
    // Util. Oper. + Inversiones (verde, con signo) − Gtos/Apoyos Corp − Bancos Corp. − Otros Programas (rojos).
    return (
      getUtilOperKgFromDisplayedValues(row) +
      n(getInversionesKgWithCdjz(row)) -
      n(row.gtos_apoyos_corp_kg) -
      n(row.bancos_corp_kg) -
      n(row.otros_programas_kg)
    );
  };

  const handleRecalcForecastProvincia = async () => {
    if (!token || !igfForecast) return;
    setForecastRecalcLoading(true);
    setForecastRecalcMsg(null);
    try {
      await postForecastProvincia(token, { year: igfForecast.year, month: igfForecast.month });
      acumuladoCacheRef.current = null;
      setAcumuladoNonce((value) => value + 1);
      const up = uploadDay.trim();
      const data = await fetchIgfForecast(token, {
        year: igfForecast.year,
        month: igfForecast.month,
        include_mini: true,
        ...(up && /^\d{4}-\d{2}-\d{2}$/.test(up) ? { upload_day: up } : {}),
        ...(versionAsOfCorte && up && /^\d{4}-\d{2}-\d{2}$/.test(up) ? { version_as_of_corte: true } : {}),
      });
      setIgfForecast(data);
      if (data.mini) {
        setIgfMini(data.mini);
        setIgfMiniError(null);
      }
      setForecastRecalcMsg("Venta forecast recalculado (ARR provincia) y tabla actualizada.");
    } catch (e: unknown) {
      setForecastRecalcMsg(e instanceof Error ? e.message : "Error al recalcular forecast");
    } finally {
      setForecastRecalcLoading(false);
    }
  };

  const openIgfFoliosDetalle = async (row: IgfForecastRow, tipo: IgfFolioDetalleTipo, label: string) => {
    setIgfFoliosModal({ empresa: row.empresa || "", tipo, label });
    setIgfFoliosItems(null);
    setIgfFoliosError(null);
    setInversionCdjzSaved(false);
    if (tipo === "inversiones") {
      const key = presupuestoGendKey(row.empresa || "");
      const current = inversionCdjzByEmpresa[key] ?? 0;
      setInversionCdjzDraft(current ? String(current) : "");
    }
    if (!token || !igfForecast) return;
    setIgfFoliosLoading(true);
    try {
      const data = await fetchIgfFoliosDetalle(token, {
        year: igfForecast.year,
        month: igfForecast.month,
        empresa: row.empresa || "",
        tipo,
      });
      setIgfFoliosItems(data.folios || []);
    } catch (e: unknown) {
      setIgfFoliosError(e instanceof Error ? e.message : "Error al cargar folios");
    } finally {
      setIgfFoliosLoading(false);
    }
  };

  const handleOpenPronosticoFromChat = (action: { plant?: string | null }) => {
    const row = findPronosticoMiniRow(igfMini && igfMini.rows, action && action.plant);
    if (row) void openPronosticoMiniRow(row);
  };

  const handleOpenCategoryMovementFromChat = (action: {
    category?: "CASA" | "COMISIONISTA" | null;
    plant?: string | null;
  }) => {
    const plant = String(action.plant || plantaFilter || "").trim();
    const category = action.category === "COMISIONISTA" ? "COMISIONISTA" : "CASA";
    setCategoryMovementModal({ open: true, category, plant });
  };

  const handleOpenClientDeltaForecastFromChat = (action: {
    client?: string | null;
    plant?: string | null;
  }) => {
    const client = String(action.client || "").trim();
    if (!client) return;
    setDicfModalPlant(String(action.plant || plantaFilter || "").trim());
    setDicfModalCliente(client);
  };

  const togglePronosticoDayByFecha = (fecha: string) => {
    if (!fecha || pronosticoSaveRef.current) return;
    setPronosticoDetail((prev) => {
      if (!prev?.days?.length) return prev;
      const days = prev.days.map((d) =>
        d.fecha === fecha ? { ...d, selected: !(d.selected !== false) } : d
      );
      return { ...prev, days };
    });
  };

  const savePronosticoMiniDays = async () => {
    if (!pronosticoDetail || !token || !igfForecast || pronosticoSaveRef.current) return false;
    pronosticoSaveRef.current = true;
    setPronosticoSaving(true);
    setPronosticoError(null);
    try {
      const up = uploadDay.trim();
      await postPronosticoDias(token, {
        year: igfForecast.year,
        month: igfForecast.month,
        plant_code: pronosticoDetail.plant_code,
        ...(up && /^\d{4}-\d{2}-\d{2}$/.test(up) ? { upload_day: up } : {}),
        days: Array.isArray(pronosticoDetail.days)
          ? pronosticoDetail.days.map((d) => ({ fecha: d.fecha, selected: d.selected }))
          : [],
      });
      // The accumulated financials depend on the selected projection days too.
      acumuladoCacheRef.current = null;
      setAcumuladoByPlant(null);
      setAcumuladoLoading(true);
      setAcumuladoNonce((value) => value + 1);
      lastIgfFetchKeyRef.current = "";
      const data = await fetchIgfForecast(token, {
        year: igfForecast.year,
        month: igfForecast.month,
        ...(up && /^\d{4}-\d{2}-\d{2}$/.test(up) ? { upload_day: up } : {}),
        ...(versionAsOfCorte && up && /^\d{4}-\d{2}-\d{2}$/.test(up) ? { version_as_of_corte: true } : {}),
        include_mini: true,
      });
      setIgfForecast(data);
      igfForecastRef.current = data;
      if (data.mini) setIgfMini(data.mini);
      const refreshed = await fetchPronosticoDetalle(token, {
        year: igfForecast.year,
        month: igfForecast.month,
        plant_code: pronosticoDetail.plant_code,
        ...(up && /^\d{4}-\d{2}-\d{2}$/.test(up) ? { upload_day: up } : {}),
      });
      setPronosticoDetail(refreshed);
      pronosticoSavedDaysRef.current = pronosticoDaysKey(refreshed.days);
      return true;
    } catch (e: unknown) {
      setPronosticoError(e instanceof Error ? e.message : "Error al guardar");
      return false;
    } finally {
      pronosticoSaveRef.current = false;
      setPronosticoSaving(false);
    }
  };

  const closePronostico = async () => {
    if (pronosticoSaveRef.current) return;
    const dirty = pronosticoDetail && pronosticoDaysKey(pronosticoDetail.days) !== pronosticoSavedDaysRef.current;
    if (dirty && !(await savePronosticoMiniDays())) return;
    setPronosticoModal(null);
    setPronosticoDetail(null);
    setPronosticoError(null);
  };

  const forecastRows: IgfForecastRow[] = forecastRowsForRender(igfForecast);

  return (
    <div className="min-h-screen flex flex-col">
      <div className="border-b border-slate-700 bg-slate-900/50 px-4 py-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center">
        <div className="flex flex-nowrap items-center gap-2 shrink-0 relative z-10">
          <h1 className="text-xl font-semibold text-white shrink-0">IGF Forecast</h1>
          {token && (
            <button
              type="button"
              onClick={() => setPlanMaestroOpen(true)}
              className="inline-flex items-center rounded border border-cyan-500/80 bg-cyan-950/70 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-900/60 shadow-sm"
            >
              PLAN MAESTRO
            </button>
          )}
          {token && (
            <button
              type="button"
              onClick={openEvidenciasModal}
              className="inline-flex items-center gap-2 rounded border border-rose-500/80 bg-rose-950/60 px-5 py-2 text-sm font-semibold text-rose-100 hover:bg-rose-900/50 shadow-sm"
            >
              EVIDENCIAS
            </button>
          )}
          {token && (
            <button
              type="button"
              onClick={() => setDirectorIaChatOpen(true)}
              className="inline-flex items-center rounded border border-teal-400/80 bg-teal-800/80 px-4 py-2 text-sm font-semibold text-teal-50 hover:bg-teal-700/80 shadow-sm"
            >
              Chat Director IA
            </button>
          )}
        </div>
        <div className="min-w-0 px-3 sm:px-4 flex items-center justify-center overflow-hidden">
          <p
            className="font-serif whitespace-nowrap leading-none text-center pointer-events-none select-none text-[clamp(0.85rem,2.45vw,2.85rem)] -translate-x-[clamp(0rem,1vw,1.5rem)]"
            aria-label="Tomza en Acción"
          >
            <span className="text-white not-italic">Tomza</span>
            <span className="text-amber-300 italic"> en Acción</span>
          </p>
        </div>
        <div className="flex justify-end shrink-0 relative z-10">
          <Link
            href={token ? `/?t=${encodeURIComponent(token)}` : "/"}
            className="text-sm text-amber-300 hover:text-amber-200 underline shrink-0"
          >
            ← KPI Financieros
          </Link>
        </div>
      </div>
      <div className="flex flex-wrap gap-3 px-4 py-3 border-b border-slate-700/80 bg-slate-800/30 items-center">
        <label className="inline-flex items-center gap-2 rounded border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-slate-200">
          <span className="text-slate-400">Fecha de carga (corte):</span>
          <input
            type="date"
            value={uploadDay}
            onChange={(e) => setUploadDay(e.target.value)}
            className="rounded border border-slate-600 bg-slate-900 px-2 py-1 text-slate-200 text-sm"
          />
        </label>
        <label
          className="inline-flex items-center gap-2 rounded border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-slate-200"
          title="Si está activo, usa la última versión IGF cargada hasta la fecha de corte (no la última del mes)."
        >
          <input
            type="checkbox"
            checked={versionAsOfCorte}
            disabled={!uploadDay.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(uploadDay.trim())}
            onChange={(e) => setVersionAsOfCorte(e.target.checked)}
            className="rounded border-slate-600"
          />
          <span className="text-slate-300 whitespace-nowrap">Versión ≤ corte</span>
        </label>
        {uploadDayHint && <span className="text-xs text-slate-400">{uploadDayHint}</span>}
        {igfForecast && token && (
          <button
            type="button"
            onClick={() => void handleRecalcForecastProvincia()}
            disabled={forecastRecalcLoading}
            className="inline-flex items-center gap-2 rounded bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
          >
            {forecastRecalcLoading ? "Calculando…" : "Recalcular venta forecast (ARR)"}
          </button>
        )}
        {forecastRecalcMsg && (
          <span className={`text-sm ${forecastRecalcMsg.startsWith("Error") ? "text-red-400" : "text-emerald-400"}`}>
            {forecastRecalcMsg}
          </span>
        )}
        <Link
          href={token ? `/dashboard?t=${encodeURIComponent(token)}` : "/dashboard"}
          className="inline-flex items-center gap-2 rounded bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600"
        >
          Ver dashboard de folios
        </Link>
        <Link
          href={accionesPageHref}
          className="inline-flex items-center gap-2 rounded bg-slate-700 px-4 py-2 text-sm font-medium text-white hover:bg-slate-600"
        >
          Acciones
        </Link>
        <Link
          href={arrPageHref}
          className="inline-flex items-center gap-2 rounded bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500"
        >
          ARR
        </Link>
        <Link
          href={arrPlanPageHref}
          className="inline-flex items-center gap-2 rounded border border-violet-500/70 bg-violet-950/50 px-4 py-2 text-sm font-medium text-violet-100 hover:bg-violet-900/45"
        >
          ARR Plan
        </Link>
        <a
          href={gasUberConsolaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded border border-cyan-600/80 bg-slate-900 px-4 py-2 text-sm font-medium text-cyan-200 hover:bg-slate-800 hover:border-cyan-500"
        >
          Consola Gas Uber
        </a>
        {token && (
          <button
            type="button"
            onClick={() => setUsuariosModalOpen(true)}
            className="inline-flex items-center gap-2 rounded bg-slate-700 px-4 py-2 text-sm font-medium text-white hover:bg-slate-600"
          >
            Usuarios
          </button>
        )}
        {token && tokenCanAccessCompras(token) && (
          <Link
            href={comprasPageHref}
            className="inline-flex items-center gap-2 rounded border border-cyan-500/70 bg-slate-900 px-4 py-2 text-sm font-medium text-cyan-100 hover:bg-slate-800"
          >
            Compras
          </Link>
        )}
        {token && gprToken === token && (
          <Link href="/gasto-presupuesto-real"
            className="inline-flex items-center gap-2 rounded border border-cyan-500/70 bg-slate-900 px-4 py-2 text-sm font-medium text-cyan-100 hover:bg-slate-800">
            Gasto Presupuesto Real
          </Link>
        )}
      </div>
      <main className={plantaFilter ? "flex-1 p-4 flex flex-col" : "flex-1 p-4"}>
        <section className={`rounded-lg border border-slate-700 bg-slate-800/60 p-4 ${plantaFilter ? "flex-shrink-0" : ""}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-medium text-slate-200">IGF Forecast</h2>
              <div className="flex items-center gap-1" role="group" aria-label="Modo de la tabla IGF">
                <button
                  type="button"
                  onClick={() => setIgfTableMode("forecast")}
                  className={`rounded px-2 py-1 text-xs font-semibold ${igfTableMode === "forecast" ? "bg-sky-600 text-white" : "bg-slate-700 text-slate-200"}`}
                >
                  Forecast
                </button>
                <button
                  type="button"
                  onClick={() => setIgfTableMode("igf_diario")}
                  className={`rounded px-2 py-1 text-xs font-semibold ${igfTableMode === "igf_diario" ? "bg-sky-600 text-white" : "bg-slate-700 text-slate-200"}`}
                >
                  IGF Diario acumulado
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                        {igfForecast && (
                <>
                  <label className="flex items-center gap-1.5 text-xs text-slate-400">
                    <span>Planta:</span>
                    <select
                      value={plantaFilter}
                      onChange={(e) => setPlantaFilter(e.target.value)}
                      className="rounded border border-slate-600 bg-slate-700 px-2 py-1 text-slate-200 text-xs"
                    >
                      {tokenHasGlobalPlantScope(token) && <option value="">Todas</option>}
                      {Array.from(new Set(forecastRows.map((r) => r.empresa?.trim()).filter(Boolean))).sort().map((emp) => (
                        <option key={emp} value={emp}>{emp}</option>
                      ))}
                    </select>
                  </label>
                  {token && usesDetailedExpenseLayout(igfForecast.year, igfForecast.month) && (
                    <IgfPresupuestoUpload token={token}
                      plants={Array.from(new Set(forecastRows.map(r => r.empresa?.trim()).filter(Boolean)))}
                      initialPlant={plantaFilter} year={igfForecast.year} month={igfForecast.month}
                      onSaved={() => {
                        lastIgfFetchKeyRef.current = "";
                        acumuladoCacheRef.current = null;
                        setPresupuestoNonce(value => value + 1);
                        setAcumuladoNonce(value => value + 1);
                      }} />
                  )}
                  {token && (
                    <button
                      type="button"
                      onClick={() => {
                        setForecastExcelMsg(null);
                        const todas = !plantaFilter;
                        if (todas && !tokenHasGlobalPlantScope(token)) {
                          setForecastExcelMsg("No tienes alcance global para exportar IGF Diario Todas.");
                          return;
                        }
                        const url = getDashboardExcelDownloadUrl(
                          token,
                          igfForecast.year,
                          igfForecast.month,
                          uploadDay,
                          versionAsOfCorte,
                          todas ? null : plantaFilter,
                          !todas,
                          todas
                        );
                        setIgfExcelUrl(url);
                        setIgfGraficaOpen(true);
                      }}
                      className="inline-flex items-center rounded bg-slate-600 px-2 py-1 text-xs font-medium text-white hover:bg-slate-500"
                    >
                      IGFDiario
                    </button>
                  )}
                  {token && igfTableMode === "igf_diario" && presupuestoGendKey(plantaFilter) === "acapulco" && (
                    <IgfDiarioTallerUpload token={token} compact />
                  )}
                  {token && igfTableMode === "igf_diario" && presupuestoGendKey(plantaFilter) === "puebla" && (
                    <IgfPueblaTallerUpload key={token} token={token} />
                  )}
                  {token && igfTableMode === "igf_diario" && presupuestoGendKey(plantaFilter) === "queretaro" && (
                    <IgfQueretaroTallerUpload key={token} token={token} />
                  )}
                  {token && igfTableMode === "igf_diario" && presupuestoGendKey(plantaFilter) === "tehuacan" && (
                    <IgfTehuacanTallerUpload key={token} token={token} />
                  )}
                  {token && igfTableMode === "igf_diario" && presupuestoGendKey(plantaFilter) === "morelos" && (
                    <IgfMorelosTallerUpload key={token} token={token} />
                  )}
                  {token && igfTableMode === "igf_diario" && presupuestoGendKey(plantaFilter) === "san luis" && (
                    <IgfSanLuisTallerUpload key={token} token={token} />
                  )}
                  {forecastExcelMsg && (
                    <span className="text-xs text-amber-300" role="status">
                      {forecastExcelMsg}
                    </span>
                  )}
                  <span className="text-xs text-slate-500">
                    {MESES[igfForecast.month - 1]} {igfForecast.year}
                    {igfForecast.version_number != null && ` · v${igfForecast.version_number}`}
                    {igfForecast.version_as_of_corte && igfForecast.version_created_at
                      ? ` (≤ ${igfForecast.version_created_at})`
                      : ""}
                  </span>
                </>
              )}
            </div>
          </div>
          {igfLoading && <p className="text-sm text-slate-400">Cargando datos…</p>}
          {igfError && <p className="text-sm text-red-400">{igfError}</p>}
          {!igfLoading && !igfError && igfForecast && (
            <>
            {igfMiniLoading && <p className="text-xs text-slate-400 mb-2">Cargando mini-resumen…</p>}
            {igfMiniError && <p className="text-xs text-red-400 mb-2">{igfMiniError}</p>}
            {igfTableMode === "igf_diario" && acumuladoLoading && (
              <p className="mb-2 text-xs text-slate-400">Cargando IGF Diario acumulado…</p>
            )}
            {igfTableMode === "igf_diario" && !acumuladoLoading && acumuladoError && (
              <p className="mb-2 text-xs text-red-400">{acumuladoError}</p>
            )}
            {igfTableMode === "igf_diario" && !acumuladoLoading && !acumuladoError && acumuladoMissing.length > 0 && (
              <p className="mb-2 text-xs text-amber-300">
                IGF Diario acumulado incompleto. Se muestran las cifras disponibles; los resultados dependientes quedan sin cifra
                {acumuladoMissing.length ? `: ${acumuladoMissing.join("; ")}` : ""}
              </p>
            )}
            {igfTableMode === "igf_diario" && gastoEditError && (
              <p className="mb-2 text-xs text-red-400">{gastoEditError}</p>
            )}
            {igfMini && igfMini.rows && igfMini.rows.length > 0 && (igfTableMode === "forecast" || (igfTableMode === "igf_diario" && !acumuladoLoading && !acumuladoError && acumuladoByPlant)) && (() => {
              const miniView = igfTableMode === "igf_diario" && !acumuladoLoading && !acumuladoError && acumuladoByPlant
                ? applyDesgloseTotals(
                    applyManualGastosToAcumulado(applyIgfDiarioAcumuladoMini(igfMini, acumuladoByPlant), gastosManuales),
                    gastosDesglose,
                    igfForecast.year,
                    igfForecast.month
                  )
                : igfMini;
              if (!miniView) return null;
              const plantRows = plantaFilter
                ? miniView.rows.filter((r) => (r.empresa || "").trim() === plantaFilter)
                : miniView.rows;
              const zona = miniView.zona;
              const miniCols = [
                { key: "ventaTon" as const, label: "Venta", fmt: (v: number) => fmtNum(v, 2), money: false },
                { key: "margen" as const, label: "Margen", fmt: (v: number) => fmtNum(v), money: false },
                { key: "comDesc" as const, label: "Com. y Desc.", fmt: (v: number) => fmtNum(v), money: false },
                { key: "impuestos" as const, label: "Impuestos", fmt: (v: number) => fmtNum(v), money: false },
                { key: "hgKg" as const, label: "HG - $/Kg", fmt: (v: number) => fmtNum(v), money: false },
                { key: "ingreso" as const, label: "INGRESO", fmt: (v: number) => fmtNum(v, 0), money: true },
                { key: "operativos" as const, label: "OPERATIVOS", fmt: (v: number) => fmtNum(v, 0), money: true },
                { key: "corporativos" as const, label: "CORPORATIVOS", fmt: (v: number) => fmtNum(v, 0), money: true },
                { key: "gasto" as const, label: "GASTO", fmt: (v: number) => fmtNum(v, 0), money: true },
                { key: "utilOperImporte" as const, label: "Util. Operación - Importe", fmt: (v: number) => fmtNum(v, 0), money: true },
                { key: "resultadoFinalImporte" as const, label: "Resultado Final - Importe", fmt: (v: number) => fmtNum(v, 0), money: true },
              ];
              const renderRow = (r: IgfForecastMiniRow, isZona: boolean) => (
                <tr
                  key={r.empresa}
                  className={
                    isZona
                      ? "border-t-2 border-slate-600 bg-slate-700/50"
                      : "border-b border-slate-700/80"
                  }
                >
                  <td
                    className={`py-2 px-2 text-left text-[0.6em] font-semibold text-slate-100 border-r border-slate-600 ${
                      isZona ? "text-base font-bold" : ""
                    }`}
                  >
                    {r.empresa}
                    {!isZona && igfTableMode === "igf_diario" && acumuladoByPlant && (() => {
                      const hit = acumuladoLookup(r, acumuladoByPlant);
                      if (!hit?.hg_reference && !hit?.expense_reference) return null;
                      return <div className="mt-1 space-y-0.5 font-normal text-amber-300">
                        {hit.hg_reference && <div>HG estimado · {hit.hg_reference.dias} días comparables ({hit.hg_reference.desde} a {hit.hg_reference.hasta})</div>}
                        {hit.expense_reference && <div>Gasto de referencia · {hit.expense_reference} (no es presupuesto del mes)</div>}
                      </div>;
                    })()}
                  </td>
                  {miniCols.map((c) => {
                    const v = r[c.key];
                    const neg = c.money && typeof v === "number" && v < 0;
                    const moneyHighlight =
                      c.key === "utilOperImporte"
                        ? "bg-slate-900/80 text-emerald-300"
                        : c.key === "resultadoFinalImporte"
                          ? "bg-slate-900/80 text-amber-300"
                          : "";
                    const miniRow = r as IgfForecastMiniRow;
                    const ventaBtn =
                      c.key === "ventaTon" &&
                      !isZona &&
                      miniRow.plant_code &&
                      typeof v === "number";
                    const gastoField = c.key === "operativos" || c.key === "corporativos" ? c.key : null;
                    const plantKey = String(miniRow.plant_code || miniRow.empresa || "").trim();
                    const detailedLayout = Boolean(
                      igfForecast && usesDetailedExpenseLayout(igfForecast.year, igfForecast.month)
                    );
                    const editableGasto = igfTableMode === "igf_diario" && !isZona && gastoField != null && plantKey !== "";
                    const legacyGasto = editableGasto && !detailedLayout;
                    const detailedGasto = editableGasto && detailedLayout;
                    const marginClick = igfTableMode === "igf_diario" && !isZona && c.key === "margen" && detailedLayout && plantKey !== "";
                    const manual = gastoField === "operativos"
                      ? Boolean(miniRow.operativosManual)
                      : gastoField === "corporativos"
                        ? Boolean(miniRow.corporativosManual)
                        : false;
                    const editing = legacyGasto && gastoEdit != null && gastoEdit.plant === plantKey && gastoEdit.field === gastoField;
                    return (
                      <td
                        key={c.key}
                        className={`py-2 px-2 text-right tabular-nums text-[0.6em] border-r border-slate-600 last:border-r-0 ${
                          isZona
                            ? `text-base font-bold text-slate-100 ${moneyHighlight}`
                            : neg
                              ? "text-red-400"
                              : `text-slate-300 ${moneyHighlight}`
                        }`}
                      >
                        {editing && gastoField ? (
                          <div className="flex flex-col items-end gap-1">
                            <input
                              value={gastoEdit ? gastoEdit.draft : ""}
                              inputMode="decimal"
                              aria-label={`${c.label} manual`}
                              className="w-24 rounded border border-slate-500 bg-slate-900 px-1 text-right text-slate-100"
                              onChange={(event) => {
                                const draft = event.target.value;
                                setGastoEdit((prev) => (prev ? { ...prev, draft } : prev));
                              }}
                            />
                            <span className="flex gap-1">
                              <button
                                type="button"
                                disabled={gastoSaving}
                                className="rounded bg-sky-700 px-1 text-white"
                                onClick={() => {
                                  const raw = (gastoEdit ? gastoEdit.draft : "").trim().replace(/,/g, "");
                                  const n = Number(raw);
                                  if (raw === "" || !Number.isFinite(n)) {
                                    setGastoEditError("Escribe un número. 0 también es un valor manual.");
                                    return;
                                  }
                                  void saveGastoManual(plantKey, gastoField, n);
                                }}
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                disabled={gastoSaving}
                                className="rounded bg-slate-600 px-1 text-slate-100"
                                onClick={() => void saveGastoManual(plantKey, gastoField, null)}
                              >
                                Auto
                              </button>
                              <button
                                type="button"
                                className="rounded px-1 text-slate-300"
                                onClick={() => setGastoEdit(null)}
                              >
                                Cancelar
                              </button>
                            </span>
                          </div>
                        ) : detailedGasto && gastoField ? (
                          <button
                            type="button"
                            title="Editar desglose del mes"
                            className="w-full text-right underline decoration-dotted decoration-sky-400/80 text-sky-200 hover:text-sky-100"
                            onClick={() => {
                              if (!igfForecast) return;
                              void loadDesglosePeriod({
                                plant: plantKey,
                                plantLabel: String(miniRow.empresa || plantKey),
                                group: gastoField,
                                year: igfForecast.year,
                                month: igfForecast.month,
                                agregado: typeof v === "number" ? v : null,
                              });
                            }}
                          >
                            {c.fmt(v as number)}
                          </button>
                        ) : legacyGasto && gastoField ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <button
                              type="button"
                              title="Editar importe manual de este mes"
                              className="w-full text-right underline decoration-dotted decoration-amber-400/80 text-amber-200 hover:text-amber-100"
                              onClick={() => {
                                setGastoEditError(null);
                                setGastoEdit({ plant: plantKey, field: gastoField, draft: String(v ?? "") });
                              }}
                            >
                              {c.fmt(v as number)}
                            </button>
                            {manual ? <span className="text-amber-300">Manual</span> : null}
                            {manual ? (
                              <button
                                type="button"
                                disabled={gastoSaving}
                                className="text-slate-300 underline"
                                onClick={() => void saveGastoManual(plantKey, gastoField, null)}
                              >
                                Auto
                              </button>
                            ) : null}
                          </div>
                        ) : marginClick ? (
                          <button
                            type="button"
                            title="Margen diario"
                            className="w-full text-right underline decoration-dotted decoration-sky-400/80 text-sky-200 hover:text-sky-100"
                            onClick={() => void openMargenDiario(miniRow)}
                          >
                            {typeof v === "number" ? c.fmt(v) : "—"}
                          </button>
                        ) : c.key === "resultadoFinalImporte" && !isZona && plantKey ? (
                          <button type="button" title="Abrir simulador de rentabilidad y propuestas" className="w-full text-right underline decoration-dotted decoration-cyan-400 hover:text-cyan-200" onClick={() => setSimulationRow(miniRow)}>
                            {typeof v === "number" ? c.fmt(v) : "Pendiente · ver simulador"}
                          </button>
                        ) : ventaBtn ? (
                          <button
                            type="button"
                            title="Pronóstico (misma lógica que hoja Pronostico del Excel)"
                            className="w-full text-right underline decoration-dotted decoration-cyan-500/80 text-cyan-300 hover:text-cyan-200"
                            onClick={() => void openPronosticoMiniRow(miniRow)}
                          >
                            {c.fmt(v)}
                          </button>
                        ) : (
                          typeof v === "number" ? c.fmt(v) : "—"
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
              return (
                <div className="mb-6 overflow-x-auto rounded border border-slate-700">
                  <table className="w-full min-w-[1100px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-600 bg-slate-800/80 text-[0.6em]">
                        <th className="text-left py-2.5 px-2 font-semibold text-slate-300 border-r border-slate-600">Empresa</th>
                        {miniCols.map((c) => (
                          <th
                            key={c.key}
                            className={`text-center py-2.5 px-2 font-semibold border-r border-slate-600 last:border-r-0 whitespace-normal ${
                              c.key === "utilOperImporte"
                                ? "text-emerald-300 bg-slate-900/80"
                                : c.key === "resultadoFinalImporte"
                                  ? "text-amber-300 bg-slate-900/80"
                                  : "text-slate-300"
                            }`}
                          >
                            {c.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {plantRows.map((r) => renderRow(r, false))}
                      {!plantaFilter && zona ? renderRow(zona, true) : null}
                    </tbody>
                  </table>
                </div>
              );
            })()}
            {simulationRow && igfForecast ? <IgfSimulationModal
              key={`${simulationRow.plant_code}|${igfForecast.year}|${igfForecast.month}|${uploadDay}|${versionAsOfCorte}|${igfTableMode}`}
              row={simulationRow} token={token} year={igfForecast.year} month={igfForecast.month}
              cutoff={uploadDay} versionAsOf={versionAsOfCorte} mode={igfTableMode} onClose={() => setSimulationRow(null)}
            /> : null}
            {margenModal ? (
              <div role="dialog" aria-label={`Margen diario — ${margenModal.label}`} className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4">
                <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded border border-slate-600 bg-slate-900 p-4 text-slate-100">
                  <h3 className="mb-2 text-lg font-semibold">Margen diario — {margenModal.label}</h3>
                  {margenModal.error ? <p className="mb-2 text-sm text-amber-200">{margenModal.error}</p> : null}
                  <div className="mb-3 grid gap-2 md:grid-cols-3">
                    {([
                      ["precio", "PRECIO (C)"],
                      ["costo_kg", "COSTO KG (F)"],
                      ["flete_kg", "FLETE KG (G)"],
                    ] as const).map(([field, label]) => {
                      const box = margenModal.ranges[field];
                      const enabled = margenModal.days.some((day) => day.editable);
                      return (
                        <fieldset key={field} disabled={!enabled} className="rounded border border-slate-700 p-2">
                          <legend className="px-1 text-xs text-slate-300">{label}</legend>
                          <label className="block text-xs">Desde
                            <input type="date" aria-label={`${label} desde`} value={box.desde} className="mt-1 w-full rounded border border-slate-600 bg-slate-950 px-1" onChange={(event) => setMargenModal((prev) => prev ? { ...prev, ranges: { ...prev.ranges, [field]: { ...prev.ranges[field], desde: event.target.value } } } : prev)} />
                          </label>
                          <label className="mt-1 block text-xs">Hasta
                            <input type="date" aria-label={`${label} hasta`} value={box.hasta} className="mt-1 w-full rounded border border-slate-600 bg-slate-950 px-1" onChange={(event) => setMargenModal((prev) => prev ? { ...prev, ranges: { ...prev.ranges, [field]: { ...prev.ranges[field], hasta: event.target.value } } } : prev)} />
                          </label>
                          <label className="mt-1 block text-xs">Valor
                            <input inputMode="decimal" aria-label={`${label} valor`} value={box.valor} className="mt-1 w-full rounded border border-slate-600 bg-slate-950 px-1 text-right" onChange={(event) => setMargenModal((prev) => prev ? { ...prev, ranges: { ...prev.ranges, [field]: { ...prev.ranges[field], valor: event.target.value } } } : prev)} />
                          </label>
                          <div className="mt-2 flex flex-col gap-1">
                            <button type="button" className="rounded bg-sky-800 px-2 py-1 text-xs" onClick={() => applyMargenRange(field, false)}>Aplicar al rango</button>
                            <button type="button" className="rounded bg-slate-700 px-2 py-1 text-xs" onClick={() => applyMargenRange(field, true)}>Restaurar automático en rango</button>
                          </div>
                        </fieldset>
                      );
                    })}
                  </div>
                  <div className="overflow-y-auto">
                    <table className="w-full border-collapse text-sm">
                      <thead className="sticky top-0 bg-slate-900">
                        <tr>
                          {["FECHA", "PRECIO", "COSTO KG", "FLETE KG", "MARGEN BRUTO"].map((label) => (
                            <th key={label} className="px-2 py-1 text-right first:text-left">{label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-t border-slate-700 bg-slate-800 text-slate-300">
                          <th colSpan={5} scope="rowgroup" className="px-2 py-1 text-left text-xs">
                            Referencia del mes anterior · Solo lectura
                            {margenModal.historyStatus === "loading" ? " · Cargando…" : null}
                            {margenModal.historyStatus === "error" ? " · No se pudo cargar el historial" : null}
                          </th>
                        </tr>
                        {margenModal.history.map((day) => (
                          <tr key={day.fecha} className="border-t border-slate-800 bg-slate-800/40 text-slate-300">
                            <td className="px-2 py-1 text-left">{`${day.fecha.slice(8, 10)}/${day.fecha.slice(5, 7)}/${day.fecha.slice(0, 4)}`}</td>
                            {[day.precio, day.costo, day.flete].map((value, index) => (
                              <td key={index} className="px-2 py-1 text-right">{formatManualDisplay(value) || "—"}</td>
                            ))}
                            <td className="px-2 py-1 text-right">{day.margen != null ? day.margen.toFixed(2) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tbody>
                        {margenModal.days.map((day) => {
                          const precio = day.precioRestore ? day.precioAutomatico : day.precio;
                          const costo = day.costoRestore ? day.costoAutomatico : day.costo;
                          const flete = day.fleteRestore ? day.fleteAutomatico : day.flete;
                          const margen = margenBrutoLocal(precio, costo, flete);
                          const cells = [
                            { key: "precio", text: day.precioText, auto: day.precioAutomatico },
                            { key: "costo", text: day.costoText, auto: day.costoAutomatico },
                            { key: "flete", text: day.fleteText, auto: day.fleteAutomatico },
                          ] as const;
                          return (
                            <tr key={day.fecha} className="border-t border-slate-800">
                              <td className="px-2 py-1 text-left">{`${day.fecha.slice(8, 10)}/${day.fecha.slice(5, 7)}/${day.fecha.slice(0, 4)}`}</td>
                              {cells.map((cell) => (
                                <td key={cell.key} className="px-2 py-1 text-right">
                                  {day.editable ? (
                                    <span className="inline-flex items-center justify-end gap-1">
                                      <input
                                        value={cell.text}
                                        inputMode="decimal"
                                        aria-label={`${cell.key} ${day.fecha}`}
                                        className="w-24 rounded border border-slate-500 bg-slate-950 px-1 text-right"
                                        onChange={(event) => {
                                          const text = event.target.value;
                                          const raw = text.trim().replace(/,/g, "");
                                          const n = raw === "" ? null : Number(raw);
                                          setMargenModal((prev) => prev ? {
                                            ...prev,
                                            days: prev.days.map((item) => {
                                              if (item.fecha !== day.fecha) return item;
                                              const value = raw === "" || !Number.isFinite(n) ? null : n;
                                              if (cell.key === "precio") return { ...item, precioText: text, precioRestore: false, precio: value };
                                              if (cell.key === "costo") return { ...item, costoText: text, costoRestore: false, costo: value };
                                              return { ...item, fleteText: text, fleteRestore: false, flete: value };
                                            }),
                                          } : prev);
                                        }}
                                      />
                                      <button
                                        type="button"
                                        title="Restaurar automático"
                                        aria-label={`Auto ${cell.key} ${day.fecha}`}
                                        className="text-xs text-sky-300 underline"
                                        onClick={() => setMargenModal((prev) => prev ? {
                                          ...prev,
                                          days: prev.days.map((item) => {
                                            if (item.fecha !== day.fecha) return item;
                                            if (cell.key === "precio") return { ...item, precioRestore: true, precio: item.precioAutomatico, precioText: formatManualDisplay(item.precioAutomatico) };
                                            if (cell.key === "costo") return { ...item, costoRestore: true, costo: item.costoAutomatico, costoText: formatManualDisplay(item.costoAutomatico) };
                                            return { ...item, fleteRestore: true, flete: item.fleteAutomatico, fleteText: formatManualDisplay(item.fleteAutomatico) };
                                          }),
                                        } : prev)}
                                      >Auto</button>
                                    </span>
                                  ) : (cell.key === "precio" ? (precio == null ? "—" : formatManualDisplay(precio)) : cell.key === "costo" ? (costo == null ? "—" : formatManualDisplay(costo)) : (flete == null ? "—" : formatManualDisplay(flete)))}
                                </td>
                              ))}
                              <td className="px-2 py-1 text-right">{margen == null ? "—" : margen.toFixed(2)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-4 flex justify-end gap-2">
                    <button type="button" className="rounded bg-slate-600 px-3 py-1" onClick={() => setMargenModal(null)}>Cancelar</button>
                    <button type="button" disabled={gastoSaving} className="rounded bg-sky-700 px-3 py-1 text-white" onClick={() => void saveMargenDiario()}>Guardar cambios</button>
                  </div>
                </div>
              </div>
            ) : null}
            {desgloseModal ? (
              <div
                role="dialog"
                aria-label={desgloseModal.group === "corporativos" ? "CORPORATIVOS" : "OPERATIVOS"}
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
              >
                <div className="w-full max-w-md rounded border border-slate-600 bg-slate-900 p-4 text-slate-100">
                  <h3 className="mb-2 text-lg font-semibold">
                    {desgloseModal.group === "corporativos" ? "CORPORATIVOS" : "OPERATIVOS"}
                  </h3>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-label="Mes anterior"
                      disabled={gastoSaving}
                      className="rounded bg-slate-700 px-3 py-1 disabled:opacity-50"
                      onClick={() => changeDesgloseMonth(-1)}
                    >
                      ◀ Mes anterior
                    </button>
                    <p className="text-center text-sm font-semibold" aria-label="Mes visible">
                      {monthLabel(desgloseModal.year, desgloseModal.month)}
                      <span className="block font-normal text-slate-300">{desgloseModal.plantLabel}</span>
                    </p>
                    <button
                      type="button"
                      aria-label="Mes siguiente"
                      disabled={gastoSaving}
                      className="rounded bg-slate-700 px-3 py-1 disabled:opacity-50"
                      onClick={() => changeDesgloseMonth(1)}
                    >
                      Mes siguiente ▶
                    </button>
                  </div>
                  {gastoSaving ? <p className="mb-3 text-sm text-sky-200">Guardando…</p> : null}
                  {desgloseModal.loading ? <p className="mb-3 text-sm text-slate-300">Cargando mes…</p> : null}
                  {desgloseModal.loadError ? <p className="mb-3 text-sm text-amber-200">{desgloseModal.loadError}</p> : null}
                  {!desgloseModal.hasBreakdown && desgloseModal.agregado != null && !desgloseModal.loading && !desgloseModal.loadError ? (
                    <p className="mb-3 text-sm text-amber-200">
                      Total actual sin desglose: {new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 2 }).format(desgloseModal.agregado)}
                    </p>
                  ) : null}
                  <div className="flex flex-col gap-2">
                    {(desgloseModal.group === "corporativos" ? CORP_MODAL_FIELDS : OPER_MODAL_FIELDS).map((field) => (
                      <div key={field.key} className="flex flex-col gap-1 text-sm">
                        <label className="flex items-center justify-between gap-3">
                          <span>{field.label}</span>
                          <input
                            value={desgloseModal.drafts[field.key] || ""}
                            inputMode="decimal"
                            aria-label={field.label}
                            disabled={!canSaveDesglose(desgloseModal, gastoSaving)}
                            className="w-36 rounded border border-slate-500 bg-slate-950 px-2 py-1 text-right disabled:opacity-50"
                            onChange={(event) => {
                              const draft = event.target.value;
                              setDesgloseModal((prev) => (
                                prev ? { ...prev, drafts: { ...prev.drafts, [field.key]: draft } } : prev
                              ));
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          className="self-start text-xs text-sky-300 underline disabled:opacity-50"
                          disabled={!canSaveDesglose(desgloseModal, gastoSaving)}
                          onClick={() => void openDistribucion(field.key, field.label)}
                        >
                          Distribución diaria
                        </button>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-right font-semibold">
                    TOTAL = {new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
                      (desgloseModal.group === "corporativos" ? CORP_MODAL_FIELDS : OPER_MODAL_FIELDS).reduce((sum, field) => {
                        const raw = String(desgloseModal.drafts[field.key] || "").trim().replace(/,/g, "");
                        const n = raw === "" ? 0 : Number(raw);
                        return sum + (Number.isFinite(n) ? Math.round(n * 100) : 0);
                      }, 0) / 100
                    )}
                  </p>
                  <div className="mt-4 flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={gastoSaving}
                      className="rounded bg-slate-600 px-3 py-1 disabled:opacity-50"
                      onClick={() => closeDesglose()}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!canSaveDesglose(desgloseModal, gastoSaving)}
                      className="rounded bg-sky-700 px-3 py-1 text-white disabled:opacity-50"
                      onClick={() => void saveDesglose()}
                    >
                      {gastoSaving ? "Guardando…" : "Guardar"}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            {distribucionModal ? (
              <div
                role="dialog"
                aria-label="Distribución diaria"
                className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4"
              >
                <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded border border-slate-600 bg-slate-900 p-4 text-slate-100">
                  <h3 className="mb-2 text-lg font-semibold">Distribución diaria — {distribucionModal.label}</h3>
                  <p className="mb-2 text-sm text-slate-300">{monthLabel(distribucionModal.year, distribucionModal.month)} · {distribucionModal.plant}</p>
                  {distribucionModal.error ? <p className="mb-2 text-sm text-amber-200">{distribucionModal.error}</p> : null}
                  {distribucionModal.schedule ? (
                    <>
                      <div className="mb-3 grid grid-cols-2 gap-2 text-sm md:grid-cols-3">
                        <p>Monto mensual: {new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 }).format(distribucionModal.schedule.monthly_amount)}</p>
                        <p>Promedio inicial: {distribucionModal.schedule.initial_average == null ? "—" : new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 }).format(distribucionModal.schedule.initial_average)}</p>
                        <p>Fijo acumulado: {new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 }).format(distribucionModal.schedule.manual_assigned)}</p>
                        <p>Saldo pendiente: {new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 }).format(distribucionModal.schedule.remaining_amount)}</p>
                        <p>Días hábiles restantes: {distribucionModal.schedule.remaining_business_days}</p>
                        <p>Promedio restante: {distribucionModal.schedule.remaining_average == null ? "—" : new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 }).format(distribucionModal.schedule.remaining_average)}</p>
                      </div>
                      <table className="w-full border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-600 text-left">
                            <th className="py-1">Fecha</th>
                            <th className="py-1 text-right">Importe asignado</th>
                            <th className="py-1 text-right">Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {distribucionModal.schedule.days.map((day) => (
                            <tr key={day.fecha} className="border-b border-slate-800">
                              <td className="py-1">{day.fecha}</td>
                              <td className="py-1 text-right">
                                {distribucionModal.editing === day.fecha ? (
                                  <input
                                    value={distribucionModal.draft}
                                    inputMode="decimal"
                                    aria-label={`Importe ${day.fecha}`}
                                    className="w-28 rounded border border-slate-500 bg-slate-950 px-2 py-1 text-right"
                                    onChange={(event) => {
                                      const draft = event.target.value;
                                      setDistribucionModal((prev) => (prev ? { ...prev, draft } : prev));
                                    }}
                                  />
                                ) : (
                                  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 }).format(day.importe_asignado)
                                )}
                              </td>
                              <td className="py-1 text-right">
                                {day.editable ? (
                                  distribucionModal.editing === day.fecha ? (
                                    <span className="inline-flex gap-2">
                                      <button
                                        type="button"
                                        disabled={gastoSaving}
                                        className="text-sky-300 underline"
                                        onClick={() => {
                                          const raw = distribucionModal.draft.trim().replace(/,/g, "");
                                          const n = Number(raw);
                                          if (raw === "" || !Number.isFinite(n) || n < 0) {
                                            setDistribucionModal((prev) => (prev ? { ...prev, error: "Escribe un importe. 0 es válido." } : prev));
                                            return;
                                          }
                                          void saveDistribucionDia(day.fecha, Math.round(n * 100) / 100);
                                        }}
                                      >
                                        {gastoSaving ? "Guardando…" : "Guardar"}
                                      </button>
                                      <button
                                        type="button"
                                        className="text-slate-300 underline"
                                        onClick={() => setDistribucionModal((prev) => (prev ? { ...prev, editing: null, draft: "" } : prev))}
                                      >
                                        Cancelar
                                      </button>
                                    </span>
                                  ) : (
                                    <span className="inline-flex gap-2">
                                      <button
                                        type="button"
                                        className="text-sky-300 underline"
                                        onClick={() => setDistribucionModal((prev) => (
                                          prev ? { ...prev, editing: day.fecha, draft: String(day.importe_asignado), error: null } : prev
                                        ))}
                                      >
                                        Editar importe
                                      </button>
                                      {day.manual ? (
                                        <button
                                          type="button"
                                          disabled={gastoSaving}
                                          className="text-sky-300 underline"
                                          onClick={() => void saveDistribucionDia(day.fecha, null)}
                                        >
                                          Restaurar promedio
                                        </button>
                                      ) : null}
                                    </span>
                                  )
                                ) : (
                                  <span className="text-slate-500">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  ) : distribucionModal.loading ? (
                    <p className="text-sm text-slate-300">Cargando distribución…</p>
                  ) : (
                    <p className="text-sm text-slate-300">No hay distribución cargada para este periodo.</p>
                  )}
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      disabled={gastoSaving}
                      className="rounded bg-slate-600 px-3 py-1 disabled:opacity-50"
                      onClick={() => closeDistribucion()}
                    >
                      Cerrar
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            {igfTableMode === "igf_diario" && !plantaFilter ? null : (
            <div className={`overflow-x-auto ${plantaFilter ? "max-h-[55vh] overflow-y-auto" : ""}`}>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-600 bg-slate-800/80 text-[0.6em]">
                    <th className="text-left py-2.5 px-2 font-semibold text-slate-300 border-r border-slate-600">Empresa</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300 border-r border-slate-600">Venta (ton)</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Margen ($/kg)</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Com. y Desc. ($/kg)</th>
                    {plantaFilter ? (
                      <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Gasto ($/kg)</th>
                    ) : (
                      <>
                        <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Presupuesto ($/kg)</th>
                        <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Folios Aprob. Director ZP ($/kg)</th>
                        <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Folios en carro ($/kg)</th>
                        <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Depósito y cierre ($/kg)</th>
                      </>
                    )}
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Impuesto ($/kg)</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">HG (%)</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">HG ($/kg)</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Bancos Planta</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Prov. Planta</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300 border-r border-slate-600">Util. Oper. ($/kg)</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-emerald-300 bg-slate-900/80">Util. Oper. (Importe)</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Gtos/Apoyos Corp</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Bancos Corp.</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Otros Programas</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Inversiones</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-slate-300">Resultado ($/kg)</th>
                    <th className="text-right py-2.5 px-2 font-semibold text-amber-300 bg-slate-900/80">Resultado (Importe)</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const miniRows = igfMini?.rows || [];
                    const miniOrder = new Map<string, number>();
                    const miniByEmpresa = new Map<string, IgfForecastMiniRow>();
                    miniRows.forEach((r, idx) => {
                      const key = presupuestoGendKey(r.empresa || "") || normalizeEmpresa(r.empresa || "");
                      if (!key) return;
                      if (!miniOrder.has(key)) miniOrder.set(key, idx);
                      if (!miniByEmpresa.has(key)) miniByEmpresa.set(key, r);
                    });
                    const filtered = plantaFilter
                      ? forecastRows.filter((r) => (r.empresa?.trim() || "") === plantaFilter)
                      : forecastRows.filter((r) => !/^TOTALES?$/i.test(r.empresa?.trim() || ""));
                    const sorted = [...filtered]
                      .sort((a, b) => {
                        const miniA = miniOrder.get(presupuestoGendKey(a.empresa || "") || normalizeEmpresa(a.empresa || ""));
                        const miniB = miniOrder.get(presupuestoGendKey(b.empresa || "") || normalizeEmpresa(b.empresa || ""));
                        if (miniA != null && miniB != null) return miniA - miniB;
                        if (miniA != null) return -1;
                        if (miniB != null) return 1;
                        const iA = ORDEN_PROVINCIA.indexOf(a.empresa?.trim() || "");
                        const iB = ORDEN_PROVINCIA.indexOf(b.empresa?.trim() || "");
                        if (iA === -1 && iB === -1) return (a.empresa || "").localeCompare(b.empresa || "");
                        if (iA === -1) return 1;
                        if (iB === -1) return -1;
                        return iA - iB;
                      });
                    return sorted.map((row: IgfForecastRow, i: number) => {
                      const miniRow = miniByEmpresa.get(
                        presupuestoGendKey(row.empresa || "") || normalizeEmpresa(row.empresa || "")
                      );
                      const ventaTonTabla1 = miniRow?.ventaTon ?? row.venta_ton;
                      const comDescTabla1 = miniRow?.comDesc ?? row.com_desc_kg;
                      return (
                      <tr
                        key={row.empresa ? row.empresa : `row-${i}`}
                        className="border-b border-slate-700/80"
                      >
                        <td className="py-2 px-2 text-[0.6em] font-semibold text-slate-100 border-r border-slate-600">{row.empresa || "—"}</td>
                        <td className="py-2 px-2 text-right tabular-nums text-slate-300 border-r border-slate-600">{fmtNum(ventaTonTabla1 ?? null, 2)}</td>
                        <td className="py-2 px-2 text-right tabular-nums text-slate-300">{fmtNum(row.margen_kg)}</td>
                        <td className="py-2 px-2 text-right tabular-nums text-slate-300">{fmtNum(comDescTabla1 ?? null)}</td>
                        {plantaFilter ? (
                          <td className={`py-2 px-2 text-right tabular-nums ${gastoKgFromFour(row) < 0 ? "text-red-400" : "text-slate-300"}`}>
                            {fmtNum(gastoKgFromFour(row))}
                          </td>
                        ) : (
                          <>
                            <td className="py-2 px-2 text-right tabular-nums">
                              <button
                                type="button"
                                className="min-w-[3rem] rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[0.65rem] text-slate-200 hover:bg-slate-700"
                                onClick={async () => {
                                  setPresupuestoDetalle(row);
                                  setPresupuestoDetalleItems(null);
                                  setPresupuestoDetalleError(null);
                                  setPresupuestoDetalleCategoriaSel(null);
                                  if (!token || !igfForecast) return;
                                  setPresupuestoDetalleLoading(true);
                                  try {
                                    const periodo = `${igfForecast.year}-${String(igfForecast.month).padStart(2, "0")}`;
                                    const detalle = await fetchPresupuestoDetalle(token, row.empresa || "", periodo);
                                    setPresupuestoDetalleItems(detalle.detalle || []);
                                  } catch (e: any) {
                                    setPresupuestoDetalleError(e?.message || "Error al cargar detalle de presupuesto");
                                  } finally {
                                    setPresupuestoDetalleLoading(false);
                                  }
                                }}
                              >
                                {fmtNum(getPresupuestoKgWithGend(row))}
                              </button>
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums text-slate-300">
                              <button
                                type="button"
                                className="min-w-[3rem] rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[0.65rem] text-slate-200 hover:bg-slate-700"
                                onClick={() => openIgfFoliosDetalle(row, "aprob_zp", "Folios Aprob. Director ZP ($/kg)")}
                              >
                                {fmtNum(row.folios_aprob_zp_kg ?? null)}
                              </button>
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums text-slate-300">
                              <button
                                type="button"
                                className="min-w-[3rem] rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[0.65rem] text-slate-200 hover:bg-slate-700"
                                onClick={() => openIgfFoliosDetalle(row, "carro", "Folios en carro ($/kg)")}
                              >
                                {fmtNum(row.folios_carro_kg ?? null)}
                              </button>
                            </td>
                            <td className={`py-2 px-2 text-right tabular-nums ${row.deposito_cierre_kg != null && Number(row.deposito_cierre_kg) < 0 ? "text-red-400" : "text-slate-300"}`}>
                              <button
                                type="button"
                                className={`min-w-[3rem] rounded border px-1.5 py-0.5 text-[0.65rem] hover:bg-slate-700 ${
                                  row.deposito_cierre_kg != null && Number(row.deposito_cierre_kg) < 0
                                    ? "border-red-500/50 bg-red-950/40 text-red-200"
                                    : "border-slate-600 bg-slate-800 text-slate-200"
                                }`}
                                onClick={() => openIgfFoliosDetalle(row, "deposito_cierre", "Depósito y cierre ($/kg)")}
                              >
                                {fmtNum(row.deposito_cierre_kg ?? null)}
                              </button>
                            </td>
                          </>
                        )}
                        <td className="py-2 px-2 text-right tabular-nums text-slate-300">{fmtNum(row.impuesto_kg)}</td>
                        <td className="py-2 px-2 text-right text-slate-300">
                          <input
                            key={`hg-${row.empresa ?? i}-${row.hg_pct != null ? (Number(row.hg_pct) * 100).toFixed(1) : ""}`}
                            type="number"
                            step="0.1"
                            min="0"
                            max="100"
                            className="w-14 bg-slate-700 border border-slate-600 rounded px-1 py-0.5 text-right text-slate-200 text-sm"
                            defaultValue={row.hg_pct != null ? (Number(row.hg_pct) * 100).toFixed(1) : ""}
                            placeholder="—"
                            onBlur={async (e) => {
                              const raw = e.target.value.trim();
                              if (raw === "" || !token || !igfForecast) return;
                              const v = parseFloat(raw);
                              if (Number.isNaN(v)) return;
                              const newPct = v / 100;
                              const currentPct = row.hg_pct != null ? Number(row.hg_pct) : null;
                              if (currentPct !== null && Math.abs(newPct - currentPct) < 1e-9) return;
                              setHgSaving(row.empresa || null);
                              try {
                                const upPatch = uploadDay.trim();
                                await patchIgfForecastHg(token, {
                                  year: igfForecast.year,
                                  month: igfForecast.month,
                                  empresa: row.empresa || "",
                                  hg_pct: newPct,
                                  ...(upPatch && /^\d{4}-\d{2}-\d{2}$/.test(upPatch) ? { upload_day: upPatch } : {}),
                                  ...(versionAsOfCorte && upPatch && /^\d{4}-\d{2}-\d{2}$/.test(upPatch)
                                    ? { version_as_of_corte: true }
                                    : {}),
                                });
                                // Misma petición que «Recalcular venta forecast» / carga inicial: sin upload_day el
                                // backend usa el corte por defecto y venta/comisión no coinciden con la fecha de carga.
                                const upHg = uploadDay.trim();
                                const updated = await fetchIgfForecast(token, {
                                  year: igfForecast.year,
                                  month: igfForecast.month,
                                  include_mini: true,
                                  ...(upHg && /^\d{4}-\d{2}-\d{2}$/.test(upHg) ? { upload_day: upHg } : {}),
                                  ...(versionAsOfCorte && upHg && /^\d{4}-\d{2}-\d{2}$/.test(upHg)
                                    ? { version_as_of_corte: true }
                                    : {}),
                                });
                                setIgfForecast(updated);
                                if (updated.mini) {
                                  setIgfMini(updated.mini);
                                  setIgfMiniError(null);
                                }
                              } catch {
                                e.target.value = row.hg_pct != null ? (Number(row.hg_pct) * 100).toFixed(1) : "";
                              } finally {
                                setHgSaving(null);
                              }
                            }}
                          />
                          {hgSaving === row.empresa && <span className="ml-1 text-xs text-slate-500">Guardando…</span>}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums text-slate-300">{fmtNum(row.hg_kg ?? null)}</td>
                        {COLS_EXTRA.map((c) => {
                          const rawVal = (row as Record<string, unknown>)[c.key] as number | null | undefined;
                          const isImporte = c.key === "resultado_final_importe" || c.key === "util_oper_importe";
                          const isInversionesKg = c.key === "inversiones_kg";
                          const val =
                            c.key === "util_oper_kg"
                              ? getUtilOperKgFromDisplayedValues(row)
                              : c.key === "util_oper_importe"
                              ? getUtilOperImporteFromDisplayedValues(row)
                              : c.key === "inversiones_kg"
                              ? getInversionesKgWithCdjz(row)
                              : c.key === "resultado_final_kg"
                              ? getResultadoFinalKgFromDisplayedValues(row)
                              : c.key === "resultado_final_importe"
                              ? getResultadoFinalImporteWithCdjz(row)
                              : rawVal;
                          const invIsNeg = !isImporte && val != null && Number(val) < 0;
                          const highlightClass =
                            c.key === "util_oper_importe"
                              ? "bg-emerald-900/30 text-emerald-300 font-semibold"
                              : c.key === "resultado_final_importe"
                              ? "bg-amber-900/30 text-amber-300 font-semibold"
                              : "";
                          return (
                            <td
                              key={c.key}
                              className={`py-2 px-2 text-right tabular-nums ${isInversionesKg && invIsNeg ? "text-red-400" : "text-slate-300"} ${c.key === "util_oper_kg" ? "border-r border-slate-600" : ""} ${highlightClass}`}
                            >
                              {isInversionesKg && val != null ? (
                                <button
                                  type="button"
                                  className={`min-w-[3rem] rounded border px-1.5 py-0.5 text-[0.65rem] hover:bg-slate-700 ${
                                    invIsNeg
                                      ? "border-red-500/50 bg-red-950/40 text-red-200"
                                      : "border-slate-600 bg-slate-800 text-slate-200"
                                  }`}
                                  onClick={() => openIgfFoliosDetalle(row, "inversiones", "Inversiones ($/kg)")}
                                >
                                  {fmtNum(val ?? null)}
                                </button>
                              ) : (
                                isImporte ? fmtNum(val ?? null, 0) : fmtNum(val ?? null)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    )});
                  })()}
                </tbody>
                {igfForecast.totales && !plantaFilter && (
                  <tfoot>
                    <tr className="border-t-2 border-slate-600 bg-slate-700/50">
                      <td className="py-3 px-2 text-base font-bold text-slate-100 border-r border-slate-600">Total</td>
                      <td className="py-3 px-2 text-right tabular-nums text-base font-bold text-slate-100 border-r border-slate-600">
                        {fmtNum(igfForecast.totales.venta_ton ?? null, 2)}
                      </td>
                      <td colSpan={11} className="py-3 px-2" />
                      <td className="py-3 px-2 border-r border-slate-600" />
                      <td className="py-3 px-2 text-right tabular-nums text-base font-bold text-slate-100">
                        {fmtNum(
                          forecastRows
                            .filter((r) => !/^TOTALES?$/i.test(r.empresa?.trim() || ""))
                            .reduce((sum, r) => sum + getUtilOperImporteFromDisplayedValues(r), 0),
                          0
                        )}
                      </td>
                      <td colSpan={4} className="py-3 px-2" />
                      <td className="py-3 px-2" />
                      <td className="py-3 px-2 text-right tabular-nums text-base font-bold text-slate-100">
                        {fmtNum(
                          forecastRows
                            .filter((r) => !/^TOTALES?$/i.test(r.empresa?.trim() || ""))
                            .reduce((sum, r) => sum + getResultadoFinalImporteWithCdjz(r), 0),
                          0
                        )}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
              {forecastRows.length === 0 && (
                <p className="text-sm text-slate-500 py-4">No hay datos IGF para este mes.</p>
              )}
            </div>
            )}
            </>
          )}
        </section>
        {!plantaFilter && igfTableMode === "igf_diario" && token && igfForecast && (
          <IgfDiarioWeeklyAllPlantsPanel
            refreshKey={acumuladoNonce}
            token={token}
            year={igfForecast.year}
            month={igfForecast.month}
            uploadDay={uploadDay}
            versionAsOfCorte={versionAsOfCorte}
          />
        )}
        {!plantaFilter && igfTableMode === "igf_diario" && token && igfForecast && (
          <IgfDiarioFoliosDepositoMatrix
            token={token}
            uploadDay={uploadDay}
            versionAsOfCorte={versionAsOfCorte}
          />
        )}
        {plantaFilter && igfTableMode === "igf_diario" && token && igfForecast && (
          <IgfDiarioWeeklyPlantPanel
            refreshKey={acumuladoNonce}
            token={token}
            year={igfForecast.year}
            month={igfForecast.month}
            plantCode={plantaFilter}
            empresa={plantaFilter}
            uploadDay={uploadDay}
            versionAsOfCorte={versionAsOfCorte}
            excelUrl={igfExcelUrl || ""}
          />
        )}
        {plantaFilter && igfTableMode === "forecast" && igfForecast && (
          <section className="mt-6 rounded-lg border border-slate-700 bg-slate-800/60 p-4 flex-shrink-0">
            <h3 className="text-base font-medium text-slate-200 mb-2">Comparación IGF Forecast vs última versión del mes anterior</h3>
            {igfMesAnteriorLoading && <p className="text-sm text-slate-400">Cargando mes anterior…</p>}
            {!igfMesAnteriorLoading && igfForecast && (() => {
              const rowF = findRowByPlanta(forecastRows, plantaFilter);
              const rowA = igfMesAnterior ? findRowByPlanta(forecastRowsForRender(igfMesAnterior), plantaFilter) : undefined;
              if (!rowF) return <p className="text-sm text-slate-500">No hay datos de forecast para esta planta.</p>;
              const n = (v: unknown): number => (v != null && !Number.isNaN(Number(v)) ? Number(v) : 0);
              const delta = (a: number | null | undefined, b: number | null | undefined) => n(a) - n(b);
              const toCostoNeg = (v: number | null | undefined): number => {
                const x = n(v);
                return x > 0 ? -x : x;
              };
              const comparisonUtilOperKg = (
                row: IgfForecastRow,
                opts?: { useRawGastoIgf?: boolean }
              ): number => {
                const r = row as Record<string, unknown>;
                const margen = n(r.margen_kg as number | null | undefined);
                const comDesc = toCostoNeg(r.com_desc_kg as number | null | undefined);
                const gastoNum = opts?.useRawGastoIgf
                  ? ((r.gasto_kg_igf as number | null | undefined) ?? (r.gasto_kg as number | null | undefined))
                  : gastoKgFromFour(row);
                const gasto = toCostoNeg(gastoNum as number | null | undefined);
                const impuesto = toCostoNeg(r.impuesto_kg as number | null | undefined);
                const hg = n(r.hg_kg as number | null | undefined);
                const bancosPlanta = n(r.bancos_planta_kg as number | null | undefined);
                const provPlanta = n(r.provision_planta_kg as number | null | undefined);
                // Misma tabla por planta: verdes (Margen, Com.Desc, Gasto, Impuesto) − rojos (HG, Bancos, Prov.) con signos de celda.
                return margen + comDesc + gasto + impuesto - hg - bancosPlanta - provPlanta;
              };
              const comparisonResultadoKg = (
                row: IgfForecastRow,
                opts?: { useRawGastoIgf?: boolean; useAdjustedInversiones?: boolean }
              ): number => {
                void opts?.useAdjustedInversiones;
                const r = row as Record<string, unknown>;
                const u = comparisonUtilOperKg(row, { useRawGastoIgf: opts?.useRawGastoIgf });
                return (
                  u +
                  n(getInversionesKgWithCdjz(row)) -
                  n(r.gtos_apoyos_corp_kg as number | null | undefined) -
                  n(r.bancos_corp_kg as number | null | undefined) -
                  n(r.otros_programas_kg as number | null | undefined)
                );
              };
              const adjustedForecastValue = (row: IgfForecastRow, key: string): number => {
                const r = row as Record<string, unknown>;
                const ventaKg = n(r.venta_ton as number | null | undefined) * 1000;
                if (key === "inversiones_kg") return n(getInversionesKgWithCdjz(row));
                if (key === "resultado_final_importe") return getResultadoFinalImporteWithCdjz(row);
                if (key === "resultado_final_kg") {
                  if (ventaKg > 0) return getResultadoFinalImporteWithCdjz(row) / ventaKg;
                  const baseInvKg = n(r.inversiones_kg as number | null | undefined);
                  const adjInvKg = n(getInversionesKgWithCdjz(row));
                  const deltaInvCostKg = Math.abs(adjInvKg) - Math.abs(baseInvKg);
                  return n(r.resultado_final_kg as number | null | undefined) - deltaInvCostKg;
                }
                return n(r[key] as number | null | undefined);
              };
              type Col = { key: string; label: string; fmt: (v: number) => string; isPct?: boolean };
              const cols: Col[] = [
                { key: "empresa", label: "Empresa", fmt: () => "" },
                { key: "venta_ton", label: "Venta (ton)", fmt: (v) => fmtNum(v, 2) },
                { key: "margen_kg", label: "Margen ($/kg)", fmt: (v) => fmtNum(v) },
                { key: "com_desc_kg", label: "Com. y Desc. ($/kg)", fmt: (v) => fmtNum(v) },
                { key: "gasto_kg", label: "Gasto ($/kg)", fmt: (v) => fmtNum(v) },
                { key: "impuesto_kg", label: "Impuesto ($/kg)", fmt: (v) => fmtNum(v) },
                { key: "hg_pct", label: "HG (%)", fmt: (v) => fmtNum(v * 100, 1), isPct: true },
                { key: "hg_kg", label: "HG ($/kg)", fmt: (v) => fmtNum(v) },
                { key: "bancos_planta_kg", label: "Bancos Planta", fmt: (v) => fmtNum(v) },
                { key: "provision_planta_kg", label: "Prov. Planta", fmt: (v) => fmtNum(v) },
                { key: "util_oper_kg", label: "Util. Oper. ($/kg)", fmt: (v) => fmtNum(v) },
                { key: "util_oper_importe", label: "Util. Oper. (Importe)", fmt: (v) => fmtNum(v, 0) },
                { key: "gtos_apoyos_corp_kg", label: "Gtos/Apoyos Corp", fmt: (v) => fmtNum(v) },
                { key: "bancos_corp_kg", label: "Bancos Corp.", fmt: (v) => fmtNum(v) },
                { key: "otros_programas_kg", label: "Otros Programas", fmt: (v) => fmtNum(v) },
                { key: "inversiones_kg", label: "Inversiones", fmt: (v) => fmtNum(v) },
                { key: "resultado_final_kg", label: "Resultado ($/kg)", fmt: (v) => fmtNum(v) },
                { key: "resultado_final_importe", label: "Resultado (Importe)", fmt: (v) => fmtNum(v, 0) },
              ];
              const cellVal = (row: IgfForecastRow | undefined, c: Col) => {
                if (!row) return "—";
                if (c.key === "empresa") return row.empresa ?? "—";
                if (c.key === "gasto_kg") {
                  // Regla pedida:
                  // - Forecast (fila superior): gasto recalculado por componentes.
                  // - Mes anterior: usar gasto_kg original de IGF versión previa.
                  if (row === rowA) {
                    const rawIgf = (row as Record<string, unknown>).gasto_kg_igf as number | null | undefined;
                    const fallback = (row as Record<string, unknown>).gasto_kg as number | null | undefined;
                    return fmtNum(toCostoNeg((rawIgf ?? fallback) ?? null));
                  }
                  return fmtNum(toCostoNeg(gastoKgFromFour(row)));
                }
                if (c.key === "impuesto_kg") {
                  return fmtNum(toCostoNeg(n((row as Record<string, unknown>).impuesto_kg as number | null | undefined)));
                }
                if (c.key === "com_desc_kg") {
                  return fmtNum(toCostoNeg(n((row as Record<string, unknown>).com_desc_kg as number | null | undefined)));
                }
                if (
                  row === rowA &&
                  (c.key === "util_oper_kg" ||
                    c.key === "util_oper_importe" ||
                    c.key === "resultado_final_kg" ||
                    c.key === "resultado_final_importe")
                ) {
                  const r = row as Record<string, unknown>;
                  if (c.key === "util_oper_kg") return fmtNum(comparisonUtilOperKg(row, { useRawGastoIgf: true }));
                  if (c.key === "util_oper_importe") return fmtNum(n(r.util_oper_importe_igf ?? r.util_oper_importe), 0);
                  if (c.key === "resultado_final_kg") return fmtNum(comparisonResultadoKg(row, { useRawGastoIgf: true }));
                  if (c.key === "resultado_final_importe") return fmtNum(n(r.resultado_final_importe_igf ?? r.resultado_final_importe), 0);
                }
                if (c.key === "util_oper_kg") {
                  return fmtNum(comparisonUtilOperKg(row));
                }
                if (c.key === "resultado_final_kg") {
                  return fmtNum(comparisonResultadoKg(row, { useAdjustedInversiones: true }));
                }
                if (row === rowF && (c.key === "inversiones_kg" || c.key === "resultado_final_kg" || c.key === "resultado_final_importe")) {
                  const vAdj = adjustedForecastValue(row, c.key);
                  return fmtNum(c.key === "inversiones_kg" ? toCostoNeg(vAdj) : vAdj, c.key.includes("importe") ? 0 : 2);
                }
                const v = (row as Record<string, unknown>)[c.key];
                if (c.isPct && v != null) return (Number(v) * 100).toFixed(1);
                if (c.key === "inversiones_kg") {
                  return fmtNum(toCostoNeg(v as number | null | undefined));
                }
                return fmtNum(v as number | null ?? null, c.key.includes("importe") || c.key === "util_oper_importe" || c.key === "resultado_final_importe" ? 0 : 2);
              };
              const rA = rowA ? (rowA as Record<string, unknown>) : null;
              const utilOperKgA = rowA ? comparisonUtilOperKg(rowA, { useRawGastoIgf: true }) : 0;
              const utilOperImporteA = rowA ? n(rA!.util_oper_importe_igf ?? rA!.util_oper_importe) : 0;
              const cellDeltaNum = (c: Col): number | null => {
                if (c.key === "empresa" || !rowA) return null;
                const vF = c.key === "gasto_kg"
                  ? toCostoNeg(gastoKgFromFour(rowF))
                  : c.key === "util_oper_kg"
                  ? comparisonUtilOperKg(rowF)
                  : c.key === "resultado_final_kg"
                  ? comparisonResultadoKg(rowF, { useAdjustedInversiones: true })
                  : (c.key === "inversiones_kg" || c.key === "resultado_final_kg" || c.key === "resultado_final_importe")
                  ? adjustedForecastValue(rowF, c.key)
                  : (rowF as Record<string, unknown>)[c.key] as number | null | undefined;
                const vA =
                  c.key === "util_oper_kg"
                    ? comparisonUtilOperKg(rowA, { useRawGastoIgf: true })
                    : c.key === "util_oper_importe"
                    ? n(rA!.util_oper_importe_igf ?? rA!.util_oper_importe)
                    : c.key === "resultado_final_kg"
                    ? comparisonResultadoKg(rowA, { useRawGastoIgf: true })
                    : c.key === "resultado_final_importe"
                    ? n(rA!.resultado_final_importe_igf ?? rA!.resultado_final_importe)
                    : c.key === "gasto_kg"
                    ? toCostoNeg((rA!.gasto_kg_igf as number | null | undefined) ?? (rA!.gasto_kg as number | null | undefined))
                    : c.key === "impuesto_kg"
                    ? toCostoNeg(rA!.impuesto_kg as number | null | undefined)
                    : c.key === "com_desc_kg"
                    ? toCostoNeg(rA!.com_desc_kg as number | null | undefined)
                    : c.key === "inversiones_kg"
                    ? toCostoNeg(rA!.inversiones_kg as number | null | undefined)
                    : (rA![c.key] as number | null | undefined);
                if (c.key === "impuesto_kg") return delta(toCostoNeg(vF as number | null | undefined), vA);
                if (c.key === "com_desc_kg") return delta(toCostoNeg(vF as number | null | undefined), vA);
                if (c.key === "inversiones_kg") return delta(toCostoNeg(vF as number | null | undefined), vA);
                if (c.key === "otros_programas_kg") return -delta(vF, vA);
                return c.isPct ? (n(vF) - n(vA)) * 100 : delta(vF, vA);
              };
              const ventaKgA = rowA ? n((rowA as Record<string, unknown>).venta_ton as number | null | undefined) * 1000 : 0;
              const ventaKgF = n((rowF as Record<string, unknown>).venta_ton as number | null | undefined) * 1000;
              // Impacto (Importe): (valor_F*venta_F)-(valor_A*venta_A) para Gtos/Apoyos y Bancos Corp.; Otros Programas con signo invertido respecto a esa fórmula.
              const cellImpacto = (c: Col): number | null => {
                if (c.key === "empresa" || !rowA) return null;
                if (c.key === "hg_pct") return null;
                if (c.key === "util_oper_kg") return null;
                if (c.key === "resultado_final_kg") return null;
                const vF = (c.key === "inversiones_kg" || c.key === "resultado_final_importe")
                  ? adjustedForecastValue(rowF, c.key)
                  : (rowF as Record<string, unknown>)[c.key] as number | null | undefined;
                const vA =
                  c.key === "util_oper_importe"
                    ? n(rA!.util_oper_importe_igf ?? rA!.util_oper_importe)
                    : c.key === "resultado_final_importe"
                    ? n(rA!.resultado_final_importe_igf ?? rA!.resultado_final_importe)
                    : (rowA as Record<string, unknown>)[c.key] as number | null | undefined;
                if (c.key === "venta_ton") {
                  const utilOperF = n((rowF as Record<string, unknown>).util_oper_kg as number | null | undefined);
                  return (ventaKgF - ventaKgA) * utilOperF;
                }
                if (c.key === "com_desc_kg") return (toCostoNeg(vF as number | null | undefined) - toCostoNeg(vA)) * ventaKgA;
                if (c.key === "gasto_kg") {
                  const gastoA = ((rowA as Record<string, unknown>).gasto_kg_igf as number | null | undefined) ?? ((rowA as Record<string, unknown>).gasto_kg as number | null | undefined);
                  return (toCostoNeg(gastoKgFromFour(rowF)) - toCostoNeg(gastoA)) * ventaKgA;
                }
                if (c.key === "impuesto_kg") return (toCostoNeg(vF as number | null | undefined) - toCostoNeg(vA)) * ventaKgA;
                if (c.key === "bancos_planta_kg") return (n(vF) - n(vA)) * ventaKgA;
                if (c.key === "provision_planta_kg") return (n(vF) - n(vA)) * ventaKgA;
                // Fórmula imagen: (valor_forecast * venta_kg_forecast) - (valor_mes_anterior * venta_kg_mes_anterior)
                if (c.key === "gtos_apoyos_corp_kg" || c.key === "bancos_corp_kg") {
                  return (n(vF) * ventaKgF) - (n(vA) * ventaKgA);
                }
                if (c.key === "otros_programas_kg") {
                  return -((n(vF) * ventaKgF) - (n(vA) * ventaKgA));
                }
                if (c.key === "inversiones_kg") {
                  return (toCostoNeg(vF as number | null | undefined) * ventaKgF) - (toCostoNeg(vA) * ventaKgA);
                }
                if (c.key === "util_oper_importe") return n((rowF as Record<string, unknown>).util_oper_importe as number | null | undefined) - utilOperImporteA;
                if (c.key === "resultado_final_importe") return delta(vF, vA);
                const deltaKg = c.isPct ? (n(vF) - n(vA)) * 100 : delta(vF, vA);
                if (c.isPct) return null;
                return deltaKg * ventaKgA;
              };
              return (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-600 bg-slate-800/80 text-[0.6em]">
                        {cols.map((c) => {
                          if (c.key === "empresa") {
                            return (
                              <th key={c.key} className="text-left py-2 px-2 font-semibold text-slate-300 border-r border-slate-600">
                                {c.label}
                              </th>
                            );
                          }
                          const highlightHeaderClass =
                            c.key === "util_oper_importe"
                              ? "text-emerald-300 bg-slate-900/80"
                              : c.key === "resultado_final_importe"
                              ? "text-amber-300 bg-slate-900/80"
                              : "text-slate-300";
                          return (
                            <th
                              key={c.key}
                              className={`text-right py-2 px-2 font-semibold ${highlightHeaderClass}`}
                            >
                              {c.label}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-slate-600 bg-slate-800/40">
                        <td className="py-2 px-2 text-[0.6em] font-semibold text-amber-200 border-r border-slate-600">IGF Forecast</td>
                        {cols.slice(1).map((c) => {
                          const highlightColClass =
                            c.key === "util_oper_importe"
                              ? "bg-emerald-900/30 text-emerald-300 font-semibold"
                              : c.key === "resultado_final_importe"
                              ? "bg-amber-900/30 text-amber-300 font-semibold"
                              : "text-slate-300";
                          return (
                            <td key={c.key} className={`py-2 px-2 text-right tabular-nums ${highlightColClass}`}>
                              {cellVal(rowF, c)}
                            </td>
                          );
                        })}
                      </tr>
                      <tr className="border-b border-slate-600 bg-slate-800/40">
                        <td className="py-2 px-2 text-[0.6em] font-semibold text-slate-300 border-r border-slate-600">IGF mes anterior</td>
                        {cols.slice(1).map((c) => {
                          const highlightColClass =
                            c.key === "util_oper_importe"
                              ? "bg-emerald-900/10 text-emerald-200"
                              : c.key === "resultado_final_importe"
                              ? "bg-amber-900/10 text-amber-200"
                              : "text-slate-300";
                          return (
                            <td key={c.key} className={`py-2 px-2 text-right tabular-nums ${highlightColClass}`}>
                              {cellVal(rowA, c)}
                            </td>
                          );
                        })}
                      </tr>
                      <tr className="border-t-2 border-slate-500 bg-slate-700/50">
                        <td className="py-2 px-2 text-[0.6em] font-semibold text-slate-200 border-r border-slate-600">Cambio</td>
                        {cols.slice(1).map((c) => {
                          const d = cellDeltaNum(c);
                          const hasDelta = d !== null;
                          const highlightColClass =
                            c.key === "util_oper_importe"
                              ? "bg-emerald-900/20"
                              : c.key === "resultado_final_importe"
                              ? "bg-amber-900/20"
                              : "";
                          return (
                            <td
                              key={c.key}
                              className={`py-2 px-2 text-right tabular-nums ${hasDelta && d! > 0 ? "text-green-400" : hasDelta && d! < 0 ? "text-red-400" : "text-slate-400"} ${highlightColClass}`}
                            >
                              {hasDelta ? (d! >= 0 ? "+" : "") + (c.isPct ? fmtNum(d!, 1) : c.fmt(d!)) : "—"}
                            </td>
                          );
                        })}
                      </tr>
                      <tr className="border-t border-slate-600 bg-slate-700/40">
                        <td className="py-2 px-2 text-[0.6em] font-semibold text-slate-300 border-r border-slate-600">Impacto (Importe)</td>
                        {cols.slice(1).map((c) => {
                          const imp = cellImpacto(c);
                          const hasImp = imp !== null;
                          const highlightColClass =
                            c.key === "util_oper_importe"
                              ? "bg-emerald-900/20"
                              : c.key === "resultado_final_importe"
                              ? "bg-amber-900/20"
                              : "";
                          return (
                            <td
                              key={c.key}
                              className={`py-2 px-2 text-right tabular-nums ${hasImp && imp! > 0 ? "text-green-400" : hasImp && imp! < 0 ? "text-red-400" : "text-slate-400"} ${highlightColClass}`}
                            >
                              {hasImp ? (imp! >= 0 ? "+" : "") + fmtNum(imp!, 0) : "-"}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </section>
        )}
      </main>
      {presupuestoDetalle && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
          onClick={() => {
            setPresupuestoDetalle(null);
            setPresupuestoDetalleItems(null);
            setPresupuestoDetalleCategoriaSel(null);
            setPresupuestoDetalleError(null);
          }}
        >
          <div
            className="w-full max-w-lg rounded-lg border border-slate-700 bg-slate-900 p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-700 pb-2">
              <h3 className="text-base font-semibold text-slate-200">
                Presupuesto $/kg · {presupuestoDetalle.empresa || "Planta"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setPresupuestoDetalle(null);
                  setPresupuestoDetalleItems(null);
                  setPresupuestoDetalleCategoriaSel(null);
                  setPresupuestoDetalleError(null);
                }}
                className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
              >
                ×
              </button>
            </div>
            <div className="space-y-2 text-sm text-slate-300">
              <p>
                Venta forecast:{" "}
                <span className="font-mono">
                  {fmtNum(presupuestoDetalle.venta_ton, 2)} ton
                </span>
              </p>
              <p>
                Presupuesto (incluye GEND):{" "}
                <span className="font-mono">
                  {fmtNum(getPresupuestoKgWithGend(presupuestoDetalle) ?? null)} $/kg
                </span>
              </p>
              {(() => {
                const gendMxn = presupuestoGendByEmpresa[presupuestoGendKey(presupuestoDetalle.empresa || "")] ?? 0;
                if (gendMxn === 0) return null;
                return (
                  <p className="text-slate-200">
                    GEND (MXN):{" "}
                    <span className="font-mono font-medium">
                      {Math.abs(gendMxn).toLocaleString("es-MX", {
                        style: "currency",
                        currency: "MXN",
                        maximumFractionDigits: 0,
                      })}
                    </span>
                  </p>
                );
              })()}
              <p>
                Importe total aproximado:{" "}
                <span className="font-mono">
                  {(() => {
                    const vTon = presupuestoDetalle.venta_ton != null && !Number.isNaN(Number(presupuestoDetalle.venta_ton))
                      ? Number(presupuestoDetalle.venta_ton)
                      : 0;
                    const pKgEff = getPresupuestoKgWithGend(presupuestoDetalle) ?? 0;
                    const total = vTon * 1000 * Math.abs(pKgEff);
                    return total.toLocaleString("es-MX", {
                      style: "currency",
                      currency: "MXN",
                      maximumFractionDigits: 0,
                    });
                  })()}
                </span>
              </p>
              <div className="mt-2 space-y-1 text-xs text-slate-300">
                <label className="block">
                  <span className="mr-1">GEND (MXN) para esta planta:</span>
                  <input
                    type="number"
                    className="mt-1 w-32 rounded border border-slate-600 bg-slate-800 px-2 py-1 text-xs text-slate-100"
                    value={presupuestoGendByEmpresa[presupuestoGendKey(presupuestoDetalle.empresa || "")] ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const key = presupuestoGendKey(presupuestoDetalle.empresa || "");
                      setPresupuestoGendByEmpresa((prev) => ({
                        ...prev,
                        [key]: raw === "" ? 0 : Number(raw) || 0,
                      }));
                    }}
                  />
                </label>
                {(() => {
                  const gendMxn = presupuestoGendByEmpresa[presupuestoGendKey(presupuestoDetalle.empresa || "")] ?? 0;
                  if (gendMxn === 0) return null;
                  return (
                    <p className="mt-1 font-medium text-slate-200">
                      GEND aplicado:{" "}
                      <span className="font-mono">
                        {Math.abs(gendMxn).toLocaleString("es-MX", {
                          style: "currency",
                          currency: "MXN",
                          maximumFractionDigits: 0,
                        })}
                      </span>
                    </p>
                  );
                })()}
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Nota: Importe estimado = Venta (kg) × |Presupuesto $/kg|, donde Presupuesto $/kg ya incluye el ajuste GEND (MXN) capturado arriba.
              </p>
              <div className="mt-4">
                <h4 className="mb-1 text-sm font-semibold text-slate-200">Desglose por categoría y subcategoría</h4>
                {presupuestoDetalleLoading && <p className="text-xs text-slate-400">Cargando detalle…</p>}
                {presupuestoDetalleError && <p className="text-xs text-red-400">{presupuestoDetalleError}</p>}
                {!presupuestoDetalleLoading && !presupuestoDetalleError && presupuestoDetalleItems && presupuestoDetalleItems.length > 0 && (() => {
                  const byCat: Record<string, number> = {};
                  for (const it of presupuestoDetalleItems) {
                    const cat = it.categoria || "—";
                    byCat[cat] = (byCat[cat] || 0) + (it.monto_aprobado || 0);
                  }
                  // Añadir categoría virtual GEND si hay monto capturado.
                  const extraMxn = presupuestoGendByEmpresa[presupuestoGendKey(presupuestoDetalle.empresa || "")] ?? 0;
                  if (extraMxn) {
                    byCat["GEND"] = (byCat["GEND"] || 0) + Math.abs(extraMxn);
                  }
                  const categorias = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]);
                  const subitems =
                    presupuestoDetalleCategoriaSel && presupuestoDetalleItems
                      ? presupuestoDetalleItems
                          .filter((it) => (it.categoria || "—") === presupuestoDetalleCategoriaSel)
                          .concat(
                            presupuestoDetalleCategoriaSel === "GEND" && extraMxn
                              ? [{ categoria: "GEND", subcategoria: "GEND", monto_aprobado: Math.abs(extraMxn) } as PresupuestoDetalleItem]
                              : []
                          )
                      : [];
                  return (
                    <div className="space-y-3">
                      <div className="max-h-40 overflow-y-auto border border-slate-700 rounded">
                        <table className="w-full border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-700 bg-slate-800 text-slate-300">
                              <th className="py-1 px-2 text-left">Categoría</th>
                              <th className="py-1 px-2 text-right">Total aprobado (MXN)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {categorias.map((cat) => (
                              <tr
                                key={cat}
                                className={`border-b border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer ${
                                  presupuestoDetalleCategoriaSel === cat ? "bg-slate-800" : ""
                                }`}
                                onClick={() =>
                                  setPresupuestoDetalleCategoriaSel((prev) => (prev === cat ? null : cat))
                                }
                              >
                                <td className="py-1 px-2">{cat}</td>
                                <td className="py-1 px-2 text-right tabular-nums">
                                  {byCat[cat].toLocaleString("es-MX", {
                                    style: "currency",
                                    currency: "MXN",
                                    maximumFractionDigits: 0,
                                  })}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {presupuestoDetalleCategoriaSel && (
                        <div className="max-h-40 overflow-y-auto border border-slate-700 rounded">
                          <table className="w-full border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-slate-700 bg-slate-800 text-slate-300">
                                <th className="py-1 px-2 text-left">
                                  Subcategorías · {presupuestoDetalleCategoriaSel}
                                </th>
                                <th className="py-1 px-2 text-right">Monto aprobado (MXN)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {subitems.map((it, idx) => (
                                <tr key={`${it.categoria}-${it.subcategoria}-${idx}`} className="border-b border-slate-800 text-slate-200">
                                  <td className="py-1 px-2">{it.subcategoria}</td>
                                  <td className="py-1 px-2 text-right tabular-nums">
                                    {it.monto_aprobado.toLocaleString("es-MX", {
                                      style: "currency",
                                      currency: "MXN",
                                      maximumFractionDigits: 0,
                                    })}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })()}
                {!presupuestoDetalleLoading && !presupuestoDetalleError && (!presupuestoDetalleItems || presupuestoDetalleItems.length === 0) && (
                  <p className="text-xs text-slate-500">No hay presupuesto asignado por categoría para esta planta y periodo.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {pronosticoModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
          onClick={() => void closePronostico()}
        >
          <div
            className="w-full max-w-6xl max-h-[90vh] overflow-hidden flex flex-col rounded-lg border border-slate-700 bg-slate-900 p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex flex-shrink-0 items-center justify-between border-b border-slate-700 pb-2">
              <div>
                <h3 className="text-base font-semibold text-slate-200">Pronóstico (como hoja Pronostico)</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {pronosticoModal.empresa} ({pronosticoModal.plant_code})
                  {igfForecast ? ` · ${MESES[igfForecast.month - 1]} ${igfForecast.year}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void closePronostico()}
                disabled={pronosticoSaving}
                aria-label="Guardar cambios y cerrar pronóstico"
                className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
              >
                ×
              </button>
            </div>
            {pronosticoLoading && <p className="text-sm text-slate-400">Cargando…</p>}
            {pronosticoError && <p className="text-sm text-red-400">{pronosticoError}</p>}
            {!pronosticoLoading && pronosticoDetail && (
              <>
                <p className="text-xs text-slate-400 mb-2">
                  Ventana PROM: {pronosticoDetail.lookback_start || "—"} → {pronosticoDetail.lookback_end || "—"} · Corte:{" "}
                  {pronosticoDetail.corte_day}
                </p>
                {pronosticoSheetDisplay && (
                  <div className="overflow-x-auto mb-4 rounded border border-slate-700">
                    <p className="text-[0.7rem] text-amber-200/90 px-2 py-1 bg-slate-800/80 border-b border-slate-700">
                      {pronosticoSheetDisplay.title} · {pronosticoSheetDisplay.year_month}
                    </p>
                    <p className="text-[0.65rem] text-slate-500 px-2 py-1 border-b border-slate-700/80">
                      Amarillo: histórico (desde el lunes de la semana del lookback hasta el corte). Azul: mes pendiente.
                      Borde rojo: día incluido en el PROM — pulse la celda para quitarlo o añadirlo (o use la lista
                      abajo). Los cambios se guardan al cerrar y actualizan la pantalla principal.
                    </p>
                    <table className="w-full min-w-[720px] text-[0.65rem] border-collapse">
                      <thead>
                        <tr className="bg-slate-800 text-slate-200">
                          {pronosticoSheetDisplay.columns.map((h) => (
                            <th
                              key={h}
                              className="border border-slate-600 px-1 py-1 text-center font-semibold whitespace-nowrap"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="text-slate-100">
                        {pronosticoSheetDisplay.weeks.map((w) => (
                          <tr key={w.label} className="border-b border-slate-700/80">
                            <td className="border border-slate-700/80 px-1 py-0.5 text-left whitespace-nowrap bg-slate-900/40">
                              {w.label}
                            </td>
                            {w.dow.map((v, i) => {
                              const bg = w.cell_bg?.[i] ?? "";
                              const ph = w.prom_highlight?.[i];
                              const fe = (w.cell_fecha && w.cell_fecha[i]) || "";
                              const canClick = Boolean(fe);
                              const bgCls =
                                bg === "hist" || bg === "lookback"
                                  ? "bg-amber-400/15"
                                  : bg === "pending"
                                    ? "bg-sky-600/30"
                                    : "";
                              const ringCls = ph ? "ring-2 ring-red-500 ring-inset" : "";
                              return (
                                <td
                                  key={i}
                                  role={canClick ? "button" : undefined}
                                  tabIndex={canClick ? 0 : undefined}
                                  title={canClick ? "Clic: incluir o excluir este día del PROM" : undefined}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (fe) togglePronosticoDayByFecha(fe);
                                  }}
                                  onKeyDown={(e) => {
                                    if (!canClick) return;
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      togglePronosticoDayByFecha(fe);
                                    }
                                  }}
                                  className={`border border-slate-700/80 px-1 py-0.5 text-right tabular-nums ${bgCls} ${ringCls} ${
                                    canClick ? "cursor-pointer hover:brightness-125" : ""
                                  }`}
                                >
                                  {v === "" || v == null ? "" : fmtNum(Number(v), 2)}
                                </td>
                              );
                            })}
                            <td className="border border-slate-700/80 px-1 py-0.5 text-right font-medium tabular-nums">
                              {w.total_semana === "" || w.total_semana == null ? "" : fmtNum(Number(w.total_semana), 2)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-800/90 font-medium">
                          <td className="border border-slate-600 px-1 py-1">PROM mes (por día de semana)</td>
                          {pronosticoSheetDisplay.prom_mes_dow.map((v, i) => (
                            <td key={i} className="border border-slate-600 px-1 py-1 text-right tabular-nums">
                              {v === "" ? "" : fmtNum(Number(v), 2)}
                            </td>
                          ))}
                          <td className="border border-slate-600 px-1 py-1 text-right tabular-nums">
                            {fmtNum(pronosticoSheetDisplay.prom_mes_total, 2)}
                          </td>
                        </tr>
                        <tr className="bg-slate-800/70">
                          <td className="border border-slate-600 px-1 py-1">TOTAL mes (por día de semana)</td>
                          {pronosticoSheetDisplay.total_mes_dow.map((v, i) => (
                            <td key={i} className="border border-slate-600 px-1 py-1 text-right tabular-nums">
                              {fmtNum(v, 2)}
                            </td>
                          ))}
                          <td className="border border-slate-600 px-1 py-1 text-right tabular-nums">
                            {fmtNum(pronosticoSheetDisplay.total_mes_sum, 2)}
                          </td>
                        </tr>
                        <tr className="h-2">
                          <td colSpan={pronosticoSheetDisplay.columns.length} />
                        </tr>
                        <tr className="bg-slate-800/70">
                          <td className="border border-slate-600 px-1 py-1">POR COMPRAR</td>
                          {pronosticoSheetDisplay.por_comprar_dow.map((v, i) => (
                            <td key={i} className="border border-slate-600 px-1 py-1 text-right tabular-nums">
                              {v === "" ? "" : fmtNum(Number(v), 2)}
                            </td>
                          ))}
                          <td className="border border-slate-600 px-1 py-1 text-right tabular-nums">
                            {fmtNum(pronosticoSheetDisplay.por_comprar_sum, 2)}
                          </td>
                        </tr>
                        <tr className="bg-blue-950/60 font-semibold text-cyan-100">
                          <td className="border border-slate-600 px-1 py-1">PROY</td>
                          {pronosticoSheetDisplay.proy_dow.map((v, i) => (
                            <td key={i} className="border border-slate-600 px-1 py-1 text-right tabular-nums">
                              {fmtNum(v, 2)}
                            </td>
                          ))}
                          <td className="border border-slate-600 px-1 py-1 text-right tabular-nums">
                            {fmtNum(pronosticoSheetDisplay.proy_total_ton, 2)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                <details className="mb-3 rounded border border-slate-700 bg-slate-800/40">
                  <summary className="cursor-pointer px-2 py-2 text-xs text-slate-300">
                    Días del lookback incluidos en el PROM (marcar / desmarcar)
                  </summary>
                  {pronosticoDetail.days.length === 0 ? (
                    <p className="text-sm text-slate-500 px-2 pb-2">
                      No hay ventana de 28 días (defina la fecha de corte del mes para habilitar el lookback).
                    </p>
                  ) : (
                    <div className="overflow-y-auto max-h-[28vh] px-2 pb-2 space-y-1">
                      {pronosticoDetail.days.map((d) => (
                        <label
                          key={d.fecha}
                          className="flex items-center justify-between gap-2 rounded border border-slate-700/80 bg-slate-800/50 px-2 py-1.5 text-xs text-slate-200"
                        >
                          <span className="font-mono text-slate-300">{d.fecha}</span>
                          <span className="text-slate-500">
                            {d.venta_ton != null ? `${fmtNum(d.venta_ton, 2)} t` : "—"}
                          </span>
                          <input
                            type="checkbox"
                            checked={d.selected}
                            disabled={pronosticoSaving}
                            onChange={() =>
                              setPronosticoDetail((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      days: prev.days.map((x) =>
                                        x.fecha === d.fecha ? { ...x, selected: !x.selected } : x
                                      ),
                                    }
                                  : prev
                              )
                            }
                            className="rounded border-slate-600"
                          />
                        </label>
                      ))}
                    </div>
                  )}
                </details>
                <div className="mt-3 pt-3 border-t border-slate-700 text-sm text-slate-300">
                  PROY venta (tabla):{" "}
                  <span className="font-mono text-cyan-300">
                    {pronosticoSheetDisplay?.proy_total_ton != null
                      ? fmtNum(pronosticoSheetDisplay.proy_total_ton, 2)
                      : pronosticoDetail.proy_venta_ton != null
                        ? fmtNum(pronosticoDetail.proy_venta_ton, 2)
                        : "—"}
                  </span>{" "}
                  ton · Desc. PROY ($/kg, servidor hasta guardar):{" "}
                  <span className="font-mono">
                    {pronosticoDetail.proy_desc_kg != null ? fmtNum(pronosticoDetail.proy_desc_kg) : "—"}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={pronosticoSaving || pronosticoDetail.days.length === 0}
                    onClick={() => void savePronosticoMiniDays()}
                    className="rounded bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                  >
                    {pronosticoSaving ? "Guardando…" : "Guardar y actualizar mini-resumen"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {igfFoliosModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
          onClick={() => {
            setIgfFoliosModal(null);
            setIgfFoliosItems(null);
            setIgfFoliosError(null);
          }}
        >
          <div
            className="w-full max-w-4xl max-h-[85vh] overflow-hidden flex flex-col rounded-lg border border-slate-700 bg-slate-900 p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex flex-shrink-0 items-center justify-between border-b border-slate-700 pb-2">
              <div>
                <h3 className="text-base font-semibold text-slate-200">{igfFoliosModal.label}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {igfFoliosModal.empresa} · {igfForecast ? `${MESES[igfForecast.month - 1]} ${igfForecast.year}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIgfFoliosModal(null);
                  setIgfFoliosItems(null);
                  setIgfFoliosError(null);
                }}
                className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
              >
                ×
              </button>
            </div>
            {igfFoliosLoading && <p className="text-sm text-slate-400">Cargando folios…</p>}
            {igfFoliosError && <p className="text-sm text-red-400">{igfFoliosError}</p>}
            {!igfFoliosLoading && !igfFoliosError && igfFoliosItems && (
              <div className="overflow-auto flex-1 min-h-0 -mx-1">
                {(igfFoliosModal.tipo === "inversiones" || /inversiones/i.test(igfFoliosModal.label || "")) && (() => {
                  const empresa = igfFoliosModal.empresa || "";
                  const rowEmpresa = igfForecast ? findRowByPlanta(forecastRows, empresa) : undefined;
                  const ventaTon = rowEmpresa?.venta_ton != null && !Number.isNaN(Number(rowEmpresa.venta_ton)) ? Number(rowEmpresa.venta_ton) : 0;
                  const ventaKg = ventaTon * 1000;
                  const foliosMxn = igfFoliosItems.reduce((s, f) => s + Math.abs(Number(f.importe || 0)), 0);
                  const key = presupuestoGendKey(empresa);
                  const inversionCdjzMxn = inversionCdjzByEmpresa[key] ?? 0;
                  const draftNum = inversionCdjzDraft.trim() === "" ? 0 : Number(inversionCdjzDraft) || 0;
                  const inversionPreviewMxn = Math.abs(draftNum);
                  const totalMxn = foliosMxn + Math.abs(inversionCdjzMxn);
                  const totalPreviewMxn = foliosMxn + inversionPreviewMxn;
                  const invKg = ventaKg > 0 && totalPreviewMxn > 0 ? -(totalPreviewMxn / ventaKg) : null;
                  return (
                    <div className="mb-3 rounded border border-slate-700 bg-slate-900/70 p-3 text-sm text-slate-300">
                      <p>
                        Venta forecast: <span className="font-mono">{fmtNum(ventaTon || null, 2)} ton</span>
                      </p>
                      <p>
                        Inversión folios (MXN):{" "}
                        <span className="font-mono">
                          {foliosMxn.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 })}
                        </span>
                      </p>
                      <p>
                        Inversión total guardada (folios + CDJZ):{" "}
                        <span className="font-mono">
                          {totalMxn.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 })}
                        </span>
                      </p>
                      <p>
                        Inversión total preview (folios + CDJZ):{" "}
                        <span className="font-mono">
                          {totalPreviewMxn.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 })}
                        </span>
                      </p>
                      <p>
                        Inversiones ($/kg): <span className="font-mono">{invKg != null ? fmtNum(invKg) : "—"} $/kg</span>
                      </p>
                      <div className="mt-2">
                        <label className="block text-xs text-slate-300">
                          <span className="mr-1">Inversión CDJZ (MXN) para esta planta:</span>
                          <input
                            type="number"
                            className="mt-1 w-44 rounded border border-slate-600 bg-slate-800 px-2 py-1 text-xs text-slate-100"
                            value={inversionCdjzDraft}
                            onChange={(e) => {
                              setInversionCdjzDraft(e.target.value);
                              setInversionCdjzSaved(false);
                            }}
                          />
                        </label>
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            className="rounded bg-emerald-700 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-600"
                            onClick={() => {
                              const raw = inversionCdjzDraft.trim();
                              setInversionCdjzByEmpresa((prev) => ({
                                ...prev,
                                [key]: raw === "" ? 0 : Number(raw) || 0,
                              }));
                              setInversionCdjzSaved(true);
                            }}
                          >
                            Guardar CDJZ
                          </button>
                          {inversionCdjzSaved && <span className="text-xs text-emerald-300">Guardado</span>}
                        </div>
                      </div>
                    </div>
                  );
                })()}
                {igfFoliosItems.length === 0 ? (
                  <p className="text-sm text-slate-500">No hay folios que coincidan con este criterio y periodo.</p>
                ) : (
                  <table className="w-full border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-900 z-10">
                      <tr className="border-b border-slate-600 text-slate-300">
                        <th className="py-2 px-2 text-left">Folio</th>
                        <th className="py-2 px-2 text-right">Importe</th>
                        <th className="py-2 px-2 text-left">Estatus</th>
                        <th className="py-2 px-2 text-left">Categoría</th>
                        <th className="py-2 px-2 text-left">Subcategoría</th>
                        <th className="py-2 px-2 text-left">Mes cargo</th>
                        <th className="py-2 px-2 text-left">Planta</th>
                        <th className="py-2 px-2 text-left">Descripción</th>
                      </tr>
                    </thead>
                    <tbody>
                      {igfFoliosItems.map((f) => (
                        <tr key={f.id} className="border-b border-slate-800 text-slate-200">
                          <td className="py-1.5 px-2 font-mono whitespace-nowrap">{f.numero_folio || f.folio_codigo || f.id}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums">
                            {f.importe != null
                              ? f.importe.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 })
                              : "—"}
                          </td>
                          <td className="py-1.5 px-2">{f.estatus || "—"}</td>
                          <td className="py-1.5 px-2 max-w-[120px] truncate" title={f.categoria || ""}>
                            {f.categoria || "—"}
                          </td>
                          <td className="py-1.5 px-2 max-w-[120px] truncate" title={f.subcategoria || ""}>
                            {f.subcategoria || "—"}
                          </td>
                          <td className="py-1.5 px-2 whitespace-nowrap">{f.mes_cargo || "—"}</td>
                          <td className="py-1.5 px-2 max-w-[140px] truncate" title={f.planta_nombre || ""}>
                            {f.planta_nombre || "—"}
                          </td>
                          <td className="py-1.5 px-2 text-slate-400 max-w-[220px]">{f.descripcion || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {evidenciasModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="igf-evidencias-title"
        >
          <div className="w-full max-w-md rounded-lg border border-rose-800/60 bg-slate-900 p-5 text-slate-100 shadow-xl">
            <h2 id="igf-evidencias-title" className="text-lg font-semibold text-rose-100">
              Exportar evidencias (Action Register)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Genera un Excel con una hoja por planta de Zona Provincia. Incluye fotos de acciones, DICF y
              comentarios del día en el rango de fechas (mismo formato que la hoja EVIDENCIAS del export ARR).
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="text-slate-300">Fecha inicio</span>
                <input
                  type="date"
                  value={evidenciasFechaInicio}
                  onChange={(e) => setEvidenciasFechaInicio(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-600 bg-slate-950 px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="text-slate-300">Fecha final</span>
                <input
                  type="date"
                  value={evidenciasFechaFin}
                  onChange={(e) => setEvidenciasFechaFin(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-600 bg-slate-950 px-3 py-2 text-sm"
                />
              </label>
            </div>
            {evidenciasError && <p className="mt-2 text-xs text-red-400">{evidenciasError}</p>}
            {evidenciasExportLoading && (
              <p className="mt-2 text-xs text-slate-400">
                Generando Excel (puede tardar si hay muchas fotos)…
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setEvidenciasModalOpen(false)}
                disabled={evidenciasExportLoading}
                className="rounded border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExportEvidenciasProvincia}
                disabled={evidenciasExportLoading || !evidenciasFechaInicio || !evidenciasFechaFin}
                className="rounded bg-rose-700 px-4 py-2 text-sm font-medium text-white hover:bg-rose-600 disabled:opacity-50"
              >
                {evidenciasExportLoading ? "Generando…" : "Descargar Excel"}
              </button>
            </div>
          </div>
        </div>
      )}

      {token && (
        <UsuariosAdminModal
          open={usuariosModalOpen}
          token={token}
          onClose={() => setUsuariosModalOpen(false)}
        />
      )}
      {token && (
        <PlanMaestroModal
          open={planMaestroOpen}
          token={token}
          onClose={() => setPlanMaestroOpen(false)}
        />
      )}
      {token && (
        <DirectorIaChatModal
          open={directorIaChatOpen}
          onClose={() => setDirectorIaChatOpen(false)}
          token={token}
          size="large"
          plantMode="select"
          uploadDay={uploadDay.trim() || null}
          onOpenPronostico={handleOpenPronosticoFromChat}
          onOpenCategoryMovement={handleOpenCategoryMovementFromChat}
          onOpenClientDeltaForecast={handleOpenClientDeltaForecastFromChat}
        />
      )}
      {token && dicfModalCliente ? (
        <DeltaIngresoClienteForecastModal
          token={token}
          planta={dicfModalPlant || plantaFilter}
          clienteNombre={dicfModalCliente}
          onClose={() => setDicfModalCliente(null)}
          canDicfAcciones={false}
        />
      ) : null}
      {token && categoryMovementModal?.open ? (
        <ArrDicfCategoriaBucketsModal
          open
          onClose={() => {
            setCategoryMovementModal(null);
            setCategoryMovementResumen(null);
          }}
          token={token}
          planta={categoryMovementModal.plant}
          initialCategoria={categoryMovementModal.category}
          mesForecastLabel={
            igfForecast
              ? `${MESES[igfForecast.month - 1] || igfForecast.month} ${igfForecast.year}`
              : undefined
          }
          resumenSubcategoriaForecast={categoryMovementResumen}
        />
      ) : null}
      {token && igfGraficaOpen && igfForecast && igfExcelUrl ? (
        <IgfDiarioGraficaModal
          token={token}
          year={igfForecast.year}
          month={igfForecast.month}
          uploadDay={uploadDay}
          versionAsOfCorte={versionAsOfCorte}
          plantCode={plantaFilter || null}
          todas={!plantaFilter}
          scopeLabel={plantaFilter ? plantaFilter : "PROVINCIA"}
          excelUrl={igfExcelUrl}
          onClose={() => setIgfGraficaOpen(false)}
        />
      ) : null}
    </div>
  );
}
