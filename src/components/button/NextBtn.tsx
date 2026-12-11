interface NextBtnProps {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

export default function NextBtn({ children, onClick, disabled }: NextBtnProps) {
  return (
    <button
      type="button"
      className="text-white text-sm min-w-20 min-h-11 rounded-2xl bg-[#1E7F4F] flex items-center justify-center hover:bg-[#196e43] disabled:opacity-60"
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
