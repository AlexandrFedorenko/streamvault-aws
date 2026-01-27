# AWS S3 Upload — Learning Demo

Minimal demo to practice serverless file uploads on AWS.

Features
- AWS Lambda (Node.js)
- API Gateway (HTTP endpoints)
- Amazon S3 (file storage)
- IAM roles & basic policies
- AWS SAM for infrastructure-as-code
- Next.js frontend for file upload
- CORS handling and local → cloud flow

Quick start (local)

Backend (local API)
```bash
cd backend
npm install
sam local start-api
```

Frontend (local)
```bash
cd frontend
npm install
npm run dev
```

Deploy to AWS (backend)
```bash
cd backend
sam build
sam deploy --guided
```

License: educational/demo

