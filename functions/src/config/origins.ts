const ALLOWED_ORIGINS = [
  'https://riverchat.app',
  'http://localhost:5173',
  'http://localhost:5199',
];

const DEFAULT_ORIGIN = 'https://riverchat.app';

export function isAllowedOrigin(origin: string | undefined): origin is string {
  return !!origin && ALLOWED_ORIGINS.includes(origin);
}

export function redirectOrigin(origin: string | undefined): string {
  return isAllowedOrigin(origin) ? origin : DEFAULT_ORIGIN;
}
