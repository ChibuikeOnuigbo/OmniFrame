#!/usr/bin/env bash
# Exercise the real GTK/WebKit window under Xvfb with a dedicated display.
set -euo pipefail
export WEBKIT_DISABLE_DMABUF_RENDERER=1
xfwm4 --compositor=off >/dev/null 2>&1 &
wm=$!
trap 'kill "$wm" 2>/dev/null || true' EXIT
timeout 90 omniframe &
app=$!
window=$(timeout 40 xdotool search --sync --onlyvisible --name '^OmniFrame$' | tail -1)
xdotool windowactivate --sync "$window"
# Click Open project in the default 1200 × 700 Studio window. Seeing the
# file chooser checks that the web app mounted and accepted input.
sleep 5
xdotool mousemove --window "$window" 939 22 click 1
dialog=$(timeout 20 xdotool search --sync --onlyvisible --name 'Select File|Open File' | tail -1)
xdotool windowactivate --sync "$dialog" key Escape
sleep 1
xdotool windowactivate --sync "$window" key alt+F4
wait "$app"
echo "PASS Open project dialog and clean shutdown"
