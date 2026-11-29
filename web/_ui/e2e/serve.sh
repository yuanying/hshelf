#!/bin/sh
set -eu

scratch=$(mktemp -d)
server=
cleanup() {
    if [ -n "$server" ]; then
        kill "$server" 2>/dev/null || true
        wait "$server" || true
    fi
    rm -rf -- "$scratch"
}
trap cleanup EXIT
trap 'exit 0' INT TERM

python3 samples/generate.py "$scratch/library"
mkdir "$scratch/library/Clips"
cp samples/e2e/p1.mp4 "$scratch/library/Clips/p1.mp4"
./bin/hshelf --root "Samples=$scratch/library" --cache "$scratch/cache" --data "$scratch/data" --listen "$HSHELF_E2E_LISTEN" &
server=$!
wait "$server"
