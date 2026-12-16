import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
})
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(process.env.APP_URL || 'http://localhost:5173')
    const cards = page.locator('.fighter')
    await cards.first().waitFor()
    assert.equal(await cards.count(), 6)
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
    await page.locator('.skill').first().click()
    await page.locator('.foe.target').first().click()
    await page.getByText('Undo move').click()
    assert.equal(await page.locator('.order').count(), 0)
    await page.getByText('Heroes', { exact: true }).click()
    await page.locator('.gallery button').nth(1).click()
    assert.equal(await page.locator('.detail').count(), 4)
    await page.locator('.close').click()
    await page.locator('.wallet').click()
    await page.locator('dialog .primary').click()
    await page.getByText('No Solana wallet detected.', { exact: false }).waitFor()
    await page.locator('.close').click()
    let turns = 0
    while (!(await page.locator('dialog[open]').count())) {
      assert.ok(++turns <= 20)
      for (let n = 0; n < 3; n++) {
        const basic = page.locator('.skill').first()
        if ((await basic.getAttribute('aria-disabled')) === 'true') break
        await basic.click()
        if (!(await page.locator('.foe.target').count())) break
        await page.locator('.foe.target').first().click()
      }
      await page.locator('.end .primary').click()
      await page.waitForFunction(
        (r) =>
          document.querySelector('dialog[open]') ||
          (!document.querySelector('.spinner') &&
            Number(document.querySelector('.turn div').textContent.slice(-2)) > r),
        turns,
      )
    }
    const result = await page.locator('h2').innerText()
    assert.match(result, /Victory|Defeat|Draw/i)
    await page.getByText('Play again').click()
    assert.equal(await page.locator('.ko').count(), 0)
    assert.deepEqual(errors, [])
    console.log(width, turns, result, 'restarted')
    await page.close()
  }
} finally {
  await browser.close()
}
