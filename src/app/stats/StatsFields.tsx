import type { ReactNode } from "react";

export function StatsCard({ id, title, children, accent = "green" }: {
  id?: string; title: string; children: ReactNode; accent?: "green" | "gray";
}) {
  return (
    <section id={id} className="shoeplan-card bg-[#242E35] w-full mx-auto py-5 rounded-2xl">
      <div className="flex items-center gap-2 px-5 mb-5">
        <div aria-hidden="true" className={`h-5 w-1.5 rounded-full ${accent === "gray" ? "bg-[#8995A3]" : "bg-[#1E7F4F]"}`} />
        <h2 className="text-white text-lg font-semibold tracking-wide">{title}</h2>
      </div>
      <div className="flex flex-col gap-y-5 px-5">{children}</div>
    </section>
  );
}
