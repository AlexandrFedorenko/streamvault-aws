# Backend — AWS Lambda (short)

Install dependencies:

```bash
npm install
```

Create `.env` with:

```
AWS_REGION=eu-west-1
BUCKET_NAME=your-bucket-name
```

Run locally:

```bash
sam local start-api
# API: http://localhost:3000/upload
```

Quick test (curl):

```bash
curl -X POST http://localhost:3000/upload \
  -H "Content-Type: application/json" \
  -d '{"source":"test","timestamp":"2025-01-27T10:30:00Z","filename":"myfile","data":"SGVsbG8="}'
```

Deploy:

```bash
sam build
sam deploy --guided
```

Notes:
- Keep `.env` out of the repo. The SAM template creates the S3 bucket and IAM role.
- Check CloudWatch logs for the function on errors.
