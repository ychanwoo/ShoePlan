interface PrevBtnProps {
  children: React.ReactNode;
  onClick: () => void;
}

export default function PrevBtn({ children, onClick }: PrevBtnProps) {
  return (
    <button
      type="button"
      className="text-white text-sm min-w-20 min-h-11 rounded-2xl bg-[#6B7280] flex items-center justify-center hover:bg-[#6b7280cc]"
      onClick={onClick}
    >
      {children}
    </button>
  );
}
