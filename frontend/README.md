# Frontend — Next.js

## Setup

Install dependencies:

```bash
npm install
```

Create `.env.local` with the API base URL (no `/upload` path):

```
NEXT_PUBLIC_API_ENDPOINT=http://localhost:3001
```

For production use your API Gateway endpoint (example):

```
NEXT_PUBLIC_API_ENDPOINT=https://xxxx.execute-api.eu-west-1.amazonaws.com/dev
```

## Development

Run the dev server (uses port 3001):

```bash
npm run dev
```

Open: http://localhost:3001

## Production

Build and start locally:

```bash
npm run build
npm start
```

Notes:
- The frontend app appends `/upload` when sending requests, so set `NEXT_PUBLIC_API_ENDPOINT` to the API base (e.g. `https://.../dev`).
- Make sure `.env.local` is excluded from Git (see repository `.gitignore`).

## Features

- File selection UI
- Upload via Next.js client to Lambda → S3
- Shows S3 URL on success

