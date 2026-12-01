import { useEffect, useMemo, useState } from 'react'
import { GitCompareArrows, Globe2, Hospital, LoaderCircle, Users } from 'lucide-react'
import { api, type SimRequest, type SimResult } from '../lib/api'
import { decodeClosures } from '../lib/floodMapGeometry'
import { useLang } from '../lib/i18n'
import { tractNeeds, type Needs, type ReliefTract } from '../lib/relief'
import { HIGH_SVI, sdgFigures } from '../lib/sdg'
import { Kpi, SectionTitle } from './ui'

type Props = {
  tracts: ReliefTract[] | null
  needs: Needs[] | null
  summary: SimResult['stats'] | null
  /** For the drains-clear comparison; omitted → no comparison button. */
  regionId?: string
  request?: SimRequest | null
  buildingTracts?: Int16Array | null
  /** Modeled buildings per tract; tracts with none are left out of the SDG figures. */
  buildingCounts?: Uint32Array | null
}

const pctStr = (x: number) => `${Math.round(x * 100)}%`

type Side = { affected: number | null; per100k: number | null; cut: number; impassableKm: number }

function side(result: SimResult, tracts: ReliefTract[] | null, assign: Int16Array | null | undefined, counts: Uint32Array | null | undefined): Side {
  const s = result.stats
  let affected: number | null = null, per100k: number | null = null
  if (tracts && assign && assign.length === result.buildings.length) {
    const f = sdgFigures(tracts, tractNeeds(tracts, assign, result.buildings, result.access, decodeClosures(result.newly_cut_off_buildings_b64)), counts ?? undefined)
    affected = f.affected
    per100k = f.per100k
  }
  return { affected, per100k, cut: s.access.newly_cut_off ?? s.access.cut_off, impassableKm: s.roads.impassable_km }
}

// Drains-clear results by request key, kept across renders and panel reopenings.
const cache = new Map<string, SimResult>()

export default function SdgPanel({ tracts, needs, summary, regionId, request, buildingTracts, buildingCounts }: Props) {
  const { t } = useLang()
  const ready = Boolean(summary && tracts && needs && needs.length === tracts.length)
  const f = ready && tracts && needs ? sdgFigures(tracts, needs, buildingCounts ?? undefined) : null
  const per100k = f?.per100k ?? null
  const cut = summary ? summary.access.newly_cut_off ?? summary.access.cut_off : null

  // Drains-clear what-if: the same request with clog = 0, run on demand and cached by request.
  const clearReq = useMemo(() => (request && request.clog > 0 ? { ...request, clog: 0 } : null), [request])
  const key = clearReq && regionId ? `${regionId}:${JSON.stringify(clearReq)}` : null
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [, setLoaded] = useState(0)
  useEffect(() => {
    if (!open || !key || !clearReq || !regionId || cache.has(key) || failed === key) return
    const controller = new AbortController()
    // Requests follow slider drags; wait for the storm to settle before asking the backend.
    const timer = window.setTimeout(() => {
      api.simulate(regionId, clearReq, controller.signal)
        .then((r) => {
          cache.set(key, r)
          if (cache.size > 20) cache.delete(cache.keys().next().value!)
          setLoaded((n) => n + 1)
        })
        .catch(() => { if (!controller.signal.aborted) setFailed(key) })
    }, 400)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [open, key, clearReq, regionId, failed])

  const clear = key ? cache.get(key) : undefined
  const now: Side | null = summary ? { affected: f?.affected ?? null, per100k, cut: cut ?? 0, impassableKm: summary.roads.impassable_km } : null
  const dry = clear ? side(clear, tracts, buildingTracts, buildingCounts) : null
  const fmt = (v: number | null, d = 0) => (v === null ? '–' : d ? v.toFixed(d) : Math.round(v).toLocaleString())
  const avoided = now?.affected != null && dry?.affected != null ? Math.max(0, Math.round(now.affected - dry.affected)) : null

  return (
    <section>
      <SectionTitle icon={Globe2}>{t.sdgTitle}</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <Kpi
          icon={Users}
          label={t.sdg1}
          tone={per100k ? 'water' : 'neutral'}
          value={per100k !== null ? per100k.toLocaleString() : '–'}
          sub={f && per100k !== null ? t.sdg1Sub(Math.round(f.affected).toLocaleString()) : ' '}
        />
        <Kpi
          icon={Hospital}
          label={t.sdg2}
          tone={cut ? 'danger' : 'neutral'}
          value={cut !== null ? cut.toLocaleString() : '–'}
          unit={t.unitBldgs}
          sub={summary ? t.sdg2Sub(summary.roads.impassable_km.toFixed(1)) : ' '}
        />
        <div className="col-span-2">
          <Kpi
            icon={Users}
            label={t.sdgWho(HIGH_SVI)}
            tone={f?.vulnFloodShare != null && f.vulnPopShare != null && f.vulnFloodShare > f.vulnPopShare ? 'warn' : 'neutral'}
            value={f?.vulnFloodShare != null ? pctStr(f.vulnFloodShare) : '–'}
            unit={t.sdgWhoUnit}
            sub={f?.vulnPopShare != null ? t.sdgWhoSub(pctStr(f.vulnPopShare)) : ' '}
          />
        </div>
      </div>

      {clearReq && regionId && summary && (
        <button
          type="button"
          onClick={() => { setFailed(null); setOpen(!open) }}
          aria-expanded={open}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-[12px] font-semibold text-slate-200 hover:bg-white/[0.06]"
        >
          <GitCompareArrows className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
          {open ? t.sdgCompareHide : t.sdgCompare}
        </button>
      )}

      {clearReq && open && summary && (
        <div className="mt-2 rounded-xl border border-white/[0.06] bg-white/[0.025] px-2.5 py-2" aria-live="polite">
          {!clear && failed !== key ? (
            <p role="status" className="flex items-center gap-1.5 text-[12px] text-slate-300">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> {t.sdgCompareLoading}
            </p>
          ) : !dry || !now ? (
            <p role="alert" className="flex flex-wrap items-center gap-2 text-[12px] text-rose-200">
              {t.sdgCompareError}
              <button type="button" onClick={() => setFailed(null)} className="rounded-lg border border-white/[0.12] px-2 py-0.5 text-slate-200 hover:bg-white/[0.06]">{t.sdgRetry}</button>
            </p>
          ) : (
            <>
              <table className="w-full text-[11.5px] tabular-nums">
                <thead>
                  <tr className="text-left text-[10.5px] text-slate-500">
                    <th className="py-1 font-medium" />
                    <th className="py-1 text-right font-medium">{t.sdgNow(Math.round(request!.clog * 100))}</th>
                    <th className="py-1 text-right font-medium">{t.sdgClear}</th>
                  </tr>
                </thead>
                <tbody className="text-slate-200">
                  {([
                    [t.sdgRowPer100k, fmt(now.per100k), fmt(dry.per100k)],
                    [t.sdgRowCut, fmt(now.cut), fmt(dry.cut)],
                    [t.sdgRowKm, fmt(now.impassableKm, 1), fmt(dry.impassableKm, 1)],
                  ] as const).map(([label, a, b]) => (
                    <tr key={label} className="border-t border-white/[0.05]">
                      <th scope="row" className="py-1 pr-2 text-left font-normal text-slate-400">{label}</th>
                      <td className="py-1 text-right font-mono">{a}</td>
                      <td className="py-1 text-right font-mono text-sky-200">{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {avoided !== null && <p className="mt-1.5 text-[12px] text-slate-300">{t.sdgAvoided(avoided.toLocaleString())}</p>}
            </>
          )}
        </div>
      )}

      <p className="mt-2 px-1 text-[10.5px] leading-snug text-slate-500">
        {t.sdgNote}
      </p>
    </section>
  )
}
