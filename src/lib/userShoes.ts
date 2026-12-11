export const shoeNicknameLimit = 32;

export type ManagedShoe = {
  id: string;
  shoe_brand: string | null;
  shoe_model: string;
  nickname: string | null;
  is_running: boolean | null;
};

export function readShoeNickname(value: unknown): string | null | undefined {
  if (typeof value !== "string" || /\p{Cc}/u.test(value)) return undefined;
  const nickname = value.trim();
  if (nickname.length > shoeNicknameLimit) return undefined;
  return nickname || null;
}

export function isShoeId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/iu.test(value);
}
