interface Props {
  children: React.ReactNode;
}

// w: 398px / h: 818px
const MobileFrame = ({ children }: Props) => {
  return (
    <div className="shoeplan-frame relative mx-auto w-full max-w-[var(--shoeplan-frame-width)] min-h-dvh bg-[#2F3941]">
      {children}
    </div>
  );
};

export default MobileFrame;
