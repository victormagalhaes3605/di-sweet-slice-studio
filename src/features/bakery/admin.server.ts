import { setResponseHeader, useSession } from '@tanstack/react-start/server';
import { createHash, timingSafeEqual } from 'node:crypto';

const isDevelopment = import.meta.env.DEV || process.env['NODE_ENV'] === 'development';
const DEV_SESSION_SECRET = 'di-admin-development-session-secret-not-for-production';

function resolveSessionSecret(): string {
  const configured = process.env['SESSION_SECRET'];
  if (configured) return configured;
  if (isDevelopment) return DEV_SESSION_SECRET;
  throw new Error('Proteção do painel indisponível.');
}

export async function getAdminSession() {
  const password = resolveSessionSecret();
  setResponseHeader('Cache-Control', 'no-store');
  return useSession<{ unlocked?: boolean }>({
    password,
    name: 'di-admin',
    maxAge: 86400,
    cookie: { httpOnly: true, secure: !isDevelopment, sameSite: 'lax', path: '/' },
  });
}

export async function requireAdmin() {
  const session = await getAdminSession();
  if (!session.data.unlocked) throw new Error('Acesso não autorizado.');
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const expected = process.env['SITE_PASSWORD'];
  if (!expected) return false;
  const provided = createHash('sha256').update(password).digest();
  const stored = createHash('sha256').update(expected).digest();
  return timingSafeEqual(provided, stored);
}
