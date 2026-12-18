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
    await page.locator('.battleBtn').waitFor()
    assert.equal(await page.locator('.pick').count(), 12)
    await page.locator('.pick').nth(6).click()
    assert.equal(
      await page.locator('.slots button').first().getAttribute('aria-label'),
      'Slot 1 Hare Trigger',
    )
    await page.getByText('Starter squad', { exact: true }).click()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
    const button = (name) => page.getByRole('button', { name, exact: true })
    const music = page.locator('audio')
    const waitForSong = async (name) => {
      await page.getByText('Now playing · ' + name).waitFor()
      await page.waitForFunction(() => {
        const audio = document.querySelector('audio')
        return !audio.paused && Number.isFinite(audio.duration) && audio.currentTime > 0
      })
    }

    // No media request is needed until the player interacts with the game.
    assert.equal(await music.getAttribute('src'), null)
    await button('How to play').click()
    await button('Tactics').click()
    await page.getByText('Budget your energy').waitFor()
    await button('Devnet').click()
    await page.getByText('3. Roll and play').waitFor()
    await button('First turn').click()
    await button('Guide my turn').click()
    assert.equal(await cards.count(), 6)
    assert.match(await page.locator('.coaching').innerText(), /Peck Attack|Thundercluck/)
    await page.locator('.skill.suggested').click()
    await page.locator('.foe.target').first().click()
    assert.match(await page.locator('.coaching').innerText(), /Jab Salad|Broc Rocket/)
    await page.locator('.skill.suggested').click()
    await page.locator('.foe.target').first().click()
    if (await page.locator('.skill.suggested').count()) {
      await page.locator('.skill.suggested').click()
      await page.locator('.foe.target').first().click()
    }
    await page.locator('.end .suggested').click()
    // Each impact is visible for less than half a second. Check every animation frame.
    await page.waitForFunction(() => document.querySelector('.combat .missile'))
    await page.waitForFunction(() => document.querySelector('.foe.struck'))
    await page.waitForFunction(() =>
      document.querySelector('.burst strong')?.textContent.includes('2×'),
    )
    await button('Skip').click()
    await page.getByText('Round 02').waitFor()
    assert.equal(await page.locator('.combat').count(), 0)
    await button('Arena radio').click()
    await waitForSong('Neon Overdrive')
    await button('Next song').click()
    await waitForSong('Sidewalk Shuffle')
    await music.evaluate((el) => (el.currentTime = el.duration - 0.25))
    await waitForSong('Pixel Rush')
    const volume = page.getByRole('slider', { name: 'Music volume' })
    await volume.fill('17')
    await button('Sound effects on').click()
    await button('Pause music').click()
    await button('Play music').waitFor()

    await page.reload()
    await page.locator('.pick').nth(6).click()
    await button('Quick battle').click()
    await cards.first().waitFor()
    assert.match(await cards.first().innerText(), /HARE TRIGGER/i)
    await button('Tutorial').click()
    await button('Exit tutorial').click()
    assert.equal(await music.evaluate((el) => el.paused), true)
    await button('Arena radio').click()
    await button('Sound effects off').waitFor()
    assert.equal(await volume.inputValue(), '17')
    await button('Play music').click()
    await waitForSong('Pixel Rush')
    await button('Close').click()
    await button('Enable sound effects').click()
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
    const reducedMotion = width < 600
    if (reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' })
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
      if (reducedMotion) assert.equal(await page.locator('.combat').count(), 0)
      else await page.locator('.combat').waitFor({ state: 'detached', timeout: 10000 })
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
    await page.locator('.loot').waitFor()
    const profile = await page.evaluate(() => JSON.parse(localStorage.getItem('arena.profile.v2')))
    assert.equal(profile.played, 1)
    assert.equal(profile.mastery[6], 1)
    assert.ok(profile.stars >= 5)
    await page.getByText('Play again').click()
    assert.equal(await page.locator('.ko').count(), 0)
    await page.reload()
    await button('Player rewards').click()
    await page.locator('.rewards').waitFor()
    if (profile.stars >= 30) {
      await page.locator('.frameBuy').nth(1).click()
      await page.getByText('Solar flare').waitFor()
      const purchased = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('arena.profile.v2')),
      )
      assert.equal(purchased.frame, 1)
      assert.equal(purchased.stars, profile.stars - 30)
    }
    assert.deepEqual(errors, [])
    console.log(width, turns, result, 'restarted')
    await page.close()
  }
} finally {
  await browser.close()
}
