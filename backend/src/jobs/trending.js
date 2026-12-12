// EventBridge schedule: recomputes the Trending row.
// Score = views, decayed by age (newer videos get a boost).
import { listPublished, putStats } from '../lib/repo.js';

export async function handler() {
  const videos = await listPublished(1000);
  const now = Date.now();
  const scored = videos.map((v) => {
    const ageHours = (now - Date.parse(v.publishedAt || v.createdAt)) / 3.6e6;
    return { id: v.id, score: ((v.views || 0) + 1) / Math.pow(ageHours + 2, 0.8) };
  });
  scored.sort((a, b) => b.score - a.score);
  await putStats('TRENDING', { videoIds: scored.slice(0, 10).map((s) => s.id) });
  return { ranked: scored.length };
}
