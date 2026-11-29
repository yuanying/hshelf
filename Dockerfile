FROM node:26.13.1-trixie-slim AS web

WORKDIR /src/web/_ui
COPY web/_ui/package.json web/_ui/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/_ui/ ./
RUN npm run build

FROM golang:1.27.4-trixie AS test

WORKDIR /src
ENV CGO_ENABLED=0
COPY go.mod go.sum ./
COPY cmd/ cmd/
COPY internal/ internal/
COPY web/assets.go web/
COPY --from=web /src/web/_ui/dist web/_ui/dist
RUN go test ./...

FROM test AS build

RUN go build -trimpath -o /out/hshelf ./cmd/hshelf

FROM gcr.io/distroless/static-debian13:nonroot

COPY --from=build /out/hshelf /hshelf
ENV HSHELF_LISTEN=0.0.0.0:9292 \
    HSHELF_CACHE=/tmp/hshelf-cache
EXPOSE 9292
ENTRYPOINT ["/hshelf"]
