// Step Functions task: checks the uploaded object really is what the client promised.
import { HeadObjectCommand } from '@aws-sdk/client-s3';
import { s3, BUCKET } from '../lib/aws.js';
import { getVideo } from '../lib/repo.js';
import { videoKey, posterKey, backdropKey } from '../lib/media.js';
import { param } from '../lib/config.js';

export async function handler({ videoId }) {
  const video = await getVideo(videoId);
  if (!video) return { valid: false, reason: 'Unknown video id' };

  const head = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: videoKey(videoId) }));
  const maxBytes = Number(await param('max-upload-mb', '1024')) * 1024 * 1024;
  const exists = (Key) => s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key })).then(() => true, () => false);
  const [hasPoster, hasBackdrop] = await Promise.all([exists(posterKey(videoId)), exists(backdropKey(videoId))]);

  if (!head.ContentType?.startsWith('video/')) return { valid: false, reason: `Not a video (${head.ContentType})` };
  if (head.ContentLength > maxBytes) return { valid: false, reason: 'File too large' };

  return { valid: true, sizeBytes: head.ContentLength, contentType: head.ContentType, hasPoster, hasBackdrop };
}
