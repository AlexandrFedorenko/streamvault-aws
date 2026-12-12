# StreamVault frontend

Next.js 15 (App Router), exported as a static site (`output: 'export'`) so it can be hosted on an
S3 website bucket (`make web`). The API URL comes from `NEXT_PUBLIC_API_URL`, which `make deploy`
writes to `.env.local`.

```bash
npm install
npm run dev     # http://localhost:3001
```

| Page | What it shows |
|---|---|
| `/` | Hero + rows (trending, continue watching, my list, genres) |
| `/watch/?id=` | Player streaming from S3 via presigned URL, sends telemetry to Kinesis |
| `/upload/` | Direct-to-S3 upload with a live view of the processing pipeline |
| `/search/` | Natural-language search ranked by an LLM via OpenRouter |
| `/architecture/` | How it all fits together |
