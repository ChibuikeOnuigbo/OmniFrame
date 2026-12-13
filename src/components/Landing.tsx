import { ArrowRight, Box, Brush, Crosshair, Film, Github, LoaderCircle } from 'lucide-react'
import './Landing.css'

interface LandingProps {
  onEnter: () => void
  leaving?: boolean
  loading?: boolean
}

const features = [
  { icon: Brush, name: 'Masking' },
  { icon: Crosshair, name: 'Motion tracking' },
  { icon: Box, name: '3D editing' },
]

export function Landing({ onEnter, leaving = false, loading = false }: LandingProps) {
  return (
    <main
      data-testid="landing-page"
      className={`of-landing${leaving ? ' of-landing-leave' : ''}`}
    >
      <div className="of-landing-shell">
        <header className="of-landing-header">
          <div className="of-landing-wordmark">
            <span className="of-landing-mark"><Film size={17} aria-hidden="true" /></span>
            OmniFrame
          </div>
          <a
            className="of-landing-source"
            href="https://github.com/ChibuikeOnuigbo/OmniFrame"
            target="_blank"
            rel="noreferrer"
          >
            <Github size={17} aria-hidden="true" />
            GitHub
          </a>
        </header>

        <section className="of-landing-hero" aria-labelledby="landing-title">
          <div className="of-landing-copy">
            <h1 id="landing-title">
              Edit video. <span>In your browser.</span>
            </h1>
            <p>Trim clips, animate layers, and export video from a single timeline.</p>
            <button className="of-landing-cta" type="button" onClick={onEnter} disabled={leaving || loading} aria-busy={loading}>
              Open Studio
              {loading ? <LoaderCircle className="of-landing-spinner" size={17} aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}
            </button>
            <ul className="of-landing-features" aria-label="Editing tools">
              {features.map(({ icon: Icon, name }) => (
                <li key={name}><Icon size={14} aria-hidden="true" />{name}</li>
              ))}
            </ul>
          </div>

          <img
            className="of-landing-preview"
            src={`${import.meta.env.BASE_URL}assets/omniframe-studio.webp`}
            width={1280}
            height={800}
            alt="OmniFrame Studio with coastal footage in the preview and layered clips on the timeline"
          />
        </section>
      </div>
    </main>
  )
}
