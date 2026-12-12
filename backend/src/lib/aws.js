// Shared AWS SDK v3 clients (created once per Lambda container).
// Inside LocalStack, AWS_ENDPOINT_URL is injected, so the same code runs locally and on AWS.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { S3Client } from '@aws-sdk/client-s3';

export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const usesCustomEndpoint = Boolean(process.env.AWS_ENDPOINT_URL);
// SDK ≥3.729 adds CRC32 checksums by default; a presigned URL would then demand a checksum
// the browser cannot know in advance → compute them only when an operation requires it.
const checksums = { requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' };
export const s3 = new S3Client({ forcePathStyle: usesCustomEndpoint, ...checksums });

// Presigned URLs are opened by the *browser*, so they must point at a host the browser can reach.
const publicEndpoint = process.env.PUBLIC_S3_ENDPOINT;
export const s3Public = publicEndpoint
  ? new S3Client({ endpoint: publicEndpoint, forcePathStyle: true, ...checksums })
  : s3;

export const TABLE = process.env.TABLE_NAME;
export const BUCKET = process.env.MEDIA_BUCKET;
