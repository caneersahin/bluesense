"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { refreshPlugsAction } from "./actions";

/** Panel açılınca ve arka plandan öne gelince prizleri bir kez okutur (sürekli okuma yok: Tuya kotası). */
export function PlugRefresh() {
  const router = useRouter();
  useEffect(() => {
    const run = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        if ((await refreshPlugsAction()) > 0) router.refresh();
      } catch {
        // Bağlantı yoksa son bilinen durum ekranda kalır.
      }
    };
    void run();
    document.addEventListener("visibilitychange", run);
    return () => document.removeEventListener("visibilitychange", run);
  }, [router]);
  return null;
}
