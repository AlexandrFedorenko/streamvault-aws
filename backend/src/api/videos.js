// GET /catalog       → home page rows
// GET /videos/{id}   → details + presigned stream URL
import { api, ok, HttpError, profileId } from '../lib/http.js';
import { listPublished, getVideo, getStats, profileItems } from '../lib/repo.js';
import { toCard, presignGet, videoKey } from '../lib/media.js';

export const handler = api(async (event) => {
  if (event.resource === '/videos/{id}') return videoDetails(event);
  return catalog(event);
});

async function catalog(event) {
  const pid = profileId(event);
  const [videos, trending, progress, list] = await Promise.all([
    listPublished(),
    getStats('TRENDING'),
    pid ? profileItems(pid, 'PROGRESS#') : [],
    pid ? profileItems(pid, 'LIST#') : [],
  ]);

  const cards = await Promise.all(videos.map(toCard));
  const byId = new Map(cards.map((c) => [c.id, c]));
  const pick = (ids) => ids.map((id) => byId.get(id)).filter(Boolean);

  const rows = [];
  const continueWatching = progress
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((p) => byId.get(p.videoId) && { ...byId.get(p.videoId), progress: p.duration ? p.position / p.duration : 0 })
    .filter(Boolean);
  if (continueWatching.length) rows.push({ id: 'continue', title: 'Continue watching', items: continueWatching });

  const trendingIds = trending?.videoIds?.length
    ? trending.videoIds
    : [...cards].sort((a, b) => b.views - a.views).map((c) => c.id);
  if (cards.length) rows.push({ id: 'trending', title: 'Trending now', ranked: true, items: pick(trendingIds).slice(0, 10) });

  if (list.length) rows.push({ id: 'my-list', title: 'My List', items: pick(list.map((l) => l.videoId)) });

  rows.push({ id: 'new', title: 'New on StreamVault', items: cards.slice(0, 20) });

  const byGenre = Object.groupBy ? Object.groupBy(cards, (c) => c.genre || 'Other') : groupBy(cards);
  for (const [genre, items] of Object.entries(byGenre).sort((a, b) => b[1].length - a[1].length)) {
    rows.push({ id: `genre-${genre}`, title: genre, items });
  }

  // Hero: the top trending title with a poster (AI-described titles first).
  const ranked = pick(trendingIds);
  const featured = ranked.find((c) => c.aiGenerated && c.posterUrl) || ranked.find((c) => c.posterUrl) || cards[0] || null;
  return ok({
    featured,
    rows: rows.filter((r) => r.items.length),
    myList: list.map((l) => l.videoId),
    total: cards.length,
  });
}

async function videoDetails(event) {
  const id = event.pathParameters?.id;
  if (!id || !/^[a-z0-9]{6,32}$/.test(id)) throw new HttpError(400, 'Invalid id');
  const video = await getVideo(id);
  if (!video) throw new HttpError(404, 'Video not found');

  const pid = profileId(event);
  const progress = pid ? (await profileItems(pid, `PROGRESS#${id}`))[0] : null;
  const card = await toCard(video);
  return ok({
    ...card,
    streamUrl: video.status === 'READY' ? await presignGet(videoKey(id)) : null,
    contentType: video.contentType,
    resumeAt: progress?.position || 0,
    failureReason: video.failureReason,
  });
}

function groupBy(items) {
  return items.reduce((acc, c) => ((acc[c.genre || 'Other'] ||= []).push(c), acc), {});
}
