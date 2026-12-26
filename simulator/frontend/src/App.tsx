import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Volume2, VolumeX, Droplets, HandCoins, Layers3, House, Languages, ListOrdered, LoaderCircle, CloudRain, Route, Play, Square } from 'lucide-react'
import {
  api,
  chooseRegion,
  overlaps,
  sameStorm,
  type LonLat,
  type Meta,
  type RegionInfo,
  type Roads,
  type Scenario,
  type SimRequest,
  type SimResult,
  type StormEvent,
} from './lib/api'
import { currentWeather, weatherLabel } from './lib/currentWeather'
import { decodeClosures } from './lib/floodMapGeometry'
import { readTrip } from './lib/routeSelection'
import { createScenarioQueue } from './lib/scenarioQueue'
import ControlPanel from './components/ControlPanel'
import EventControls, { insideRegion, MAX_TRACK_POINTS, type EventSettings } from './components/EventControls'
import ImpactPanel from './components/ImpactPanel'
import TripComparison from './components/TripComparison'
import Legend, { BuildingKey } from './components/Legend'
import ReliefPanel, { FOCUS_PRIORITY, type ReliefFocus } from './components/ReliefPanel'
import { assignBuildings, reliefPlan, tractNeeds, type ReliefData } from './lib/relief'
import { createStormAudio } from './lib/stormAudio'
import RainOverlay from './components/RainOverlay'
import { useLang } from './lib/i18n'
import HomeCard from './components/HomeCard'
import { CLOG_RANGE, DURATION_RANGE, fetchForecastRain, ForecastError, forecastScenario, formatRate, RAIN_RANGE, SURGE_RANGE, type ForecastRain, type ForecastState } from './lib/forecast'
import { createStormPreview, type StormAxis } from './lib/stormPreview'
import { tractBuildingCounts } from './lib/sdg'
import { buildingCentroids, nearestBuilding } from './lib/home'
import WorkflowGuide, { type GuideStep } from './components/WorkflowGuide'

type Dest = { id?: string; lonlat?: LonLat }
type Scene = {
  MapView: typeof import('./components/MapView').default
  roads: Roads
  buildings: Awaited<ReturnType<typeof api.buildings>>
}
// Prepare each geographic lookup on first use and retain it until the region changes.
function regionLookups({ mesh }: Scene['buildings'], relief: ReliefData | null) {
  const { startIndices, attributes, length } = mesh
  const positions = attributes.getPolygon.value
  let centroids: Float64Array | undefined
  let tracts: Int16Array | undefined
  let counts: Uint32Array | undefined
  return {
    get centroids() {
      return centroids ??= buildingCentroids(positions, startIndices, length)
    },
    get tracts() {
      if (!relief) return null
      return tracts ??= assignBuildings(i => {
        const offset = startIndices[i] * 3
        return [positions[offset], positions[offset + 1]]
      }, length, relief.tracts)
    },
    get counts() {
      if (!relief || !this.tracts) return null
      return counts ??= tractBuildingCounts(this.tracts, relief.tracts.length)
    },
  }
}

const BASELINE: Scenario = { rain: 0, duration: 1, surge: 0, clog: 0.1 }
const PLAY_FRAMES = 24
const STORM_RANGES = { rain: RAIN_RANGE, duration: DURATION_RANGE, surge: SURGE_RANGE, clog: CLOG_RANGE }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const smooth = (x: number) => x * x * (3 - 2 * x)

const GUIDE_KEY = 'flud.guide'
function storeGuide(open: boolean) {
  try { if (open) localStorage.removeItem(GUIDE_KEY); else localStorage.setItem(GUIDE_KEY, 'hidden') } catch { /* storage unavailable */ }
}

/** Running inside EarthLab's simulator host (an iframe). */
const EMBEDDED = window.self !== window.top
/** Zone EarthLab handed over in the query string (see EarthLab's simulator contract). */
const query = new URLSearchParams(window.location.search)
const EARTH_ZONE = query.get('name')
const EARTH_ZONE_ID = query.get('zone')
const EARTH_BBOX = (query.get('bbox') ?? '').split(',').map(Number)
/** Standalone deep link: ?region=<id>. */
const REGION_PARAM = query.get('region')

export default function App() {
  const [regions, setRegions] = useState<RegionInfo[]>([])
  const catalog = useRef<Promise<RegionInfo[]> | null>(null)
  const [region, setRegion] = useState<string | null>(null)
  const regionRef = useRef<string | null>(null)
  const [meta, setMeta] = useState<Meta | null>(null)
  const [scene, setScene] = useState<Scene | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [controls, setControls] = useState<Scenario>(BASELINE)
  /** The storm under a slider that is still being dragged. Rain and light follow it. */
  const [sliding, setSliding] = useState<Scenario | null>(null)
  const sky = sliding ?? controls
  const [preset, setPreset] = useState<string | null>(null)
  const [restoreClog, setRestoreClog] = useState<number | null>(null)
  const useInitialWeather = useRef(true)
  const [weather, setWeather] = useState<Awaited<ReturnType<typeof currentWeather>> | null>(null)
  const [dryView, setDryView] = useState(false)
  const [missingTrip, setMissingTrip] = useState(false)
  const [sound, setSound] = useState<AudioContext | null>(null)
  const stormSound = useRef<ReturnType<typeof createStormAudio> | null>(null)
  useEffect(() => {
    if (!sound) return
    stormSound.current = createStormAudio(sound, () => setSound(current => current === sound ? null : current))
    const visibility = () => {
      const action = document.hidden ? sound.suspend() : sound.resume()
      void action.catch(() => {})
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      stormSound.current?.dispose()
      stormSound.current = null
      void sound.close()
    }
  }, [sound])
  useEffect(() => {
    stormSound.current?.update(!dryView && meta?.region.id === region ? controls.rain : 0)
  }, [sound, controls.rain, meta, region, dryView])
  const toggleSound = () => {
    if (sound) { setSound(null); return }
    const context = new AudioContext()
    void context.resume().catch(() => setSound(current => current === context ? null : current))
    setSound(context)
  }
  const [vehicle, setVehicle] = useState('ambulance')
  const [hospital, setHospital] = useState('')
  const [dest, setDest] = useState<Dest>({})
  const [buildingMode, setBuildingMode] = useState<'flood' | 'access'>('flood')
  const [showWater, setShowWater] = useState(true)
  const [frame, setFrame] = useState<{ result: SimResult; request: SimRequest } | null>(null)
  const result = frame?.result ?? null
  const preview = useMemo(() => createStormPreview(api.preview), [])
  const edits = useMemo(() => createScenarioQueue(api.simulate, next => {
    setFrame(next)
    setError(null)
  }, error => {
    setError(String(error))
    preview.settle()
  }), [preview])
  const [event, setEvent] = useState<StormEvent | null>(null)
  const [eventSettings, setEventSettings] = useState<EventSettings>({ kind: 'flood', radius_km: 2 })
  const [draft, setDraft] = useState<LonLat[] | null>(null)
  const [drawMessage, setDrawMessage] = useState('')
  const playbackId = useRef(0)
  const [playing, setPlaying] = useState<{ k: number; n: number; t: number } | null>(null)
  const playingRef = useRef(false)
  const { lang, t, setLang } = useLang()
  const [panel, setPanel] = useState<'storm' | 'impact' | 'layers' | 'relief' | 'home' | null>(null)
  const [homeMode, setHomeMode] = useState(false)
  const [homeBuilding, setHomeBuilding] = useState<number | null>(null)
  const [homeMessage, setHomeMessage] = useState('')
  const [homeFly, setHomeFly] = useState<{ lon: number; lat: number; n: number; ifFar?: boolean } | null>(null)
  const [forecast, setForecast] = useState<ForecastState>({ state: 'idle' })
  const forecastRequest = useRef<AbortController | null>(null)
  const mapCenter = useRef<LonLat | null>(null)
  const [routePick, setRoutePick] = useState<'start' | 'end' | null>(null)
  const [tripEnd, setTripEnd] = useState<LonLat | null>(null)
  const [pickMessage, setPickMessage] = useState('')
  const [relief, setRelief] = useState<ReliefData | null>(null)
  const [reliefBudget, setReliefBudget] = useState(1_000_000)
  const [reliefFocus, setReliefFocus] = useState<ReliefFocus>('need')
  const [reliefHighlight, setReliefHighlight] = useState<string | null>(null)
  const [reliefLocate, setReliefLocate] = useState<{ geoid: string; n: number } | null>(null)
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 760px)').matches)
  const [guide, setGuide] = useState(() => { try { return localStorage.getItem(GUIDE_KEY) !== 'hidden' } catch { return true } })
  const panelRef = useRef<HTMLDivElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const openPanel = (next: 'storm' | 'impact' | 'layers' | 'relief' | 'home') => {
    if (next !== 'home') setHomeMode(false)
    setDraft(null)
    setRoutePick(null)
    setDryView(false)
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setPanel((current) => current === next ? null : next)
  }
  const closePanel = useCallback(() => {
    setPanel(null)
    requestAnimationFrame(() => {
      const target = returnFocus.current
      if (target?.isConnected && target !== document.body) target.focus()
      else document.getElementById('show-impact')?.focus()
    })
  }, [])
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)')
    const update = () => setCompact(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (!panel) return
    const timer = requestAnimationFrame(() => {
      if (!returnFocus.current?.isConnected || returnFocus.current === document.body) {
        returnFocus.current = document.querySelector<HTMLElement>('.sim-header [aria-expanded=true]')
      }
      panelRef.current?.querySelector<HTMLElement>('button,select,input')?.focus()
    })
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closePanel(); return }
      if (!compact || event.key !== 'Tab') return
      const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),select,input,a[href],summary,[tabindex="0"]') ?? [])
      const first = items[0], last = items.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', keydown)
    return () => { cancelAnimationFrame(timer); document.removeEventListener('keydown', keydown) }
  }, [panel, compact, closePanel])

  // Pick the region: EarthLab's zone id, else a region overlapping its bbox, else ?region=, else the default.
  useEffect(() => {
    let active = true
    catalog.current ??= api.regions()
    catalog.current
      .then((rs) => {
        if (!active) return
        setRegions(rs)
        const byParam = rs.find((r) => r.built && r.id === REGION_PARAM)
        const pick = EARTH_ZONE_ID || EARTH_BBOX.length === 4 ? chooseRegion(rs, EARTH_ZONE_ID, EARTH_BBOX) : byParam ?? chooseRegion(rs, null, [])
        if (!pick) throw new Error('No simulation region has been built yet')
        setRegion(pick.id)
      })
      .catch((e) => { if (active) setError(String(e)) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!region) return
    const load = new AbortController()
    regionRef.current = region
    forecastRequest.current?.abort()
    setForecast({ state: 'idle' })
    playbackId.current++
    playingRef.current = false
    setPlaying(null)
    setScene(null)
    setPanel(null)
    setDryView(false)
    setMeta(null)
    setFrame(null)
    setEvent(null)
    setDraft(null)
    setTripEnd(null)
    setRoutePick(null)
    setEventSettings({ kind: 'flood', radius_km: 2 })
    setError(null)
    setWeather(null)
    useInitialWeather.current = true
    const failed = (error: unknown) => {
      if (!load.signal.aborted) {
        load.abort()
        // A model response can arrive after a geometry download fails. Do not
        // let it clear the region error and leave a map that never finishes loading.
        edits.reset()
        setMeta(null)
        setError(String(error))
      }
    }
    // Model inputs only depend on the small catalog entry. Start the scenario
    // while the region's much larger geometry and the 3D renderer are loading.
    api.meta(region, load.signal)
      .then((meta) => {
        if (load.signal.aborted) return
        const { latitude, longitude } = meta.region.view
        const trip = readTrip(meta, query)
        setMissingTrip(!trip && query.has('panel') && query.has('dest') && EARTH_ZONE_ID === meta.region.id)
        setPreset(trip ? trip.preset : 'current')
        setRestoreClog(trip?.preset === null ? trip.restoreClog : null)
        setControls(trip?.controls ?? BASELINE)
        setHospital(trip?.hospital ?? meta.hospitals[0]?.id ?? '')
        setDest(trip ? { id: trip.dest } : {})
        if (trip) {
          useInitialWeather.current = false
          setVehicle(trip.vehicle)
          setGuide(false)
          setPanel(trip.panel)
        }
        setTripEnd(null)
        setRoutePick(null)
        setMeta(meta)
        // Weather is optional: don't hold the map and controls behind an external API.
        void currentWeather(latitude, longitude, load.signal).then((local) => {
          if (load.signal.aborted) return
          setWeather(local)
          if (useInitialWeather.current) setControls({ ...BASELINE, rain: local.rain })
        }).catch(() => {})
      })
      .catch(failed)
    setRelief(null)
    setReliefHighlight(null)
    setReliefLocate(null)
    // Census tracts for the Equity & Relief Priorities panel; regions without a file simply hide the panel.
    // BASE_URL keeps this working when the simulator is hosted under a sub-path (e.g. /simulator/ on Vercel).
    fetch(`${import.meta.env.BASE_URL}relief/${region}.json`, { signal: load.signal })
      .then((r) => (r.ok ? (r.json() as Promise<ReliefData>) : null))
      .then((data) => { if (!load.signal.aborted && data?.region === region) setRelief(data) })
      .catch(() => {})
    Promise.all([api.roads(region, load.signal), api.buildings(region, load.signal), import('./components/MapView')])
      .then(([roads, buildings, renderer]) => {
        if (!load.signal.aborted) setScene({ roads, buildings, MapView: renderer.default })
      })
      .catch(failed)
    return () => {
      load.abort()
      edits.reset()
      preview.reset()
      playbackId.current++
    }
  }, [region, edits, preview])

  // Tell EarthLab the simulator is usable (clears its "Connecting to simulator…" notice).
  useEffect(() => {
    if (!EMBEDDED) return
    if (error) {
      const message = error.includes('No simulation region has been built')
        ? 'No prepared simulator region is available' : 'Simulator API or region data could not load'
      window.parent.postMessage({ source: 'simulator', type: 'status', message }, '*')
    } else if (scene && meta) window.parent.postMessage({ source: 'simulator', type: 'ready' }, '*')
  }, [scene, meta, error])

  const namedStart = meta?.neighborhoods.find(point => point.id === dest.id)
  const tripStart = useMemo<LonLat | null>(() => (
    dest.lonlat ?? (namedStart ? [namedStart.lon, namedStart.lat] : null)
  ), [dest.lonlat, namedStart])
  const routeParams = useCallback(() => ({
    vehicle, hospital,
    ...(dest.lonlat ? { dest_lonlat: dest.lonlat } : { dest: dest.id }),
    ...(tripEnd && tripStart ? { trip: { start: tripStart, end: tripEnd } } : {}),
  }), [vehicle, hospital, dest, tripEnd, tripStart])

  useEffect(() => {
    if (!meta || meta.region.id !== region || playingRef.current) return
    preview.pause()
    edits.send(region, { ...controls, ...routeParams(), ...(event && { event }) })
  }, [meta, region, controls, event, routeParams, edits, preview])

  const stop = useCallback(() => {
    if (playingRef.current) playbackId.current++
    playingRef.current = false
    setPlaying(null)
  }, [])

  const play = useCallback(async () => {
    if (playingRef.current) return
    setDryView(false)
    const generation = ++playbackId.current
    edits.cancel()
    preview.pause()
    playingRef.current = true
    setPlaying({ k: 0, n: PLAY_FRAMES, t: 0 })
    const params = routeParams()
    const forRegion = regionRef.current!
    for (let k = 1; k <= PLAY_FRAMES && generation === playbackId.current; k++) {
      const f = k / PLAY_FRAMES
      const sc = {
        rain: controls.rain,
        duration: Math.max(0.1, controls.duration * f),
        surge: controls.surge * smooth(Math.min(1, f * 1.3)),
        clog: controls.clog,
      }
      const t0 = performance.now()
      try {
        const request = { ...sc, ...params, ...(event && { event: { ...event, progress: f } }) }
        const r = await api.simulate(forRegion, request)
        if (generation !== playbackId.current || regionRef.current !== forRegion) return
        setError(null)
        setFrame({ result: r, request })
        setPlaying({ k, n: PLAY_FRAMES, t: sc.duration })
      } catch (e) {
        if (generation === playbackId.current) setError(String(e))
        break
      }
      await sleep(Math.max(0, 260 - (performance.now() - t0)))
    }
    if (generation === playbackId.current) {
      playingRef.current = false
      setPlaying(null)
    }
  }, [controls, event, routeParams, edits, preview])

  function stopAndRestore() {
    stop()
    if (region) edits.send(region, { ...controls, ...routeParams(), ...(event && { event }) })
  }

  function applyTrack(track: LonLat[]) {
    stop()
    setDryView(false)
    setFrame(null)
    setEvent(track.length ? { ...eventSettings, track } : null)
  }

  function finishDrawing(apply: boolean) {
    if (apply && draft?.length) applyTrack(draft)
    setDraft(null)
    requestAnimationFrame(() => document.getElementById('show-storm')?.focus())
  }

  useEffect(() => {
    if (draft === null) return
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDraft(null)
        document.getElementById('show-storm')?.focus()
      }
    }
    document.addEventListener('keydown', cancel)
    return () => document.removeEventListener('keydown', cancel)
  }, [draft])

  // Keep input urgent; expensive map updates can yield while the slider moves.
  const deferredFrame = useDeferredValue(frame)
  const deferredResult = deferredFrame?.result ?? null
  // Once the simulation of the chosen storm reaches the map, it replaces the slider preview.
  useEffect(() => {
    if (deferredFrame && sameStorm(deferredFrame.request, controls)) preview.settle()
  }, [deferredFrame, controls, preview])
  const readySlider = (axis: StormAxis) => {
    if (!region || buildingMode !== 'flood') return
    const current = frame && sameStorm(frame.request, controls) ? frame.result.buildings : undefined
    preview.prepare(region, { ...controls, ...(event && { event }) }, axis, STORM_RANGES[axis], current)
  }
  // Rainfall is the first slider people reach for. Get it ready once the panel and first result are in.
  const stormOpen = panel === 'storm' && frame !== null
  useEffect(() => { if (stormOpen) readySlider('rain') }, [stormOpen])
  const lookups = useMemo(() => scene && regionLookups(scene.buildings, relief), [scene, relief])
  const needsTracts = panel === 'impact' || panel === 'relief'
  const buildingTracts = needsTracts && lookups ? lookups.tracts : null
  const tractCounts = needsTracts && lookups ? lookups.counts : null
  const needsResult = relief && buildingTracts && deferredResult
    && deferredResult.buildings.length === buildingTracts.length ? deferredResult : null
  const tractNeedsAll = useMemo(() => {
    if (!relief || !buildingTracts || !needsResult) return null
    return tractNeeds(relief.tracts, buildingTracts, needsResult.buildings, needsResult.access,
      decodeClosures(needsResult.newly_cut_off_buildings_b64))
  }, [relief, buildingTracts, needsResult])
  const reliefPlaces = useMemo(() => {
    if (panel !== 'relief' || !relief || !tractNeedsAll) return null
    return reliefPlan(relief.tracts, tractNeedsAll, reliefBudget, FOCUS_PRIORITY[reliefFocus]).places
  }, [panel, relief, tractNeedsAll, reliefBudget, reliefFocus])
  const severity = Math.min(1, sky.rain / 170 + (sky.surge / 3) * 0.6) * 0.85
  const mapSeverity = useDeferredValue(severity)
  // Footprint centroids, for when a tap in "Check my home" misses every building.
  const centroids = homeMode && lookups ? lookups.centroids : null
  // On desktop the card sits beside the map, so closing it any way (Escape, ✕) ends home mode.
  // On phones the card covers the map; closing it keeps the mode so the next tap checks another building.
  useEffect(() => {
    if (!compact && homeMode && panel === null) { setHomeMode(false); setHomeMessage('') }
  }, [compact, homeMode, panel])
  // A new region has different buildings and places: drop the selection and any pending camera jump.
  useEffect(() => { setHomeBuilding(null); setHomeFly(null) }, [scene])
  const onPickHome = useCallback((index: number | null, lonlat: LonLat) => {
    if (!meta || !insideRegion(lonlat, meta.region.bbox)) { setHomeMessage(t.homeOutside); return }
    const i = index ?? (centroids ? nearestBuilding(centroids, lonlat) : -1)
    if (i < 0) { setHomeMessage(t.homeOutside); return }
    setHomeMessage('')
    setHomeBuilding(i)
    // A single building is a few pixels wide at region zoom: bring it close enough to see the outline.
    if (centroids) setHomeFly((current) => ({ lon: centroids[i * 2], lat: centroids[i * 2 + 1], n: (current?.n ?? 0) + 1, ifFar: true }))
    returnFocus.current = document.getElementById('show-home')
    // Wait for the map tap's compatibility click before placing a panel under it.
    if (compact) window.setTimeout(() => setPanel('home'), 0)
    else setPanel('home')
  }, [meta, centroids, compact, t])
  const toggleHome = () => {
    if (homeMode) {
      setHomeMode(false)
      setHomeMessage('')
      if (panel === 'home') closePanel()
      return
    }
    setDraft(null)
    setRoutePick(null)
    setDryView(false)
    setHomeMode(true)
    setHomeMessage('')
    returnFocus.current = document.getElementById('show-home')
    // On phones the panel would cover the map, so open it after the first tap instead.
    setPanel(compact ? null : 'home')
  }

  const onPick = useCallback((lonlat: LonLat) => {
    if (draft !== null && meta) {
      if (!insideRegion(lonlat, meta.region.bbox)) {
        setDrawMessage(t.drawOutside)
      } else if (draft.length < MAX_TRACK_POINTS) {
        setDrawMessage('')
        setDraft([...draft, lonlat])
      }
      return
    }
    if (!meta || !insideRegion(lonlat, meta.region.bbox)) {
      setPickMessage(t.pickOutside)
      return
    }
    stop()
    setRoutePick(null)
    setDryView(false)
    setPickMessage('')
    setFrame(null)
    if (routePick === 'end') setTripEnd(lonlat)
    else setDest({ lonlat })
    returnFocus.current = document.getElementById('show-impact')
    // Wait for the map tap's compatibility click before placing controls under it.
    if (compact) window.setTimeout(() => setPanel('impact'), 0)
    else setPanel('impact')
  }, [stop, draft, meta, routePick, compact, t])

  useEffect(() => {
    if (!routePick) return
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setRoutePick(null)
      setPanel('impact')
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [routePick])

  const onControls = (c: Scenario) => {
    stop()
    setDryView(false)
    useInitialWeather.current = false
    if (controls.clog !== c.clog) setRestoreClog(c.clog === 0 ? controls.clog : null)
    setPreset(null)
    setControls(c)
  }
  const live = {
    ready: readySlider,
    move: (next: Scenario, axis: StormAxis) => {
      setDryView(false)
      setSliding(next)
      if (buildingMode === 'flood') preview.move(next[axis])
      // Response times depend on the road network, so these colors need the full simulation.
      else if (region && !playingRef.current) edits.send(region, { ...next, ...routeParams(), ...(event && { event }) })
    },
    end: (changed: boolean) => {
      setSliding(null)
      preview.release(changed)
    },
  }
  const applyForecast = (forecast: ForecastRain) => {
    const next = forecastScenario(forecast)
    // The fetch is async: merge into the latest sliders so surge, clog and any moves made meanwhile survive.
    stop()
    setDryView(false)
    useInitialWeather.current = false
    setPreset(null)
    setControls((current) => ({ ...current, ...next }))
    return next
  }
  const loadForecast = async () => {
    if (!meta) return
    forecastRequest.current?.abort()
    const controller = new AbortController()
    forecastRequest.current = controller
    const [west, south, east, north] = meta.region.bbox
    setForecast({ state: 'loading' })
    try {
      const data = await fetchForecastRain((south + north) / 2, (west + east) / 2, controller.signal)
      if (controller.signal.aborted) return
      setForecast({ state: 'done', data, applied: applyForecast(data) })
    } catch (error) {
      if (controller.signal.aborted) return
      setForecast({ state: 'error', reason: error instanceof ForecastError ? error.reason : 'unavailable' })
    } finally {
      if (forecastRequest.current === controller) forecastRequest.current = null
    }
  }
  const forecastCurrent = forecast.state !== 'done'
    || (controls.rain === forecast.applied.rain && controls.duration === forecast.applied.duration)
  const onPreset = (key: string) => {
    stop()
    setDryView(false)
    setRestoreClog(null)
    useInitialWeather.current = key === 'current' && !weather
    if (key === 'current') {
      setPreset(key)
      setControls({ ...BASELINE, rain: weather?.rain ?? 0 })
      return
    }
    const p = meta!.presets[key]
    setPreset(key)
    setControls({ rain: p.rain, duration: p.duration, surge: p.surge, clog: p.clog })
  }

  const showGuide = (open: boolean) => {
    setDryView(false)
    setGuide(open)
    storeGuide(open)
    if (open) {
      setPanel(null)
      setHomeMode(false)
      setRoutePick(null)
    }
    else requestAnimationFrame(() => document.getElementById('show-guide')?.focus())
  }
  const onGuideStep = (step: GuideStep) => {
    if (step === 'storm') openPanel('storm')
    else if (step === 'simulate') void play()
    else if (step === 'access') openPanel('impact')
    else openPanel('relief')
  }

  if (!meta || meta.region.id !== region || (error && !scene)) {
    return <Splash error={error ?? undefined} name={regions.find((r) => r.id === region)?.name} />
  }

  const wind = Math.min(1, (sky.surge / 3) * 0.8 + (sky.rain / 200) * 0.35)
  const p = preset ? meta.presets[preset] : null
  const scenarioLabel = preset === 'current'
    ? (weather ? weatherLabel(weather, lang) : t.dryBaseline)
    : (preset && (t.cpNames[preset]?.title ?? t.presets[preset]?.label)) || p?.label || t.customStorm
  const scenarioDetail = preset === 'current' ? weather?.source ?? t.weatherUnavailable : t.simulatedScenario
  const redirected = EARTH_ZONE_ID ? EARTH_ZONE_ID !== meta.region.id : Boolean(EARTH_ZONE && !overlaps(EARTH_BBOX, meta.region.bbox))

  const modal = compact && panel !== null
  const docked = !compact && panel
    ? panel === 'storm' ? 'dock-storm' : 'dock-right'
    : ''
  const guideVisible = guide && !panel && !draft && !routePick && !homeMode
  const impact = result?.stats
  const hospitalNote = result ? `${t.impSelectedHospital} · ${result.route.hospital.name}` : undefined
  const showRoute = Boolean(dest.id || dest.lonlat) && (!tripEnd || Boolean(result?.trip))
  const route = showRoute ? (tripEnd ? result?.trip : result?.route) : undefined
  const compare = route && !modal && !playing && !draft && !routePick && !homeMode &&
    !redirected && !guide && (!panel || panel === 'storm' || panel === 'impact')
  const dry = Boolean(compare && dryView)
  const clearDrains = result?.scenario.clog === 0 && (result.scenario.rain > 0 || result.scenario.surge > 0)
  const updating = frame && !sameStorm(frame.request, controls)
  return (
    <div className={`sim-shell ${panel ? 'has-panel' : ''} ${docked} ${EMBEDDED ? 'is-embedded' : ''}`}>
      <a className="sim-skip" href="#sim-map">{t.skipToMap}</a>
      <header className="sim-header" inert={modal}>
        {EMBEDDED ? <div className="sim-embed-title" title={`${scenarioLabel} · ${scenarioDetail}`}>{scenarioLabel}<span>{scenarioDetail}</span></div> : <div className="sim-brand"><img src={`${import.meta.env.BASE_URL}map/flud-logo.png`} width={28} height={28} alt="" /><span>flŭd</span><span className="sim-product">{t.appProduct}</span></div>}
        <nav aria-label={t.navPanels}>
          <button type="button" id="show-storm" aria-label={t.navStormLabel} aria-expanded={panel === 'storm'} aria-controls="sim-panel" onClick={() => openPanel('storm')}><CloudRain size={18} aria-hidden="true" /><span>{t.navStorm}<span className="sim-nav-wide">{t.navStormWide}</span></span></button>
          <button type="button" id="show-impact" aria-label={t.navImpactLabel} aria-expanded={panel === 'impact'} aria-controls="sim-panel" onClick={() => openPanel('impact')}><Route size={18} aria-hidden="true" /><span>{t.navImpact}<span className="sim-nav-wide">{t.navImpactWide}</span></span></button>
          <button type="button" aria-label={t.navLayersLabel} aria-expanded={panel === 'layers'} aria-controls="sim-panel" onClick={() => openPanel('layers')}><Layers3 size={18} aria-hidden="true" /><span><span className="sim-nav-wide">{t.navLayersWide}</span>{t.navLayers}</span></button>
          {relief && <button type="button" id="show-relief" aria-label={t.relTitle} aria-expanded={panel === 'relief'} aria-controls="sim-panel" onClick={() => openPanel('relief')}><HandCoins size={18} aria-hidden="true" /><span>{t.navRelief}<span className="sim-nav-wide">{t.navReliefWide}</span></span></button>}
          <button type="button" id="show-guide" aria-label={t.navGuideLabel} title={guideVisible ? t.guideHide : t.navGuideShow} disabled={draft !== null} aria-pressed={guideVisible} onClick={() => showGuide(!guideVisible)}><ListOrdered size={18} aria-hidden="true" /><span>{t.navGuide}</span></button>
          {typeof AudioContext !== 'undefined' && <button type="button" className="sim-nav-sound" aria-label={t.navSound} title={sound ? t.navSoundMute : t.navSoundEnable} aria-pressed={!!sound} onClick={toggleSound}>
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}<span>{t.navSoundState(!!sound)}</span>
          </button>}
          <button type="button" lang={lang === 'en' ? 'es' : 'en'} aria-label={t.langToggleLabel} title={t.langToggleLabel} onClick={() => setLang(lang === 'en' ? 'es' : 'en')}><Languages size={18} aria-hidden="true" /><span><span className="sim-nav-full">{t.langToggle}</span><span className="sim-nav-short" aria-hidden="true">{t.langToggleShort}</span></span></button>
          <button type="button" id="show-home" aria-pressed={homeMode} aria-label={homeMode ? t.homeToggleOn : t.homeToggle} title={homeMode ? t.homeToggleOn : t.homeToggle} onClick={toggleHome}><House size={18} aria-hidden="true" /><span><span className="sim-nav-full">{t.homeToggle}</span><span className="sim-nav-short" aria-hidden="true">{t.homeToggleShort}</span></span></button>
        </nav>
      </header>
      <main className="sim-stage">
        <div id="sim-map" className="sim-map" tabIndex={-1} aria-label={t.mapLabel} inert={modal}>
          {scene ? <>
            <scene.MapView key={meta.region.id} meta={meta} roads={scene.roads} buildings={scene.buildings} result={dry ? null : deferredResult} dry={dry} buildingMode={dry ? 'flood' : buildingMode} showWater={showWater} storm={event || dry ? 0 : mapSeverity} onPick={onPick} eventTrack={draft ?? event?.track} pickingTrack={draft !== null} showRoute={showRoute}
              routeResult={result} clearDrains={clearDrains} tripStart={tripStart} tripEnd={tripEnd} pickingRoute={routePick !== null}
              pickingHome={homeMode && draft === null && routePick === null} onPickHome={onPickHome} homeBuilding={homeMode || panel === 'home' ? homeBuilding : null} flyTo={homeFly} preview={preview} centerRef={mapCenter}
              relief={panel === 'relief' && reliefPlaces ? { places: reliefPlaces, highlighted: reliefHighlight, locate: reliefLocate } : null} />
            {EMBEDDED && docked === 'dock-storm' && !showRoute && !redirected && !missingTrip && impact &&
              <div className="sim-building-key"><BuildingKey buildingMode={buildingMode} /></div>}
            {!event && !dry && <RainOverlay rain={sky.rain} wind={wind} severity={severity} />}
          </> : <p className="sim-map-loading" role="status"><LoaderCircle size={16} aria-hidden="true" className="sim-spinner" />{t.mapLoading}</p>}
        </div>
        {(!EMBEDDED || redirected || missingTrip) && <div className="sim-summary" inert={modal}>
          {!EMBEDDED && regions.filter((r) => r.built).length > 1 ? (
            <select aria-label={t.regionSelect} value={meta.region.id} onChange={(event) => setRegion(event.target.value)}>
              {regions.filter((r) => r.built).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          ) : !EMBEDDED && <h1>{meta.region.name}</h1>}
          {!EMBEDDED && <p>{scenarioLabel} <span>· {scenarioDetail}</span></p>}
          {redirected && (
            <p className="sim-zone-note">{t.zoneMissing(String(EARTH_ZONE ?? EARTH_ZONE_ID), meta.region.name)}</p>
          )}
          {missingTrip && <p className="sim-zone-note" role="status">{t.tripMissing}</p>}
        </div>}
        {compare && route && <TripComparison route={route} dry={dry} clearDrains={clearDrains} onSelect={setDryView} updating={Boolean(updating && !error)} />}
        {guide && <WorkflowGuide hidden={!guideVisible} onStep={onGuideStep} onDismiss={() => showGuide(false)}
          unavailable={{
            ...(controls.rain === 0 && controls.surge === 0 && { simulate: t.guideNeedStorm }),
            ...(!relief && { relief: t.guideNoTracts }),
          }} />}
        {draft !== null && <div className="storm-draw" aria-label={t.drawLabel}>
          <p role="status">{drawMessage || (draft.length === 0 ? t.drawStart : draft.length === MAX_TRACK_POINTS ? t.drawDone : t.drawPlaced(draft.length))}</p>
          <button type="button" disabled={!draft.length} onClick={() => { setDraft(draft.slice(0, -1)); setDrawMessage('') }}>{t.drawUndo}</button>
          <button type="button" onClick={() => finishDrawing(false)}>{t.cancel}</button>
          <button className="storm-apply" type="button" disabled={!draft.length} onClick={() => finishDrawing(true)}>{t.drawApply}</button>
        </div>}
        {modal && <button type="button" className="sim-backdrop" tabIndex={-1} aria-label={t.closePanel} onClick={closePanel} />}
        {homeMode && (panel !== 'home' || homeMessage) && draft === null && !routePick && <div className="route-pick-hint" role="status">{homeMessage || t.homeHint} <button type="button" onClick={toggleHome}>{t.homeCancel}</button></div>}
        {routePick && <div className="route-pick-hint" role="status">{pickMessage || (routePick === 'start' ? t.pickStart : t.pickEnd)} <button type="button" onClick={() => { setRoutePick(null); setPanel('impact') }}>{t.cancel}</button></div>}
        {panel && <div ref={panelRef} id="sim-panel" className="sim-panel-host" role={compact ? 'dialog' : 'region'} aria-modal={compact || undefined} aria-labelledby={`${panel}-panel-title`}>
          {panel === 'storm' && <ControlPanel restoreClog={restoreClog} compactRoute={compact && !error ? route : undefined}
            updating={Boolean(updating && !playing)} weatherLabel={(weather ? weatherLabel(weather, lang) : t.weatherUnavailable)} meta={meta} controls={controls} preset={preset} onControls={onControls} live={live} onPreset={onPreset} playing={playing} onPlay={play} onStop={stopAndRestore} onCollapse={closePanel} embedded={EMBEDDED}
            eventControls={<EventControls meta={meta} event={event} settings={eventSettings} onTrack={applyTrack} forecast={forecast} forecastCurrent={forecastCurrent} onForecast={loadForecast}
              onSettings={settings => { setEventSettings(settings); if (event) { stop(); setFrame(null); setEvent({ ...event, ...settings }) } }}
              onDraw={() => { if (playingRef.current) stopAndRestore(); setPanel(null); setDrawMessage(''); setDraft([]); requestAnimationFrame(() => document.getElementById('sim-map')?.focus()) }} />} />}
          {panel === 'impact' && <ImpactPanel meta={meta} result={result} tracts={relief?.tracts ?? null} needs={tractNeedsAll} buildingTracts={buildingTracts} buildingCounts={tractCounts} request={playing ? null : frame?.request ?? null} vehicle={vehicle} onVehicle={v => { if (v !== vehicle) { stop(); setFrame(null); setVehicle(v) } }} hospital={hospital} onHospital={(id) => { stop(); setFrame(null); setHospital(id) }} dest={dest} onDest={(id) => { if (id !== 'custom') { stop(); setFrame(null); setDest({ id }) } }} tripEnd={tripEnd} onTripEnd={point => { stop(); setFrame(null); setTripEnd(point) }}
            onPickEndpoint={endpoint => {
              setRoutePick(endpoint)
              setPickMessage('')
              setPanel(null)
              requestAnimationFrame(() => document.getElementById('sim-map')?.focus())
            }} onCollapse={closePanel} />}
          {panel === 'relief' && <ReliefPanel data={relief} places={reliefPlaces} budget={reliefBudget} onBudget={setReliefBudget}
            focus={reliefFocus} onFocus={setReliefFocus} highlighted={reliefHighlight} onHighlight={setReliefHighlight}
            onLocate={(geoid) => setReliefLocate((current) => ({ geoid, n: (current?.n ?? 0) + 1 }))} onCollapse={closePanel} />}
          {panel === 'home' && meta && <HomeCard meta={meta} result={result} building={homeBuilding} hospital={hospital}
            buildingName={homeBuilding !== null && scene ? scene.buildings.name[homeBuilding] ?? null : null}
            onCheckCenter={() => { if (mapCenter.current) onPickHome(null, mapCenter.current) }}
            onJump={(lon, lat) => setHomeFly((current) => ({ lon, lat, n: (current?.n ?? 0) + 1 }))}
            onCollapse={closePanel} />}
          {panel === 'layers' && <Legend buildingMode={buildingMode} onBuildingMode={setBuildingMode} showWater={showWater} onShowWater={setShowWater} onCollapse={closePanel} />}
        </div>}
        {error && <div className="sim-error" role="alert">{error}</div>}
      </main>
      <footer className="sim-transport" inert={modal}>
        <button type="button" className="sim-play" onClick={playing ? stopAndRestore : play} disabled={draft !== null || (!playing && controls.rain === 0 && controls.surge === 0)} aria-label={playing ? t.playStopLabel : t.playLabel}>
          {playing ? <Square size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
          <span>{playing ? t.playStop : t.play}</span>
        </button>
        <div className="sim-time">
          <div><strong>{playing ? `T+${playing.t.toFixed(1)} h` : t.timeScenario(controls.duration)}</strong><span>{t.timeDetail(formatRate(controls.rain), controls.surge.toFixed(2))}</span></div>
          {playing && <progress aria-label={t.progressLabel} max={PLAY_FRAMES} value={playing.k} />}
        </div>
        {impact && !dry && !modal && !routePick && !draft && <dl className="sim-impact-strip" aria-label={t.stripLabel} aria-busy={Boolean(updating && !playing && !error)}>
          <div title={t.stripDepth}><dt aria-description={t.stripDepth}>{t.stripRoads}</dt><dd>{impact.roads.flooded_km.toLocaleString()} <span>km</span></dd></div>
          <div title={t.stripDepth}><dt aria-description={t.stripDepth}>{t.stripBuildings}</dt><dd>{impact.buildings.flooded.toLocaleString()}</dd></div>
          <div title={hospitalNote}>
            <dt aria-description={hospitalNote}>{impact.access.newly_cut_off === undefined ? t.stripCutFacility : t.stripNewlyCut}</dt>
            <dd data-zero={(impact.access.newly_cut_off ?? impact.access.cut_off) === 0}>
              {(impact.access.newly_cut_off ?? impact.access.cut_off).toLocaleString()}
            </dd>
          </div>
        </dl>}
        <p>{t.footerNote}<br /><span>{t.footerSub}</span></p>
      </footer>
    </div>
  )
}

function Splash({ error, name }: { error?: string; name?: string }) {
  const { t } = useLang()
  const missingData = error?.includes('No simulation region has been built')
  return (
    <main className="sim-splash">
      <div className="sim-splash-content">
        <Droplets size={32} aria-hidden="true" />
        <span>flŭd · {t.appProduct}</span>
        <h1>{error ? missingData ? t.splashNoData : t.splashUnavailable : t.splashOpening}</h1>
        {error ? <>
          <p>{missingData ? t.splashNoDataDetail : t.splashUnavailableDetail}</p>
          <button type="button" onClick={() => window.location.reload()}>{t.splashRetry}</button>
          <details><summary>{t.splashDetails}</summary><p>{error}</p></details>
        </> : <p role="status"><LoaderCircle size={16} className="sim-spinner" aria-hidden="true" /> {t.splashLoading(name ?? null)}</p>}
      </div>
      <p className="sim-splash-credit">{t.splashCredit}</p>
    </main>
  )
}
