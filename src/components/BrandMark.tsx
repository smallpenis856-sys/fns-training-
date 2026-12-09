import brandLogo from '../assets/brand-logo.png';

export function BrandMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <img
      src={brandLogo}
      className={`${className} object-contain`}
      alt="Online Internship Program"
    />
  );
}
