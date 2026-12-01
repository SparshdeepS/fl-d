import { useEffect, useRef, useState } from 'react'
import { CloudDownload, LoaderCircle, MapPinned, Undo2 } from 'lucide-react'
import { fetchForecastRain, ForecastError, type ForecastRain } from '../lib/forecast'
import { useLang } from '../lib/i18n'
import type { LonLat, Meta, StormEvent } from '../lib/api'

export const MAX_TRACK_POINTS = 8
export type EventSettings = Pick<StormEvent, 'kind' | 'radius_km'>

export function insideRegion([lon, lat]: LonLat, [west, south, east, north]: number[]) {
  return lon >= west && lon <= east && lat >= south && lat <= north
}

type Props = {
  meta: Meta
  event: StormEvent | null
  settings: EventSettings
  onSettings: (settings: EventSettings) => void
  onTrack: (points: LonLat[]) => void
  onDraw: () => void
  /** Apply an NWS 72 h rainfall forecast to the scenario sliders; returns the rain and duration set. */
  onForecast?: (forecast: ForecastRain) => { rain: number; duration: number }
}

export default function EventControls({ meta, event, settings, onSettings, onTrack, onDraw, onForecast }: Props) {
  const { t, lang } = useLang()
  const [forecast, setForecast] = useState<
    | { state: 'idle' }
    | { state: 'loading' }
    | { state: 'done'; data: ForecastRain; applied: { rain: number; duration: number } }
    | { state: 'error'; reason: ForecastError['reason'] }
  >({ state: 'idle' })
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { request.current?.abort(); setForecast({ state: 'idle' }) }, [meta.region.id])
  async function loadForecast() {
    if (!onForecast) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const [west, south, east, north] = meta.region.bbox
    setForecast({ state: 'loading' })
    try {
      const data = await fetchForecastRain((south + north) / 2, (west + east) / 2, controller.signal)
      if (controller.signal.aborted) return
      setForecast({ state: 'done', data, applied: onForecast(data) })
    } catch (error) {
      if (controller.signal.aborted) return
      setForecast({ state: 'error', reason: error instanceof ForecastError ? error.reason : 'unavailable' })
    } finally {
      if (request.current === controller) request.current = null
    }
  }
  const issued = (iso: string | null) => {
    const time = iso ? new Date(iso) : null
    return time && Number.isFinite(time.getTime())
      ? time.toLocaleString(lang === 'es' ? 'es-US' : 'en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
      : t.fcUnknownTime
  }
  const points = event?.track ?? []
  const places = meta.neighborhoods.filter(p => insideRegion([p.lon, p.lat], meta.region.bbox))
  const origin = points[0]
  const originPlace = origin && places.find(p => p.lon === origin[0] && p.lat === origin[1])
  function usePlace(id: string, extend: boolean) {
    const p = places.find(item => item.id === id)
    if (!p) return
    const point: LonLat = [p.lon, p.lat]
    onTrack(extend ? [...points, point] : [point, ...points.slice(1)])
  }
  return <details className="storm-event">
    <summary>{t.evSummary} <small>{event ? t.evPoints(points.length) : t.evWholeRegion}</small></summary>
    <div>
      <label>{t.evType}<select aria-label={t.evType} value={settings.kind} onChange={e => onSettings({ ...settings, kind: e.target.value as StormEvent['kind'] })}>
        <option value="flood">{t.evFlood}</option><option value="hurricane">{t.evHurricane}</option>
      </select></label>
      <label>{t.evRadius}<select aria-label={t.evRadius} value={settings.radius_km} onChange={e => onSettings({ ...settings, radius_km: Number(e.target.value) })}>
        {[0.5, 1, 2, 3, 5, 10].map(km => <option key={km} value={km}>{km} km</option>)}
      </select></label>
      <p>{t.evNote}</p>
      {onForecast && <>
        <button type="button" onClick={loadForecast} disabled={forecast.state === 'loading'} aria-busy={forecast.state === 'loading'}>
          {forecast.state === 'loading' ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <CloudDownload size={15} aria-hidden="true" />}
          {forecast.state === 'loading' ? t.fcLoading : t.fcButton}
        </button>
        <div role="status" aria-live="polite">
          {forecast.state === 'done' && <p>
            {forecast.data.totalMm < 0.05 ? t.fcNoRain(issued(forecast.data.updateTime)) : t.fcNote(forecast.data.totalMm.toFixed(1), issued(forecast.data.updateTime))}
            {forecast.data.totalMm >= 0.05 && <> {t.fcApplied(forecast.applied.rain.toFixed(1), String(+forecast.applied.duration.toFixed(2)))}</>}
          </p>}
          {forecast.state === 'error' && <p className="storm-event-error">
            {forecast.reason === 'outside' ? t.fcErrorOutside : forecast.reason === 'invalid' ? t.fcErrorInvalid : t.fcErrorUnavailable}
          </p>}
        </div>
      </>}
      <label>{t.evOrigin}<select aria-label={t.evOrigin} value={originPlace?.id ?? (origin ? 'map' : '')} onChange={e => usePlace(e.target.value, false)}>
        <option value="" disabled>{t.evChoosePlace}</option>
        {origin && !originPlace && <option value="map">{t.evMapPoint} ({origin[1].toFixed(3)}, {origin[0].toFixed(3)})</option>}
        {places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      {event && points.length < MAX_TRACK_POINTS && <label>{t.evExtend}<select aria-label={t.evExtend} value="" onChange={e => usePlace(e.target.value, true)}>
        <option value="" disabled>{t.evChooseNext}</option>
        {places.filter(p => p.lon !== points.at(-1)?.[0] || p.lat !== points.at(-1)?.[1]).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>}
      {event && <ol aria-label={t.evPathPoints}>{points.map(([lon, lat], i) =>
        <li key={i}>{places.find(p => p.lon === lon && p.lat === lat)?.name ?? `${lat.toFixed(3)}, ${lon.toFixed(3)}`}</li>)}</ol>}
      <button type="button" onClick={onDraw}><MapPinned size={15} aria-hidden="true" />{t.evDraw}</button>
      {event && <button type="button" onClick={() => onTrack([])}><Undo2 size={14} aria-hidden="true" />{t.evUseWhole}</button>}
    </div>
  </details>
}
