export const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function resolveRequestInput(input: RequestInfo | URL): RequestInfo | URL {
  if (!apiBaseUrl) return input;
  if (typeof input === 'string' && input.startsWith('/')) return `${apiBaseUrl}${input}`;
  if (input instanceof URL && input.pathname.startsWith('/')) return new URL(`${apiBaseUrl}${input.pathname}${input.search}`);
  return input;
}

export async function fetchJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(resolveRequestInput(input), init);
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data && typeof data === 'object'
      ? ('detail' in data && typeof data.detail === 'string' ? data.detail : 'error' in data && typeof data.error === 'string' ? data.error : null)
      : null;
    throw new Error(message || `Request failed with status ${response.status}`);
  }

  return data as T;
}
