#!/usr/bin/env bash
set -Eeuo pipefail

container="aldi-prospect-watcher"
image="$container:latest"
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
config_dir="${APPDATA_DIR:-/mnt/user/appdata/$container}"

if ! docker info >/dev/null 2>&1; then
    echo "Docker is unavailable. Start Docker and try again." >&2
    exit 1
fi

mkdir -p "$config_dir"

if [[ ! -f "$config_dir/watchlist.json" ]]; then
    cp "$project_dir/watchlist.json" "$config_dir/watchlist.json"
    echo "Created watchlist at $config_dir/watchlist.json"
fi

if [[ ! -f "$config_dir/.env" ]]; then
    if [[ -f "$project_dir/.env" ]]; then
        install -m 600 "$project_dir/.env" "$config_dir/.env"
    else
        printf 'TELEGRAM_BOT_TOKEN=\nTELEGRAM_CHAT_ID=\n' > "$config_dir/.env"
        chmod 600 "$config_dir/.env"
        echo "Created $config_dir/.env"
    fi
fi

echo "Building image..."
docker build -t "$image" "$project_dir"

echo "Stopping and removing old container..."
docker stop "$container" 2>/dev/null || true
docker rm "$container" 2>/dev/null || true

echo "Creating container without starting it..."
if docker create \
    --name "$container" \
    -e APP_CONFIG_DIR=/app/config \
    -v "$config_dir:/app/config:ro" \
    --restart=unless-stopped \
    --log-driver json-file \
    --log-opt max-size=5m \
    --log-opt max-file=3 \
    "$image"; then
    echo "Container '$container' created and left stopped."
else
    echo "Failed to create container!" >&2
    exit 1
fi

echo "Persistent configuration: $config_dir"
echo "Complete $config_dir/.env and $config_dir/watchlist.json, then start with:"
echo "docker start $container"
echo "View logs with: docker logs -f $container"
