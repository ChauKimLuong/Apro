import media from './public-media-files.json';

const cloudinary = `https://res.cloudinary.com/${media.cloudName}`;
export const aproLogoUrl = `${cloudinary}/${media.deliveryPaths.aproLogo}`;

const { screenshots } = media;
const files = { ...media.files, ...screenshots };

export type PublicMedia = keyof typeof files;
export type PublicScreenshot = keyof typeof screenshots;
const deliveryPaths: Partial<Record<PublicMedia, string>> = media.deliveryPaths;

export function publicMediaUrl(asset: PublicMedia, width?: number) {
  const file = files[asset];
  if (process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_ORVA_LOCAL_MEDIA === '1') {
    return '/' + file;
  }

  const video = asset === 'heroVideo';
  const type = video ? 'video' : 'image';
  const transformation = video
    ? 'c_limit,w_1280,q_auto:eco/'
    : width
      ? `f_auto,q_auto,c_limit,w_${width}/`
      : '';
  const deliveryFile = video ? file.replace(/\.web\.mp4$/, '.mp4') : file;
  const deliveryPath = deliveryPaths[asset] ?? `${type}/upload/${media.folder}/${deliveryFile}`;
  return `${cloudinary}/${deliveryPath.replace('/upload/', '/upload/' + transformation)}`;
}
