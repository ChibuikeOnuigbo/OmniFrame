import { useEffect, useRef } from 'react'
import Studio from './Studio'
import ReplaceDialog from './components/ReplaceDialog'
import { CustomCursor } from './components/CustomCursor'
import { useEditor } from './store'
import { FONT_FACE_CSS } from './lib/fontPack'
import { initNativeDsp } from './lib/native/dspNative.js'

// Warm the optional DSP core and register the font pack once when Studio opens.
void initNativeDsp()
const fonts = document.createElement('style')
fonts.textContent = FONT_FACE_CSS
document.head.appendChild(fonts)

export default function StudioScene() {
  const editor = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (document.activeElement === document.body) editor.current?.focus({ preventScroll: true })
  }, [])
  const hideOverflowX = useEditor(s => s.hideOverflowX)
  return (
    <>
      <div ref={editor} tabIndex={-1} data-testid="studio-scene" data-overflow-x={hideOverflowX ? 'hidden' : 'visible'} className="absolute inset-0 z-0 outline-none">
        <Studio />
      </div>
      <CustomCursor />
      <ReplaceDialog />
    </>
  )
}
