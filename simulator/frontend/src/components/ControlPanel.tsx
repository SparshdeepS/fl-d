import {
  Check,
  CloudSun,
  CloudRain,
  Droplets,
  Hourglass,
  PanelLeftClose,
  Play,
  RotateCcw,
  Square,
  Waves,
} from 'lucide-react'
import { sameStorm, type Meta, type RouteComparison, type Scenario } from '../lib/api'
import { useRef, useState, type ReactNode } from 'react'
import { DURATION_RANGE, DURATION_STEP, formatRate, RAIN_RANGE, SURGE_RANGE } from '../lib/forecast'
import { useLang } from '../lib/i18n'
import { tripTime } from '../lib/routeSelection'
import type { StormAxis } from '../lib/stormPreview'
import { Panel, Slider } from './ui'
import './stormControls.css'

type Props = {
  eventControls: ReactNode
  meta: Meta
  weatherLabel: string
  controls: Scenario
  restoreClog: number | null
  compactRoute?: RouteComparison
  updating: boolean
  preset: string | null
  onControls: (c: Scenario) => void
  /** Building colors that follow a slider during a drag. */
  live: {
    ready: (axis: StormAxis) => void
    move: (c: Scenario, axis: StormAxis) => void
    end: (changed: boolean) => void
  }
  onPreset: (key: string) => void
  playing: { k: number; n: number; t: number } | null
  onPlay: () => void
  onStop: () => void
  onCollapse: () => void
  /** Running inside EarthLab: its top bar already names the product, so skip the brand block. */
  embedded: boolean
}

export default function ControlPanel({ meta, weatherLabel, controls: committed, restoreClog, compactRoute, updating, preset, onControls, live, onPreset, playing, onPlay, onStop, onCollapse, embedded, eventControls }: Props) {
  const { t } = useLang()
  // Keep the value and total local during a drag. The buildings follow through `live`.
  // Only a completed edit needs a full flood prediction, road routing and rain animation.
  const [draft, setDraft] = useState<Scenario | null>(null)
  const dragging = useRef<HTMLInputElement | null>(null)
  const controls = draft ?? committed
  const set = (k: StormAxis) => (v: number) => {
    const next = { ...controls, [k]: v }
    if (dragging.current) {
      setDraft(next)
      live.move(next, k)
    } else onControls(next)
  }
  const finish = ({ target }: { target: EventTarget }) => {
    if (dragging.current !== target) return
    dragging.current = null
    if (!draft) return
    const changed = !sameStorm(draft, committed)
    if (changed) onControls(draft)
    live.end(changed)
    setDraft(null)
  }
  const total = controls.rain * controls.duration
  const nextClog = committed.clog > 0 ? 0 : restoreClog
  const scenarios = Object.entries(meta.presets).filter(([key]) => key !== 'shower')
    .sort(([, a], [, b]) => a.rain - b.rain)
  const peak = Math.max(1, ...scenarios.map(([, p]) => p.rain))
  return (
    <Panel className="storm-console">
      <header className="storm-heading">
        {!embedded && (
          <div className="sim-panel-symbol">
            <Droplets className="h-4 w-4 text-white" strokeWidth={2.4} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2 id="storm-panel-title">{t.cpTitle}</h2>
          {compactRoute ? <p className="storm-trip-time" role="status" aria-atomic="true">
            {updating ? t.impCalculating : <>{t.cpTripTime} <strong>{compactRoute.current ? tripTime(compactRoute.current.time_s) : t.noPath}</strong></>}
          </p> : <p>{t.cpSubtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onCollapse}
          className="sim-view-map"
          aria-label={t.cpCollapse}
          title={t.impCollapseShort}
        >
          <PanelLeftClose className="h-4 w-4" />
          <span>{t.viewMap}</span>
        </button>
      </header>

      <div className="storm-body">
        <section aria-labelledby="rain-presets">
          <div className="storm-section-title">
            <h3 id="rain-presets">{t.cpPresets}</h3>
            <span>mm/h</span>
          </div>
          <div className="storm-table">
            {scenarios.map(([key, p]) => {
              const tr = t.presets[key]
              const label = tr?.label ?? p.label
              const selected = preset === key && !draft
              return <button type="button" key={key} title={tr?.blurb ?? p.blurb} aria-label={label}
                aria-description={`${p.rain} mm/h · ${p.duration} h`}
                aria-pressed={selected} onClick={() => onPreset(key)}>
                {selected && <Check size={13} strokeWidth={3} aria-hidden="true" />}
                <strong>{p.rain}</strong>
                <span className="storm-bar" aria-hidden="true"><i style={{ height: `${100 * p.rain / peak}%` }} /></span>
                <span>{t.cpNames[key]?.short ?? label}</span>
              </button>
            })}
          </div>
          <p className="storm-preset-note">{t.cpPresetNote}</p>
        </section>
        <section aria-labelledby="storm-parameters">
          <div className="storm-section-title">
            <h3 id="storm-parameters">{t.cpParams}</h3>
            <span>{t.cpTotal((total / 25.4).toFixed(1))}</span>
          </div>
          <div className="storm-sliders" onPointerDownCapture={event => {
            if (event.isPrimary && event.button === 0 && event.target instanceof HTMLInputElement) {
              dragging.current = event.target
              event.target.setPointerCapture(event.pointerId)
            }
          }} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onBlur={finish}>
            <Slider
              icon={CloudRain}
              label={t.cpRain}
              value={controls.rain}
              min={RAIN_RANGE.min}
              max={RAIN_RANGE.max}
              step={1}
              display={`${formatRate(controls.rain)} mm/h`}
              sub={`${(controls.rain / 25.4).toFixed(1)} in/h`}
              accent="#83b6dd"
              onChange={set('rain')}
              onReady={() => live.ready('rain')}
            />
            <Slider
              icon={Hourglass}
              label={t.cpDuration}
              value={controls.duration}
              min={DURATION_RANGE.min}
              max={DURATION_RANGE.max}
              step={DURATION_STEP}
              display={`${controls.duration} h`}
              accent="#83b6dd"
              onChange={set('duration')}
              onReady={() => live.ready('duration')}
            />
            <Slider
              icon={Waves}
              label={t.cpSurge}
              value={controls.surge}
              min={SURGE_RANGE.min}
              max={SURGE_RANGE.max}
              step={0.05}
              display={`+${controls.surge.toFixed(2)} m`}
              sub={`${(controls.surge * 3.281).toFixed(1)} ft`}
              accent="#6fa6b6"
              onChange={set('surge')}
              onReady={() => live.ready('surge')}
            />
            <Slider
              icon={Droplets}
              label={t.cpClog}
              value={controls.clog * 100}
              min={0}
              max={100}
              step={1}
              display={`${Math.round(controls.clog * 100)}%`}
              sub={t.cpClogSub}
              accent="#9ce4d4"
              onChange={(v) => set('clog')(v / 100)}
              onReady={() => live.ready('clog')}
            />
          </div>
          {nextClog !== null && <button type="button" className="storm-drains"
            disabled={Boolean(draft)}
            onClick={() => onControls({ ...committed, clog: nextClog })}>
            {committed.clog > 0 ? <><Droplets size={16} aria-hidden="true" />{t.cpClearDrains}</>
              : <><RotateCcw size={16} aria-hidden="true" />{t.cpRestoreDrains(Math.round(nextClog * 100))}</>}
          </button>}
        </section>

        {eventControls}
        <button type="button" className="storm-weather" onClick={() => onPreset('current')}
          aria-label={t.cpCurrent} aria-pressed={preset === 'current'}>
          <CloudSun size={22} strokeWidth={1.35} aria-hidden="true" />
          <span>{t.cpCurrent}<strong>{weatherLabel}</strong></span>
          <i aria-hidden="true" />
        </button>

        <section className="storm-playback">
          <button type="button" onClick={playing ? onStop : onPlay}
            disabled={!playing && controls.rain === 0 && controls.surge === 0}>
            {playing ? <><Square size={15} />{t.cpStop(playing.t.toFixed(1))}</>
              : <><Play size={15} />{t.cpAnimate}</>}
          </button>
          <p>{t.cpAnimateNote(meta.counts.edges.toLocaleString(), meta.counts.buildings.toLocaleString())}</p>
        </section>
      </div>
    </Panel>
  )
}
