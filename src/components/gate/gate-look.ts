export type GateLook = "counter" | "flow" | "plant" | "process";

const KEY = "kuber-gate-look";

export function readGateLook(): GateLook {
  if (typeof window === "undefined") return "flow";
  const query = new URLSearchParams(window.location.search).get("gate");
  if (query === "dawn" || query === "counter") return "counter";
  if (query === "plant") return "plant";
  if (query === "process") return "process";
  if (query === "flow") return "flow";
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "counter" || saved === "flow" || saved === "plant" || saved === "process") return saved;
  } catch {
    // Storage can be blocked. The plant line is the default.
  }
  return "flow";
}

export function storeGateLook(look: GateLook) {
  try {
    localStorage.setItem(KEY, look);
  } catch {
    // The address bar still records the choice.
  }
  const url = new URL(window.location.href);
  url.searchParams.set("gate", look === "counter" ? "dawn" : look);
  window.history.replaceState(null, "", url);
}
