const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');

// Initialize S3 client
const s3Client = new S3Client({
  region: process.env.AWS_REGION || 'eu-west-1',
});

const BUCKET_NAME = process.env.BUCKET_NAME;

/**
 * Lambda handler - handles HTTP requests.
 * Accepts a base64 file payload and saves it to S3.
 */
exports.lambdaHandler = async (event) => {
  console.log('Received event:', JSON.stringify(event, null, 2));

  try {
    // Handle CORS preflight requests
    const method = event.httpMethod || (event.requestContext && event.requestContext.http && event.requestContext.http.method);
    if (method === 'OPTIONS') {
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        },
        body: JSON.stringify({ ok: true }),
      };
    }

    // Parse body (may be a JSON string or already-parsed object)
    let body;
    if (typeof event.body === 'string') {
      body = JSON.parse(event.body);
    } else {
      body = event.body;
    }

    const { source, timestamp, data, filename } = body;

    // Validation
    if (!data) {
      return sendError(400, 'Missing "data" field');
    }
    if (!BUCKET_NAME) {
      return sendError(500, 'BUCKET_NAME environment variable not set');
    }

    // Generate unique file key
    const uniqueKey = `${filename || 'upload'}_${Date.now()}`;
    const s3Key = `uploads/${uniqueKey}`;

    console.log(`Uploading to S3: ${BUCKET_NAME}/${s3Key}`);

    // Decode base64 and upload to S3
    const buffer = Buffer.from(data, 'base64');

    const putCommand = new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: s3Key,
      Body: buffer,
      ContentType: 'application/octet-stream',
      Metadata: {
        source: source || 'unknown',
        uploadedAt: timestamp || new Date().toISOString(),
      },
    });

    await s3Client.send(putCommand);

    console.log('File uploaded successfully');

    // Construct S3 URL
    const s3Url = `https://${BUCKET_NAME}.s3.${process.env.AWS_REGION || 'eu-west-1'}.amazonaws.com/${s3Key}`;

    // Successful response
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
      body: JSON.stringify({
        ok: true,
        bucket: BUCKET_NAME,
        key: s3Key,
        url: s3Url,
        timestamp: new Date().toISOString(),
      }),
    };
  } catch (error) {
    console.error('❌ Error:', error);
    return sendError(500, `Server error: ${error.message}`);
  }
};

/** Helper to build error responses */
function sendError(statusCode, message) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify({
      ok: false,
      error: message,
    }),
  };
}
