export async function api(method, path, body) {
  try {
    const res = await fetch('/api/v1' + path, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });

    const rawText = await res.text();
    let data = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = rawText;
      }
    }

    return { ok: res.ok, status: res.status, data };
  } catch {
    return {
      ok: false,
      status: 0,
      data: { detail: 'Cannot reach the fixedit server. Check that FastAPI is running.' },
    };
  }
}

export function errMsg(data) {
  if (!data) return 'Request failed.';
  if (typeof data === 'string') return data;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail
      .map(item => `${(item.loc || []).slice(1).join('.')}: ${item.msg}`)
      .join(' | ');
  }
  return JSON.stringify(data);
}
