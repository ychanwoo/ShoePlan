import { ChevronDown } from "lucide-react";

interface SelectFieldProps {
  label: string;
  hint?: string;
  value: string;
  placeholder: string;
  disabled?: boolean;
  onClick: () => void;
}

export default function SelectField({
  label, hint, value, placeholder, disabled, onClick,
}: SelectFieldProps) {
  return (
    <div className="flex flex-col gap-y-2">
      <div className="flex items-baseline gap-1.5 pl-1">
        <span className="text-sm font-medium text-[#CBD5E1]">{label}</span>
        {hint && <span className="text-[11px] font-light text-[#6B7280] uppercase tracking-wider">{hint}</span>}
      </div>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${label}: ${value || placeholder}`}
        disabled={disabled}
        onClick={onClick}
        className="flex items-center justify-between w-full bg-[#1B242C] px-4 py-3 rounded-xl border border-[#374151] hover:border-[#1E7F4F] transition-colors focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[#374151]"
      >
        <span className={`text-sm ${value ? "text-white" : "text-[#6B7280]"}`}>{value || placeholder}</span>
        <ChevronDown className="text-[#94A3B8] w-4 h-4 shrink-0" aria-hidden="true" />
      </button>
    </div>
  );
}
