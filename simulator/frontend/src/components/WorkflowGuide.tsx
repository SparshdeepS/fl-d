import { X } from 'lucide-react'
import { useLang, type Dict } from '../lib/i18n'
import './workflowGuide.css'

export type GuideStep = 'storm' | 'simulate' | 'access' | 'relief'

type Step = { id: GuideStep; title: keyof Dict; detail: keyof Dict }

const STEPS: Step[] = [
  { id: 'storm', title: 'stepStormTitle', detail: 'stepStormDetail' },
  { id: 'simulate', title: 'stepSimulateTitle', detail: 'stepSimulateDetail' },
  { id: 'access', title: 'stepAccessTitle', detail: 'stepAccessDetail' },
  { id: 'relief', title: 'stepReliefTitle', detail: 'stepReliefDetail' },
]

type Props = {
  hidden: boolean
  /** Why a step can't run right now, shown in place of its detail. */
  unavailable: Partial<Record<GuideStep, string>>
  onStep: (step: GuideStep) => void
  onDismiss: () => void
}

/** The four-step path through the simulator, shown over the map until dismissed. */
export default function WorkflowGuide({ hidden, unavailable, onStep, onDismiss }: Props) {
  const { t } = useLang()
  return (
    <section className="sim-guide" aria-labelledby="sim-guide-title" hidden={hidden}>
      <header>
        <h2 id="sim-guide-title">{t.guideTitle}</h2>
        <button type="button" onClick={onDismiss} aria-label={t.guideHide} title={t.guideHideShort}>
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <ol>
        {STEPS.map((step, i) => {
          const blocked = unavailable[step.id]
          return (
            <li key={step.id}>
              <button type="button" id={`sim-guide-${step.id}`} disabled={Boolean(blocked)} onClick={() => onStep(step.id)}>
                <span className="sim-guide-n" aria-hidden="true">{i + 1}</span>
                <span>
                  <strong>{t[step.title] as string}</strong>
                  <small>{blocked ?? (t[step.detail] as string)}</small>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
