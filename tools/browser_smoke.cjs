/* Optional local-source Chromium QA. Does not visit the live website or demo.
   Requires playwright-core (or playwright). Use BROWSER_EXECUTABLE when needed.
   Source requests are fulfilled from disk at a synthetic HTTPS origin, so this
   checks rendering and navigation without claiming HTTP/hosting acceptance. */
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
let chromium;
try { ({ chromium } = require('playwright-core')); }
catch (_) { ({ chromium } = require('playwright')); }
const root = path.resolve(__dirname, '..');
const site = path.join(root, 'site');
const out = process.env.QA_OUTPUT || path.join(root, 'test-output');
fs.mkdirSync(out, {recursive:true});
const keys = ['equipment','maintenance','operations','safety','people','documents','control'];
const widths = [320,390,600,740,741,768,900,1000,1001,1024,1100,1101,1150,1151,1200,1280,1440,1920];
(async () => {
  const browser = await chromium.launch({headless:true,
    ...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {}),
    args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});
  const results=[]; const errors=[];
  const setup = async context => {
    await context.route('https://www.mywavelink.com/**', async route => {
      const u = new URL(route.request().url());
      const relative = u.pathname==='/' ? 'index.html' : decodeURIComponent(u.pathname).slice(1);
      const filename = path.resolve(site,relative);
      if(!filename.startsWith(site+path.sep)||!fs.existsSync(filename)||!fs.statSync(filename).isFile())return route.abort();
      const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2'};
      return route.fulfill({body:fs.readFileSync(filename),contentType:mime[path.extname(filename)]||'application/octet-stream'});
    });
  };
  const checkDemoLinks = async (page, count) => {
    const links = page.locator('a[href^="https://demo.mywavelink.com/"]');
    const destinations = await links.evaluateAll(nodes => nodes.map(link => link.href));
    const entry = 'https://demo.mywavelink.com/__demo/public';
    if (count !== undefined) {
      assert.deepEqual(destinations, Array(count).fill(entry));
      return;
    }
    assert.deepEqual(new Set(destinations), new Set([entry, ...['inventory','hr','it','fleet','readiness'].map(area => entry + '?area=' + area)]));
  };
  const noOverflow = async (page,label) => {
    const bad=await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>{
      const r=e.getBoundingClientRect();const s=getComputedStyle(e);
      return r.width>0 && s.visibility!=='hidden' && (r.right>innerWidth+1||r.left<-1) && !e.classList.contains('sr-only') && !e.classList.contains('skip-link');
    }).map(e=>e.tagName+'.'+(typeof e.className==='string'?e.className:'svg')));
    assert.equal(bad.length,0,label+': overflow '+bad.slice(0,10));
  };
  try {
    const context=await browser.newContext({viewport:{width:1440,height:950},reducedMotion:'reduce'});
    await setup(context);const page=await context.newPage();page.setDefaultTimeout(5000);
    for(const width of widths){
      await page.setViewportSize({width,height:950});
      const runtime=[];page.on('pageerror',e=>runtime.push(e.message));
      await page.goto('https://www.mywavelink.com/',{waitUntil:'load'});
      assert.equal(await page.locator('h1').count(),1);
      await checkDemoLinks(page);
      const hero = page.locator('.hero');
      const image = await hero.locator('picture img').evaluate(img => ({src:img.currentSrc, width:img.naturalWidth}));
      assert.ok(image.width > 0 && image.src.endsWith(width<=740 ? '/assets/offshore-operations-small.webp' : '/assets/offshore-operations.webp'), 'Responsive hero image did not load at '+width);
      for (const name of [/Explore the live demo/i, /Request a walkthrough/i]) {
        const action = hero.getByRole('link', {name});
        const bounds = await action.boundingBox();
        // The unchanged 320px baseline places the secondary CTA bottom at 571.11px.
        assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= (width===320 ? 572 : 568), 'Hero action below first screen at ' + width + ': ' + name);
      }
      assert.equal(await hero.getByRole('link',{name:/Explore the live demo/i}).getAttribute('href'),'https://demo.mywavelink.com/__demo/public');
      assert.match(await hero.getByRole('link',{name:/Request a walkthrough/i}).getAttribute('href'),/^mailto:comercial@mywavelink\.com(?:\?|$)/);
      assert.equal(await page.locator('.hero + #platform').count(),1);
      assert.equal(await page.locator('[role="tab"]').count(),7);
      assert.equal(await page.locator('#panel-equipment').isVisible(),true);
      assert.ok((await page.locator('.hero-image img').evaluate(image=>image.currentSrc)).endsWith(width<=740?'offshore-operations-small.webp':'offshore-operations.webp'));
      assert.equal(await page.locator('.menu-toggle').isVisible(),width<=1150);
      if(width>1150)assert.ok(await page.locator('.site-header').evaluate(e=>e.getBoundingClientRect().height)<=100,'Normal desktop header wrapped at '+width);
      for(const key of keys){
        await page.locator('#tab-'+key).click();
        assert.equal(await page.locator('#panel-'+key).isVisible(),true);
        assert.equal(await page.locator('[role="tabpanel"]:visible').count(),1);
        assert.equal(await page.locator('#tab-'+key).getAttribute('aria-selected'),'true');
        assert.equal(new URL(page.url()).hash,'#panel-'+key);
        await noOverflow(page,width+'/'+key);
      }
      await page.reload({waitUntil:'load'});
      assert.equal(await page.locator('#panel-control').isVisible(),true);
      await page.locator('#tab-equipment').click();
      await page.locator('#tab-equipment').press('End');
      assert.equal(await page.locator('#tab-control').evaluate(e=>e===document.activeElement),true);
      assert.equal(await page.locator('#panel-equipment').isVisible(),true);
      await page.locator('#tab-control').press('Enter');
      assert.equal(new URL(page.url()).hash,'#panel-control');
      assert.equal(await page.locator('#panel-control').isVisible(),true);
      await page.locator('#tab-control').press('Home');
      await page.locator('#tab-equipment').press('Space');
      assert.equal(await page.locator('#panel-equipment').isVisible(),true);
      await page.locator('.capability-directory>summary').click();
      assert.equal(await page.locator('.capability-grid .capability:visible').count(),20);
      await noOverflow(page,width+'/directory');
      await page.locator('.capability-grid [data-show-panel="safety"]').first().click();
      assert.equal(await page.locator('#panel-safety').isVisible(),true);
      assert.equal(await page.locator('#tab-safety').evaluate(e=>e===document.activeElement),true);
      await page.locator('.capability-directory>summary').click();
      await page.locator('#imports [data-show-panel="documents"]').click();
      assert.equal(await page.locator('#panel-documents').isVisible(),true);
      assert.equal(await page.locator('#packages .package-card').count(),4);
      assert.match(await page.locator('.concept-label').innerText(),/Fictional crew records/);
      assert.match(await page.locator('.packages-footer a').getAttribute('href'),/^mailto:comercial@mywavelink\.com\?subject=Wavelink%20HR%20workspace$/);
      for(const detail of await page.locator('.package-details').all()){
        assert.equal(await detail.getAttribute('open'),null);
        await detail.locator('summary').focus();await detail.locator('summary').press('Enter');
        assert.equal(await detail.locator('.package-list').isVisible(),true);
        await noOverflow(page,width+'/package scope');
        await detail.locator('summary').press('Enter');
      }
      if(width<=1150)await page.locator('.menu-toggle').click();
      await page.locator('#main-navigation a[href="#ai-assistance"]').click();
      assert.equal(new URL(page.url()).hash,'#ai-assistance');
      const examples=page.locator('#ai-assistance details');
      assert.equal(await examples.count(),3);
      assert.equal(await examples.first().locator('p').isVisible(),true);
      for(const example of (await examples.all()).slice(1)){
        await example.locator('summary').focus();
        await example.locator('summary').press('Enter');
        assert.equal(await example.locator('p').isVisible(),true);
        assert.equal(await examples.first().locator('p').isVisible(),false);
        await noOverflow(page,width+'/AI example');
      }
      assert.equal(await page.locator('.faq-item').count(),8);
      for(const faq of await page.locator('.faq-item').all()){
        await faq.locator('summary').click();assert.equal(await faq.locator('p').first().isVisible(),true);await noOverflow(page,width+'/faq');await faq.locator('summary').click();
      }
      if(width<=1150){
        await page.locator('.menu-toggle').click();
        assert.equal(await page.locator('#main-navigation').isVisible(),true);
        await noOverflow(page,width+'/menu');await page.locator('.menu-toggle').press('Escape');
        assert.equal(await page.locator('#main-navigation').isVisible(),false);
        await page.locator('.menu-toggle').click();await page.locator('#main-navigation a[href="#platform"]').click();
        assert.equal(new URL(page.url()).hash,'#platform');
        assert.equal(await page.locator('#main-navigation').isVisible(),false);
      }
      if(width<=1150)await page.locator('.menu-toggle').click();
      await page.locator('#main-navigation a[href="#packages"]').click();
      assert.equal(new URL(page.url()).hash,'#packages');
      if(width<=1150)assert.equal(await page.locator('#main-navigation').isVisible(),false);
      await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('Denied')}}}));
      await page.locator('.copy-email').click();
      assert.match(await page.locator('#copy-status').innerText(),/manually/);
      await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>{window.__copied=s}}}));
      await page.locator('.copy-email').click();
      assert.equal(await page.evaluate(()=>window.__copied),'comercial@mywavelink.com');
      for(const name of ['privacy.html','404.html']){
        await page.goto('https://www.mywavelink.com/'+name,{waitUntil:'load'});await noOverflow(page,width+'/'+name);
        await checkDemoLinks(page,name==='privacy.html'?2:1);
      }
      for(const [file,area] of [['offshore-equipment-inventory.html','inventory'],['offshore-cargo-manifests.html','fleet'],['offshore-shift-handovers.html',null],['offshore-crew-rotation-software.html','hr']]){
        await page.goto('https://www.mywavelink.com/',{waitUntil:'load'});
        await page.locator('footer a[href="'+file+'"]').click();
        assert.equal(new URL(page.url()).pathname,'/'+file);
        assert.equal(await page.locator('h1').count(),1);
        assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://www.mywavelink.com/'+file);
        const demo = await page.locator('a[href^="https://demo.mywavelink.com/"]').evaluateAll(nodes=>nodes.map(a=>a.href));
        assert.deepEqual(demo,['https://demo.mywavelink.com/__demo/public',...(area?['https://demo.mywavelink.com/__demo/public?area='+area]:[])]);
        await noOverflow(page,width+'/'+file);
      }
      assert.deepEqual(runtime,[]);results.push({width,categories:7,capabilities:20,implementedHrAreas:4,packageDisclosures:3,faqs:8,passed:true});

    }
    await page.setViewportSize({width:1440,height:1000});await page.goto('https://www.mywavelink.com/',{waitUntil:'load'});
    await page.screenshot({path:path.join(out,'desktop-hero.png')});
    await page.screenshot({path:path.join(out,'desktop-full.png'),fullPage:true});
    await page.locator('#packages').screenshot({path:path.join(out,'packages-desktop.png')});
    for(const key of keys){await page.locator('#tab-'+key).click();await page.locator('#platform').screenshot({path:path.join(out,'platform-'+key+'.png')});}
    await page.setViewportSize({width:390,height:844});await page.locator('#tab-equipment').click();await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(out,'mobile-hero.png')});await page.screenshot({path:path.join(out,'mobile-full.png'),fullPage:true});
    await page.locator('#packages').screenshot({path:path.join(out,'packages-mobile.png')});
    await page.goto('https://www.mywavelink.com/#panel-documents',{waitUntil:'load'});assert.equal(await page.locator('#panel-documents').isVisible(),true);
    await page.setViewportSize({width:1280,height:950});await page.evaluate(()=>document.documentElement.style.fontSize='200%');
    for(const key of keys){await page.locator('#tab-'+key).click();await noOverflow(page,'200% text/'+key);}
    for(const summary of await page.locator('.package-details summary').all())await summary.click();
    await noOverflow(page,'200% text/package scope');

    const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setScriptExecutionDisabled',{value:true});await page.setViewportSize({width:390,height:844});await page.goto('https://www.mywavelink.com/',{waitUntil:'load'});
    assert.equal(await page.locator('.platform-panel:visible').count(),7);assert.equal(await page.locator('#main-navigation').isVisible(),true);await noOverflow(page,'No JavaScript');
    await page.locator('.package-details summary').first().click();assert.equal(await page.locator('.package-details .package-list').first().isVisible(),true);await noOverflow(page,'No JavaScript/package scope');
  } catch(e){errors.push(e.stack);}
  const report={version:'3.3.5',browser:browser.version(),mode:'Local-source HTTPS route fulfilment; not live HTTP/deployment',results,errors,passed:errors.length===0};
  fs.writeFileSync(path.join(out,'browser-checks.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,widths:results.length,errors},null,2));await browser.close();if(errors.length)process.exit(1);
})().catch(e=>{console.error(e);process.exit(1)});
