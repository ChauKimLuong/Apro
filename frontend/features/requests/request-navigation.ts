export type RequestSource = 'requests' | 'inbox';

export function requestListHref(source: RequestSource, returnTo?: string | null) {
  const list = `/${source}`;
  return returnTo?.startsWith(list + '?') ? returnTo : list;
}

export function requestHref(
  id: string,
  source: RequestSource = 'requests',
  { returnTo, print = false }: { returnTo?: string | null; print?: boolean } = {},
) {
  const path = `/${source}/${encodeURIComponent(id)}${print ? '/print' : ''}`;
  const list = requestListHref(source, returnTo);
  return list === `/${source}` ? path : path + '?' + new URLSearchParams({ returnTo: list });
}
