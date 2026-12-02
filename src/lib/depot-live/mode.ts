import type { DepotSession } from "@/lib/depot-warehouse/session";

let currentMode: DepotSession["mode"] = "demo";

export function setDepotLiveMode(mode: DepotSession["mode"]) {
  currentMode = mode;
}

export function isDepotLive() {
  return currentMode === "live";
}

export function getDepotLiveMode() {
  return currentMode;
}
