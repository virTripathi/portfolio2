import type { ContactPayload, ContactResponse, GithubStats } from '@portfolio/types';

/**
 * Base URL of the NestJS API. Configured via NEXT_PUBLIC_API_URL so the same
 * build can point at localhost in dev and a deployed API in production.
 */
export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(
  /\/$/,
  '',
);

export async function sendContactMessage(payload: ContactPayload): Promise<ContactResponse> {
  const uncertain =
    'Delivery could not be confirmed. Your message is still in the form. You can also email me directly.';
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
      redirect: 'error',
    });
  } catch {
    throw new Error(uncertain);
  }

  if (res.status === 429) {
    const seconds = Number(res.headers.get('Retry-After'));
    const wait = seconds > 0 ? `in ${Math.ceil(seconds)} seconds` : 'in a minute';
    throw new Error(`Too many attempts. Try again ${wait} or email me directly.`);
  }
  if (res.status === 400) throw new Error('Check your name, email address and message.');
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.ok !== true || typeof data.message !== 'string' || !data.message.trim()) {
    throw new Error(uncertain);
  }
  return data;
}

export async function fetchGithubStats(
  username: string,
  signal?: AbortSignal,
): Promise<GithubStats> {
  const res = await fetch(`${API_BASE_URL}/github-stats?username=${encodeURIComponent(username)}`, {
    // Stats are cached on the server; allow the browser to revalidate.
    cache: 'no-store',
    signal,
  });
  if (!res.ok) {
    throw new Error('Failed to load GitHub stats');
  }
  return res.json();
}
