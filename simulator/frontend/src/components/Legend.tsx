import { Building2, Eye, EyeOff, Siren, X } from 'lucide-react'
import { ACCESS_LEGEND, WATER_LEGEND } from '../lib/colors'
import { useLang } from '../lib/i18n'
import { Panel, SectionTitle } from './ui'
import './floodMapKey.css'

type Props = {
  buildingMode: 'flood' | 'access'
  onBuildingMode: (m: 'flood' | 'access') => void
  showWater: boolean
  onShowWater: (v: boolean) => void
  onCollapse: () => void
}

export function BuildingKey({ buildingMode }: Pick<Props, 'buildingMode'>) {
  const { t } = useLang()
  const ramp = buildingMode === 'access' ? ACCESS_LEGEND : WATER_LEGEND
  return <>
    <p className="sim-layer-unit">{buildingMode === 'access' ? t.lgAccessUnit : t.lgDepthUnit}</p>
    <div className="sim-ramp">{ramp.map((step) => <div key={step.label}><i style={{ background: step.color }} /><span>{step.label === 'Dry' ? t.lgDry : step.label === 'cut off' ? t.lgCutOff : step.label}</span></div>)}</div>
  </>
}

export default function Legend({ buildingMode, onBuildingMode, showWater, onShowWater, onCollapse }: Props) {
  const { t } = useLang()
  return <Panel>
    <header className="sim-layer-header"><h2 id="layers-panel-title">{t.lgTitle}</h2><button type="button" onClick={onCollapse} aria-label={t.lgClose}><X size={18} /></button></header>
    <div className="sim-layer-content">
      <section>
        <SectionTitle>{t.lgBuildingColor}</SectionTitle>
        <div className="sim-layer-options">
          {([['flood', t.lgDepth, Building2], ['access', t.lgAccess, Siren]] as const).map(([value, label, Icon]) => <button key={value} type="button" onClick={() => onBuildingMode(value)} aria-pressed={buildingMode === value}><Icon size={16} aria-hidden="true" />{label}</button>)}
        </div>
        <BuildingKey buildingMode={buildingMode} />
      </section>
      <section>
        <SectionTitle>{t.lgGround}</SectionTitle>
        <button type="button" className="sim-water-toggle" onClick={() => onShowWater(!showWater)} aria-pressed={showWater}>
          {showWater ? <Eye size={17} aria-hidden="true" /> : <EyeOff size={17} aria-hidden="true" />} {t.lgWater(showWater)}
        </button>
        <p className="sim-layer-unit">{t.lgWaterNote}</p>
        <dl className="sim-route-key sim-water-key">
          <dt><i className="storm-key" /></dt><dd>{t.lgTrack}</dd>
          <dt><i className="runoff-key" /></dt><dd>{t.lgRunoff}</dd>
        </dl>
      </section>
      <section>
        <SectionTitle>{t.lgRouteKey}</SectionTitle>
        <dl className="sim-route-key"><dt><i className="route-current" /></dt><dd>{t.lgRoute}</dd><dt><i className="route-closed" /></dt><dd>{t.lgClosed}</dd><dt><i className="route-dry" /></dt><dd>{t.lgDryRoute}</dd></dl>
      </section>
      <p className="sim-layer-note">{t.lgNote}</p>
    </div>
  </Panel>
}
