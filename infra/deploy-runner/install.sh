#!/bin/bash
# Installs or updates the ugc-deploy runner supervisor as a launchd agent for
# the current macOS user. Re-run after changing files in this folder.
#   infra/deploy-runner/install.sh            install/update and (re)start
#   infra/deploy-runner/install.sh --remove   stop it and remove the agent
set -eu
LABEL=com.codybontecou.ugc-deploy-runner
DEST=$HOME/.local/share/ugc-deploy-runner
PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
LOG=$HOME/Library/Logs/ugc-deploy-runner.log
SRC=$(cd "$(dirname "$0")" && pwd)
DOMAIN=gui/$(id -u)

launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
# bootout returns before the old supervisor has stopped its runner; wait for it.
for _ in $(seq 60); do launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1 || break; sleep 1; done
if [ "${1:-}" = --remove ]; then
  rm -f "$PLIST"
  echo "Removed $LABEL. The Colima VM is left as is: colima stop -p ugc-deploy / colima delete -p ugc-deploy."
  exit 0
fi

mkdir -p "$DEST" "$(dirname "$PLIST")" "$(dirname "$LOG")"
# Copy then rename: bash reads a running script as it goes, so overwriting
# supervisor.sh in place would corrupt a copy that is still running.
for f in Dockerfile supervisor.sh; do cp "$SRC/$f" "$DEST/.$f.new" && mv -f "$DEST/.$f.new" "$DEST/$f"; done
chmod +x "$DEST/supervisor.sh"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$DEST/supervisor.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <!-- The qemu VM inherits this job's priority (see supervisor.sh); at
       background priority macOS keeps it on the efficiency cores. -->
  <key>ProcessType</key><string>Interactive</string>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ExitTimeOut</key><integer>40</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
launchctl bootstrap "$DOMAIN" "$PLIST"
echo "Installed $LABEL; log: $LOG"
