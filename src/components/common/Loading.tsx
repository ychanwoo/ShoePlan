export default function Loading() {
  return (
    <div role="status" className="min-h-dvh bg-[#2F3941] flex items-center justify-center">
      <div aria-hidden="true" className="w-10 h-10 border-4 border-[#1E7F4F] border-t-transparent rounded-full animate-spin"></div>
      <span className="sr-only">불러오는 중</span>
    </div>
  );
}
