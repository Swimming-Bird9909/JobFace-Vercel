const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.JOBFACE_TEST_URL || 'http://127.0.0.1:4173';
const transport = require('./preview-transport.cjs');
const routes = ['/blog/how-to-write-a-resume-summary/', '/blog/resume-bullet-point-examples/'];
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.JOBFACE_CHROME,
    ...(process.env.JOBFACE_TEST_PROXY ? {proxy: {server: process.env.JOBFACE_TEST_PROXY}} : {}) });
  try {
    const ctx = await browser.newContext({acceptDownloads: true});
    await transport(ctx, base);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({width, height:800});
      for (const [idx, route] of routes.entries()) {
        await page.goto(base + route, {waitUntil:'domcontentloaded',timeout:30000});
        if (await page.locator('#analytics-no').isVisible()) await page.click('#analytics-no');
        const cards = page.locator('.role-example');
        assert.equal(await cards.count(), 5);
        const field = page.locator(idx ? '#resume-experience' : '#resume-summary');
        const draft = 'Private sample <check> ' + width;
        for (let n = 0; n < 5; n++) {
          const card = cards.nth(n);
          const slug = await card.getAttribute('id');
          assert.equal(await card.locator('.role-actions a:last-child').getAttribute('href'),routes[1-idx]+'#'+slug);
          const jump = page.locator('.role-jump a').nth(n);
          await jump.click();
          assert.equal(new URL(page.url()).hash, '#'+slug);
          const start = card.locator('[data-draft]');
          assert((await start.boundingBox()).height >= 44);
          await start.focus();
          await page.keyboard.press('Enter');
          await page.locator('#draft-help-text').waitFor({state:'visible',timeout:5000});
          assert.equal(await page.locator('#draft-help-text').innerText(), await card.locator('.draft-question').innerText());
          assert(await field.evaluate(el=>el===document.activeElement));
          assert.equal(await field.inputValue(), n===0 ? '' : draft);
          assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth && document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth+1));
          assert(await field.evaluate(el=>el.getBoundingClientRect().top >= document.querySelector('.tool-header').getBoundingClientRect().bottom), '标题遮挡了焦点');
          if(n===0) {
            await field.fill(draft);
            await page.fill('#resume-name','Example');
            if (width===390 && !process.env.JOBFACE_TEST_URL) {
              await field.focus();
              await field.evaluate(el=>el.scrollIntoView({block:'center'}));
              await page.screenshot({path:'test-results/role-modal-'+idx+'.png'});
            }
          }
          await page.keyboard.press('Escape');
          await page.locator('#tool-dialog').waitFor({state:'hidden'});
          assert(await start.evaluate(el=>el===document.activeElement));
          if (width===390 && n===0 && !process.env.JOBFACE_TEST_URL) await card.screenshot({path:'test-results/role-card-'+idx+'.png'});
        }
        await page.locator('a.primary[data-launch]').click();
        assert.equal(await field.inputValue(),draft);
        assert.equal(await page.locator('#draft-help-text').count(),0);
        const pending = page.waitForEvent('download');
        await page.locator('#resume-form button[type=submit]').click();
        const saved = fs.readFileSync(await (await pending).path(),'utf8');
        assert(saved.includes('Private sample &lt;check&gt;'));
        assert(!saved.includes('carrier scans') && !saved.includes('fictional examples'));
        await page.keyboard.press('Escape');
      }
      console.log(width + ' 像素：五组互链、弹窗焦点、草稿保留及下载通过');
    }
    assert.deepEqual(errors, []);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
