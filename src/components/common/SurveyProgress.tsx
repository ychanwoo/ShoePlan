interface SurveyProgressProps {
  label: string;
  step: number;
  total: number;
}

export default function SurveyProgress({ label, step, total }: SurveyProgressProps) {
  return (
    <div className="mx-7 mt-5 mb-9">
      <div className="mb-2 flex items-center justify-between text-sm text-[#CBD5E1]">
        <span>{label}</span>
        <span className="tabular-nums">{step} / {total}</span>
      </div>
      <div role="progressbar" aria-label={`${label} 진행률`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={step}
        className="h-1.5 overflow-hidden rounded-full bg-[#4a535d]">
        <div className="h-full origin-left rounded-full bg-[#78c99e] transition-transform duration-[280ms] ease-out motion-reduce:transition-none"
          style={{ transform: `scaleX(${step / total})` }} />
      </div>
    </div>
  );
}
