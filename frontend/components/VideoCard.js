import Link from 'next/link';
import { formatDuration } from '../lib/api';

export default function VideoCard({ video, rank, reason }) {
  return (
    <Link href={`/watch/?id=${video.id}`} className={`card ${rank ? 'card--ranked' : ''}`}>
      {rank && <span className="card__rank">{rank}</span>}
      <div className="card__media">
        {video.posterUrl
          ? <img src={video.posterUrl} alt="" loading="lazy" />
          : <div className="card__placeholder">{video.title?.[0]}</div>}
        {video.durationSec ? <span className="card__duration">{formatDuration(video.durationSec)}</span> : null}
        {typeof video.progress === 'number' && (
          <span className="card__progress"><span style={{ width: `${Math.round(video.progress * 100)}%` }} /></span>
        )}
      </div>
      <div className="card__body">
        <h3>{video.title}</h3>
        <p className="card__meta">
          {video.genre && <span>{video.genre}</span>}
          {video.mood && <span>{video.mood}</span>}
          {video.views ? <span>{video.views} views</span> : null}
        </p>
        {reason && <p className="card__reason">✦ {reason}</p>}
      </div>
    </Link>
  );
}
