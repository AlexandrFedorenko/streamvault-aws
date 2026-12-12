# StreamVault backend

AWS SAM application — everything is defined in [`template.yaml`](template.yaml).

```
src/
  lib/        shared: AWS clients, DynamoDB repo, presigned URLs, AI (OpenRouter), config
  api/        API Gateway handlers  (videos, uploads, search, events, me)
  pipeline/   SQS ingest + Step Functions tasks (validate, enrich)
  streams/    Kinesis + DynamoDB Streams consumers
  jobs/       EventBridge scheduled jobs
  notify/     SNS → SES emails
statemachine/ Step Functions definition (ASL)
```

Each function is bundled separately with esbuild (`BuildMethod: esbuild`), so a deployment
package contains only the code that function imports.

- **Local:** `make deploy` from the repo root (LocalStack)
- **AWS:** `npm install && npm run deploy` (uses the `dev` env in `samconfig.toml`)
