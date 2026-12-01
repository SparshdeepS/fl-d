import { useState } from 'react'
import {
  Ambulance,
  Ban,
  Brain,
  Building2,
  Car,
  ChevronDown,
  Hospital,
  MapPin,
  MousePointerClick,
  PanelRightClose,
  Route,
  ShieldCheck,
  Siren,
  TriangleAlert,
  Truck,
  Waves,
} from 'lucide-react'
import type { LonLat, Meta, RouteComparison, SimRequest, SimResult } from '../lib/api'
import type { Needs, ReliefTract } from '../lib/relief'
import { useLang } from '../lib/i18n'
import SdgPanel from './SdgPanel'
import StormPlanning from './StormPlanning'
import { Kpi, Panel, SectionTitle, Segmented, Select } from './ui'

type Props = {
  meta: Meta
  result: SimResult | null
  tracts: ReliefTract[] | null
  needs: Needs[] | null
  buildingTracts: Int16Array | null
  buildingCounts: Uint32Array | null
  request: SimRequest | null
  vehicle: string
  onVehicle: (v: string) => void
  hospital: string
  onHospital: (v: string) => void
  dest: { id?: string; lonlat?: LonLat }
  onDest: (id: string) => void
  tripEnd: LonLat | null
  onTripEnd: (point: LonLat | null) => void
  onPickEndpoint: (endpoint: 'start' | 'end') => void
  onCollapse: () => void
}

const fmtMin = (s: number) => `${(s / 60).toFixed(1)} min`
const fmtKm = (m: number) => `${(m / 1000).toFixed(1)} km`

export default function ImpactPanel({ meta, result, tracts, needs, buildingTracts, buildingCounts, request, vehicle, onVehicle, hospital, onHospital, dest, onDest, tripEnd, onTripEnd, onPickEndpoint, onCollapse }: Props) {
  const { t } = useLang()
  const s = result?.stats
  const hasStart = Boolean(dest.id || dest.lonlat)
  const r = hasStart ? (tripEnd ? result?.trip : result?.route) : undefined
  const startName = dest.lonlat ? t.impStartPin : meta.neighborhoods.find(point => point.id === dest.id)?.name ?? t.impStart
  const namedEnd = tripEnd && meta.neighborhoods.find(point => point.lon === tripEnd[0] && point.lat === tripEnd[1])
  const endName = tripEnd
    ? (namedEnd ? namedEnd.name : t.impDestPin)
    : meta.hospitals.find(point => point.id === hospital)?.name ?? t.impSelectedHospital
  const vehLabel = t.vehNames[vehicle] ?? meta.vehicles[vehicle]?.label.toLowerCase() ?? vehicle
  return (
    <Panel>
      <header className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5">
        <h2 id="impact-panel-title" className="text-[15px] font-semibold text-white">{t.impTitle}</h2>
        <button
          type="button"
          onClick={onCollapse}
          className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white"
          aria-label={t.impCollapse}
          title={t.impCollapseShort}
        >
          <PanelRightClose className="h-4 w-4" />
        </button>
      </header>
      <div className="space-y-4 overflow-y-auto px-3.5 py-3">
        <section>
          <SectionTitle icon={Route}>{t.impRoute}</SectionTitle>
          <div className="space-y-2">
            <p className="px-1 text-[12px] font-semibold text-cyan-200">{t.impFrom}</p>
            <Select icon={MapPin} label={t.impStartLabel} value={dest.id ?? (dest.lonlat ? 'custom' : '')} onChange={onDest}>
              {!hasStart && (
                <option value="" disabled className="bg-slate-900">
                  {t.impChooseStart}
                </option>
              )}
              {dest.lonlat && (
                <option value="custom" className="bg-slate-900">
                  {t.impDroppedPin} ({dest.lonlat[1].toFixed(4)}, {dest.lonlat[0].toFixed(4)})
                </option>
              )}
              {meta.neighborhoods.map((n) => (
                <option key={n.id} value={n.id} className="bg-slate-900">
                  {n.name}
                </option>
              ))}
            </Select>
            <button type="button" className="route-pick-start" onClick={() => onPickEndpoint('start')}><MapPin size={16} aria-hidden="true" /> {t.impPickStart}</button>
            <p className="px-1 text-[12px] font-semibold text-rose-200">{t.impTo}</p>
            <Select icon={Hospital} label={t.impDestLabel} value={tripEnd ? (namedEnd ? `place:${namedEnd.id}` : 'trip-pin') : hospital} onChange={id => {
              if (id === 'trip-pin') return
              if (id.startsWith('place:')) {
                const point = meta.neighborhoods.find(candidate => candidate.id === id.slice(6))
                if (point) onTripEnd([point.lon, point.lat])
              } else {
                onTripEnd(null)
                onHospital(id)
              }
            }}>
              {tripEnd && !namedEnd && <option value="trip-pin">{t.impDestPin} ({tripEnd[1].toFixed(4)}, {tripEnd[0].toFixed(4)})</option>}
              <optgroup label={t.impFacilities}>
                {meta.hospitals.map(point => <option key={point.id} value={point.id}>{point.name}</option>)}
              </optgroup>
              <optgroup label={t.impPlaces}>
                {meta.neighborhoods.map(point => <option key={point.id} value={`place:${point.id}`}>{point.name}</option>)}
              </optgroup>
            </Select>
            <button type="button" className="route-pick-start" onClick={() => onPickEndpoint('end')}><MapPin size={16} aria-hidden="true" /> {t.impPickEnd}</button>
            {tripEnd && <div className="space-y-1">
              <p className="text-xs text-slate-300">{t.impFacilityHelp}</p>
              <Select icon={Hospital} label={t.impFacilityLabel} value={hospital} onChange={onHospital}>
                {meta.hospitals.map(point => <option key={point.id} value={point.id}>{point.name}</option>)}
              </Select>
            </div>}
            <p className="flex items-center gap-1.5 px-1 text-[11px] text-slate-500">
              <MousePointerClick className="h-3.5 w-3.5" /> {t.impSelectHint}
            </p>
            <Segmented
              value={vehicle}
              onChange={onVehicle}
              options={[
                { value: 'sedan', label: t.vehCar, icon: Car, hint: '15 cm' },
                { value: 'ambulance', label: t.vehAmbulance, icon: Ambulance, hint: '30 cm' },
                { value: 'truck', label: t.vehRescue, icon: Truck, hint: '75 cm' },
              ]}
            />
            {!hasStart ? (
              <p role="status" className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-[12px] leading-snug text-slate-300">
                {t.impNoRoute}
              </p>
            ) : r ? <RouteStatus r={r} vehLabel={vehLabel} startName={startName} endName={endName} /> : !result && <p role="status" className="px-1 text-[12px] text-emerald-200">{t.impCalculating}</p>}
            {tripEnd && result?.trip && <p className="text-xs text-slate-400">{t.impSnaps(result.trip.start_snap_m, result.trip.end_snap_m)}</p>}
            {tripEnd && hasStart && result && !result.trip && <p role="status" className="text-xs text-slate-300">{t.impNoTrip}</p>}
          </div>
        </section>

        <section>
          <SectionTitle icon={Waves}>{t.impScenario}</SectionTitle>
          {result?.warnings?.map(warning => <p key={warning} className="mb-2 text-sm text-amber-200">{warning}</p>)}
          <div className="grid grid-cols-2 gap-2">
            <Kpi
              icon={Waves}
              label={t.kpiFlooded}
              tone={s && s.roads.flooded_pct > 5 ? 'water' : 'neutral'}
              value={s ? s.roads.flooded_km.toFixed(0) : '–'}
              unit="km"
              sub={s ? t.kpiFloodedSub(s.roads.flooded_pct, s.roads.total_km.toFixed(0)) : ' '}
            />
            <Kpi
              icon={Ban}
              label={t.kpiClosed(vehicle as 'sedan' | 'truck' | 'ambulance')}
              tone={s && s.roads.impassable_km > 0.5 ? 'danger' : 'neutral'}
              value={s ? s.roads.impassable_km.toFixed(1) : '–'}
              unit="km"
              sub={s ? t.kpiClosedSub(s.roads.impassable_pct) : ' '}
            />
            <Kpi
              icon={Building2}
              label={t.kpiBuildings}
              tone={s && s.buildings.flooded > 0 ? 'water' : 'neutral'}
              value={s ? s.buildings.flooded.toLocaleString() : '–'}
              sub={s ? t.kpiBuildingsSub(s.buildings.severe.toLocaleString()) : ' '}
            />
            <Kpi
              icon={Siren}
              label={t.kpiCutOff}
              tone={s && s.access.cut_off > 0 ? 'danger' : 'neutral'}
              value={s ? s.access.cut_off.toLocaleString() : '–'}
              unit={t.unitBldgs}
              sub={
                s && s.access.median_min !== null
                  ? t.kpiMedian(s.access.median_min, String(s.access.median_min_dry ?? '—'))
                  : ' '
              }
            />
          </div>
          {s?.access.newly_cut_off !== undefined && <p className="mt-2 text-xs text-slate-300">
            {t.impNewly(s.access.newly_cut_off.toLocaleString(), s.access.cut_off_dry?.toLocaleString() ?? '—')}
          </p>}
          <p className="mt-2 px-1 text-[10.5px] leading-snug text-slate-500">
            {t.impMethod}
          </p>
          {s && (
            <div className="mt-2 flex items-center justify-between rounded-lg bg-white/[0.025] px-3 py-1.5 font-mono text-[11px] text-slate-400">
              <span>
                {t.impArea} <span className="text-slate-200">{s.area_km2} km²</span>
              </span>
              <span>
                {t.impMaxDepth} <span className="text-slate-200">{s.max_depth_m} m</span>
              </span>
            </div>
          )}
        </section>

        <SdgPanel tracts={tracts} needs={needs} summary={s ?? null} regionId={meta.region.id} request={request} buildingTracts={buildingTracts} buildingCounts={buildingCounts} />

        {result?.spatial && <details className="storm-event" open>
          <summary>{t.expTitle}</summary>
          <div>
            <p>{t.expNote}</p>
            {result.spatial.areas.some(a => a.flooded_road_km > 0 || a.affected_buildings > 0) ?
              <table className="storm-areas">
                <thead><tr><th>{t.expNear}</th><th>{t.expKm}</th><th>{t.expBuildings}</th></tr></thead>
                <tbody>{result.spatial.areas.filter(a => a.flooded_road_km > 0 || a.affected_buildings > 0).map(a =>
                  <tr key={a.name}><th scope="row">{a.name}</th><td>{a.flooded_road_km.toFixed(1)}</td><td>{a.affected_buildings.toLocaleString()}</td></tr>
                )}</tbody>
              </table> : <p>{t.expNone}</p>}
          </div>
        </details>}

        <StormPlanning regionId={meta.region.id} request={request} />

        {s && s.hotspots.length > 0 && (
          <section>
            <SectionTitle icon={TriangleAlert}>{t.hotTitle}</SectionTitle>
            <p className="mb-2 text-[11px] text-slate-400">{t.hotNote}</p>
            <ul className="space-y-1.5">
              {s.hotspots.map((h) => {
                const maxKm = s.hotspots[0].flooded_km || 1
                return (
                  <li key={h.name} className="text-[12px]">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-slate-200">{h.name}</span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                        {h.flooded_km.toFixed(1)} km · {Math.round(h.max_depth_m * 100)} cm
                      </span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                      <div className="h-full rounded-full bg-sky-500/70" style={{ width: `${(h.flooded_km / maxKm) * 100}%` }}>
                        <div
                          className="h-full rounded-full bg-rose-500"
                          style={{ width: `${(h.impassable_km / Math.max(h.flooded_km, 1e-6)) * 100}%` }}
                        />
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <ModelCard meta={meta} result={result} />
      </div>
    </Panel>
  )
}

function RouteStatus({ r, vehLabel, startName, endName }: { r: RouteComparison; vehLabel: string; startName: string; endName: string }) {
  const { t } = useLang()
  if (r.status === 'blocked') {
    return (
      <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-rose-200">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-70" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
          </span>
          {t.rtNone}
        </div>
        <p className="mt-1 text-[12px] leading-snug text-rose-100/80">
          {t.rtNoTrip(startName, endName, vehLabel)}{' '}
          {r.blocked.length > 0 && t.rtUnderWater(r.blocked.length)}
        </p>
        {r.dry && <p className="mt-1.5 font-mono text-[11px] text-rose-200/60">{t.rtDryTrip}: {fmtMin(r.dry.time_s)}</p>}
      </div>
    )
  }
  const cur = r.current!
  const detour = r.status === 'detour'
  return (
    <div
      className={`rounded-xl border p-3 ${detour ? 'border-amber-400/40 bg-amber-400/10' : 'border-emerald-400/30 bg-emerald-400/[0.07]'}`}
    >
      <div className="flex items-center justify-between">
        <span className={`flex items-center gap-2 text-[13px] font-semibold ${detour ? 'text-amber-200' : 'text-emerald-200'}`}>
          {detour ? <TriangleAlert className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
          {detour ? t.rtDetour : t.rtRoute}
        </span>
        <span className="font-mono text-[15px] font-semibold tabular-nums text-white">{fmtMin(cur.time_s)} {t.rtEst}</span>
      </div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[11px] text-slate-300"><dt className="font-semibold text-cyan-200">{t.rtFrom}</dt><dd>{startName}</dd><dt className="font-semibold text-rose-200">{t.rtTo}</dt><dd>{endName}</dd></dl>
      <p className="mt-1 text-[10px] text-slate-400">{t.rtCaveat}</p>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-400">
        <span>{fmtKm(cur.length_m)}</span>
        {r.dry && (
          <span>
            {t.rtDry} {fmtMin(r.dry.time_s)} ·{' '}
            <span className={r.delay_s && r.delay_s > 20 ? 'text-amber-300' : ''}>+{((r.delay_s ?? 0) / 60).toFixed(1)} min</span>
          </span>
        )}
      </div>
      {detour && r.blocked.length > 0 && (
        <p className="mt-1 text-[11.5px] text-amber-100/70">{t.rtAvoiding(r.blocked.length)}</p>
      )}
    </div>
  )
}

function ModelCard({ meta, result }: { meta: Meta; result: SimResult | null }) {
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  const m = meta.model
  const f1 = m.classification.find((c) => c.threshold_m === 0.3)?.f1 ?? 0
  return (
    <section className="rounded-xl border border-white/[0.06] bg-white/[0.02]">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between px-3 py-2.5 text-left">
        <span className="flex items-center gap-2 text-[12px] font-semibold text-slate-200">
          <Brain className="h-4 w-4 shrink-0 text-violet-300" />
          {t.mcTitle}
        </span>
        <span className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
          {result && <span className="text-emerald-300">{Math.round(result.timing_ms.total)} ms</span>}
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      <div className="grid grid-cols-4 gap-1 border-t border-white/[0.05] px-3 py-2 text-center">
        {[
          ['R²', m.r2?.toFixed(3) ?? '—'],
          ['MAE', `${m.mae_cm} cm`],
          ['F1@30cm', f1.toFixed(3)],
          [t.mcTrees, String(m.n_trees)],
        ].map(([k, v]) => (
          <div key={k}>
            <div className="font-mono text-[12px] font-semibold text-slate-100">{v}</div>
            <div className="text-[10px] text-slate-500">{k}</div>
          </div>
        ))}
      </div>
      <p className="border-t border-white/[0.05] px-3 py-2 text-[11px] leading-snug text-slate-400">
        {t.mcBlurb(m.n_train_storms.toLocaleString())}
      </p>
      {open && (
        <div className="space-y-3 border-t border-white/[0.05] px-3 py-3 text-[11.5px] leading-relaxed text-slate-400">
          <p>
            <span className="text-slate-200">XGBoost</span>{' '}
            {t.mcDetail((m.n_train_rows / 1e6).toFixed(1), m.n_train_storms, m.teacher, m.evaluation?.n_test_storms ?? m.n_val_storms)}
            {m.evaluation ? t.mcBaseline(m.evaluation.baseline_mae_cm, m.evaluation.baseline) : t.mcEarlyStop}
          </p>
          <div>
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{t.mcDrivers}</div>
            <div className="space-y-1">
              {m.importance.slice(0, 7).map((f) => (
                <div key={f.feature} className="flex items-center gap-2">
                  <span className="w-[132px] shrink-0 truncate text-slate-300">{f.label}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full bg-violet-400/80" style={{ width: `${Math.max(2, Math.sqrt(f.share) * 100)}%` }} />
                  </div>
                  <span className="w-9 text-right font-mono text-[10.5px] tabular-nums">{(f.share * 100).toFixed(1)}%</span>
                </div>
              ))}
            </div>
          </div>
          <p className="text-[10.5px] text-slate-500">
            {t.mcSources(meta.counts.road_km, meta.counts.nodes.toLocaleString())}
          </p>
          {result && (
            <p className="font-mono text-[10.5px] text-slate-500">
              {t.mcLastRun(result.timing_ms.model, result.timing_ms.routing)}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
