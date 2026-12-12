'use client';

import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, formatDuration, modelLabel } from '../../lib/api';

export default function WatchPage() {
  return <Suspense><Watch /></Suspense>;
}

function Watch() {
  const id = useSearchParams().get('id');
  const [video, setVideo] = useState(null);
  const [error, setError] = useState(null);
  const player = useRef(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!id) return;
    let timer;
    const load = () => api.video(id).then((v) => {
      setVideo(v);
      if (!v.streamUrl && ['UPLOADING', 'PROCESSING'].includes(v.status)) timer = setTimeout(load, 2500);
    }).catch((e) => setError(e.message));
    load();
    return () => clearTimeout(timer);
  }, [id]);

  // Player telemetry → POST /events → Kinesis
  const send = (type) => {
    const el = player.current;
    if (!el) return;
    api.track([{ type, videoId: id, position: Math.floor(el.currentTime), duration: Math.floor(el.duration || 0) }]);
  };
  const onTime = () => {
    const now = Date.now();
    if (now - lastSent.current > 10_000) { lastSent.current = now; send('progress'); }
  };
  const onLoaded = () => {
    if (video?.resumeAt && player.current && video.resumeAt < (player.current.duration || 0) - 5) {
      player.current.currentTime = video.resumeAt;
    }
  };

  if (error) return <div className="page"><p className="error">{error}</p></div>;
  if (!video) return <div className="page"><div className="player sk" /></div>;

  return (
    <div className="watch">
      <div className="player">
        {video.streamUrl ? (
          <video
            ref={player}
            src={video.streamUrl}
            poster={video.backdropUrl || video.posterUrl || undefined}
            controls
            autoPlay
            playsInline
            onLoadedMetadata={onLoaded}
            onPlay={() => { if (!lastSent.current) { lastSent.current = Date.now(); send('play'); } }}
            onPause={() => send('progress')}
            onTimeUpdate={onTime}
            onEnded={() => send('complete')}
          />
        ) : (
          <div className="player__status">
            {(video.backdropUrl || video.posterUrl) && <img src={video.backdropUrl || video.posterUrl} alt="" />}
            <div>
              <span className="spinner" />
              <p>{video.status === 'FAILED' || video.status === 'REJECTED'
                ? `Processing failed${video.failureReason ? `: ${video.failureReason}` : ''}`
                : `Processing… (${video.status.toLowerCase()})`}</p>
            </div>
          </div>
        )}
      </div>

      <div className="watch__info">
        <div>
          <p className="eyebrow">
            {video.aiGenerated && <span className="ai-badge">✦ Written by {modelLabel(video.aiModel)}</span>}
            {video.genre && <span>{video.genre}</span>}
            {video.durationSec ? <span>{formatDuration(video.durationSec)}</span> : null}
            {video.maturity && <span className="pill">{video.maturity}</span>}
            <span>{video.views} views</span>
          </p>
          <h1>{video.title}</h1>
          {video.tagline && video.tagline !== video.title && <p className="hero__tagline">{video.tagline}</p>}
          <p className="watch__desc">{video.description}</p>
          {video.resumeAt > 0 && <p className="muted">Resuming from {formatDuration(video.resumeAt)} — saved via Kinesis → DynamoDB</p>}
        </div>
        <aside>
          {video.tags?.length > 0 && (
            <div className="tags">{video.tags.map((t) => <Link key={t} href={`/search/?q=${encodeURIComponent(t)}`} className="tag">#{t}</Link>)}</div>
          )}
          {video.mood && <p className="muted">Mood: <b>{video.mood}</b></p>}
        </aside>
      </div>
    </div>
  );
}
