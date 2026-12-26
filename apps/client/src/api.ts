const baseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

let accessToken: string | null = null;
export function setAccessToken(token: string | null) { accessToken = token; }

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers ?? {})
    }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(`${response.status}: ${body.error?.message ?? 'API request failed'}`);
  }
  return response.json();
}
