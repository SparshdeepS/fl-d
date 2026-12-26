/** With the integrated app running, run "npm run verify:trip" in simulator/qa. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const atlas = process.env.QA_ATLAS_URL ?? 'http://127.0.0.1:5173/'
const sample = JSON.parse(await readFile(new URL('../../apps/web/src/features/landing/hospital.json', import.meta.url)))
const browser = await chromium.launch({
  channel: 'chromium', executablePath: process.env.QA_CHROME_PATH, args: ['--enable-unsafe-swiftshader'],
})
const isSimulation = r => r.url().endsWith('/simulate') && r.request().method() === 'POST'

async function drag(page, slider, dispatchTouch, fraction) {
  await slider.scrollIntoViewIfNeeded()
  const { x, y, width, height } = await slider.boundingBox()
  const cy = y + height / 2
  if (dispatchTouch) await dispatchTouch('touchStart', x + 10, cy)
  else {
    await page.mouse.move(x + 10, cy)
    await page.mouse.down()
  }
  for (let i = 1; i <= 36; i++) {
    const cx = x + 10 + (width * fraction - 10) * i / 36
    if (dispatchTouch) await dispatchTouch('touchMove', cx, cy)
    else await page.mouse.move(cx, cy)
  }
}

async function verify(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  const session = touch && await page.context().newCDPSession(page)
  const dispatchTouch = session && ((type, x, y) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
  }))
  const requests = []
  const previews = []
  const errors = []
  page.setDefaultTimeout(60_000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => {
    if (r.url().endsWith('/simulate') && r.method() === 'POST') requests.push(r.postDataJSON())
    if (r.url().endsWith('/preview') && r.method() === 'POST') previews.push(r.postDataJSON())
  })
  // Skip the optional live weather lookup to exercise the offline fallback.
  await page.route('**/api.open-meteo.com/**', r => r.abort())
  await page.goto(atlas)
  await page.locator('.landing-intro .trip-plot').waitFor()
  assert.equal(await page.locator('.trip-terrain img').count(), 2, 'The home screen should load only streets and floodwater')
  const activate = target => touch ? target.tap() : target.click()
  await activate(page.getByRole('button', { name: 'Try the simulator' }))
  await page.waitForFunction(() => {
    const link = [...document.querySelectorAll('#landing-houston a')].find(a => a.textContent.includes('Open flŭd'))
    const { top, bottom } = link.getBoundingClientRect()
    return top >= 0 && bottom <= innerHeight
  })
  await page.goto(new URL('#/hospital', atlas).href)
  const map = page.locator('.trip-plot')
  await page.locator('.trip-map[data-view=dry]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const bounds = await map.boundingBox()
  await activate(page.getByRole('link', { name: /^Flooded/ }))
  await page.locator('.trip-closed').first().waitFor()
  assert.equal(await page.locator('.trip-closed').count(), sample.flooded.blocked.length)
  assert.deepEqual(await map.boundingBox(), bounds, 'Comparison moved the map')
  await activate(page.getByRole('link', { name: /^Clear drains/ }))
  await page.locator('.trip-map[data-view=clear-drains]').waitFor()
  assert.equal(await page.locator('.trip-closed').count(), sample['clear-drains'].blocked.length)
  assert.deepEqual(await map.boundingBox(), bounds, 'Drainage comparison moved the map')
  assert.match(await page.locator('.trip-outcome').textContent(), /3 min 2 s faster/)
  await activate(page.locator('.trip-access summary'))
  assert.match(await page.locator('.trip-access').innerText(), /11,087 fewer buildings/)
  await activate(page.getByRole('link', { name: 'Choose an area' }))
  await activate(page.getByRole('button', { name: 'Close area selection' }))
  await page.locator('.trip-map[data-view=clear-drains]').waitFor()
  assert.ok(await page.locator('.trip-access').evaluate(el => el.open))
  await activate(page.locator('.trip-access summary'))
  const mode = touch ? 'clear-drains' : 'flooded'
  const alternate = touch ? 'flooded' : 'clear-drains'
  if (!touch) await activate(page.getByRole('link', { name: /^Flooded/ }))
  assert.equal(await page.locator('canvas, iframe').count(), 0, 'Quick view initialized the 3D simulator')
  assert.equal(requests.length, 0)

  const initial = page.waitForResponse(isSimulation)
  await activate(page.getByRole('link', { name: 'Customize storm' }))
  const frame = page.frameLocator('iframe')
  const result = await (await initial).json()
  for (const key of ['rain', 'duration', 'surge', 'vehicle', 'dest', 'hospital']) {
    assert.equal(requests[0][key], sample[key])
  }
  const verifyScenario = (data, view) => {
    assert.equal(data.scenario.clog, view === 'flooded' ? sample.clog : 0)
    assert.equal(data.route.current.time_s, sample[view].seconds)
    assert.equal(data.route.current.length_m, sample[view].meters)
    assert.equal(data.route.dry.time_s, sample.dry.seconds)
    assert.equal(data.route.blocked.length, sample[view].blocked.length)
    assert.equal(data.stats.access.newly_cut_off, sample[view].newlyCutOff)
    assert.equal(data.stats.buildings.total, sample.buildings)
  }
  verifyScenario(result, mode)
  await frame.locator('#deckgl-overlay').waitFor()
  const duration = frame.locator(touch ? '.storm-trip-time strong' : '.sim-trip button:last-child strong')
  const times = { flooded: '6 min 45 s', 'clear-drains': '3 min 43 s' }
  await duration.filter({ hasText: times[mode] }).waitFor()
  const changed = page.waitForResponse(isSimulation)
  await activate(frame.locator('.storm-drains'))
  verifyScenario(await (await changed).json(), alternate)
  await duration.filter({ hasText: times[alternate] }).waitFor()
  assert.deepEqual(requests[1], { ...requests[0], clog: touch ? sample.clog : 0 })
  await activate(frame.locator('.storm-drains'))
  await duration.filter({ hasText: times[mode] }).waitFor()
  assert.equal(requests.length, 2, 'Restoring the previous drainage setting recomputed the storm')
  await activate(frame.getByRole('button', { name: 'Collapse storm controls' }))
  const modes = frame.locator('.sim-trip button')
  await activate(modes.first())
  await frame.locator('.sim-trip button:first-child[aria-pressed=true]').waitFor()
  assert.equal(await frame.locator('.sim-impact-strip').count(), 0)
  await activate(modes.last())
  await frame.locator('.sim-impact-strip').waitFor()
  assert.equal(requests.length, 2, 'Switching the displayed route recomputed the storm')

  await activate(frame.locator('#show-storm'))
  for (const [index, key] of ['rain', 'duration', 'surge', 'clog'].entries()) {
    const slider = frame.getByRole('slider').nth(index)
    const before = await slider.inputValue()
    const count = requests.length
    // Drain blockage changes no rain or light, so any change on the map is building color.
    const map = !touch && key === 'clog' && frame.locator('#deckgl-overlay')
    const still = map && await map.screenshot()
    await drag(page, slider, dispatchTouch, 0.68)
    const value = await slider.inputValue()
    assert.notEqual(value, before, `No visible update to ${key} during drag`)
    assert.equal(requests.length, count, `Model ran during the ${key} drag`)
    const asked = previews.filter(preview => preview.axis === key).flatMap(({ values, ...storm }) => values.map(value => JSON.stringify({ ...storm, value })))
    assert.ok(asked.length > 0, `No preview for the ${key} drag`)
    assert.equal(new Set(asked).size, asked.length, `The ${key} preview asked for the same depths twice`)
    if (map) {
      const deadline = Date.now() + 10_000
      while (still.equals(await map.screenshot())) assert.ok(Date.now() < deadline, 'Buildings did not follow the slider')
      assert.equal(requests.length, count)
    }
    const response = page.waitForResponse(isSimulation)
    if (dispatchTouch) await dispatchTouch('touchEnd')
    else await page.mouse.up()
    assert.ok((await response).ok())
    assert.equal(requests.length, count + 1)
    assert.equal(requests.at(-1)[key], Number(value) / (key === 'clog' ? 100 : 1))
  }
  const rain = frame.getByRole('slider').first()
  const next = page.waitForResponse(isSimulation)
  await rain.press('ArrowRight')
  assert.ok((await next).ok())
  assert.equal(requests.at(-1).rain, Number(await rain.inputValue()))
  await activate(page.locator('.sim-back'))
  await page.locator(`.trip-map[data-view=${mode}]`).waitFor()
  assert.deepEqual(errors, [])
  console.log(`${width}×${height} passed. Two drainage settings, a cached restore, four drags and one keyboard edit made ${requests.length} requests.`)
  await page.close()
}

async function verifyMapFailure() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(15_000)
  const model = Promise.withResolvers()
  const release = Promise.withResolvers()
  const requestFailed = page.waitForEvent('requestfailed', r => r.url().endsWith('/simulate'))
  await page.route('**/api.open-meteo.com/**', route => route.abort())
  await page.route('**/api/regions/*/simulate', async route => {
    model.resolve()
    await release.promise
    await route.continue()
  })
  await page.route('**/api/regions/*/roads', async route => {
    await model.promise
    await route.fulfill({ status: 503, body: 'Road geometry unavailable' })
  })
  try {
    await page.goto(new URL('#/hospital/clear-drains/storm', atlas).href)
    const offline = page.getByRole('link', { name: 'Offline example' })
    await offline.waitFor()
    release.resolve()
    await requestFailed
    await page.frameLocator('iframe').locator('.sim-splash button').waitFor()
    await offline.click()
    await page.locator('.trip-map[data-view=clear-drains]').waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    console.log('Geometry failure cancelled the model and preserved the clear-drains fallback.')
  } finally {
    release.resolve()
    await page.close()
  }
}

try {
  await verifyMapFailure()
  await verify(1440, 900, false)
  await verify(390, 844, true)
} finally {
  await browser.close()
}
