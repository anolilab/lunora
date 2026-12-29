#!/usr/bin/env bash
#
# Build the generated Bun image in the working directory, use it, stop it as an orchestrator does, and find the data in the volume
# after a second container starts on it.

set -euo pipefail

IMAGE="lunora-bun-smoke-$$"
trap 'docker rm -f "$IMAGE" >/dev/null 2>&1 || true; docker volume rm "$IMAGE" >/dev/null 2>&1 || true; docker rmi "$IMAGE" >/dev/null 2>&1 || true' EXIT

rpc() {
    curl -fsS -X POST "$URL/_lunora/rpc" -H 'content-type: application/json' -d "{\"functionPath\":\"$1\",\"args\":$2}"
}

start() {
    docker run -d --name "$IMAGE" -p 127.0.0.1::8787 -v "$IMAGE:/data" -e LUNORA_ORIGIN_URL=http://localhost:8787 "$IMAGE" >/dev/null
    URL="http://$(docker port "$IMAGE" 8787/tcp | head -1)"

    # The port accepts connections only once this line is printed. The log ends when the container exits, which ends the loop.
    while read -r line; do
        if [[ "$line" == *'lunora: listening on'* ]]; then
            return
        fi
    done < <(docker logs -f "$IMAGE" 2>&1)
    docker logs "$IMAGE" >&2
    exit 1
}

docker build -t "$IMAGE" .
start
test "$(docker exec "$IMAGE" id -un)" = "bun"
rpc messages:send '{"channelId":"image","text":"kept"}' >/dev/null
docker stop "$IMAGE" >/dev/null
test "$(docker inspect -f '{{.State.ExitCode}}' "$IMAGE")" = "0"
docker rm "$IMAGE" >/dev/null
start
rpc messages:list '{"channelId":"image"}' | grep -q '"text":"kept"'
echo "    ok: runs as a non-root user, exits 0 on docker stop, and keeps its data across containers"
