/** Run "pnpm --filter web demo:offline" first. No server or region assets required. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const file = new URL('../../output/Flud-judge-demo.html', import.meta.url)
const browser = await chromium.launch({ channel: 'chromium', executablePath: process.env.QA_CHROME_PATH })
try {
  for (const [width, height] of [[1440, 900], [390, 844], [320, 640]]) {
    const page = await browser.newPage({
      viewport: { width, height }, javaScriptEnabled: false, offline: true, reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(5000)
    const remote = []
    page.on('request', request => { if (/^https?:/.test(request.url())) remote.push(request.url()) })
    await page.goto(file.href)
    assert.equal(await page.locator('script, iframe, canvas').count(), 0)
    for (const [mode, label, time] of [
      ['dry', 'Dry roads', '1 min 51 s'], ['flooded', 'Flooded', '6 min 45 s'],
      ['clear-drains', 'Clear drains', '3 min 43 s'], ['dry', 'Dry roads', '1 min 51 s'],
    ]) {
      const visible = page.locator('.hospital-trip:visible')
      if (!await visible.locator(`[data-mode="${mode}"][aria-current]`).count()) {
        await visible.getByRole('link', { name: new RegExp('^' + label) }).click()
      }
      await visible.locator(`.trip-map[data-view="${mode}"]`).waitFor()
      assert.equal(await visible.count(), 1)
      assert.equal(await visible.locator('[aria-current] strong').textContent(), time)
      assert.equal(await visible.locator('[data-layer]').count(), 2)
      assert.ok(await visible.locator('[data-layer]').evaluateAll(elements =>
        elements.every(element => getComputedStyle(element).backgroundImage.startsWith('url("data:image/webp'))))
      assert.ok(await page.locator('html').evaluate(root => root.scrollWidth <= root.clientWidth))
      if (mode === 'clear-drains') {
        await visible.locator('summary').click()
        await visible.getByText(/11,087 fewer buildings/).waitFor()
      }
    }
    assert.deepEqual(remote, [])
    console.log(`${width}×${height} passed with JavaScript and network access off.`)
    await page.close()
  }
} finally {
  await browser.close()
}
