import HeaderBar from "@/components/common/HeaderBar";
import TabBar from "@/components/common/TabBar";
import type { ReactNode } from "react";

export const outsolePairClass =
  "grid grid-cols-2 items-start gap-2.5 rounded-2xl border border-white/10 bg-[#242E35] p-2.5 min-[360px]:gap-3 min-[360px]:p-3";

export const outsolePhotoClass =
  "flex w-full items-center justify-center overflow-hidden rounded-xl bg-[#1B242C]";

export const outsolePrimaryClass =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1E7F4F] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#196E43] disabled:bg-white/10 disabled:text-slate-300";

export const outsoleTextActionClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 text-sm text-slate-200 underline-offset-4 hover:underline disabled:opacity-50";

export function OutsoleScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <HeaderBar title={title} />
      <main className="mx-auto flex w-full max-w-[26rem] flex-col px-4 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] min-[360px]:px-5">
        {children}
      </main>
      <TabBar />
    </>
  );
}
