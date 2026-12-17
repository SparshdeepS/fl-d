/** Run against pnpm dev with node simulator/qa/verify-area-storm.mjs. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const atlas = process.env.QA_ATLAS_URL ?? 'http://127.0.0.1:5173/'
const browser = await chromium.launch({
  channel: 'chromium', executablePath: process.env.QA_CHROME_PATH, args: ['--enable-unsafe-swiftshader'],
})

async function check(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce', locale: 'en-US' })
  page.setDefaultTimeout(45_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/api.open-meteo.com/**', r => r.abort())
  await page.goto(new URL('#/simulate', atlas).href)
  const dialog = page.getByRole('dialog', { name: 'Choose an area' })
  const rows = dialog.locator('nav a')
  const marks = dialog.locator('.region-inset a')
  await rows.first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await rows.count(), 5)
  assert.equal(await marks.count(), 5)
  assert.ok(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight))
  for (let i = 0; i < 5; i++) {
    const row = rows.nth(i)
    const mark = marks.nth(i)
    assert.equal(await row.getAttribute('href'), await mark.getAttribute('href'))
    await row.focus()
    await mark.locator('.index-hot').waitFor()
    await marks.nth((i + 1) % 5).focus()
    await rows.nth((i + 1) % 5).and(dialog.locator('[data-preview=true]')).waitFor()
    assert.ok(await mark.locator('.index-hit').evaluate(e => {
      const { x, y, width, height } = e.getBoundingClientRect()
      const hit = document.elementFromPoint(x + width / 2, y + height / 2)
      return width >= 44 && height >= 44 && hit?.closest('a') === e.closest('a')
    }), 'The visible marker must be tappable and open its own area')
  }
  const first = marks.first()
  if (touch) {
    await page.setViewportSize({ width: 568, height: 320 })
    assert.ok(await dialog.evaluate(e => e.scrollHeight <= e.clientHeight), 'All five locations should fit in landscape')
    await first.locator('.index-key').tap()
    await page.setViewportSize({ width, height })
  } else await first.press('Enter')
  await page.waitForURL(url => url.hash === '#/zone/downtown-buffalo-bayou')
  const frame = page.frameLocator('iframe')
  await frame.locator('.sim-impact-strip').waitFor()
  const activate = button => touch ? button.tap() : button.click()
  await activate(frame.locator('#show-storm'))
  const presets = frame.locator('.storm-table button')
  const rates = await presets.locator('strong').allTextContents()
  const heights = await presets.locator('.storm-bar i').evaluateAll(bars => bars.map(bar => bar.getBoundingClientRect().height))
  assert.equal(rates.length, 5)
  const peak = Math.max(...rates.map(Number))
  rates.forEach((rate, i) => assert.ok(Math.abs(heights[i] / Math.max(...heights) - Number(rate) / peak) < .002))
  const storm = frame.getByRole('button', { name: 'Extreme rainfall scenario' })
  const model = page.waitForResponse(r => r.url().endsWith('/simulate') && r.request().postDataJSON()?.rain === 75)
  await activate(storm)
  const response = await model
  assert.ok(response.ok())
  assert.equal(await storm.getAttribute('aria-pressed'), 'true')
  assert.equal(await frame.getByRole('slider', { name: 'Rainfall' }).inputValue(), '75')
  assert.equal(await frame.getByRole('slider', { name: 'Rainfall' }).getAttribute('aria-valuetext'), '75 mm/h')
  assert.ok(await frame.locator('.storm-drains').evaluate(e =>
    e.getBoundingClientRect().bottom <= e.closest('.storm-body').getBoundingClientRect().bottom))
  if (!touch) {
    await frame.locator('.sim-building-key').waitFor()
    await activate(frame.locator('#show-guide'))
    await frame.locator('.sim-guide').waitFor()
    assert.equal(await frame.locator('.storm-console').count(), 0)
  } else {
    await activate(frame.locator('.sim-view-map'))
  }
  await frame.locator('.sim-impact-strip[aria-busy=false]').waitFor()
  const { stats, route } = await response.json()
  const metrics = await frame.locator('.sim-impact-strip dd').allInnerTexts()
  assert.equal(Number(metrics[0].replace(/[^\d.]/g, '')), stats.roads.flooded_km)
  assert.equal(Number(metrics[1].replace(/\D/g, '')), stats.buildings.flooded)
  assert.equal(Number(metrics[2].replace(/\D/g, '')), stats.access.newly_cut_off)
  const note = await frame.locator('.sim-impact-strip dt').last().getAttribute('aria-description')
  assert.ok(note.includes(route.hospital.name))
  await activate(frame.locator('button[lang=es]'))
  await activate(frame.locator('#show-storm'))
  if (touch) await page.setViewportSize({ width: 640, height: 360 })
  await frame.getByRole('heading', { name: 'Controles de tormenta' }).waitFor()
  assert.deepEqual(await presets.locator('strong').allTextContents(), rates)
  assert.ok(await frame.locator('.storm-table').evaluate(e => {
    const panel = e.closest('.storm-body')
    return e.getBoundingClientRect().bottom <= panel.getBoundingClientRect().bottom &&
      panel.scrollWidth <= panel.clientWidth
  }), 'Spanish presets should fit without scrolling, even in landscape')
  await activate(frame.locator('.sim-view-map'))
  assert.equal(await frame.locator('#show-storm').getAttribute('aria-expanded'), 'false')
  assert.deepEqual(errors, [])
  console.log(`${width}×${height} passed. Map links, rainfall scale, storm selection and hospital access count verified.`)
  await page.close()
}

try {
  await check(1280, 720, false)
  await check(390, 844, true)
} finally {
  await browser.close()
}
