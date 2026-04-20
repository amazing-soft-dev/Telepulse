export async function fetchJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data && typeof data === 'object'
      ? ('detail' in data && typeof data.detail === 'string' ? data.detail : 'error' in data && typeof data.error === 'string' ? data.error : null)
      : null;
    throw new Error(message || `Request failed with status ${response.status}`);
  }

  return data as T;
}
