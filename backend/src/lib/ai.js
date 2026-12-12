// AI features via OpenRouter (https://openrouter.ai) — one OpenAI-compatible API in front of
// hundreds of models. The model id lives in SSM (/streamvault/<stage>/ai-model), so switching
// from Claude Opus to a cheaper model is a parameter change, not a deploy.
//
// Every feature has a deterministic fallback: no key, a timeout, a refusal or malformed JSON
// never breaks the upload pipeline or search.
import { z } from 'zod';
import { aiKey, param } from './config.js';
import { GENRES } from './genres.js';

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = 'anthropic/claude-opus-5.5';

export const aiModel = () => param('ai-model', DEFAULT_MODEL);

/**
 * Calls a chat model and returns JSON validated against a zod schema.
 * OpenRouter's `response_format: json_schema` constrains the output; zod re-validates it.
 * @returns {Promise<{data: object, model: string} | null>} null → caller uses its fallback
 */
async function completeJson({ schema, name, system, content, maxTokens = 4000 }) {
  const apiKey = await aiKey();
  if (!apiKey) return null;

  const model = await aiModel();
  const { $schema, ...jsonSchema } = z.toJSONSchema(schema);
  const started = Date.now();

  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'StreamVault',              // shows up in the OpenRouter dashboard
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content },
        ],
        response_format: { type: 'json_schema', json_schema: { name, strict: true, schema: jsonSchema } },
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (err) {
    console.warn(JSON.stringify({ msg: 'ai request failed', name, error: err.name }));
    return null;
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.warn(JSON.stringify({ msg: 'ai http error', name, status: res.status, error: body.error?.message }));
    return null;
  }

  const choice = body.choices?.[0];
  const text = choice?.message?.content;
  let parsed;
  try {
    parsed = schema.safeParse(JSON.parse(text));
  } catch {
    parsed = { success: false };
  }
  console.log(JSON.stringify({
    msg: 'ai call', name, model: body.model || model, ms: Date.now() - started,
    finish: choice?.finish_reason, ok: parsed.success,
    tokensIn: body.usage?.prompt_tokens, tokensOut: body.usage?.completion_tokens,
  }));
  return parsed.success ? { data: parsed.data, model: body.model || model } : null;
}

// ───────────────────────────── Enrichment ─────────────────────────────

const Enrichment = z.strictObject({
  tagline: z.string().describe('Punchy one-line hook, max 80 characters'),
  description: z.string().describe('2-3 sentence catalog synopsis'),
  genre: z.enum(GENRES),
  tags: z.array(z.string()).describe('4-6 lowercase discovery tags'),
  mood: z.string().describe('One or two words, e.g. "uplifting", "tense"'),
  maturity: z.enum(['All ages', '7+', '13+', '16+', '18+']),
});

/**
 * Looks at a frame of the video plus the uploader's title/notes and writes catalog metadata.
 * @returns {Promise<{data: object, source: 'ai'|'fallback', model?: string}>}
 */
export async function enrichVideo({ title, notes, genreHint, posterJpeg }) {
  const content = [];
  if (posterJpeg) {
    content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${posterJpeg.toString('base64')}` } });
  }
  content.push({
    type: 'text',
    text: [
      'You write catalog metadata for StreamVault, a video streaming service.',
      posterJpeg ? 'The image is a frame captured from the uploaded video.' : 'No frame is available.',
      `Title: ${title}`,
      notes ? `Uploader notes: ${notes}` : '',
      genreHint ? `Uploader's genre guess: ${genreHint}` : '',
      'Describe only what the frame, title and notes support; do not invent plot details or cast names.',
    ].filter(Boolean).join('\n'),
  });

  const result = await completeJson({ schema: Enrichment, name: 'video_metadata', content });
  if (!result) return { data: fallbackEnrichment({ title, notes, genreHint }), source: 'fallback' };

  result.data.tags = result.data.tags.map((t) => t.toLowerCase()).slice(0, 6);
  return { data: result.data, source: 'ai', model: result.model };
}

function fallbackEnrichment({ title, notes, genreHint }) {
  const words = `${title} ${notes || ''}`.toLowerCase().match(/[a-zа-яё0-9]{4,}/gi) || [];
  return {
    tagline: title,
    description: notes || `${title} — now streaming on StreamVault.`,
    genre: GENRES.includes(genreHint) ? genreHint : 'Documentary',
    tags: [...new Set(words)].slice(0, 5),
    mood: 'chill',
    maturity: 'All ages',
  };
}

// ───────────────────────────── Search ─────────────────────────────

const SearchResult = z.strictObject({
  results: z.array(z.strictObject({
    id: z.string(),
    reason: z.string().describe('Short explanation shown to the viewer, max 90 characters'),
  })),
});

/**
 * Ranks catalog entries for a natural-language query ("something calm about the ocean").
 * @returns {Promise<{results: Array<{id, reason}>, source: 'ai'|'keyword', model?: string}>}
 */
export async function searchCatalog(query, catalog) {
  if (catalog.length === 0) return { results: [], source: 'keyword' };

  const compact = catalog.map((v) => ({
    id: v.id, title: v.title, genre: v.genre, mood: v.mood, tags: v.tags, description: v.description,
  }));
  const result = await completeJson({
    schema: SearchResult,
    name: 'search_results',
    system: 'You are the search engine of a video streaming catalog. Return up to 12 catalog ids that match the viewer request, best first. Use only ids from the catalog. Return an empty list if nothing fits.',
    content: `<catalog>${JSON.stringify(compact)}</catalog>\n<request>${query}</request>`,
  });
  if (!result) return { results: keywordSearch(query, catalog), source: 'keyword' };

  const known = new Set(catalog.map((v) => v.id));
  return { results: result.data.results.filter((r) => known.has(r.id)), source: 'ai', model: result.model };
}

function keywordSearch(query, catalog) {
  const terms = query.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
  return catalog
    .map((v) => {
      const hay = [v.title, v.description, v.genre, v.mood, ...(v.tags || [])].join(' ').toLowerCase();
      return { id: v.id, score: terms.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0) };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((r) => ({ id: r.id, reason: 'Matches your keywords' }));
}
