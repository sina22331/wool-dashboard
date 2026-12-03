#!/bin/bash
# Uppcoder 启动钩子：平台把端口放在 APP_PORT（默认 8000），
# 看板读的是 PORT，这里转接一下再启动 server.js。
export PORT="${APP_PORT:-8000}"
exec node server.js
