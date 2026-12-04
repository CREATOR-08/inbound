"use client";

import { useEffect } from "react";
import { warmBackendServices } from "@/lib/api";

let warmupStarted = false;

export default function ServiceWarmup() {
  useEffect(() => {
    if (warmupStarted) return;
    warmupStarted = true;

    void warmBackendServices().catch((error: unknown) => {
      console.warn("Backend service warm-up request failed.", error);
    });
  }, []);

  return null;
}
