# StreamVault — local AWS cloud workflow
.PHONY: up deploy code seed status web dev down logs ai-key screenshots

up:        ## Start LocalStack
	docker compose up -d

deploy:    ## Build & deploy the whole stack to LocalStack (fresh)
	./scripts/local.sh deploy

code:      ## Hot-update Lambda code only (seconds)
	./scripts/local.sh code

seed:      ## Upload demo videos (./samples or generated)
	./scripts/local.sh seed $(DIR)

status:    ## Pipeline executions, catalog, captured emails
	./scripts/local.sh status

ai-key:    ## Store OPENROUTER_API_KEY in Secrets Manager (no redeploy)
	./scripts/local.sh set_ai_key

web:       ## Host the static frontend on an S3 website bucket
	./scripts/local.sh web

screenshots: ## Capture README screenshots (headless Chrome, production build)
	./scripts/local.sh screenshots

dev:       ## Next.js dev server on :3001
	cd frontend && npm run dev

logs:      ## LocalStack logs
	docker compose logs -f localstack

down:      ## Stop LocalStack
	docker compose down
