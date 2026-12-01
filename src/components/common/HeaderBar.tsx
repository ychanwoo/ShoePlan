import type { ReactNode } from "react";
import BackButton from "./BackButton";

interface HeaderBarProps {
  title: string;
  action?: ReactNode;
  hideBackBtn?: boolean;
}

export default function HeaderBar({ title, action, hideBackBtn }: HeaderBarProps) {
  return (
    <header className="w-full min-h-17 pt-3 shrink-0 bg-[#2F3A43]">
      <div className="relative flex items-center justify-between px-3 h-14 text-[#CBD5E1]">
        <div className="flex items-center">
          {!hideBackBtn && <BackButton />}
          <span className="text-sm font-medium absolute left-1/2 -translate-x-1/2">
            {title}
          </span>
        </div>
        {action}
      </div>
      <div className="h-px bg-[#242E35]" />
    </header>
  );
}
