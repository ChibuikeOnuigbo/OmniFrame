import { allMediaElements } from '../lib/playback'
import { attachAudioElements, readAudioLevels } from '../lib/audioBus'
import { useEffect, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { useEditor } from '../store'

export function AudioMeter() {
  const playing = useEditor((s) => s.playing)
  const masterVolume = useEditor((s) => s.masterVolume)
  const setMasterVolume = useEditor((s) => s.setMasterVolume)
  const masterMuted = useEditor((s) => s.masterMuted)
  const setMasterMuted = useEditor((s) => s.setMasterMuted)

  const [leftDb, setLeftDb] = useState(-60)
  const [rightDb, setRightDb] = useState(-60)
  const [peakLeftDb, setPeakLeftDb] = useState(-60)
  const [peakRightDb, setPeakRightDb] = useState(-60)

  const monitoring = playing && !masterMuted
  useEffect(() => {
    if (!monitoring) {
      // Let CSS return peak notches to zero without running an idle RAF loop.
      setLeftDb(-60)
      setRightDb(-60)
      setPeakLeftDb(-60)
      setPeakRightDb(-60)
      return
    }
    const updateMeter = () => {
      attachAudioElements(allMediaElements())
      const level = readAudioLevels()
      setLeftDb(Math.max(-60, level.leftDb))
      setRightDb(Math.max(-60, level.rightDb))
      setPeakLeftDb(previous => Math.max(-60, level.leftPeakDb, previous - .5))
      setPeakRightDb(previous => Math.max(-60, level.rightPeakDb, previous - .5))
      frame = requestAnimationFrame(updateMeter)
    }
    let frame = requestAnimationFrame(updateMeter)
    return () => cancelAnimationFrame(frame)
  }, [monitoring])

  // Convert dB (-60 to 0) to percentage (0 to 100)
  const dbToPct = (db: number) => {
    if (db <= -60) return 0
    if (db >= 0) return 100
    return Math.max(0, Math.min(100, ((db + 60) / 60) * 100))
  }

  const leftPct = dbToPct(leftDb)
  const rightPct = dbToPct(rightDb)
  const peakLeftPct = dbToPct(peakLeftDb)
  const peakRightPct = dbToPct(peakRightDb)

  return (
    <div
      data-testid="audio-vu-meter"
      className="of-timeline-meter text-[10px] text-ink-300 select-none"
    >
      {/* Mute button */}
      <button
        type="button"
        data-testid="audio-master-mute-btn"
        aria-pressed={masterMuted}
        title={masterMuted ? 'Unmute Master Audio' : 'Mute Master Audio'}
        aria-label={masterMuted ? 'Unmute master' : 'Mute master'}
        onClick={() => setMasterMuted(!masterMuted)}
        className="grid place-items-center h-6 w-6 shrink-0 rounded text-ink-400 hover:text-white hover:bg-ink-800 transition-colors"
      >
        {masterMuted ? <VolumeX size={13} className="text-red-400" /> : <Volume2 size={13} />}
      </button>

      {/* Stereo Dual Meters (L & R) */}
      <div className="flex flex-1 flex-col gap-0.5">
        {/* Left Channel */}
        <div className="flex items-center gap-1">
          <span className="font-mono text-[9px] text-ink-500 w-2.5">L</span>
          <div className="relative h-1.5 flex-1 bg-ink-800 rounded-sm overflow-hidden">
            <div
              data-testid="vu-meter-left-bar"
              className={`h-full ${
                leftDb > -3 ? 'bg-red-500' : leftDb > -12 ? 'bg-amber-400' : 'bg-emerald-500'
              }`}
              style={{ width: `${leftPct}%` }}
            />
            {/* Peak hold notch */}
            <div
              className={`absolute top-0 bottom-0 w-0.5 bg-white shadow-sm ${monitoring ? '' : 'transition-[left] duration-500 ease-linear'}`}
              style={{ left: `${peakLeftPct}%` }}
            />
          </div>
        </div>

        {/* Right Channel */}
        <div className="flex items-center gap-1">
          <span className="font-mono text-[9px] text-ink-500 w-2.5">R</span>
          <div className="relative h-1.5 flex-1 bg-ink-800 rounded-sm overflow-hidden">
            <div
              data-testid="vu-meter-right-bar"
              className={`h-full ${
                rightDb > -3 ? 'bg-red-500' : rightDb > -12 ? 'bg-amber-400' : 'bg-emerald-500'
              }`}
              style={{ width: `${rightPct}%` }}
            />
            {/* Peak hold notch */}
            <div
              className={`absolute top-0 bottom-0 w-0.5 bg-white shadow-sm ${monitoring ? '' : 'transition-[left] duration-500 ease-linear'}`}
              style={{ left: `${peakRightPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Numerical Peak Display */}
      <div className="of-meter-reading font-mono text-ink-400 w-10 text-right whitespace-nowrap" data-testid="vu-meter-db-value">
        {masterMuted ? 'MUTE' : Math.max(leftDb, rightDb) <= -58 ? '-∞ dB' : `${Math.round(Math.max(leftDb, rightDb))} dB`}
      </div>

      {/* Master Volume Slider */}
      <div className="flex items-center gap-1 pl-1 border-l border-ink-800">
        <input
          type="range"
          data-testid="master-volume-slider"
          aria-label="Master volume"
          min={0}
          max={1.5}
          step={0.05}
          value={masterMuted ? 0 : masterVolume}
          onChange={(e) => {
            setMasterVolume(parseFloat(e.target.value))
            if (masterMuted) setMasterMuted(false)
          }}
          className="of-range"
        />
        <span className="font-mono text-ink-400 w-6 text-right">
          {masterMuted ? '0%' : `${Math.round(masterVolume * 100)}%`}
        </span>
      </div>
    </div>
  )
}
