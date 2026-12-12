// DynamoDB Streams consumer: maintains catalog stats when a video is published or removed.
import { listPublished, putStats } from '../lib/repo.js';

export async function handler(event) {
  const statusChanged = event.Records.some((r) =>
    r.dynamodb?.NewImage?.status?.S !== r.dynamodb?.OldImage?.status?.S);
  if (!statusChanged) return;

  const videos = await listPublished(1000);
  const genres = {};
  for (const v of videos) genres[v.genre || 'Other'] = (genres[v.genre || 'Other'] || 0) + 1;
  await putStats('CATALOG', {
    totalVideos: videos.length,
    totalMinutes: Math.round(videos.reduce((s, v) => s + (v.durationSec || 0), 0) / 60),
    genres,
  });
}
