import { useId, useState } from "react";
import { runningTypes, type RunningMix, type RunningType } from "@/lib/shoeRegistration";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8ad3ac]";
const control = "min-h-11 rounded-xl border px-3 text-sm " + focus;

export default function RunningMixFields({ value, onChange, error, disabled }: {
  value: RunningMix; onChange: (value: RunningMix) => void; error?: string; disabled?: boolean;
}) {
  const [custom, setCustom] = useState(false);
  const id = useId();
  const selected = runningTypes.filter(({ id }) => Object.hasOwn(value, id));
  const sum = Object.values(value).reduce((total, portion) => total + portion, 0);

  function toggle(type: RunningType) {
    const next = { ...value };
    if (Object.hasOwn(next, type)) delete next[type];
    else next[type] = selected.length ? 0 : 100;
    const remaining = runningTypes.filter(({ id }) => Object.hasOwn(next, id));
    if (remaining.length === 1) next[remaining[0].id] = 100;
    onChange(next);
  }

  function preset(main?: RunningType) {
    const share = main ? 20 : 100;
    const others = selected.filter(({ id }) => id !== main);
    const each = Math.floor(share / others.length);
    onChange(Object.fromEntries(selected.map(({ id }) => [
      id, id === main ? 80 : each + Number(others.findIndex((item) => item.id === id) < share % others.length),
    ])));
    setCustom(false);
  }

  return (
    <fieldset disabled={disabled} aria-describedby={error ? id : undefined} className="space-y-4">
      <legend className="mb-2 font-medium text-[#CBD5E1]">이 러닝화로 어떤 러닝을 하나요?</legend>
      <p className="break-keep text-sm leading-relaxed text-[#aebbc8]">이 신발로 하는 러닝을 모두 골라 주세요. 다른 신발로 하는 훈련은 제외해 주세요.</p>
      <div className="grid grid-cols-2 gap-2">
        {runningTypes.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={Object.hasOwn(value, id)} onClick={() => toggle(id)}
            className={`${control} ${Object.hasOwn(value, id) ? "border-[#78c99e] bg-[#244535] text-[#d4f5e2]" : "border-[#718093] bg-[#1B242C] text-[#CBD5E1]"}`}>
            {label}
          </button>
        ))}
      </div>
      {selected.length > 1 && (
        <div className="space-y-3 rounded-2xl border border-white/15 bg-[#242E35] p-4">
          <p className="text-sm font-medium text-[#CBD5E1]">이 신발로 달리는 거리 비중</p>
          <div className="flex flex-wrap gap-2">
            {selected.map(({ id, label }) => (
              <button key={id} type="button" className={`${control} border-[#718093] text-[#CBD5E1]`} onClick={() => preset(id)}>주로 {label}</button>
            ))}
            <button type="button" className={`${control} border-[#718093] text-[#CBD5E1]`} onClick={() => preset()}>비슷하게</button>
          </div>
          <p aria-live="polite" className="text-sm tabular-nums text-[#9ee0b9]">
            {selected.map(({ id, label }) => `${label} ${value[id] ?? 0}%`).join(" · ")}
          </p>
          <button type="button" aria-expanded={custom} aria-controls={custom ? id + "-percentages" : undefined} onClick={() => setCustom(!custom)}
            className={`min-h-11 text-sm text-[#CBD5E1] underline underline-offset-4 ${focus}`}>
            {custom ? "비중 입력 접기" : "비중 직접 입력"}
          </button>
          {custom && <div id={id + "-percentages"} className="space-y-2">
            {selected.map(({ id, label }) => (
              <label key={id} className="flex items-center justify-between gap-3 text-sm text-[#CBD5E1]">
                {label}
                <span className="flex items-center gap-2 rounded-xl border border-[#718093] bg-[#1B242C] px-3 focus-within:outline-2 focus-within:outline-[#8ad3ac]">
                  <input aria-label={label + " 비중"} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3}
                    className="shoeplan-percent-input min-h-11 w-11 bg-transparent text-right text-base tabular-nums text-white outline-none"
                    value={value[id] === 0 ? "" : value[id]}
                    onChange={(event) => {
                      const digits = event.target.value;
                      if (/^\d{0,3}$/.test(digits) && Number(digits) <= 100) onChange({ ...value, [id]: Number(digits) });
                    }} />
                  <span aria-hidden="true">%</span>
                </span>
              </label>
            ))}
            <p aria-live="polite" className={`text-sm tabular-nums ${sum === 100 ? "text-[#9ee0b9]" : "text-rose-300"}`}>
              합계 {sum}%{sum < 100 ? ` · ${100 - sum}% 남았어요` : sum > 100 ? ` · ${sum - 100}% 줄여 주세요` : ""}
            </p>
          </div>}
        </div>
      )}
      {error && <p id={id} role="alert" className="text-sm text-rose-300">{error}</p>}
    </fieldset>
  );
}
