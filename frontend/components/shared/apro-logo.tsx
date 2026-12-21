import Image from 'next/image';
import logo from './apro.webp';

export default function AproLogo({ className }: { className: string }) {
  return <Image className={className} src={logo} alt="" style={{ objectFit: 'contain' }} unoptimized />;
}
