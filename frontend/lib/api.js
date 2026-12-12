// Thin client for the StreamVault REST API (API Gateway → Lambda).
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');

export function profileId() {
  if (typeof window === 'undefined') return '';
  let id = localStorage.getItem('sv-profile');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('sv-profile', id);
  }
  return id;
}

async function request(path, { method = 'GET', body } = {}) {
  if (!API_URL) throw new Error('NEXT_PUBLIC_API_URL is not set — run `make deploy` first');
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Profile-Id': profileId() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  catalog: () => request('/catalog'),
  video: (id) => request(`/videos/${id}`),
  search: (query) => request('/search', { method: 'POST', body: { query } }),
  createUpload: (meta) => request('/uploads', { method: 'POST', body: meta }),
  setListed: (id, listed) => request(`/me/list/${id}`, { method: listed ? 'PUT' : 'DELETE' }),
  track: (events) => request('/events', { method: 'POST', body: { events } }).catch(() => {}),
};

/** PUT a blob to a presigned S3 URL with progress (fetch has no upload progress). */
export function putToS3(url, blob, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`S3 upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Network error while uploading to S3'));
    xhr.send(blob);
  });
}

/** "anthropic/claude-opus-5.5" → "claude-opus-5.5" */
export const modelLabel = (id) => (id ? id.split('/').pop() : 'AI');

export const formatDuration = (sec) => {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : m ? `${m}m ${s ? `${s}s` : ''}`.trim() : `${s}s`;
};
