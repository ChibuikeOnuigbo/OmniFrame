#!/usr/bin/env bash
# Exercise the real GTK/WebKit window under Xvfb with a dedicated display.
set -euo pipefail
export WEBKIT_DISABLE_DMABUF_RENDERER=1
timeout 90 omniframe &
app=$!
window=$(timeout 40 xdotool search --sync --onlyvisible --name '^OmniFrame$' | tail -1)
xdotool windowfocus --sync "$window"
# Click Open project in the default 1200 × 700 Studio window. Seeing the
# file chooser checks that the web app mounted and accepted input.
sleep 5
xdotool mousemove --window "$window" 939 22 click 1
dialog=$(timeout 20 xdotool search --sync --onlyvisible --name 'Select File|Open File' | tail -1)
xdotool windowfocus --sync "$dialog" key Escape
sleep 1
# Send the normal window close request directly. Xvfb has no window manager.
/usr/bin/python3 - "$window" <<'PY'
import sys
from Xlib import X, display, protocol

d = display.Display()
w = d.create_resource_object("window", int(sys.argv[1]))
w.send_event(protocol.event.ClientMessage(
    window=w, client_type=d.intern_atom("WM_PROTOCOLS"),
    data=(32, [d.intern_atom("WM_DELETE_WINDOW"), X.CurrentTime, 0, 0, 0]),
))
d.sync()
PY
wait "$app"
echo "PASS Open project dialog and clean shutdown"
