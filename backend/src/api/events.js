// POST /events { events: [{ type, videoId, position, duration }] } → Kinesis
import { KinesisClient, PutRecordsCommand } from '@aws-sdk/client-kinesis';
import { api, json, parseBody, profileId, HttpError } from '../lib/http.js';

const kinesis = new KinesisClient({});
const TYPES = new Set(['play', 'progress', 'complete']);

export const handler = api(async (event) => {
  const pid = profileId(event) || 'anonymous';
  const events = (parseBody(event).events || [])
    .filter((e) => TYPES.has(e.type) && /^[a-z0-9]{6,32}$/.test(e.videoId))
    .slice(0, 50);
  if (!events.length) throw new HttpError(400, 'No valid events');

  const ts = new Date().toISOString();
  const res = await kinesis.send(new PutRecordsCommand({
    StreamName: process.env.PLAYBACK_STREAM,
    Records: events.map((e) => ({
      PartitionKey: e.videoId,
      Data: Buffer.from(JSON.stringify({
        type: e.type, videoId: e.videoId, profileId: pid,
        position: Number(e.position) || 0, duration: Number(e.duration) || 0, ts,
      }) + '\n'),
    })),
  }));
  return json(202, { accepted: events.length - (res.FailedRecordCount || 0) });
});
