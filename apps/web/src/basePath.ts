export const APP_BASE_PATH: string =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/username' ||
    window.location.pathname.startsWith('/username/'))
    ? '/username'
    : '';

export function withBase(path: string): string {
  if (!path) return APP_BASE_PATH || '/';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (APP_BASE_PATH && normalized.startsWith(`${APP_BASE_PATH}/`)) {
    return normalized;
  }
  return `${APP_BASE_PATH}${normalized}`;
}
