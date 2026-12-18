#!/bin/sh
set -eu

project_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
log_dir="$project_root/logs"
run_dir="$project_root/.run"
mkdir -p "$log_dir" "$run_dir"

is_running() {
  pid_file=$1
  [ -f "$pid_file" ] || return 1
  pid=$(sed -n '1p' "$pid_file")
  case "$pid" in *[!0-9]*|'') return 1 ;; esac
  kill -0 "$pid" 2>/dev/null
}

if is_running "$run_dir/server.pid" || is_running "$run_dir/client.pid"; then
  echo "Northstar Workspace is already running. Run npm run stop first." >&2
  exit 1
fi

cd "$project_root"
nohup npm run dev --workspace @northstar/server >"$log_dir/server.log" 2>&1 &
server_pid=$!
echo "$server_pid" >"$run_dir/server.pid"

nohup npm run dev --workspace @northstar/client >"$log_dir/client.log" 2>&1 &
client_pid=$!
echo "$client_pid" >"$run_dir/client.pid"

sleep 1
if ! kill -0 "$server_pid" 2>/dev/null || ! kill -0 "$client_pid" 2>/dev/null; then
  echo "A process exited during startup. Inspect logs/server.log and logs/client.log." >&2
  sh "$project_root/scripts/stop.sh"
  exit 1
fi

echo "Northstar Workspace started in the background."
echo "Server PID $server_pid -> logs/server.log"
echo "Client PID $client_pid -> logs/client.log"
