'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, putToS3, formatDuration, modelLabel } from '../../lib/api';

const GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Documentary', 'Drama', 'Horror', 'Music', 'Nature', 'Sci-Fi', 'Sports', 'Tech', 'Travel'];
const TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

const STEPS = [
  { key: 'register', title: 'Register upload', aws: 'API Gateway → Lambda → DynamoDB', detail: 'Creates the catalog item and presigned S3 URLs' },
  { key: 's3', title: 'Upload to S3', aws: 'Amazon S3 (presigned PUT)', detail: 'The browser sends the file straight to the bucket' },
  { key: 'queue', title: 'Queued for processing', aws: 'S3 event → SQS → Lambda', detail: 'Starts a Step Functions execution per video' },
  { key: 'pipeline', title: 'Validate & enrich', aws: 'Step Functions → Lambda → OpenRouter', detail: 'A vision model looks at a frame and writes the description' },
  { key: 'published', title: 'Published', aws: 'DynamoDB GSI → EventBridge → SNS → SES', detail: 'Goes live in the catalog and triggers a "new release" email' },
];

/** Grabs duration, resolution and a JPEG frame (at 1/3 of the video) right in the browser. */
function inspectVideo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.src = url;
    v.onerror = () => reject(new Error('This browser cannot read the file'));
    v.onloadedmetadata = () => { v.currentTime = Math.min(v.duration / 3, 30); };
    v.onseeked = () => {
      const w = Math.min(1280, v.videoWidth);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = Math.round((v.videoHeight / v.videoWidth) * w);
      canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((poster) => {
        resolve({ durationSec: Math.round(v.duration), width: v.videoWidth, height: v.videoHeight, poster, posterPreview: canvas.toDataURL('image/jpeg', 0.7) });
        URL.revokeObjectURL(url);
      }, 'image/jpeg', 0.85);
    };
  });
}

export default function UploadPage() {
  const [file, setFile] = useState(null);
  const [meta, setMeta] = useState(null);
  const [form, setForm] = useState({ title: '', genre: '', notes: '' });
  const [drag, setDrag] = useState(false);
  const [phase, setPhase] = useState(null);     // index into STEPS while running
  const [progress, setProgress] = useState(0);
  const [video, setVideo] = useState(null);
  const [error, setError] = useState(null);
  const input = useRef(null);

  const pick = async (f) => {
    if (!f) return;
    if (!TYPES.includes(f.type)) return setError('Please choose an MP4, WebM or MOV file');
    setError(null);
    setFile(f);
    setForm((s) => ({ ...s, title: s.title || f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') }));
    try { setMeta(await inspectVideo(f)); } catch { setMeta({}); }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      setPhase(0);
      const created = await api.createUpload({
        title: form.title, genre: form.genre || undefined, notes: form.notes,
        contentType: file.type, sizeBytes: file.size,
        durationSec: meta?.durationSec, width: meta?.width, height: meta?.height,
        withPoster: Boolean(meta?.poster),
      });
      setVideo({ id: created.id });
      setPhase(1);
      if (created.posterUploadUrl) await putToS3(created.posterUploadUrl, meta.poster, 'image/jpeg');
      await putToS3(created.videoUploadUrl, file, file.type, setProgress);
      setPhase(2);
    } catch (err) {
      setError(err.message);
      setPhase(null);
    }
  };

  // Poll the pipeline status once the bytes are in S3.
  useEffect(() => {
    if (phase === null || phase < 2 || phase >= 4 || !video?.id) return;
    const t = setInterval(async () => {
      const v = await api.video(video.id).catch(() => null);
      if (!v) return;
      setVideo(v);
      if (v.status === 'PROCESSING') setPhase(3);
      if (v.status === 'READY') setPhase(4);
      if (['FAILED', 'REJECTED'].includes(v.status)) { setError(`Pipeline ${v.status.toLowerCase()}${v.failureReason ? `: ${v.failureReason}` : ''}`); clearInterval(t); }
    }, 1500);
    return () => clearInterval(t);
  }, [phase, video?.id]);

  const running = phase !== null;
  const done = phase === 4;

  return (
    <div className="page upload">
      <div>
        <p className="eyebrow">Upload</p>
        <h1 className="page__title">Add to the vault</h1>

        {!running ? (
          <form onSubmit={submit} className="upload__form">
            <div
              className={`drop ${drag ? 'drop--active' : ''} ${file ? 'drop--filled' : ''}`}
              onClick={() => input.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
            >
              <input ref={input} type="file" accept={TYPES.join(',')} hidden onChange={(e) => pick(e.target.files?.[0])} />
              {meta?.posterPreview ? (
                <>
                  <img src={meta.posterPreview} alt="Captured frame" />
                  <span className="drop__caption">{file.name} · {(file.size / 1048576).toFixed(1)} MB · {formatDuration(meta.durationSec)} · {meta.width}×{meta.height}</span>
                </>
              ) : (
                <div className="drop__empty">
                  <span className="drop__icon">⬆</span>
                  <b>Drop a video here</b>
                  <span>MP4, WebM or MOV. A poster frame is captured in your browser.</span>
                </div>
              )}
            </div>

            <label>Title
              <input required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Give it a name" />
            </label>
            <div className="form__row">
              <label>Genre hint <span className="muted">(optional)</span>
                <select value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })}>
                  <option value="">Let the AI decide</option>
                  {GENRES.map((g) => <option key={g}>{g}</option>)}
                </select>
              </label>
            </div>
            <label>Notes for the AI <span className="muted">(optional)</span>
              <textarea rows={3} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="What is it about? The model reads this together with the frame." />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="btn btn--primary btn--lg" disabled={!file || !form.title}>Upload to S3</button>
          </form>
        ) : (
          <div className="upload__live">
            {meta?.posterPreview && <img src={meta.posterPreview} alt="" />}
            <h2>{form.title}</h2>
            {error && <p className="error">{error}</p>}
            {done && (
              <div className="upload__done">
                <p>{video.aiGenerated ? `✦ ${modelLabel(video.aiModel)} described it as:` : 'Published:'} <i>{video.tagline}</i></p>
                <div className="hero__actions">
                  <Link href={`/watch/?id=${video.id}`} className="btn btn--primary">▶ Watch now</Link>
                  <button className="btn btn--ghost" onClick={() => { setFile(null); setMeta(null); setPhase(null); setVideo(null); setProgress(0); setForm({ title: '', genre: '', notes: '' }); }}>Upload another</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <ol className="steps" aria-label="Processing pipeline">
        {STEPS.map((s, i) => {
          const state = !running ? 'idle' : i < phase || done ? 'done' : i === phase ? (error ? 'error' : 'active') : 'idle';
          return (
            <li key={s.key} className={`step step--${state}`}>
              <span className="step__dot">{state === 'done' ? '✓' : i + 1}</span>
              <div>
                <b>{s.title}</b>
                <code>{s.aws}</code>
                <span className="muted">{s.detail}</span>
                {s.key === 's3' && state === 'active' && (
                  <span className="bar"><span style={{ width: `${Math.round(progress * 100)}%` }} /></span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
