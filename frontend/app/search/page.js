'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, modelLabel } from '../../lib/api';
import VideoCard from '../../components/VideoCard';

const IDEAS = ['something hypnotic to relax to', 'colorful and abstract', 'short clips under a minute', 'nature documentary vibes'];

export default function SearchPage() {
  return <Suspense><Search /></Suspense>;
}

function Search() {
  const initial = useSearchParams().get('q') || '';
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const run = async (q) => {
    if (!q.trim()) return;
    setQuery(q);
    setLoading(true);
    setError(null);
    try { setResult(await api.search(q)); } catch (e) { setError(e.message); } finally { setLoading(false); }
  };

  useEffect(() => { if (initial) run(initial); }, [initial]);

  return (
    <div className="page">
      <p className="eyebrow"><span className="ai-badge">✦ AI search via OpenRouter</span></p>
      <h1 className="page__title">What do you feel like watching?</h1>
      <form className="search" onSubmit={(e) => { e.preventDefault(); run(query); }}>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Describe it in your own words…"
          aria-label="Search query"
        />
        <button className="btn btn--primary" disabled={loading}>{loading ? 'Thinking…' : 'Search'}</button>
      </form>
      <div className="chips">
        {IDEAS.map((i) => <button key={i} className="chip" onClick={() => run(i)}>{i}</button>)}
      </div>

      {error && <p className="error">{error}</p>}
      {result && (
        <>
          <p className="muted search__meta">
            {result.items.length} result{result.items.length === 1 ? '' : 's'} ·{' '}
            {result.source === 'ai' ? `ranked by ${modelLabel(result.model)}` : 'keyword match (add an OpenRouter key for AI search)'}
          </p>
          <div className="grid">
            {result.items.map((v) => <VideoCard key={v.id} video={v} reason={result.source === 'ai' ? v.reason : null} />)}
          </div>
          {!result.items.length && <p className="muted">Nothing fits yet — try another description.</p>}
        </>
      )}
    </div>
  );
}
