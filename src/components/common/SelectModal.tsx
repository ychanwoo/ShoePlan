"use client";

import { useEffect, useId, useRef } from "react";

interface SelectModalProps {
  openKey: string;
  title?: string;
  options: string[];
  value?: string;
  onSelect: (item: string) => void;
  onClose: () => void;
}

export function SelectModal({
  openKey,
  title,
  options,
  value,
  onSelect,
  onClose,
}: SelectModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="shoeplan-sheet text-[#CBD5E1]"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {/* Title */}
      <h2 id={titleId} className="text-lg font-semibold mb-4 capitalize">
        {title ?? `Select ${openKey}`}
      </h2>

      {/* List */}
      <div className="max-h-[min(45dvh,20rem)] overflow-y-auto p-1 space-y-2">
        {options.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={value === item}
            onClick={() => onSelect(item)}
            className={`w-full min-h-11 text-left px-4 py-3 rounded-xl transition-colors duration-150
              ${
                value === item
                  ? "bg-white text-black"
                  : "bg-[#1E293B] hover:bg-[#334155]"
              }`}
          >
            {item}
            {value === item && <span className="float-right" aria-hidden="true">✓</span>}
          </button>
        ))}
      </div>

      <button
        className="mt-6 w-full bg-white text-black py-3 rounded-xl hover:bg-[#ffffffcd]"
        type="button"
        onClick={onClose}
      >
        확인
      </button>
    </dialog>
  );
}
