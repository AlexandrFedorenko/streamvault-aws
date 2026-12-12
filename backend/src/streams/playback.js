// Kinesis consumer: aggregates player telemetry.
//   play     → views counter (+ CloudWatch custom metric via Embedded Metric Format)
//   progress → "continue watching" position
//   complete → clears progress
import { incrementViews, saveProgress, clearProgress } from '../lib/repo.js';

export async function handler(event) {
  const plays = new Map();
  const latest = new Map();   // last progress per profile+video in this batch

  for (const record of event.Records) {
    const e = JSON.parse(Buffer.from(record.kinesis.data, 'base64').toString());
    if (e.type === 'play') plays.set(e.videoId, (plays.get(e.videoId) || 0) + 1);
    if (e.profileId === 'anonymous') continue;
    latest.set(`${e.profileId}|${e.videoId}`, e);
  }

  await Promise.all([...plays].map(([id, n]) => incrementViews(id, n)));
  await Promise.all([...latest.values()].map((e) =>
    e.type === 'complete' || (e.duration && e.position / e.duration > 0.95)
      ? clearProgress(e.profileId, e.videoId)
      : e.position > 5 ? saveProgress(e.profileId, e.videoId, e.position, e.duration) : null));

  const totalPlays = [...plays.values()].reduce((a, b) => a + b, 0);
  if (totalPlays) {
    console.log(JSON.stringify({
      _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{ Namespace: 'StreamVault', Dimensions: [['Stage']], Metrics: [{ Name: 'Plays', Unit: 'Count' }] }] },
      Stage: process.env.STAGE,
      Plays: totalPlays,
    }));
  }
}
