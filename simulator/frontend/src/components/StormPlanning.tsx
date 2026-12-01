import { useEffect, useRef, useState } from 'react'
import type { SimRequest } from '../lib/api'
import { assess, compare, defaults, type Comparison, type Measurements, type Phase, type Settings, type StrategyID } from '../lib/stormPlanning'
import { useLang } from '../lib/i18n'
import './stormPlanning.css'

const counts = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const km = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function Amount({ label, value, max = 100, onChange }: {
  label: string; value: number; max?: number; onChange: (value: number) => void
}) {
  return <label>{label}<input type="number" inputMode="numeric" min={0} max={max} step={1} value={value}
    onChange={e => onChange(Math.min(max, Math.max(0, Math.trunc(Number(e.target.value)) || 0)))} /></label>
}

export default function StormPlanning({ regionId, request }: { regionId: string; request: SimRequest | null }) {
  const { t } = useLang()
  const [phase, setPhase] = useState<Phase>('mitigation')
  const [settings, setSettings] = useState<Settings>(defaults)
  const [selected, setSelected] = useState<StrategyID>('coordinated')
  const [solved, setSolved] = useState<{ key: string; measurements: Measurements; comparison: Comparison } | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null)
  const cache = useRef<{ key: string; value: Measurements } | null>(null)
  const active = useRef<AbortController | null>(null)
  const measurementKey = JSON.stringify([regionId, phase, request])
  const key = JSON.stringify([measurementKey, settings])
  useEffect(() => () => active.current?.abort(), [key])
  const update = <K extends keyof Settings>(field: K, value: Settings[K]) =>
    setSettings(previous => ({ ...previous, [field]: value }))

  async function run() {
    if (!request) return
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setPending(key)
    setFailed(null)
    try {
      const measurements = cache.current?.key === measurementKey ? cache.current.value :
        await assess(regionId, request, phase, controller.signal)
      if (controller.signal.aborted) return
      cache.current = { key: measurementKey, value: measurements }
      const comparison = await compare(measurements, settings, controller.signal)
      if (!controller.signal.aborted) setSolved({ key, measurements, comparison })
    } catch {
      if (!controller.signal.aborted) setFailed({ key, message: t.spFailed })
    } finally {
      if (active.current === controller) { active.current = null; setPending(null) }
    }
  }

  const result = solved?.key === key ? solved : null
  const plan = result?.comparison.strategies.find(strategy => strategy.id === selected)
  const before = result?.measurements.outcomes[0]
  return <details className="storm-planning">
    <summary>{t.spTitle}</summary>
    <div className="planning-body">
      <label>{t.spPhase}
        <select value={phase} onChange={e => setPhase(e.target.value as Phase)}>
          <option value="mitigation">{t.spMitigation}</option>
          <option value="response">{t.spResponse}</option>
        </select>
      </label>
      <details><summary>{t.spInputs}</summary>
        <div className="planning-inputs">
          <Amount label={t.spBudget} value={settings.budget} onChange={v => update('budget', v)} />
          <Amount label={t.spCrews} value={settings.crews} max={3} onChange={v => update('crews', v)} />
          <Amount label={t.spHealthBudget} value={settings.health_budget} onChange={v => update('health_budget', v)} />
          <Amount label={t.spWorksBudget} value={settings.works_budget} onChange={v => update('works_budget', v)} />
        </div>
        <p>{t.spPointsNote}</p>
        <div className="planning-inputs">
          <Amount label={t.spHealthPoints} value={settings.health_access_priority} onChange={v => update('health_access_priority', v)} />
          <Amount label={t.spWorksPoints} value={settings.works_access_priority} onChange={v => update('works_access_priority', v)} />
        </div>
        <label>{t.spInfo}
          <select value={settings.information} onChange={e => update('information', e.target.value as Settings['information'])}>
            <option value="field_reports">{t.spFieldReports}</option>
            <option value="full_model">{t.spFullModel}</option>
          </select>
        </label>
      </details>
      <button className="planning-run" type="button" onClick={run} disabled={!request || pending === key}>
        {pending === key ? t.spComparing : t.spCompare}
      </button>
      {!request && <p>{t.spWait}</p>}
      {failed?.key === key && <p role="alert">{failed.message}</p>}
      {result && plan && before && <div className="planning-result">
        <label>{t.spStrategy}
          <select value={selected} onChange={e => setSelected(e.target.value as StrategyID)}>
            {Object.entries(t.spStrategies).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <p>{selected === 'independent' ? (result.comparison.equilibrium_verified ?
          t.spIndepOk : t.spIndepNo) :
          selected === 'coordinated' ? t.spCoord :
          result.comparison.agreement ? t.spBargainYes :
          t.spBargainNo}</p>
        {plan.funded.length ? <ul className="planning-actions">{plan.funded.map(action => {
          const site = result.measurements.corridors[action.corridor]
          return <li key={site.name}><strong>{phase === 'mitigation' ? t.spDrainage : t.spPumping} · {site.name}</strong>
            <span>{t.spActionDetail(action.agency, site.length_m.toLocaleString(), action.cost)}</span>
            <span>{t.spNear(site.nearby ?? `${site.center[1].toFixed(4)}°, ${site.center[0].toFixed(4)}°`)}</span></li>
        })}</ul> : <p>{result.measurements.corridors.length ?
          t.spHold :
          t.spNoRoads}</p>}
        <table><caption>{t.spCaption}</caption>
          <thead><tr><th scope="col">{t.spMeasure}</th><th scope="col">{t.spNoWork}</th><th scope="col">{t.spWithPlan}</th></tr></thead>
          <tbody>
            <tr><th scope="row">{t.spBlocked}</th><td>{km(before.blocked_km)}</td><td>{km(plan.outcome.blocked_km)}</td></tr>
            <tr><th scope="row">{t.spCut}</th><td>{counts.format(before.cut_off)}</td><td>{counts.format(plan.outcome.cut_off)}</td></tr>
            <tr><th scope="row">{t.spDelay}</th><td>{counts.format(before.delay_minutes)}</td><td>{counts.format(plan.outcome.delay_minutes)}</td></tr>
          </tbody>
        </table>
        <p>{t.spSpend(plan.spend, settings.budget, plan.crews, settings.crews)}</p>
        <details><summary>{t.spHow}</summary>
          <p>{t.spHow1}</p>
          <p>{t.spHow2(result.measurements.offset_cm)}</p>
          <p>{t.spHow3}</p>
          <p>{t.spHow4}</p>
        </details>
      </div>}
    </div>
  </details>
}
