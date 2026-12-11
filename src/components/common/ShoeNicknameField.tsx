import { shoeNicknameLimit } from "@/lib/userShoes";

export default function ShoeNicknameField({ value, onChange, disabled }: {
  value: string; onChange: (value: string) => void; disabled?: boolean;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium text-[#CBD5E1]">
      <span>별칭 <span className="ml-1 font-normal text-[#aebbc8]">선택</span></span>
      <input type="text" value={value} maxLength={shoeNicknameLimit} disabled={disabled} onChange={(event) => onChange(event.target.value)}
        placeholder="예: 장거리용"
        className="min-h-12 w-full rounded-xl border border-[#718093] bg-[#1B242C] px-3.5 text-base text-white placeholder:text-[#94A3B8] disabled:opacity-60" />
    </label>
  );
}
