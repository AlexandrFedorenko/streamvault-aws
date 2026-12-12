// POST /uploads → registers a video and returns presigned PUT URLs.
// The browser uploads straight to S3 (no file bytes pass through Lambda / API Gateway).
import { randomBytes } from 'node:crypto';
import { api, json, parseBody, HttpError } from '../lib/http.js';
import { createVideo } from '../lib/repo.js';
import { presignPut, videoKey, posterKey, backdropKey } from '../lib/media.js';
import { param } from '../lib/config.js';
import { GENRES } from '../lib/genres.js';

const ALLOWED_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

export const handler = api(async (event) => {
  const body = parseBody(event);
  const title = String(body.title || '').trim().slice(0, 120);
  const notes = String(body.notes || '').trim().slice(0, 1000);
  const contentType = String(body.contentType || '');
  const sizeBytes = Number(body.sizeBytes);
  const maxMb = Number(await param('max-upload-mb', '1024'));

  if (!title) throw new HttpError(400, 'Title is required');
  if (!ALLOWED_TYPES.includes(contentType)) throw new HttpError(400, `Unsupported type. Use: ${ALLOWED_TYPES.join(', ')}`);
  if (!(sizeBytes > 0) || sizeBytes > maxMb * 1024 * 1024) throw new HttpError(400, `File must be under ${maxMb} MB`);

  const id = randomBytes(6).toString('hex');
  const now = new Date().toISOString();
  await createVideo({
    id,
    title,
    notes,
    genreHint: GENRES.includes(body.genre) ? body.genre : undefined,
    contentType,
    sizeBytes,
    durationSec: Number(body.durationSec) || undefined,
    width: Number(body.width) || undefined,
    height: Number(body.height) || undefined,
    hasPoster: Boolean(body.withPoster),
    hasBackdrop: Boolean(body.withBackdrop),
    status: 'UPLOADING',
    views: 0,
    createdAt: now,
    updatedAt: now,
  });

  const [videoUploadUrl, posterUploadUrl, backdropUploadUrl] = await Promise.all([
    presignPut(videoKey(id), contentType),
    body.withPoster ? presignPut(posterKey(id), 'image/jpeg') : null,
    body.withBackdrop ? presignPut(backdropKey(id), 'image/jpeg') : null,
  ]);

  return json(201, { id, videoUploadUrl, posterUploadUrl, backdropUploadUrl });
});
