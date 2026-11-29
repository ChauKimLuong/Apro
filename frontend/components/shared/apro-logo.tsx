import Image from 'next/image';
import { aproLogoUrl } from '@/config/public-media';

export default function AproLogo({ className }: { className: string }) {
  return <Image className={className} src={aproLogoUrl} alt="" width={96} height={96} unoptimized />;
}
