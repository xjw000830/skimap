#!/bin/bash
# Helper for a Mac: starts the GitHub update of the public page when GitHub's own timer does not.
#   tools/mac_update.sh install    run it every 15 minutes while the Mac is awake (launchd)
#   tools/mac_update.sh remove     stop it and delete its files
#   tools/mac_update.sh            one check now
# One check: from 5 AM to 6 PM Denver time, start an update when the online data are older than 12 minutes.
# The installed copy lives outside the Desktop folder, because macOS does not let background programs read the Desktop.
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
REPO=xjw000830/skimap PAGE=https://xjw000830.github.io/skimap NAME=local.skimap.update
DIR="$HOME/Library/Application Support/SkiMap" PLIST="$HOME/Library/LaunchAgents/$NAME.plist" LOG="$HOME/Library/Logs/skimap-update.log"

say() { echo "$(date '+%Y-%m-%d %H:%M')  $*"; }

case "$1" in
install)
  mkdir -p "$DIR" "$HOME/Library/LaunchAgents"
  cp "$0" "$DIR/update.sh" && chmod +x "$DIR/update.sh"
  cat > "$PLIST" <<END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$NAME</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/update.sh</string></array>
  <key>StartInterval</key><integer>900</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
END
  launchctl bootout "gui/$UID/$NAME" 2>/dev/null
  launchctl bootstrap "gui/$UID" "$PLIST" && say "installed; log: $LOG" ;;
remove)
  launchctl bootout "gui/$UID/$NAME" 2>/dev/null
  rm -f "$PLIST" "$DIR/update.sh" "$LOG"; rmdir "$DIR" 2>/dev/null
  say "removed" ;;
*)
  hour=$(TZ=America/Denver date +%H)
  [ "$hour" -ge 5 ] && [ "$hour" -lt 18 ] || exit 0
  # keep the log short
  [ -f "$LOG" ] && [ "$(wc -l < "$LOG")" -gt 500 ] && tail -n 200 "$LOG" > "$LOG.new" && cat "$LOG.new" > "$LOG" && rm "$LOG.new"
  made=$(curl -sf --max-time 20 "$PAGE/api/live/eldora.json?t=$(date +%s)" | sed -n 's/.*"fetched":"\([0-9T:-]\{19\}\)+00:00".*/\1/p')
  [ -n "$made" ] || { say "no answer from the page (no network?)"; exit 0; }
  age=$(( ($(date +%s) - $(date -j -u -f %Y-%m-%dT%H:%M:%S "$made" +%s)) / 60 ))
  if [ "$age" -lt 12 ]; then say "data are $age min old: nothing to do"
  elif gh workflow run publish.yml -R "$REPO" --ref main >/dev/null; then say "data were $age min old: update started"
  else say "data are $age min old, but the update did not start"; fi ;;
esac
