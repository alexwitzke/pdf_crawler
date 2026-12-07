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

env_file="$config_dir/.env"

has_env_value() {
    grep -Eq "^$1=.+$" "$env_file"
}

save_env_value() {
    local key="$1"
    local value="$2"
    local temp_file

    temp_file="$(mktemp "$config_dir/.env.XXXXXX")"
    awk -v key="$key" -v value="$value" '
        BEGIN { prefix = key "="; found = 0 }
        index($0, prefix) == 1 {
            if (!found) print prefix value
            found = 1
            next
        }
        { print }
        END { if (!found) print prefix value }
    ' "$env_file" > "$temp_file"
    chmod 600 "$temp_file"
    mv "$temp_file" "$env_file"
}

if [[ -n "${TELEGRAM_BOT_TOKEN:-}" ]]; then
    save_env_value "TELEGRAM_BOT_TOKEN" "$TELEGRAM_BOT_TOKEN"
elif ! has_env_value "TELEGRAM_BOT_TOKEN"; then
    if [[ ! -t 0 ]]; then
        echo "TELEGRAM_BOT_TOKEN is missing. Run this script interactively or provide it as an environment variable." >&2
        exit 1
    fi
    read -r -s -p "Telegram bot token: " TELEGRAM_BOT_TOKEN
    printf '\n'
    if [[ -z "$TELEGRAM_BOT_TOKEN" ]]; then
        echo "Telegram bot token must not be empty." >&2
        exit 1
    fi
    save_env_value "TELEGRAM_BOT_TOKEN" "$TELEGRAM_BOT_TOKEN"
fi

if [[ -n "${TELEGRAM_CHAT_ID:-}" ]]; then
    save_env_value "TELEGRAM_CHAT_ID" "$TELEGRAM_CHAT_ID"
elif ! has_env_value "TELEGRAM_CHAT_ID"; then
    if [[ ! -t 0 ]]; then
        echo "TELEGRAM_CHAT_ID is missing. Run this script interactively or provide it as an environment variable." >&2
        exit 1
    fi
    read -r -p "Telegram chat ID: " TELEGRAM_CHAT_ID
    if [[ -z "$TELEGRAM_CHAT_ID" ]]; then
        echo "Telegram chat ID must not be empty." >&2
        exit 1
    fi
    save_env_value "TELEGRAM_CHAT_ID" "$TELEGRAM_CHAT_ID"
fi

if ! has_env_value "TELEGRAM_BOT_TOKEN" || ! has_env_value "TELEGRAM_CHAT_ID"; then
    echo "Telegram credentials are incomplete in $env_file." >&2
    exit 1
fi

echo "Building image..."
docker build -t "$image" "$project_dir"

echo "Stopping and removing old container..."
docker stop "$container" 2>/dev/null || true
docker rm "$container" 2>/dev/null || true

echo "Starting container..."
if docker run -d \
    --name "$container" \
    -e APP_CONFIG_DIR=/app/config \
    -v "$config_dir:/app/config:ro" \
    --restart=unless-stopped \
    --log-driver json-file \
    --log-opt max-size=5m \
    --log-opt max-file=3 \
    "$image"; then
    echo "Container '$container' successfully started."
else
    echo "Failed to start container!" >&2
    exit 1
fi

echo "Persistent configuration: $config_dir"
echo "View logs with: docker logs -f $container"
