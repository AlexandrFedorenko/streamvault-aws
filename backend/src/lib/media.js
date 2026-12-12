// S3 key layout + presigned URLs.
//   videos/<id>/source     original upload (triggers the pipeline)
//   posters/<id>.jpg       cover art (card) — designed cover or a frame captured in the browser
//   backdrops/<id>.jpg     optional clean frame without text (hero banner, AI vision)
import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3Public, BUCKET } from './aws.js';

export const videoKey = (id) => `videos/${id}/source`;
export const posterKey = (id) => `posters/${id}.jpg`;
export const backdropKey = (id) => `backdrops/${id}.jpg`;

export const presignPut = (Key, ContentType, expiresIn = 3600) =>
  getSignedUrl(s3Public, new PutObjectCommand({ Bucket: BUCKET, Key, ContentType }), { expiresIn });

export const presignGet = (Key, expiresIn = 6 * 3600) =>
  getSignedUrl(s3Public, new GetObjectCommand({ Bucket: BUCKET, Key }), { expiresIn });

/** Public view of a video item for the frontend. */
export async function toCard(video) {
  return {
    id: video.id,
    title: video.title,
    description: video.description,
    tagline: video.tagline,
    genre: video.genre,
    tags: video.tags || [],
    mood: video.mood,
    maturity: video.maturity,
    durationSec: video.durationSec,
    views: video.views || 0,
    status: video.status,
    aiGenerated: Boolean(video.aiGenerated),
    aiModel: video.aiModel,
    publishedAt: video.publishedAt,
    posterUrl: video.hasPoster ? await presignGet(posterKey(video.id)) : null,
    backdropUrl: video.hasBackdrop ? await presignGet(backdropKey(video.id)) : null,
  };
}
