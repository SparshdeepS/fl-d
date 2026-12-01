import { Droplets, Hospital, House, MapPin, ShieldCheck, TriangleAlert, X } from 'lucide-react'
import { CUT_OFF, type Meta, type SimResult } from '../lib/api'
import { cmToInches, riskLevel, type RiskLevel } from '../lib/home'
import { useLang } from '../lib/i18n'
import { Kpi, Panel, SectionTitle, Select } from './ui'

type Props = {
  meta: Meta
  result: SimResult | null
  /** Selected building index, or null before the first tap. */
  building: number | null
  buildingName: string | null
  hospital: string
  onJump: (lon: number, lat: number) => void
  onCollapse: () => void
}

const RISK_TONE: Record<RiskLevel, 'neutral' | 'water' | 'warn' | 'danger'> = {
  dry: 'neutral',
  minor: 'water',
  flooded: 'warn',
  deep: 'danger',
}

/** "Check my home": modeled depth, risk, hospital access and simple actions for one building. */
export default function HomeCard({ meta, result, building, buildingName, hospital, onJump, onCollapse }: Props) {
  const { t } = useLang()
  const hospitalName = meta.hospitals.find((h) => h.id === hospital)?.name ?? t.impSelectedHospital
  const valid = result !== null && building !== null && building >= 0 && building < result.buildings.length
  const depthCm = valid ? result.buildings[building] ?? 0 : null
  const risk = depthCm !== null ? riskLevel(depthCm) : null
  const access = valid ? result.access[building] : undefined
  const cut = access === CUT_OFF

  return (
    <Panel>
      <header className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5">
        <h2 id="home-panel-title" className="text-[15px] font-semibold text-white">{t.homeTitle}</h2>
        <button
          type="button"
          onClick={onCollapse}
          className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white"
          aria-label={t.homeClose}
          title={t.homeClose}
        >
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="space-y-4 overflow-y-auto px-3.5 py-3">
        {!result ? (
          <div role="status" className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
            <p className="text-[13px] font-semibold text-slate-200">{t.homeRunFirst}</p>
            <p className="mt-1 text-[12px] leading-snug text-slate-400">{t.homeRunFirstDetail}</p>
          </div>
        ) : !valid ? (
          <p role="status" className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-[12px] leading-snug text-slate-300">
            {t.homePickPrompt}
          </p>
        ) : (
          <section aria-live="polite">
            <SectionTitle icon={House}>{buildingName ?? t.homeBuilding}</SectionTitle>
            <div className="grid grid-cols-2 gap-2">
              <Kpi
                icon={Droplets}
                label={t.homeDepth}
                tone={RISK_TONE[risk!]}
                value={Math.round(depthCm!).toLocaleString()}
                unit="cm"
                sub={t.homeDepthSub(cmToInches(depthCm!).toFixed(1))}
              />
              <Kpi
                icon={risk === 'dry' ? ShieldCheck : TriangleAlert}
                label={t.homeRisk}
                tone={RISK_TONE[risk!]}
                value={t.homeRiskNames[risk!]}
                sub=" "
              />
              <div className="col-span-2">
                <Kpi
                  icon={Hospital}
                  label={t.homeAccess}
                  tone={cut ? 'danger' : 'neutral'}
                  value={access === undefined ? '–' : cut ? t.homeCutOff : t.homeReachable}
                  sub={access === undefined ? ' ' : cut ? t.homeAccessSub(hospitalName) : t.homeAccessMin((access / 10).toFixed(1), hospitalName)}
                />
              </div>
            </div>
            <h3 className="mb-1.5 mt-3 text-[12px] font-semibold text-slate-300">{t.homeActions}</h3>
            <ul className="space-y-1 text-[12px] leading-snug text-slate-300">
              {t.homeActionList[risk!].map((line) => (
                <li key={line} className="flex gap-2">
                  <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-slate-400" />
                  {line}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <Select
            icon={MapPin}
            label={t.homeJump}
            value=""
            onChange={(id) => {
              const place = meta.neighborhoods.find((p) => p.id === id)
              if (place) onJump(place.lon, place.lat)
            }}
          >
            <option value="" disabled className="bg-slate-900">{t.homeJumpPlaceholder}</option>
            {meta.neighborhoods.map((n) => (
              <option key={n.id} value={n.id} className="bg-slate-900">{n.name}</option>
            ))}
          </Select>
        </section>

        <p className="px-1 text-[10.5px] leading-snug text-slate-500">{t.homeDisclaimer}</p>
      </div>
    </Panel>
  )
}
