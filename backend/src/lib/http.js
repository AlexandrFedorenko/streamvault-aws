// HTTP helpers for API Gateway (REST, proxy integration).
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Profile-Id',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
};

export const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', ...CORS },
  body: JSON.stringify(body),
});

export const ok = (body) => json(200, body);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parseBody(event) {
  if (!event.body) return {};
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body;
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Body must be valid JSON');
  }
}

/** Anonymous viewer profile — the browser keeps a random id in localStorage. */
export function profileId(event) {
  const h = event.headers || {};
  const id = h['x-profile-id'] || h['X-Profile-Id'] || '';
  return /^[a-zA-Z0-9-]{8,64}$/.test(id) ? id : null;
}

/** Wraps a handler: CORS preflight, error mapping, structured logs. */
export const api = (fn) => async (event, context) => {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  try {
    return await fn(event, context);
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { error: err.message });
    console.error(JSON.stringify({ level: 'error', msg: err.message, stack: err.stack, requestId: context?.awsRequestId }));
    return json(500, { error: 'Internal error' });
  }
};
