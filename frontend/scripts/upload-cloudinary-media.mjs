import { createHash } from 'node:crypto';
import { access } from 'node:fs/promises';
import { existsSync, openAsBlob } from 'node:fs';
import { basename, extname } from 'node:path';
import media from '../config/public-media-files.json' with { type: 'json' };

async function uploadMedia() {
  for (const filename of ['../.env.local', '../.env']) {
    const path = new URL(filename, import.meta.url);
    if (existsSync(path)) process.loadEnvFile(path);
  }

  const credentials = process.env.CLOUDINARY_URL;
  if (!credentials || credentials.includes('<')) {
    throw new Error('Set CLOUDINARY_URL with real credentials in frontend/.env.local.');
  }

  let account;
  try {
    account = new URL(credentials);
  } catch {
    throw new Error('CLOUDINARY_URL is invalid.');
  }
  if (account.protocol !== 'cloudinary:' || account.hostname !== media.cloudName ||
      !account.username || !account.password) {
    throw new Error(`CLOUDINARY_URL must have API credentials for ${media.cloudName}.`);
  }

  const apiKey = decodeURIComponent(account.username);
  const apiSecret = decodeURIComponent(account.password);
  const files = Object.entries({ ...media.files, ...media.screenshots })
    .filter(([asset]) => !Object.hasOwn(media.deliveryPaths, asset))
    .map(([, file]) => file);
  for (const file of files) {
    try {
      await access(new URL('../public/' + file, import.meta.url));
    } catch {
      throw new Error(`Missing source file: frontend/public/${file}`);
    }
  }

  const failed = [];
  for (const file of files) {
    try {
      const extension = extname(file);
      const video = extension === '.mp4';
      const resourceType = video ? 'video' : 'image';
      const contentType = video ? 'video/mp4' : extension === '.png' ? 'image/png' : 'image/jpeg';
      const stem = file.slice(0, -extension.length).replace(/\.web$/, '');
      const params = {
        asset_folder: media.folder,
        overwrite: 'false',
        public_id: media.folder + '/' + stem,
        timestamp: String(Math.floor(Date.now() / 1000)),
      };
      const signedParams = Object.entries(params).map(([key, value]) => `${key}=${value}`).join('&');
      const signature = createHash('sha256').update(signedParams + apiSecret).digest('hex');

      const body = new FormData();
      for (const [key, value] of Object.entries(params)) body.set(key, value);
      body.set('signature', signature);
      body.set('api_key', apiKey);
      body.set('file', await openAsBlob(new URL('../public/' + file, import.meta.url), {
        type: contentType,
      }), basename(file));

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${media.cloudName}/${resourceType}/upload`,
        { method: 'POST', body, signal: AbortSignal.timeout(120_000) },
      );
      if (response.status === 401 || response.status === 403) {
        throw new Error(`Cloudinary denied access (HTTP ${response.status}). Check CLOUDINARY_URL and account permissions.`);
      }
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        const detail = result?.error?.message?.replaceAll(apiKey, '[redacted]').replaceAll(apiSecret, '[redacted]');
        failed.push(file);
        console.error(`${file}: HTTP ${response.status}${detail ? ' — ' + detail : ''}`);
        continue;
      }
      const result = await response.json();
      if (result.public_id !== params.public_id || result.format !== extension.slice(1)) {
        failed.push(file);
        console.error(`${file}: Cloudinary returned a different public ID or format.`);
        continue;
      }
      console.log(`${result.existing ? 'Already uploaded' : 'Uploaded'}: ${params.public_id}`);
    } catch (error) {
      if (error.message.startsWith('Cloudinary denied access')) throw error;
      failed.push(file);
      console.error(`${file}: upload failed (${error.name}).`);
    }
  }

  if (failed.length) throw new Error(`${failed.length} of ${files.length} media files failed. Re-run to retry.`);
  console.log(`${files.length} media files are available in Cloudinary folder ${media.folder}.`);
}

uploadMedia().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
