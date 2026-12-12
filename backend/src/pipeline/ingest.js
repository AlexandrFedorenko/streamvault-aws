// SQS (S3 ObjectCreated notifications) → one Step Functions execution per uploaded video.
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';

const sfn = new SFNClient({});

export async function handler(event) {
  const batchItemFailures = [];

  for (const message of event.Records) {
    try {
      const body = JSON.parse(message.body);
      for (const record of body.Records || []) {          // ignores s3:TestEvent
        const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, ' '));
        const match = key.match(/^videos\/([a-z0-9]+)\/source$/);
        if (!match) continue;
        const videoId = match[1];
        try {
          await sfn.send(new StartExecutionCommand({
            stateMachineArn: process.env.STATE_MACHINE_ARN,
            name: `video-${videoId}`,                       // execution name = idempotency key
            input: JSON.stringify({ videoId, key, bucket: record.s3.bucket.name }),
          }));
          console.log(JSON.stringify({ msg: 'pipeline started', videoId }));
        } catch (err) {
          if (err.name !== 'ExecutionAlreadyExists') throw err;
        }
      }
    } catch (err) {
      console.error(JSON.stringify({ msg: 'ingest failed', messageId: message.messageId, error: err.message }));
      batchItemFailures.push({ itemIdentifier: message.messageId });  // partial batch response → retried, then DLQ
    }
  }
  return { batchItemFailures };
}
