import whatsappReference from '../assets/whatsapp-reference.png';

export function WhatsAppIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return <img src={whatsappReference} className={`${className} shrink-0 object-contain`} alt="" aria-hidden="true" />;
}
