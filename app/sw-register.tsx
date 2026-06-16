"use client";

import { useEffect } from "react";

/** Service worker'ı tarayıcıda kaydeder (yalnızca prod/https'te anlamlı). */
export function SWRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
