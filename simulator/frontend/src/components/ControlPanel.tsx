import {
  CloudSun,
  CloudLightning,
  CloudRain,
  CloudRainWind,
  Droplets,
  Hourglass,
  PanelLeftClose,
  Play,
  RotateCcw,
  Square,
  Sun,
  Tornado,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react'
import type { Meta, RouteComparison, Scenario } from '../lib/api'
import { useRef, useState, type ReactNode } from 'react'
import { DURATION_RANGE, DURATION_STEP, formatRate, RAIN_RANGE } from '../lib/forecast'
import { useLang } from '../lib/i18n'
import { tripTime } from '../lib/routeSelection'
import { Panel, SectionTitle, Slider } from './ui'

const PRESET_ICON: Record<string, LucideIcon> = {
  clear: Sun,
  current: CloudSun,
  kingtide: Waves,
  thunderstorm: CloudLightning,
  '100yr': CloudRainWind,
  cat2: Wind,
  cat4: Tornado,
  memorial: CloudLightning,
  taxday: CloudRainWind,
  harvey: Tornado,
}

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
  onPreset: (key: string) => void
  playing: { k: number; n: number; t: number } | null
  onPlay: () => void
  onStop: () => void
  onCollapse: () => void
  /** Running inside EarthLab: its top bar already names the product, so skip the brand block. */
  embedded: boolean
}

export default function ControlPanel({ meta, weatherLabel, controls: committed, restoreClog, compactRoute, updating, preset, onControls, onPreset, playing, onPlay, onStop, onCollapse, embedded, eventControls }: Props) {
  const { t } = useLang()
  // Keep the value and total local during a drag. Only a completed edit needs
  // a new flood prediction, road routing, building colors and rain animation.
  const [draft, setDraft] = useState<Scenario | null>(null)
  const dragging = useRef<HTMLInputElement | null>(null)
  const controls = draft ?? committed
  const set = (k: keyof Scenario) => (v: number) => {
    const next = { ...controls, [k]: v }
    if (dragging.current) setDraft(next)
    else onControls(next)
  }
  const finish = ({ target }: { target: EventTarget }) => {
    if (dragging.current !== target) return
    dragging.current = null
    if (draft && (Object.keys(draft) as (keyof Scenario)[]).some(key => draft[key] !== committed[key])) onControls(draft)
    setDraft(null)
  }
  const total = controls.rain * controls.duration
  const nextClog = committed.clog > 0 ? 0 : restoreClog
  const scenarios = Object.entries(meta.presets).filter(([key]) => key !== 'shower')
  return (
    <Panel className="storm-console">
      <header className="flex items-center gap-2.5 border-b border-white/[0.06] px-3.5 py-2.5">
        {!embedded && (
          <div className="sim-panel-symbol">
            <Droplets className="h-4 w-4 text-white" strokeWidth={2.4} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2 id="storm-panel-title" className="text-[15px] font-semibold text-white">{t.cpTitle}</h2>
          {compactRoute ? <p className="storm-trip-time" role="status" aria-atomic="true">
            {updating ? t.impCalculating : <>{t.cpTripTime} <strong>{compactRoute.current ? tripTime(compactRoute.current.time_s) : t.noPath}</strong></>}
          </p> : <p className="text-[12px] text-slate-400">{t.cpSubtitle}</p>}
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

      <div className="space-y-4 overflow-y-auto px-3.5 py-3">
        <section>
          <SectionTitle right={<span className="font-mono text-[10.5px] text-slate-500">{preset && !draft ? t.cpPreset : t.cpCustom}</span>}>
            {t.cpParams}
          </SectionTitle>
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
            />
            <Slider
              icon={Hourglass}
              label={t.cpDuration}
              value={controls.duration}
              min={DURATION_RANGE.min}
              max={DURATION_RANGE.max}
              step={DURATION_STEP}
              display={`${controls.duration.toFixed(controls.duration < 10 ? 2 : 1).replace(/\.?0+$/, '')} h`}
              sub={t.cpTotal((total / 25.4).toFixed(1))}
              accent="#83b6dd"
              onChange={set('duration')}
            />
            <Slider
              icon={Waves}
              label={t.cpSurge}
              value={controls.surge}
              min={0}
              max={3}
              step={0.05}
              display={`+${controls.surge.toFixed(2)} m`}
              sub={`${(controls.surge * 3.281).toFixed(1)} ft`}
              accent="#6fa6b6"
              onChange={set('surge')}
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
              accent="#9dbbd5"
              onChange={(v) => set('clog')(v / 100)}
            />
          </div>
          {nextClog !== null && <button type="button" className="storm-drains"
            disabled={Boolean(draft)}
            onClick={() => onControls({ ...committed, clog: nextClog })}>
            {committed.clog > 0 ? <><Droplets size={16} aria-hidden="true" />{t.cpClearDrains}</>
              : <><RotateCcw size={16} aria-hidden="true" />{t.cpRestoreDrains(Math.round(nextClog * 100))}</>}
          </button>}
        </section>

        <section>
          <div className="storm-table">
            <div className="storm-columns"><span>{t.cpPresets}</span><span>{t.cpRainfallCol}</span></div>
            {scenarios.map(([key, p]) => {
              const Icon = PRESET_ICON[key] ?? CloudRain
              const tr = t.presets[key]
              return <button type="button" key={key} title={tr?.blurb ?? p.blurb} aria-label={tr?.label ?? p.label}
                aria-pressed={preset === key} onClick={() => onPreset(key)}>
                <Icon size={16} aria-hidden="true" /><span>{tr?.label ?? p.label}</span>
                <small>{p.rain} mm/h</small>
              </button>
            })}
          </div>
          <p className="storm-preset-note">
            {t.cpPresetNote}
          </p>
        </section>

        {eventControls}
        <button type="button" className="storm-weather" onClick={() => onPreset('current')}
          aria-label={t.cpCurrent} aria-pressed={preset === 'current'}>
          <CloudSun size={32} strokeWidth={1.35} aria-hidden="true" />
          <span>{t.cpCurrent}<strong>{weatherLabel}</strong></span>
          <i aria-hidden="true" />
        </button>

        <section>
          {playing ? (
            <button
              type="button"
              onClick={onStop}
              className="relative w-full overflow-hidden rounded-xl border border-sky-400/40 bg-sky-500/10 px-3 py-2.5 text-[13px] font-semibold text-sky-100"
            >
              <span
                className="absolute inset-y-0 left-0 bg-sky-400/20 transition-[width] duration-200"
                style={{ width: `${(playing.k / playing.n) * 100}%` }}
              />
              <span className="relative flex items-center justify-center gap-2">
                <Square className="h-3.5 w-3.5 fill-current" />
                {t.cpStop(playing.t.toFixed(1))}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onPlay}
              disabled={controls.rain === 0 && controls.surge === 0}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-3 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_24px_-8px_rgba(37,99,235,0.8)] transition hover:brightness-110 disabled:opacity-40"
            >
              <Play className="h-4 w-4 fill-current" />
              {t.cpAnimate}
            </button>
          )}
          <p className="mt-2 text-[10.5px] leading-relaxed text-slate-500">
            {t.cpAnimateNote(meta.counts.edges.toLocaleString(), meta.counts.buildings.toLocaleString())}
          </p>
        </section>
      </div>
    </Panel>
  )
}
