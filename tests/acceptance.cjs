// 使用真实浏览器验收下载；统计替身只测试参数，不代表服务端已收到事件。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const sharp = require('sharp');
const previewTransport = require('./preview-transport.cjs');
const base = process.env.JOBFACE_TEST_URL || 'http://127.0.0.1:4173';
const root = path.resolve(__dirname, '..');
const urls = [...fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(x => new URL(x[1]).pathname);
async function visit(page, url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }); }
    catch (error) { if (attempt === 2) throw error; }
  }
}
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.JOBFACE_CHROME ? { executablePath: process.env.JOBFACE_CHROME } : {}), ...(process.env.JOBFACE_TEST_PROXY ? { proxy: { server: process.env.JOBFACE_TEST_PROXY } } : {}) });
  try {
    const nojs = await browser.newContext({ javaScriptEnabled: false });
    await previewTransport(nojs, base);
    const page = await nojs.newPage();
    for (const url of urls) {
      const response = await visit(page, base + url);
      assert.equal(response.status(), 200, url);
      // 平台给受保护的预览加禁止收录标记；正式站必须没有此标记。
      const preview = process.env.JOBFACE_PREVIEW_AUTH === '1' && /^jobface-.*-qiuliang087-5768s-projects\.vercel\.app$/.test(new URL(base).hostname);
      if (preview) assert(/noindex/i.test(response.headers()['x-robots-tag'] || ''), url + ' 预览缺少禁止收录保护');
      else assert(!/noindex/i.test(response.headers()['x-robots-tag'] || ''), url + ' 响应头禁止收录');
      assert(!/noindex/i.test((await page.locator('meta[name="robots"],meta[name="googlebot"]').evaluateAll(els => els.map(el => el.content))).join(' ')), url + ' 页面标记禁止收录');
      assert.equal(await page.locator('h1').count(), 1, url);
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://jobface.wezzik.com' + url);
      const text = await page.locator('main').evaluate(el => { const copy = el.cloneNode(true); copy.querySelectorAll('select').forEach(x => x.remove()); return copy.textContent; });
      assert(text.length > 400, url + ' 正文过少');
      assert(!/[\u4e00-\u9fff]/.test(text), url + ' 默认正文不是英文');
      for (const json of await page.locator('script[type="application/ld+json"]').allTextContents()) JSON.parse(json);
      const links = await page.locator('a[href]').evaluateAll(els => els.map(a => a.getAttribute('href')).filter(h => h.startsWith('/')));
      for (const href of links) {
        const local = new URL(href, base).pathname;
        const file = path.join(root, local.endsWith('/') ? local + 'index.html' : local);
        assert(fs.existsSync(file), url + ' 无效内部链接 ' + href);
      }
    }
    for (const url of ['/missing-jobface-check-999/', '/resume-photo/not-a-page/', '/random-missing.html']) {
      const response = await visit(page, base + url); assert.equal(response.status(), 404, url);
      assert(await page.getByRole('link', { name: 'Return to JobFace home' }).count());
    }
    await visit(page, base + '/');
    // 重要页面必须直接出现在首页原始链接中，不依赖脚本展开或点击弹窗。
    const homeLinks = await page.locator('main a[href]').evaluateAll(els => els.map(el => el.getAttribute('href')));
    for (const url of urls.filter(url => url !== '/')) assert(homeLinks.includes(url), '首页缺少发现入口：' + url);
    assert((await page.locator('h1').innerText()).includes('resume photo cropper'));
    assert.equal(await page.locator('#output-comparison').count(), 1);
    assert.equal(await page.locator('#guides a[href="/blog/ai-resume-prompts/"]').count(), 1);
    const faq = await page.locator('script[type="application/ld+json"]').evaluate(el => JSON.parse(el.textContent)['@graph'].find(x => x['@type'] === 'FAQPage'));
    const visibleFaq = await page.locator('#faq details').evaluateAll(els => els.map(el => [el.querySelector('summary').textContent, el.querySelector('p').textContent]));
    assert.deepEqual(faq.mainEntity.map(x => [x.name, x.acceptedAnswer.text]), visibleFaq);
    console.log(`通过：${urls.length} 个页面、禁脚本英文内容、内部链接、结构化数据、3 种错误地址`);
    await nojs.close();
    const mobile = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
    await previewTransport(mobile, base);
    const p = await mobile.newPage();
    const errors = [], external = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('request', req => {
      const previewToolbar = process.env.JOBFACE_PREVIEW_AUTH === '1' && req.method() === 'GET' && req.url().startsWith('https://vercel.live/');
      if (/^https?:/.test(req.url()) && !req.url().startsWith(base) && !previewToolbar) external.push(req.url());
    });
    await visit(p, base + '/');
    await p.evaluate(() => { window.testEvents = []; window.jobfaceTrack = (event, values) => window.testEvents.push({ event, values }); });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '手机横向溢出');
    await p.getByRole('link', { name: 'Crop my photo →', exact: true }).click();
    await p.locator('#photo-file').setInputFiles(path.join(root, 'assets/avatar-finance.webp'));
    await p.locator('#process-photo').click();
    await p.locator('#photo-download').waitFor({ state: 'visible' });
    let downloadPromise = p.waitForEvent('download'); await p.locator('#photo-download').click();
    let download = await downloadPromise;
    let metadata = await sharp(await download.path()).metadata();
    assert.equal(metadata.width, 720); assert.equal(metadata.height, 720); assert.equal(metadata.format, 'jpeg');
    await p.locator('#photo-mode').selectOption('job');
    assert(await p.locator('#photo-result').isHidden(), '切换尺寸须清理旧预览');
    await p.locator('#process-photo').click();
    await p.locator('#photo-download').waitFor({ state: 'visible' });
    downloadPromise = p.waitForEvent('download'); await p.locator('#photo-download').click();
    download = await downloadPromise; metadata = await sharp(await download.path()).metadata();
    assert.equal(metadata.width, 1080); assert.equal(metadata.height, 1350);
    await p.locator('#photo-file').setInputFiles({ name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('invalid') });
    await p.locator('#process-photo').click();
    await p.waitForFunction(() => document.getElementById('photo-error').textContent.includes('could not'));
    assert(await p.locator('#photo-result').isHidden());
    await p.locator('#close-dialog').click();
    await p.getByRole('link', { name: 'Build my resume →', exact: true }).first().click();
    await p.locator('#resume-name').fill('Example <script>alert(1)</script>');
    await p.locator('#resume-contact').fill('test@example.com');
    await p.locator('#resume-experience').fill('Example work\nA second line');
    downloadPromise = p.waitForEvent('download'); await p.locator('#resume-form button[type=submit]').click();
    download = await downloadPromise;
    const html = fs.readFileSync(await download.path(), 'utf8');
    assert(html.includes('&lt;script&gt;')); assert(!html.includes('<script>')); assert(html.includes('Example work\nA second line')); assert(!html.includes('<h2>Education</h2>'));
    const events = await p.evaluate(() => window.testEvents);
    assert.equal(events.filter(e => e.event === 'tool_start').length, 2);
    assert.equal(events.filter(e => e.event === 'photo_download').length, 2);
    assert.equal(events.filter(e => e.event === 'resume_download').length, 1);
    assert(!JSON.stringify(events).includes('test@example.com'));
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    await p.locator('#close-dialog').click();
    await p.locator('#language').selectOption('zh-CN');
    assert((await p.locator('h1').innerText()).includes('照片'));
    await p.locator('#language').selectOption('en');
    fs.mkdirSync(path.join(root, 'test-results'), { recursive: true });
    await p.screenshot({ path: path.join(root, 'test-results/mobile-home.png'), fullPage: true });
    for (const url of ['/resume-photo/', '/resume-templates/', '/blog/ats-resume-keywords/']) {
      await visit(p, base + url);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), url + ' 手机横向溢出');
    }
    console.log('通过：手机两种照片下载、坏图片提示、简历实际下载与转义、可选字段、语言切换、无输入外传、事件参数白名单');
    await mobile.close();
    // 模拟剪贴板以避免读写用户的内容，检查键盘操作和窄屏文章入口。
    const guides = await browser.newContext({ acceptDownloads: true });
    await previewTransport(guides, base);
    await guides.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {value: {writeText: async text => {
        if (window.denyCopy) throw new Error('权限关闭');
        window.copiedPrompt = text;
      }}});
    });
    const article = await guides.newPage();
    article.setDefaultTimeout(8000);
    for (const width of [1280, 360]) {
      await article.setViewportSize({width, height: 800});
      for (const [url, mode, size, trim] of [['/resume-photo/', 'avatar', '720 × 720', '350 px'], ['/professional-headshot/', 'job', '1080 × 1350', '440 px']]) {
        await visit(article, base + url);
        if (await article.locator('#analytics-no').isVisible()) await article.locator('#analytics-no').click();
        const check = article.locator('#crop-check button');
        assert((await check.boundingBox()).height >= 44);
        await article.locator('#crop-check input').last().focus();
        await article.keyboard.press('Tab');
        assert(await check.evaluate(el => document.activeElement === el));
        assert(await check.evaluate(el => getComputedStyle(el).outlineStyle !== 'none'));
        await article.keyboard.press('Enter');
        const result = article.locator('#crop-check output');
        const estimate = await result.innerText();
        assert(estimate.includes(size) && estimate.includes(trim), estimate);
        assert(await article.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await article.locator('#crop-check input').first().fill('100000');
        await check.click();
        assert((await result.innerText()).includes('60 megapixel'));
        await article.locator('a.primary').first().click();
        await article.locator('#tool-dialog[open]').waitFor();
        assert.equal(new URL(article.url()).pathname, url);
        assert.equal(await article.locator('#photo-mode').inputValue(), mode);
        await article.locator('#photo-file').setInputFiles(path.join(root, 'assets/avatar-finance.webp'));
        await article.locator('#process-photo').click();
        await article.locator('#photo-download').waitFor({state:'visible'});
        const saved = article.waitForEvent('download');
        await article.locator('#photo-download').click();
        const image = await sharp(await (await saved).path()).metadata();
        assert.equal(image.width + ' × ' + image.height, size);
        await article.keyboard.press('Escape');
        await article.locator('#tool-dialog').waitFor({state:'hidden'});
        assert(await article.locator('[data-launch]').evaluate(a => document.activeElement === a));
      }
      await visit(article, base + '/blog/ats-resume-keywords/#keyword-check');
      const panel = article.locator('.keyword-panel');
      await panel.waitFor({state:'visible'});
      const requests = [];
      const countRequest = req => requests.push(req.url());
      article.on('request', countRequest);
      const compare = panel.locator('#compare-terms');
      const terms = panel.locator('#role-terms'), draft = panel.locator('#resume-excerpt');
      await panel.locator('#example-terms').click();
      await article.keyboard.press('Enter');
      assert((await panel.locator('[role=status]').innerText()).startsWith('2 of 3'));
      await terms.fill('SQL, Excel,excel, C++, C#, order tracking, <b>HTML</b>');
      await draft.fill('Private-check-21: MySQL, Excel, C++, order   tracking');
      assert.equal(await panel.locator('li').count(), 0);
      await compare.click();
      assert.deepEqual(await panel.locator('li strong').allTextContents(), ['Not found','Found','Found','Not found','Found','Not found']);
      assert.equal(await panel.locator('li b').count(), 0);
      assert(await article.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert((await compare.boundingBox()).height >= 44);
      await terms.fill(Array.from({length:21}, (_,i)=>'k'+i).join(','));
      await compare.click();
      assert((await panel.locator('[role=status]').innerText()).includes('1 to 20'));
      assert(!await article.evaluate(() => [location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage)].some(s=>s.includes('Private-check-21'))));
      await panel.locator('#clear-terms').click();
      assert.equal(await terms.inputValue(), ''); assert.equal(await draft.inputValue(), '');
      article.off('request',countRequest);
      assert.deepEqual(requests, [], '本地对照时出现网络请求');
      await visit(article, base + '/?tool=photo&mode=job');
      await article.locator('#tool-dialog[open]').waitFor();
      assert.equal(await article.locator('#photo-mode').inputValue(), 'job');
      await visit(article, base + '/blog/');
      if (await article.locator('#analytics-no').isVisible()) await article.locator('#analytics-no').click();
      assert.equal(await article.locator('main article.tool').count(), 9);
      assert(await article.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '目录溢出');
      await article.locator('article a[href="/blog/ai-resume-prompts/"]').click();
      const buttons = article.locator('.prompt-actions button');
      await buttons.first().waitFor();
      assert.equal(await buttons.count(), 3);
      assert(await article.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '提示词页溢出');
      for (let j = 0; j < 3; j++) {
        const b = buttons.nth(j);
        assert((await b.boundingBox()).height >= 44);
        await b.focus();
        await article.keyboard.press('Enter');
        assert.equal(await article.evaluate(() => window.copiedPrompt), await article.locator('blockquote.prompt').nth(j).innerText());
        assert(await b.evaluate(el => getComputedStyle(el).outlineStyle !== 'none'));
      }
      await article.evaluate(() => {window.denyCopy = true;});
      await buttons.first().click();
      assert((await article.locator('.prompt-actions span').first().textContent()).includes('selected'));
      await article.locator('.search-guide a.primary').click();
      await article.locator('#resume-name').fill('Sample Student');
      assert.equal(new URL(article.url()).pathname, '/resume-builder/');
      await article.locator('#resume-contact').fill('sample@example.com');
      await article.locator('#resume-experience').fill('Class project');
      const pending = article.waitForEvent('download');
      await article.locator('#resume-form button[type=submit]').click();
      assert(fs.readFileSync(await (await pending).path(), 'utf8').includes('Class project'));
      await article.keyboard.press('Escape');
      await article.locator('#tool-dialog').waitFor({state:'hidden'});
      await article.locator('[data-launch]').click();
      assert.equal(await article.locator('#resume-experience').inputValue(), 'Class project');
    }
    await guides.close();
    console.log('通过：工具页原地处理、照片及简历真实文件、关键词匹配、清空、输入不外传');
    console.log('通过：桌面及窄屏指南入口、键盘焦点、复制与拒绝反馈、从文章进入简历工具并下载');
    // 单独测试统计同意边界，所有 Google 请求均拦截，不把测试当成真实统计验收。
    const analytics = await browser.newContext();
    await previewTransport(analytics, base);
    await analytics.route('**/assets/analytics-config.js', route => route.fulfill({ contentType: 'text/javascript', body: "window.JOBFACE_ANALYTICS={measurementId:'G-TESTONLY'};" }));
    await analytics.route('https://www.googletagmanager.com/**', route => route.fulfill({ body: '' }));
    const ap = await analytics.newPage(); await visit(ap, base + '/?private=do-not-send');
    assert.equal(await ap.evaluate(() => typeof window.gtag), 'undefined');
    await ap.locator('#analytics-yes').click();
    await ap.evaluate(() => window.jobfaceTrack('resume_download', { tool: 'resume', name: 'secret', contact: 'secret' }));
    const payload = await ap.evaluate(() => window.dataLayer.map(x => [...x]));
    assert(!JSON.stringify(payload).includes('secret')); assert(!JSON.stringify(payload).includes('do-not-send'));
    await ap.locator('#analytics-settings').click(); await ap.locator('#analytics-no').click();
    const count = await ap.evaluate(() => window.dataLayer.length);
    await ap.evaluate(() => window.jobfaceTrack('resume_download', { tool: 'resume' }));
    assert.equal(await ap.evaluate(() => window.dataLayer.length), count);
    await analytics.close();
    console.log('通过：统计未同意不加载、同意后参数过滤、拒绝后停止（非真实 GA4 接收验证）');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
