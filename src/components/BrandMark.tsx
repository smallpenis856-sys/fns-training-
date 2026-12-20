import brandLogo from '../assets/brand-logo.png';

export function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <img
      src={brandLogo}
      className={`${className} object-contain`}
      alt="Training Program"
    />
  );
}
