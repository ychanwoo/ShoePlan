"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { MODELS } from "@/constants/selectModalOptions";
import type { ShoeIdentity } from "@/lib/shoeRegistration";
import { SelectModal } from "./SelectModal";

const labels = { brand: "브랜드", model: "모델명" };
const brands = Object.keys(MODELS);

export default function ShoeIdentityFields({ value, onChange, error, disabled }: {
  value: ShoeIdentity; onChange: (value: ShoeIdentity) => void; error?: string; disabled?: boolean;
}) {
  const id = useId();
  const [field, setField] = useState<keyof ShoeIdentity | null>(null);
  const models = Object.hasOwn(MODELS, value.brand) ? MODELS[value.brand] : [];
  return (
    <div className="space-y-4">
      {(["brand", "model"] as const).map((key) => (
        <div key={key} className="grid gap-2 text-sm font-medium text-[#CBD5E1]">
          <span id={`${id}-${key}`}>{labels[key]}</span>
          <button type="button" aria-haspopup="dialog" aria-labelledby={`${id}-${key} ${id}-${key}-value`}
            aria-describedby={error ? id : undefined}
            disabled={disabled || (key === "model" && !models.length)} onClick={() => setField(key)}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-[#718093] bg-[#1B242C] px-3.5 text-left text-base text-white disabled:opacity-60">
            <span id={`${id}-${key}-value`} className="break-words [overflow-wrap:anywhere]">
              {value[key] || (key === "model" && !models.length ? "브랜드 먼저 선택" : "선택")}
            </span>
            <ChevronDown className="size-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
          </button>
        </div>
      ))}
      {error && <p id={id} role="alert" className="text-sm leading-relaxed text-rose-300">{error}</p>}
      {field && <SelectModal openKey={field} title={`${labels[field]} 선택`}
        options={field === "brand" ? brands : models} value={value[field]} onClose={() => setField(null)}
        onSelect={(item) => {
          if (item !== value[field]) onChange(field === "brand" ? { brand: item, model: "" } : { ...value, model: item });
          setField(null);
        }} />}
    </div>
  );
}
