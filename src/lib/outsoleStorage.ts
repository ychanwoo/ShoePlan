import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { OutsoleAnalysisResult, OutsoleClass } from "@/lib/outsoleAnalysis";

export const OUTSOLE_BUCKET = "outsole-images";
export const PHOTO_TTL_SECONDS = 300;
type Side = "left" | "right";

const storageOrigin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
export const outsoleSupabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

function ownerFolder(owner: string) {
  return createHash("sha256").update(owner).digest("hex");
}

export function newOutsolePaths(owner: string, leftType: string, rightType: string) {
  const prefix = `v2/${ownerFolder(owner)}`;
  const id = randomUUID();
  const extension = (type: string) => type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  return {
    left: `${prefix}/left-outsole-${id}.${extension(leftType)}`,
    right: `${prefix}/right-outsole-${id}.${extension(rightType)}`,
  };
}

export function resolveOutsolePath(reference: string | null, owner: string, side: Side): string | null {
  if (!reference) return null;

  let path = reference;
  if (reference.startsWith("https://") || reference.startsWith("http://")) {
    const publicPrefix = `/storage/v1/object/public/${OUTSOLE_BUCKET}/`;
    try {
      const url = new URL(reference);
      if (url.origin !== storageOrigin || url.username || url.password ||
          url.search || url.hash || !url.pathname.startsWith(publicPrefix)) return null;
      path = url.pathname.slice(publicPrefix.length).split("/").map((part) => {
        const decoded = decodeURIComponent(part);
        if (decoded.includes("/") || decoded.includes("\\")) throw new Error("Invalid object path");
        return decoded;
      }).join("/");
    } catch {
      return null;
    }
  }

  const parts = path.split("/");
  const file = parts.at(-1) ?? "";
  if (parts.length === 3 && parts[0] === "v2" && parts[1] === ownerFolder(owner) &&
      new RegExp(`^${side}-outsole-[a-f0-9-]{36}\\.(jpg|png|webp)$`).test(file)) return path;

  const legacyFolder = owner.replace(/[^a-zA-Z0-9_-]/g, "_");
  if (parts.length === 2 && parts[0] === legacyFolder &&
      new RegExp(`^${side}-outsole-[0-9]+\\.[^/\\\\\\s?#]{1,5}$`, "u").test(file)) return path;
  return null;
}

interface StoredOutsoleResult {
  left_image_url: string | null;
  right_image_url: string | null;
  left_class: OutsoleClass;
  right_class: OutsoleClass;
  left_confidence: number | null;
  right_confidence: number | null;
  updated_at: string;
}

export async function readOutsoleResult(owner: string): Promise<OutsoleAnalysisResult | null> {
  // Load the latest result by the authenticated account. No client path or ID is accepted.
  const { data, error } = await outsoleSupabase.from("outsole_analysis")
    .select("left_image_url, right_image_url, left_class, right_class, left_confidence, right_confidence, updated_at")
    .eq("oauth_id", owner)
    .maybeSingle<StoredOutsoleResult>();
  if (error) throw new Error("Could not read outsole result");
  if (!data) return null;

  async function sign(reference: string | null, side: Side) {
    const path = resolveOutsolePath(reference, owner, side);
    if (!path) return null;
    try {
      const { data: signed, error: signError } = await outsoleSupabase.storage
        .from(OUTSOLE_BUCKET).createSignedUrl(path, PHOTO_TTL_SECONDS);
      return signError ? null : signed?.signedUrl ?? null;
    } catch {
      return null;
    }
  }

  const [leftImageUrl, rightImageUrl] = await Promise.all([
    sign(data.left_image_url, "left"),
    sign(data.right_image_url, "right"),
  ]);
  return {
    leftImageUrl,
    rightImageUrl,
    left: { className: data.left_class, confidence: data.left_confidence },
    right: { className: data.right_class, confidence: data.right_confidence },
    updatedAt: data.updated_at,
  };
}
