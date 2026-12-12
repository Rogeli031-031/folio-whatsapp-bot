import type { Metadata } from "next";
import { GastoPresupuestoRealClient } from "@/components/GastoPresupuestoRealClient";
export const metadata: Metadata = {
  title: "Gasto Presupuesto Real | Tomza",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default function GastoPresupuestoRealPage() {
  return <GastoPresupuestoRealClient />;
}
