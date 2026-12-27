import type { Request } from 'express';

export function getCookie(request: Request, name: string): string | undefined {
  const prefix = `${name}=`;
  const cookie = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return cookie?.slice(prefix.length);
}
