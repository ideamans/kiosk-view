#!/bin/bash
# イメージを作って、レジストリへ push する。
#
#   REGISTRY=ghcr.io/you ./docker.sh
#   REGISTRY=registry.example.com DEPLOY_CMD='ssh host ./reload.sh kiosk-view' ./docker.sh
#
# REGISTRY を省くと、手元に kiosk-view:<版> を作るだけで push しない。
# DEPLOY_CMD を渡すと、push のあとにそれを実行する（配布先のコンテナを入れ替えるなど）。
set -euo pipefail

IMAGE="kiosk-view"
VERSION=$(node -p "require('./package.json').version")
PLATFORM="${PLATFORM:-linux/amd64}"
NAME="${REGISTRY:+${REGISTRY}/}${IMAGE}"

echo "==> Building JavaScript (v${VERSION})..."
npm run build

# 秘密をイメージに入れない。Next は .env を standalone に写す
rm -f .next/standalone/.env

echo "==> Building ${NAME}:${VERSION} (${PLATFORM})..."
docker build --pull --platform "${PLATFORM}" -t "${NAME}:${VERSION}" -t "${NAME}:latest" .

if [ -z "${REGISTRY:-}" ]; then
  echo "==> REGISTRY が無いので push しない: ${NAME}:${VERSION}"
  exit 0
fi

echo "==> Pushing..."
docker push "${NAME}:${VERSION}"
docker push "${NAME}:latest"

if [ -n "${DEPLOY_CMD:-}" ]; then
  echo "==> ${DEPLOY_CMD}"
  bash -c "${DEPLOY_CMD}"
fi

echo "==> Done: ${NAME}:${VERSION}"
