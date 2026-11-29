UI := web/_ui
GO_FILES := cmd internal web/assets.go

.PHONY: help web build test lint typecheck vet fmt fmt-check tidy

help:
	@printf '%s\n' 'web        Build the Preact assets' \
		'build      Build bin/hshelf with the Preact assets embedded' \
		'test       Run Go, Preact, and release-plan tests' \
		'lint       Check gofmt, go vet, TypeScript, and ESLint' \
		'fmt        Format the Go sources' \
		'tidy       Tidy the Go module'

web:
	npm --prefix $(UI) run build

build: web
	go build -o bin/hshelf ./cmd/hshelf

test: web
	go test ./...
	npm --prefix $(UI) test
	node --test .github/release/plan.test.mjs

lint: fmt-check vet typecheck
	npm --prefix $(UI) run lint

typecheck:
	npm --prefix $(UI) run typecheck

vet: web
	go vet ./...

fmt:
	gofmt -w $(GO_FILES)

fmt-check:
	@unformatted="$$(gofmt -l $(GO_FILES))" && \
		{ test -z "$$unformatted" || { printf '%s\n' "$$unformatted"; exit 1; }; }

tidy: web
	go mod tidy
