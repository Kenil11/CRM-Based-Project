#!/bin/sh
set -eu

project_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
run_dir="$project_root/.run"
found=0

stop_recorded_process() {
  name=$1
  pid_file="$run_dir/$name.pid"
  [ -f "$pid_file" ] || return 0
  found=1
  pid=$(sed -n '1p' "$pid_file")
  case "$pid" in
    *[!0-9]*|'') echo "Ignoring invalid PID file: $pid_file" >&2; rm -f "$pid_file"; return 0 ;;
  esac
  if kill -0 "$pid" 2>/dev/null; then
    command_line=$(ps -p "$pid" -o command= 2>/dev/null || true)
    case "$command_line" in
      *"npm run dev"*|*"npm"*) kill "$pid" 2>/dev/null || true ;;
      *) echo "PID $pid no longer belongs to Northstar; leaving it untouched." >&2 ;;
    esac
  fi
  rm -f "$pid_file"
}

stop_recorded_process server
stop_recorded_process client

if [ "$found" -eq 1 ]; then echo "Northstar Workspace stop signal sent."; else echo "Northstar Workspace is not running."; fi
