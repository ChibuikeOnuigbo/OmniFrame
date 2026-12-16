"""Run against a local Vite dev server using Linux WebKitGTK and a temporary profile."""
import argparse
import ctypes as c
import os
from pathlib import Path
import tempfile
import time


PAGE = b"""<!doctype html><script type="module">
async function run() {
  const disk = await import('/src/lib/previewStorage.ts')
  const canvas = document.createElement('canvas')
  canvas.width = 426
  canvas.height = 240
  const ctx = canvas.getContext('2d')
  const frames = []
  for (let i = 0; i < 144; i++) {
    ctx.fillStyle = 'rgb(' + i + ',50,130)'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    frames.push(await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .92)))
  }
  const bytes = frames.reduce((sum, frame) => sum + frame.size, 0)
  await disk.storePreview('example', {range: {bytes}, frames})
  document.title = 'saved'
  const read = await disk.storedPreview('example')
  const restored = await disk.detachFrames(read.frames, () => true)
  if (restored.length !== 144) throw Error('Missing frames')
  // Give the host time to count physical JPEGs before deleting the records.
  await new Promise(resolve => setTimeout(resolve, 500))
  await disk.deleteStoredPreviews()
  await new Promise(resolve => setTimeout(resolve, 300))
  for (let i = 0; i < restored.length; i++) {
    const bitmap = await createImageBitmap(restored[i])
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const red = ctx.getImageData(6, 6, 1, 1).data[0]
    if (Math.abs(red - i) > 3) throw Error('Wrong frame at ' + i)
  }
  document.title = 'complete'
}
run().catch(error => { document.title = 'Error: ' + error })
</script>"""


def check(profile, port):
    # Load GTK after redirecting storage to avoid touching the real app's data.
    os.environ.update(HOME=str(profile), XDG_DATA_HOME=str(profile / 'data'),
                      XDG_CONFIG_HOME=str(profile / 'config'), XDG_CACHE_HOME=str(profile / 'cache'))
    lib = c.CDLL('libwebkit2gtk-4.1.so.0')
    lib.gtk_window_new.restype = c.c_void_p
    lib.webkit_web_view_new.restype = c.c_void_p
    lib.webkit_web_view_get_title.restype = c.c_char_p
    if not lib.gtk_init_check(None, None):
        raise RuntimeError('A display is required. Run with xvfb-run for headless tests.')
    window = c.c_void_p(lib.gtk_window_new(0))
    view = c.c_void_p(lib.webkit_web_view_new())
    lib.gtk_container_add(window, view)
    lib.gtk_widget_show_all(window)
    lib.webkit_web_view_load_html(view, PAGE, f'http://127.0.0.1:{port}/'.encode())
    saved = 0
    deadline = time.monotonic() + 60
    try:
        while time.monotonic() < deadline:
            while lib.gtk_events_pending():
                lib.gtk_main_iteration()
            title = lib.webkit_web_view_get_title(view) or b''
            if title.startswith(b'Error:'):
                raise RuntimeError(title.decode())
            if title == b'saved' and not saved:
                saved = len(list(profile.rglob('*.blob')))
            if title == b'complete':
                remaining = len(list(profile.rglob('*.blob')))
                if not saved or remaining:
                    raise RuntimeError(f'WebKit preview files before purge {saved}, after {remaining}')
                print(f'PASS {saved} files removed, 144 frames decoded and matched after purge')
                return
            time.sleep(.03)
        raise TimeoutError('Check that Vite serves the editor source on the specified port.')
    finally:
        lib.gtk_widget_destroy(window)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=5173)
    with tempfile.TemporaryDirectory() as directory:
        check(Path(directory), parser.parse_args().port)
