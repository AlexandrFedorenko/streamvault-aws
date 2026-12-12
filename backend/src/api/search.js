// POST /search { query } → AI-ranked results
import { api, ok, parseBody, HttpError } from '../lib/http.js';
import { listPublished } from '../lib/repo.js';
import { searchCatalog } from '../lib/ai.js';
import { toCard } from '../lib/media.js';

export const handler = api(async (event) => {
  const query = String(parseBody(event).query || '').trim().slice(0, 300);
  if (!query) throw new HttpError(400, 'Query is required');

  const videos = await listPublished();
  const { results, source, model } = await searchCatalog(query, videos);
  const byId = new Map(videos.map((v) => [v.id, v]));
  const items = await Promise.all(results.map(async (r) => ({ ...(await toCard(byId.get(r.id))), reason: r.reason })));
  return ok({ query, source, model, items });
});
