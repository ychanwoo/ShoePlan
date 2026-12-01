import Image from "next/image";
import logo from "@/assets/logo.webp";

interface BrandLogoProps {
  size: number;
  className?: string;
}

export default function BrandLogo({ size, className }: BrandLogoProps) {
  return (
    <Image
      src={logo}
      alt="ShoePlan"
      width={size}
      height={size}
      className={className}
      unoptimized
    />
  );
}
