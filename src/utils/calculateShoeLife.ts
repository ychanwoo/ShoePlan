import { legacyShoeLife } from "@/lib/legacyShoeLife";
import { getLegacyRunningType, parseRunningMix, runningTypes, type RunningMix } from "@/lib/shoeRegistration";
import { getSurveyData } from "@/lib/surveyStorage";

export interface SessionShoeData {
  height?: number | null;
  weight?: number | null;
  runningDistance?: string | null;
  runningDistanceCustom?: string | number | null;
  runningType?: string | null;
  runningMix?: RunningMix | null;
  shoeAge?: string | null;
  shoeBrand?: string | null;
  shoeModel?: string | null;
  updatedAt?: string | null;
  accumulatedDistance?: number | null;
  isRunning?: boolean | null;
  mileageCheckpoint?: MileageCheckpoint | null;
}

export type ShoeProfile = {
  height?: number | null; weight?: number | null;
  running_distance?: string | null; running_distance_custom?: string | number | null;
  running_type?: string | null; running_mix?: unknown;
  shoe_age?: string | null; shoe_brand?: string | null; shoe_model?: string | null;
  updated_at?: string | null; created_at?: string | null;
  active_shoe_id?: string | null; shoe_nickname?: string | null; shoe_mileage_reference_at?: string | null;
  accumulated_distance?: number | null; is_running?: boolean | null;
  mileage_checkpoint?: unknown;
};

type MileageCheckpoint = { at: string; km: number };
const dayMs = 86_400_000;

export interface ShoeLifeResult {
  recommendedLife: number;
  usedDistance: number;
  usagePercent: number;
  remainingMonths: number;
}

export const distanceMap: Record<string, number> = {
  "50km 미만": 25, "50~100km": 75, "100~200km": 150, "200~300km": 250, "300km 이상": 350,
};
export const monthMap: Record<string, number> = {
  "0개월": 0, "1개월": 1, "3개월": 3, "6개월": 6, "9개월": 9, "12개월": 12, "18개월": 18, "24개월 이상": 24,
};

export function profileShoeData(profile: ShoeProfile): SessionShoeData {
  return {
    height: profile.height, weight: profile.weight, runningDistance: profile.running_distance,
    runningDistanceCustom: profile.running_distance_custom, runningType: profile.running_type,
    runningMix: parseRunningMix(profile.running_mix), shoeAge: profile.shoe_age,
    shoeBrand: profile.shoe_brand, shoeModel: profile.shoe_model,
    updatedAt: profile.shoe_mileage_reference_at ?? profile.updated_at ?? profile.created_at,
    accumulatedDistance: profile.accumulated_distance,
    isRunning: profile.is_running,
    mileageCheckpoint: readMileageCheckpoint(profile.mileage_checkpoint),
  };
}

export function monthlyShoeDistance(data: SessionShoeData) {
  const amount = data.runningDistance === "직접입력" ? Number(data.runningDistanceCustom)
    : (data.runningDistance && Object.hasOwn(distanceMap, data.runningDistance) ? distanceMap[data.runningDistance] : 0);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function readMileageCheckpoint(value: unknown): MileageCheckpoint | null {
  if (!value || typeof value !== "object") return null;
  const { at, km } = value as Partial<MileageCheckpoint>;
  return typeof at === "string" && Number.isFinite(Date.parse(at)) && typeof km === "number" && Number.isFinite(km) && km >= 0
    ? { at, km }
    : null;
}

export function parseProfileTimestamp(value?: string | null) {
  const timestamp = value?.trim().replace(" ", "T");
  if (!timestamp) return NaN;
  return Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(timestamp) ? timestamp : `${timestamp}Z`);
}

function mileageOrigin(data: SessionShoeData, now: number): MileageCheckpoint {
  if (data.mileageCheckpoint) return data.mileageCheckpoint;
  const months = data.shoeAge && Object.hasOwn(monthMap, data.shoeAge) ? monthMap[data.shoeAge] : 0;
  const start = parseProfileTimestamp(data.updatedAt);
  return {
    at: new Date(Number.isFinite(start) ? start : now).toISOString(),
    km: Math.max(0, data.accumulatedDistance ?? monthlyShoeDistance(data) * months),
  };
}

function activeDays(data: SessionShoeData, checkpoint: MileageCheckpoint, now: number) {
  return data.isRunning === false ? 0 : Math.max(0, (now - Date.parse(checkpoint.at)) / dayMs);
}

export function accumulatedShoeDistance(data: SessionShoeData, now = Date.now()) {
  const checkpoint = mileageOrigin(data, now);
  return checkpoint.km + monthlyShoeDistance(data) / 30 * Math.floor(activeDays(data, checkpoint, now));
}

export function initializeShoeMileage(data: SessionShoeData, now: number) {
  const origin = mileageOrigin(data, now);
  return { mileage_checkpoint: origin, accumulated_distance: Math.round(origin.km) };
}

export function updateShoeMileage(previous: SessionShoeData, next: SessionShoeData, now: number) {
  const origin = mileageOrigin(previous, now);
  const previousDistance = monthlyShoeDistance(previous);
  const accountingChanged = (previous.isRunning === false) !== (next.isRunning === false) ||
    previousDistance !== monthlyShoeDistance(next);
  // Keep the current daily boundary for unrelated saves. A rate or status change settles elapsed time at the old rate.
  const checkpoint = accountingChanged
    ? { at: new Date(now).toISOString(), km: origin.km + previousDistance / 30 * activeDays(previous, origin, now) }
    : origin;
  return {
    mileage_checkpoint: checkpoint,
    accumulated_distance: Math.round(accountingChanged ? checkpoint.km : accumulatedShoeDistance(previous, now)),
  };
}

export function calculateShoeLife(inputData?: SessionShoeData | null): ShoeLifeResult | null {
  const data: SessionShoeData | null = inputData === undefined ? getSurveyData() : inputData;
  if (!data?.shoeModel) return null;
  const localKm = Object.hasOwn(legacyShoeLife, data.shoeModel) ? legacyShoeLife[data.shoeModel] : undefined;
  const baseKm = localKm ?? 650;
  const weight = data.weight ?? 0;
  const weightFactor = weight >= 85 ? .85 : weight >= 75 ? .90 : weight > 0 && weight <= 55 ? 1.05 : 1;
  const mix = parseRunningMix(data.runningMix);
  const legacyType = getLegacyRunningType(data.runningType);
  const typeFactor = mix
    ? runningTypes.reduce((total, { id, factor }) => total + (mix[id] ?? 0) * factor / 100, 0)
    : runningTypes.find(({ id }) => id === legacyType)?.factor ?? 1;
  const recommendedLife = Math.round(baseKm * weightFactor * typeFactor);
  const usedDistance = Math.round(accumulatedShoeDistance(data));
  const remaining = Math.max(0, recommendedLife - usedDistance);
  const monthlyDistance = monthlyShoeDistance(data);
  return {
    recommendedLife, usedDistance,
    usagePercent: Math.round(remaining / recommendedLife * 100),
    remainingMonths: monthlyDistance > 0 ? Math.ceil(remaining / monthlyDistance) : 0,
  };
}
