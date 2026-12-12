'use client';

import { useRef } from 'react';
import VideoCard from './VideoCard';

export default function Row({ row }) {
  const track = useRef(null);
  const scroll = (dir) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.8, behavior: 'smooth' });

  return (
    <section className="row">
      <div className="row__head">
        <h2>{row.title}</h2>
        <div className="row__arrows">
          <button onClick={() => scroll(-1)} aria-label="Scroll left">‹</button>
          <button onClick={() => scroll(1)} aria-label="Scroll right">›</button>
        </div>
      </div>
      <div className="row__track" ref={track}>
        {row.items.map((v, i) => <VideoCard key={v.id} video={v} rank={row.ranked ? i + 1 : null} />)}
      </div>
    </section>
  );
}
