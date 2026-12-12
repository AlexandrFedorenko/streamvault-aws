// SNS (new release topic, fed by EventBridge) → HTML email via SES.
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { getVideo } from '../lib/repo.js';

const ses = new SESClient({});

export async function handler(event) {
  for (const record of event.Records) {
    const envelope = JSON.parse(record.Sns.Message);      // EventBridge event
    const video = await getVideo(envelope.detail.videoId);
    if (!video) continue;

    await ses.send(new SendEmailCommand({
      Source: process.env.SENDER_EMAIL,
      Destination: { ToAddresses: [process.env.NOTIFY_EMAIL] },
      Message: {
        Subject: { Data: `New on StreamVault: ${video.title}` },
        Body: {
          Text: { Data: `${video.title}\n\n${video.description || ''}` },
          Html: {
            Data: `<div style="font-family:sans-serif;background:#0b0b10;color:#eee;padding:24px">
              <p style="color:#ffb347;letter-spacing:2px;font-size:12px">NEW RELEASE · ${escape(video.genre || '')}</p>
              <h1 style="margin:0 0 8px">${escape(video.title)}</h1>
              <p style="color:#aaa">${escape(video.tagline || '')}</p>
              <p>${escape(video.description || '')}</p></div>`,
          },
        },
      },
    }));
    console.log(JSON.stringify({ msg: 'release email sent', videoId: video.id }));
  }
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
