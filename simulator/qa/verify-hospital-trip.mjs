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
  const errors = []
  page.setDefaultTimeout(60_000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => {
    if (r.url().endsWith('/simulate') && r.method() === 'POST') requests.push(r.postDataJSON())
  })
  // Skip the optional live weather lookup to exercise the offline fallback.
  await page.route('**/api.open-meteo.com/**', r => r.abort())
  await page.goto(atlas)
  const activate = target => touch ? target.tap() : target.click()
  await activate(page.getByRole('link', { name: 'Compare the routes' }))
  const map = page.locator('.trip-plot')
  await page.locator('.trip-map[data-view=dry]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const bounds = await map.boundingBox()
  await activate(page.getByRole('link', { name: /^Flooded/ }))
  await page.locator('.trip-closed').first().waitFor()
  assert.equal(await page.locator('.trip-closed').count(), sample.blocked.length)
  assert.deepEqual(await map.boundingBox(), bounds, 'Comparison moved the map')
  assert.equal(await page.locator('canvas, iframe').count(), 0, 'Quick view initialized the 3D simulator')
  assert.equal(requests.length, 0)

  const initial = page.waitForResponse(isSimulation)
  await activate(page.getByRole('link', { name: 'Customize storm' }))
  const frame = page.frameLocator('iframe')
  const result = await (await initial).json()
  for (const key of ['rain', 'duration', 'surge', 'clog', 'vehicle', 'dest', 'hospital']) {
    assert.equal(requests[0][key], sample[key])
  }
  assert.equal(result.route.current.time_s, sample.flooded.seconds)
  assert.equal(result.route.dry.time_s, sample.dry.seconds)
  assert.equal(result.route.blocked.length, sample.blocked.length)
  await frame.locator('#deckgl-overlay').waitFor()
  await activate(frame.getByRole('button', { name: 'Collapse storm controls' }))
  const modes = frame.locator('.sim-trip button')
  await activate(modes.first())
  await frame.locator('.sim-trip button:first-child[aria-pressed=true]').waitFor()
  assert.equal(await frame.locator('.sim-impact-strip').count(), 0)
  await activate(modes.last())
  await frame.locator('.sim-impact-strip').waitFor()
  assert.equal(requests.length, 1, 'Switching the displayed route recomputed the storm')

  await activate(frame.locator('#show-storm'))
  for (const [index, key] of ['rain', 'duration', 'surge', 'clog'].entries()) {
    const slider = frame.getByRole('slider').nth(index)
    const before = await slider.inputValue()
    const count = requests.length
    await drag(page, slider, dispatchTouch, 0.68)
    const value = await slider.inputValue()
    assert.notEqual(value, before, `No visible update to ${key} during drag`)
    assert.equal(requests.length, count, `Model ran during the ${key} drag`)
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
  assert.deepEqual(errors, [])
  console.log(`${width}×${height} passed. One initial simulation, four drags and one keyboard edit made ${requests.length} requests.`)
  await page.close()
}

try {
  await verify(1440, 900, false)
  await verify(390, 844, true)
} finally {
  await browser.close()
}
