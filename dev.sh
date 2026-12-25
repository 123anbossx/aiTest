#!/usr/bin/env bash
set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/nestjs-server"
FRONTEND_DIR="$ROOT_DIR/vue3-skeleton"

if [ ! -d "$BACKEND_DIR/node_modules" ]; then
  echo "[dev] 后端依赖未安装，请先执行：cd nestjs-server && npm install"
  exit 1
fi

if [ ! -d "$FRONTEND_DIR/node_modules" ]; then
  echo "[dev] 前端依赖未安装，请先执行：cd vue3-skeleton && npm install"
  exit 1
fi

BACKEND_PID=""
FRONTEND_PID=""

kill_tree() {
  local pid="$1"
  [ -z "$pid" ] && return 0
  local child
  for child in $(pgrep -P "$pid" 2>/dev/null); do
    kill_tree "$child"
  done
  kill -TERM "$pid" 2>/dev/null || true
}

cleanup() {
  echo ""
  echo "[dev] 正在停止前后端服务..."
  kill_tree "$FRONTEND_PID"
  kill_tree "$BACKEND_PID"
  wait 2>/dev/null || true
  echo "[dev] 已全部停止"
}

trap cleanup INT TERM EXIT

echo "[dev] 启动后端 NestJS：http://localhost:3000/api"
(cd "$BACKEND_DIR" && npm run start:dev) &
BACKEND_PID=$!

echo "[dev] 启动前端 Vite：http://localhost:5173"
(cd "$FRONTEND_DIR" && npm run dev) &
FRONTEND_PID=$!

# 任意一端退出时一起清理退出
while kill -0 "$BACKEND_PID" 2>/dev/null && kill -0 "$FRONTEND_PID" 2>/dev/null; do
  sleep 1
done
