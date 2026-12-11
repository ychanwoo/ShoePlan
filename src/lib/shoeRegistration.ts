import { MODELS } from "@/constants/selectModalOptions";

export const runningTypes = [
  { id: "easy", label: "이지런", legacy: "Easy Run", factor: 1 },
  { id: "interval", label: "인터벌", legacy: "Interval Training / Race", factor: 0.9 },
  { id: "tempo", label: "템포런", legacy: "Tempo Run", factor: 0.95 },
  { id: "lsd", label: "LSD", legacy: "LSD(Long Slow Distance", factor: 1.05 },
] as const;

export type RunningType = (typeof runningTypes)[number]["id"];
export type RunningMix = Partial<Record<RunningType, number>>;
export type ShoeIdentity = { brand: string; model: string };

export function isCatalogShoe(brand: unknown, model: unknown): boolean {
  return typeof brand === "string" && typeof model === "string" &&
    Object.hasOwn(MODELS, brand) && MODELS[brand].includes(model);
}

export function parseRunningMix(input: unknown): RunningMix | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const entries = Object.entries(input);
  if (!entries.length || entries.some(([key, value]) => !runningTypes.some(({ id }) => id === key) ||
    typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100)) return null;
  return entries.reduce((total, [, value]) => total + value, 0) === 100 ? Object.fromEntries(entries) : null;
}

export function getLegacyRunningType(value: string | null | undefined): RunningType | null {
  const normalized = value?.toLowerCase() ?? "";
  if (normalized.includes("lsd")) return "lsd";
  if (normalized.includes("tempo")) return "tempo";
  if (/interval|race/.test(normalized)) return "interval";
  if (normalized.includes("easy")) return "easy";
  return null;
}

export function summarizeRunningMix(mix: RunningMix) {
  const positive = runningTypes.filter(({ id }) => (mix[id] ?? 0) > 0);
  return positive.length === 1 ? positive[0].legacy : "Mixed running";
}
