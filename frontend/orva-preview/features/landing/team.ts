import { publicMediaUrl } from '@/config/public-media';

export type School = { name: string; logoSrc?: string; address?: string; mapUrl?: string };
export const school: School = {
  name: 'Trường Đại học Công nghệ Kỹ thuật TP. Hồ Chí Minh',
  logoSrc: publicMediaUrl('schoolLogo', 96),
  address: '01 Võ Văn Ngân, phường Thủ Đức, TP. Hồ Chí Minh',
  mapUrl: 'https://www.google.com/maps/search/?api=1&query=10.8506324,106.7719131',
};
export const developers: { name: string; initials: string; email?: string }[] = [
  { name: 'Đặng Công Quân', initials: 'Q', email: '23110291@student.hcmute.edu.vn' },
  { name: 'Châu Kim Lương', initials: 'L', email: '23110259@student.hcmute.edu.vn' },
];
