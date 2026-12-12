import type { Metadata } from "next";
import { HistoricoCierresClient } from "@/components/HistoricoCierresClient";

export const metadata: Metadata = {
  title: "Histórico de cierres | Tomza",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function HistoricoCierresPage() {
  return <HistoricoCierresClient />;
}
