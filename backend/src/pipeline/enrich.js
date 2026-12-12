// Step Functions task: a vision model looks at a frame of the film and writes catalog metadata.
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { s3, BUCKET } from '../lib/aws.js';
import { getVideo, updateVideo } from '../lib/repo.js';
import { posterKey, backdropKey } from '../lib/media.js';
import { enrichVideo } from '../lib/ai.js';

export async function handler({ videoId, media }) {
  const video = await getVideo(videoId);
  let posterJpeg = null;
  // Prefer the clean backdrop: a designed cover has title text the model would just read back.
  const imageKey = media?.hasBackdrop ? backdropKey(videoId) : media?.hasPoster ? posterKey(videoId) : null;
  if (imageKey) {
    const obj = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: imageKey }));
    posterJpeg = Buffer.from(await obj.Body.transformToByteArray());
  }

  const { data, source, model } = await enrichVideo({
    title: video.title, notes: video.notes, genreHint: video.genreHint, posterJpeg,
  });

  await updateVideo(videoId, {
    ...data,
    hasPoster: Boolean(media?.hasPoster),
    hasBackdrop: Boolean(media?.hasBackdrop),
    sizeBytes: media?.sizeBytes ?? video.sizeBytes,
    aiGenerated: source === 'ai',
    aiModel: model,
  });
  console.log(JSON.stringify({ msg: 'enriched', videoId, source, genre: data.genre }));
  return { source, genre: data.genre };
}
