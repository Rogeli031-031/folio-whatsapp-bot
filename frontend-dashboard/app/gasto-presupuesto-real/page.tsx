import { Suspense } from "react";
import { GastoPresupuestoRealClient } from "@/components/GastoPresupuestoRealClient";

export default function GastoPresupuestoRealPage() {
  return (
    <Suspense fallback={<p className="p-6 text-slate-400">Cargando…</p>}>
      <GastoPresupuestoRealClient />
    </Suspense>
  );
}
