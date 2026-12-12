'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, formatDuration, modelLabel } from '../lib/api';
import Row from '../components/Row';

export default function Home() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [listed, setListed] = useState(false);

  useEffect(() => {
    api.catalog()
      .then((d) => { setData(d); setListed(d.featured && d.myList.includes(d.featured.id)); })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorState message={error} />;
  if (!data) return <HomeSkeleton />;
  if (!data.total) return <EmptyState />;

  const f = data.featured;
  const toggleList = async () => {
    setListed(!listed);
    await api.setListed(f.id, !listed).catch(() => setListed(listed));
  };

  return (
    <>
      <section className="hero">
        {(f.backdropUrl || f.posterUrl) && <img className="hero__bg" src={f.backdropUrl || f.posterUrl} alt="" />}
        <div className="hero__shade" />
        <div className="hero__content">
          <p className="eyebrow">
            {f.aiGenerated ? <span className="ai-badge">✦ Written by {modelLabel(f.aiModel)}</span> : 'Featured'}
            {f.genre && <span>{f.genre}</span>}
            {f.durationSec ? <span>{formatDuration(f.durationSec)}</span> : null}
            {f.maturity && <span className="pill">{f.maturity}</span>}
          </p>
          <h1>{f.title}</h1>
          {f.tagline && f.tagline !== f.title && <p className="hero__tagline">{f.tagline}</p>}
          <p className="hero__desc">{f.description}</p>
          <div className="hero__actions">
            <Link href={`/watch/?id=${f.id}`} className="btn btn--primary">▶ Play</Link>
            <button className="btn btn--ghost" onClick={toggleList}>{listed ? '✓ In My List' : '+ My List'}</button>
          </div>
        </div>
      </section>
      <div className="rows">
        {data.rows.map((row) => <Row key={row.id} row={row} />)}
      </div>
    </>
  );
}

function HomeSkeleton() {
  return (
    <>
      <section className="hero hero--skeleton"><div className="hero__content"><div className="sk sk--title" /><div className="sk sk--line" /><div className="sk sk--line short" /></div></section>
      <div className="rows">{[0, 1].map((i) => (
        <section className="row" key={i}><div className="sk sk--heading" /><div className="row__track">{[0, 1, 2, 3, 4].map((j) => <div key={j} className="card sk sk--card" />)}</div></section>
      ))}</div>
    </>
  );
}

function EmptyState() {
  return (
    <section className="empty">
      <div className="empty__glow" />
      <p className="eyebrow">Your vault is empty</p>
      <h1>Upload your first video</h1>
      <p>Files go straight to S3. A Step Functions pipeline validates them, an AI model writes the description, and the video shows up here.</p>
      <div className="hero__actions">
        <Link href="/upload/" className="btn btn--primary">+ Upload a video</Link>
        <Link href="/architecture/" className="btn btn--ghost">How it works</Link>
      </div>
      <code className="empty__hint">or run <b>make seed</b> to load demo clips</code>
    </section>
  );
}

function ErrorState({ message }) {
  return (
    <section className="empty">
      <p className="eyebrow">Can’t reach the API</p>
      <h1>Is LocalStack running?</h1>
      <p className="muted">{message}</p>
      <code className="empty__hint">make up &amp;&amp; make deploy</code>
    </section>
  );
}
