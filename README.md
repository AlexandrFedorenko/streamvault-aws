# ▶ StreamVault

**A serverless video streaming platform on AWS: direct-to-S3 uploads, an event-driven processing pipeline, AI-written catalog metadata, streaming, and real-time playback analytics.**
The whole cloud runs on a laptop with [LocalStack](https://localstack.cloud), and the same template deploys unchanged to a real AWS account.

![Home](docs/screenshots/home.jpg)

<table>
  <tr>
    <td><img src="docs/screenshots/home-rows.jpg" alt="Catalog rows"/><br/><sub><b>Catalog:</b> continue watching (Kinesis → DynamoDB), trending (scheduled job), my list</sub></td>
    <td><img src="docs/screenshots/upload.jpg" alt="Upload pipeline"/><br/><sub><b>Upload:</b> presigned S3 PUT, then a live view of each AWS stage until the video is published</sub></td>
  </tr>
</table>

<sub>Screenshots come from the production build and are captured by <code>make screenshots</code> (headless Chrome over the DevTools protocol). The demo films are original: procedural ffmpeg renders (<code>scripts/render-look.sh</code>) with key-art covers designed as HTML and rendered in headless Chrome (<code>scripts/covers.mjs</code>, catalog in <code>scripts/demo-catalog.json</code>), so the repo ships no third-party media.</sub>

---

## Contents

1. [What it does](#what-it-does)
2. [Tech stack: what, why, and what for](#tech-stack-what-why-and-what-for)
3. [Architecture](#architecture)
4. [How the main flows work](#how-the-main-flows-work)
5. [Design decisions and trade-offs](#design-decisions-and-trade-offs)
6. [AI via OpenRouter](#ai-via-openrouter)
7. [Run it locally](#run-it-locally)
8. [Deploy to AWS](#deploy-to-aws)
9. [Lessons learned (LocalStack and AWS SDK gotchas)](#lessons-learned)
10. [Project layout and next steps](#project-layout)

---

## What it does

| Feature | Behind the scenes |
|---|---|
| Upload a video by drag and drop | Presigned S3 PUT: the file goes straight from the browser to S3 |
| Automatic processing | S3 event → SQS → Step Functions: validate → AI enrichment → publish |
| AI-written title card | A vision LLM looks at a frame and writes the tagline, synopsis, genre, tags, mood and age rating |
| Netflix-style home page | Hero, ranked "Trending now", "Continue watching" with progress bars, "My List", rows per genre |
| Streaming with resume | Presigned S3 GET with HTTP range requests; position saved through Kinesis |
| "What do you feel like watching?" | Natural-language search: the LLM ranks the catalog and explains each pick |
| New-release emails | EventBridge → SNS → Lambda → SES |
| Analytics data lake | Every player event lands in S3 via Kinesis Firehose (GZIP, lifecycle to Glacier) |
| Ops | Alarms on the DLQ and on pipeline failures, a CloudWatch dashboard, X-Ray traces |

---

## Tech stack: what, why, and what for

### AWS services (18)

| Service | What it does in StreamVault | Why this service |
|---|---|---|
| **S3** | Stores videos, posters and backdrops; hosts the static frontend; holds the analytics data lake | Practically unlimited, cheap storage. Presigned URLs let the browser upload and stream without our servers in the path. Range requests make the native `<video>` seekable. |
| **API Gateway** (REST) | Public HTTP API: `/catalog`, `/videos/{id}`, `/uploads`, `/search`, `/events`, `/me/list` | Managed HTTPS, CORS, throttling (50 rps, burst 100) and X-Ray with no servers. REST rather than HTTP API because LocalStack's free tier supports only REST. |
| **Lambda** (12 functions) | All business logic: API handlers, pipeline steps, stream consumers, jobs | Pay per request, scales to zero. One function per responsibility gives each its own IAM role, timeout and logs. Bundled with esbuild, so each package holds only the code it imports. |
| **DynamoDB** | Videos, viewer progress, My List, stats: one table, a sparse GSI, TTL, Streams | Millisecond reads at any scale, no connection pool to run (unlike RDS from Lambda). Single-table design keeps it to one table with access patterns planned up front. |
| **SQS** (+ DLQ) | Buffers S3 "object created" events before processing | Decouples upload spikes from processing, retries automatically, and sends poison messages to a dead-letter queue after 3 attempts. |
| **Step Functions** | The processing pipeline: validate → Choice → AI → publish → event; Catch → alert | Visual, auditable workflow with built-in retries and error branches. Direct service integrations update DynamoDB, put EventBridge events and publish to SNS without glue Lambdas. |
| **EventBridge** | Custom bus (`VideoPublished` domain event) and the schedule for the trending job | Producers don't need to know who consumes an event: adding a consumer is a new rule, not a code change. Also replaces cron servers. |
| **SNS** | Fans out new-release events; delivers alerts | One publish reaches many subscribers (Lambda, email, SQS). CloudWatch alarms and Step Functions publish to it natively. |
| **SES** | Sends the "New on StreamVault" HTML email | Managed transactional email. LocalStack captures the messages so you can inspect them locally. |
| **Kinesis Data Streams** | Ingests player telemetry (play / progress / complete) | Ordered, replayable, high-throughput streaming, with many consumers per stream. Partitioned by video id. |
| **Kinesis Data Firehose** | Copies the telemetry stream into S3 as GZIP batches | Zero-code delivery into a data lake that Athena or Glue can query later. |
| **Secrets Manager** | Stores the OpenRouter API key | Keeps the secret out of code, templates and environment variables; rotatable; access is controlled by IAM. |
| **KMS** | Customer-managed key (with rotation) that encrypts the secret | Shows envelope encryption and key policies. Only functions granted `kms:Decrypt` can read the key. |
| **SSM Parameter Store** | AI model id, maximum upload size | Change configuration at runtime without a redeploy (cached for 5 minutes in each Lambda). |
| **CloudWatch** | Logs, alarms (DLQ not empty, pipeline failures), dashboard, custom `Plays` metric via Embedded Metric Format | One place for operations. EMF turns a structured log line into a metric without extra API calls. |
| **X-Ray** | Tracing across API Gateway, Lambda and Step Functions | Shows where the latency of a request goes. |
| **IAM** | One least-privilege role per function (SAM policy templates) | A bug in the search function cannot write to S3 or start pipelines. |
| **CloudFormation / SAM** | The whole stack in one `template.yaml` | Reproducible infrastructure: the same file deploys to LocalStack and to AWS. SAM shortens Lambda, API and state machine definitions. |

### Application stack

| Technology | What for | Why |
|---|---|---|
| **Node.js 22 (ESM)** + AWS SDK v3 | Lambda code | Modular SDK means small bundles; same language as the frontend |
| **esbuild** (via SAM) | Bundles each function | Bundles in under a second, tree-shakes, ships source maps |
| **zod** | Validates API input and LLM output; generates the JSON Schema sent to the model | One schema serves as validator, type and LLM contract |
| **OpenRouter** | LLM gateway (default model `anthropic/claude-opus-5.5`) | One OpenAI-compatible API for hundreds of models. Swap models through SSM, no code change. See [AI via OpenRouter](#ai-via-openrouter). |
| **Next.js 15 + React 19** | Frontend, exported as a static site (`output: 'export'`) | File-based routing and good defaults; a static export means hosting is just an S3 bucket |
| **Hand-written CSS** (design tokens, no UI kit) | Dark, cinematic UI | Full control and no extra dependency |
| **LocalStack** (Docker) | Emulates AWS on the laptop | Free, offline, fast feedback; nothing in a real account to forget and pay for |
| **Make + bash + ffmpeg** | Developer workflow, demo content, screenshots | Each workflow is one short command |

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["Next.js static site (S3)"]
    UI[Browser]
    P[Video player]
  end

  UI -- "POST /uploads" --> APIGW[API Gateway]
  APIGW --> L1[λ uploads] --> DDB[(DynamoDB<br/>single table)]
  L1 -. presigned URLs .-> UI
  UI -- "PUT video + poster" --> S3[(S3 media)]

  S3 -- ObjectCreated --> SQS[[SQS ingest]] --> L2[λ ingest]
  SQS -. 3 failures .-> DLQ[[DLQ]] -. alarm .-> CW[CloudWatch]
  L2 --> SFN

  subgraph SFN["Step Functions pipeline"]
    direction TB
    V[λ validate] --> C{valid?}
    C -- yes --> E[λ enrich ✦ vision LLM]
    E --> PUB[DynamoDB: publish]
    PUB --> EV[EventBridge: VideoPublished]
    C -- no --> REJ[reject]
  end

  E <-. HTTPS .-> OR[OpenRouter]
  EV --> SNS[[SNS new-releases]] --> L3[λ notify] --> SES[SES email]
  SFN -. failure .-> ALERT[[SNS alerts]]

  P -- "GET /videos/:id" --> APIGW
  APIGW --> L4[λ videos] --> DDB
  L4 -. presigned GET .-> P
  P -- "POST /events" --> APIGW --> L5[λ events] --> KDS[[Kinesis]]
  KDS --> L6[λ playback consumer] --> DDB
  KDS --> FH[Firehose] --> LAKE[(S3 data lake)]

  DDB -- Streams --> L7[λ catalog stats]
  SCHED[EventBridge schedule] --> L8[λ trending] --> DDB
  UI -- "POST /search" --> APIGW --> L9[λ search ✦ LLM] <-.-> OR

  SM[Secrets Manager + KMS] -.-> E & L9
  SSM[SSM Parameters] -.-> L1 & E & L9
```

### DynamoDB single-table layout

| PK | SK | Entity | Notes |
|---|---|---|---|
| `VIDEO#<id>` | `META` | Video | `GSI1PK=PUBLISHED`, `GSI1SK=publishedAt` only once ready (sparse index) |
| `PROFILE#<pid>` | `PROGRESS#<videoId>` | Resume position | TTL: 90 days |
| `PROFILE#<pid>` | `LIST#<videoId>` | My List entry | |
| `STATS` | `TRENDING` | Trending row | Written every 5 minutes by the scheduled job |
| `STATS` | `CATALOG` | Counts per genre | Maintained from DynamoDB Streams |

Access patterns: home page = one GSI query + two profile queries + one `GetItem`; details = one `GetItem`. No scans in the request path.

---

## How the main flows work

### 1. Upload → published (≈ 2 s locally)

1. The browser loads the file into a hidden `<video>`, reads its duration and resolution, seeks to ⅓ and draws a frame to a `<canvas>` to make the poster.
2. `POST /uploads` → **Lambda** validates the type and size (the limit lives in **SSM**), writes the item with `status=UPLOADING` to **DynamoDB**, and returns presigned **S3** PUT URLs: the video, the poster, and optionally a text-free backdrop (the seed script uploads designed covers this way).
3. The browser PUTs the poster, then the video, straight to S3 (XHR for progress events).
4. S3 emits `ObjectCreated` → **SQS** → the ingest **Lambda** starts a **Step Functions** execution named `video-<id>`. If S3 delivers the event twice, the second start fails with `ExecutionAlreadyExists` and is ignored.
5. The state machine marks the video PROCESSING, `HeadObject`s the upload (Choice: valid or rejected), runs AI enrichment (retries, and continues even if the AI step fails), then publishes. Publishing writes `GSI1PK`, which puts the video into the catalog index.
6. It emits `VideoPublished` to **EventBridge** → **SNS** → the notify Lambda → **SES** email.
7. The upload page polls `GET /videos/{id}` and lights up each stage.

### 2. Watching

`GET /videos/{id}` returns a presigned GET URL (valid 6 h) plus the saved resume position. The player sends `play`, `progress` (every 10 s and on pause) and `complete` to `POST /events` → **Kinesis**. The consumer Lambda batches records: it `ADD`s to view counters and upserts or deletes resume positions. It also logs an EMF line, which becomes the `StreamVault/Plays` metric. **Firehose** archives the same stream to S3.

### 3. Discovery

`GET /catalog` builds every row from one query. The **EventBridge** schedule recomputes "Trending" every 5 minutes with a time-decayed score: `(views + 1) / (ageHours + 2)^0.8`. `POST /search` sends the compact catalog and the query to the LLM, which returns ranked ids with a one-line reason each. Unknown ids are dropped.

---

## Design decisions and trade-offs

| Decision | Why | Trade-off / alternative |
|---|---|---|
| **Presigned URLs instead of uploading through Lambda** | API Gateway caps payloads at 10 MB and Lambda bills per millisecond; S3 handles GBs for free | The client must do two steps (register, then PUT) |
| **SQS between S3 and Step Functions** | Retries, backpressure, DLQ, partial batch failures | One more hop; EventBridge could also route S3 events |
| **Standard Step Functions workflow** | Exactly-once execution, visual history, long timeouts for slow AI calls | Express workflows are cheaper at very high volume |
| **AI failure ≠ pipeline failure** | `Catch` on the AI state continues to Publish, so a model outage still publishes the video with fallback metadata | Some videos may go live with plain descriptions |
| **Sparse GSI for "published"** | The catalog query never reads half-processed items, and the index stays small | Must remember to write/remove `GSI1PK` |
| **Kinesis for telemetry** | Write-heavy, bursty data; batching cuts DynamoDB writes; replayable | A shard costs ~$11/month even when idle (SQS would be free at rest) |
| **Anonymous profile id (localStorage)** | Keeps the demo focused on the data flow | Real auth would be Cognito (a LocalStack Pro feature) |
| **One Lambda per responsibility** | Least privilege, independent scaling and timeouts, clear logs | More functions to deploy; a single "lambdalith" would cold-start less |
| **Static Next.js export on S3** | Zero servers for the frontend too | No SSR; would sit behind CloudFront in production |

---

## AI via OpenRouter

**What:** two features call an LLM through [OpenRouter](https://openrouter.ai)'s OpenAI-compatible `/chat/completions` endpoint ([`backend/src/lib/ai.js`](backend/src/lib/ai.js)).

| Feature | Input | Output (validated with zod) |
|---|---|---|
| Enrichment (pipeline step) | Backdrop frame, or the poster if there is none (vision) + title + uploader notes | `tagline, description, genre (enum), tags[], mood, maturity (enum)` |
| Search | Viewer's query + compact catalog | `results[{id, reason}]` |

**Why OpenRouter:**

- **One key, many models.** The default is `anthropic/claude-opus-5.5`. Switching to `anthropic/claude-haiku-5.5` (~40× cheaper) or any other vision model is an SSM parameter change, with no redeploy:
  ```bash
  awsl ssm put-parameter --name /streamvault/local/ai-model --value anthropic/claude-haiku-5.5 --overwrite
  ```
- **Structured outputs.** The request sends `response_format: json_schema` (generated from the zod schema with `z.toJSONSchema`). The response is validated again with zod, so bad JSON never reaches DynamoDB.
- **Usage and cost per request** are visible in the OpenRouter dashboard (requests are tagged with `X-Title: StreamVault`). Lambda also logs model, latency and token counts.

**Graceful degradation:** with no key, an HTTP error, a timeout (90 s) or output that fails the schema, enrichment falls back to the uploader's notes, the genre hint and keyword tags, and search falls back to keyword matching. The UI labels which path ran ("✦ Written by claude-opus-5.5" vs "keyword match").

**Security:** the key is stored only in **Secrets Manager**, encrypted with the stack's **KMS** key. Only the enrich and search roles may read it.

---

## Run it locally

**Requirements:** Docker, AWS CLI v2, AWS SAM CLI, Node 22+, ffmpeg, and Google Chrome (only for `make screenshots`).

```bash
cp .env.example .env    # optional: add OPENROUTER_API_KEY
make up                 # start LocalStack (every AWS service on :4566)
make deploy             # esbuild 12 Lambdas + deploy the CloudFormation stack
make seed               # render 6 demo films + covers, upload them (or: make seed DIR=~/Movies)
make dev                # frontend on http://localhost:3001
```

| Command | What it does |
|---|---|
| `make status` | Step Functions executions, catalog items, emails captured by SES |
| `make code` | Hot-swap Lambda code in seconds (keeps data) |
| `make ai-key` | Push `OPENROUTER_API_KEY` from `.env` into Secrets Manager (no redeploy) |
| `make web` | Build the static frontend and host it on the S3 website bucket |
| `make screenshots` | Regenerate `docs/screenshots/*` (headless Chrome, production build) |
| `make logs` / `make down` | LocalStack logs / stop |

For your own clips, an optional sidecar `My Video.json` next to `My Video.mp4` passes hints: `{"genre": "Nature", "notes": "what it is about"}`. A `My Video.jpg` is used as the cover and `My Video.backdrop.jpg` (no text) as the hero banner and the image the AI looks at.

**LocalStack version:** the default `localstack/localstack:3.4` image needs no account. Since March 2026, newer images require a free auth token:
`LOCALSTACK_IMAGE=localstack/localstack:latest LOCALSTACK_AUTH_TOKEN=... make up`. With newer images you can also drop `NodeRuntime=nodejs20.x` from `backend/samconfig.toml`.

### Poke around the local cloud

```bash
alias awsl='AWS_ENDPOINT_URL=http://localhost.localstack.cloud:4566 AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_REGION=eu-west-1 aws'
awsl stepfunctions list-executions --state-machine-arn arn:aws:states:eu-west-1:000000000000:stateMachine:streamvault-pipeline-local
awsl logs tail /aws/lambda/streamvault-enrich-local --follow
awsl dynamodb scan --table-name streamvault-local
awsl s3 ls s3://streamvault-analytics-local-000000000000/raw/ --recursive
curl -s localhost:4566/_aws/ses | jq '.messages[].Subject'
```

---

## Deploy to AWS

```bash
cd backend && npm install
sam build && sam deploy --config-env dev \
  --parameter-overrides Stage=dev NotificationEmail=you@example.com SenderEmail=you@example.com
aws secretsmanager put-secret-value --secret-id streamvault/dev/openrouter --secret-string '{"apiKey":"sk-or-..."}'
```

Then set `NEXT_PUBLIC_API_URL` to the `ApiUrl` output, run `npm run build` in `frontend/`, and upload `frontend/out` to the web bucket (or put it behind CloudFront). SES starts in sandbox mode, so verify both email addresses first. `Stage=dev|prod` also turns on DynamoDB point-in-time recovery.

> **Cost:** almost everything is pay-per-use and stays near zero at demo scale. Two resources bill even when idle: the Kinesis shard (~$11/month) and the KMS key ($1/month). Run `sam delete --stack-name streamvault-dev` when you're done. LLM calls are billed by OpenRouter per token.

---

## Lessons learned

Real problems hit while building this. Each one has a fix in the code:

| Problem | Cause | Fix |
|---|---|---|
| Browser upload to a presigned URL → `400 x-amz-checksum-crc32 invalid` | AWS SDK v3 (≥ 3.729) adds a CRC32 checksum to signed requests by default, and a browser can't know it in advance. **This happens on real AWS too.** | `requestChecksumCalculation: 'WHEN_REQUIRED'` on the S3 client ([`lib/aws.js`](backend/src/lib/aws.js)) |
| `aws s3 sync` to LocalStack fails (`x-amz-trailer not supported`) | Same checksum default in AWS CLI v2 vs an older emulator | `AWS_REQUEST_CHECKSUM_CALCULATION=when_required` in [`scripts/local.sh`](scripts/local.sh) |
| SES email Lambda → `501 not implemented` | SES **v2** is a LocalStack Pro feature | Use the SES v1 API (`@aws-sdk/client-ses`), which works on AWS too |
| Stack update fails on `EventSourceMapping` | LocalStack 3.x can't update or delete some resources in place | `make deploy` recreates the (in-memory) LocalStack container; `make code` hot-swaps code |
| Pipeline published videos without metadata | `UpdateExpression` referenced a value the SDK stripped because it was `undefined` | Skip undefined fields when building the expression. The `Catch` → Publish path kept the pipeline alive in the meantime. |
| S3 website returns 404 for `/watch/?id=…` locally | LocalStack 3.x ignores the index document when the URL has a query string (real S3 is fine) | Screenshots use a local static server for the same `out/` build |

---

## Project layout

```
docker-compose.yml            LocalStack
Makefile, scripts/            local workflow (deploy, seed, status, screenshots)
backend/template.yaml         all infrastructure (SAM / CloudFormation)
backend/statemachine/         Step Functions definition (ASL)
backend/src/lib/              shared: AWS clients, DynamoDB repo, presigning, AI, config
backend/src/api/              API Gateway handlers
backend/src/pipeline/         SQS ingest + Step Functions tasks
backend/src/streams/          Kinesis + DynamoDB Streams consumers
backend/src/jobs/, notify/    scheduled job, SES notifications
frontend/                     Next.js 15 static app
docs/screenshots/             README images (make screenshots)
```

### Next steps

- **Cognito** user pools instead of anonymous profiles
- **MediaConvert** → HLS adaptive bitrate + **CloudFront** signed cookies
- **Transcribe** subtitles → LLM summaries and chapter markers
- **Athena + Glue** over the Firehose data lake for an analytics page
- **GitHub Actions:** deploy to LocalStack in CI, run integration tests, then deploy to AWS with OIDC
