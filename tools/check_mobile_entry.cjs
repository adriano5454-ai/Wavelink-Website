/* Exercise the published HTML entry paths against an isolated static loopback server. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright-core');
const site = path.resolve(__dirname, '../site');
const out = process.env.QA_OUTPUT ? path.resolve(process.env.QA_OUTPUT) : null;
const pages = {
  en: {home:'/',fleet:'/offshore-fleet-operations.html'},
  'pt-BR': {home:'/operacoes-offshore.html',fleet:'/operacoes-de-frota-offshore.html'},
};
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
const server = http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const root=pathname.startsWith('/_base/')&&process.env.WL_HERO_BASELINE ? path.resolve(process.env.WL_HERO_BASELINE) : site;
  const asset=pathname.replace(/^\/_base\//,'/').slice(1)||'index.html';
  const f=path.resolve(root,asset);
  if(!['GET','HEAD'].includes(req.method)||!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(req.method==='HEAD' ? undefined : fs.readFileSync(f));
});
function luminance(rgb) {
  const [r,g,b]=rgb.match(/[\d.]+/g).slice(0,3).map(v=>+v/255).map(v=>v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
async function capture(page,file,element){
  if(out)await (element||page).screenshot({path:path.join(out,file+'.png'),animations:'disabled'});
}
async function hero(page) {
  return page.locator('.hero').evaluate(n=>{
    const rect=e=>{const b=e.getBoundingClientRect();return {x:b.left,y:b.top,w:b.width,h:b.height,b:b.bottom,r:b.right};};
    const get=s=>n.querySelector(s),image=get('.hero-image img'),inner=get('.hero-inner');
    return {photo:rect(image),copy:rect(inner),hero:rect(n),title:rect(get('h1')),lede:rect(get('.hero-lede')),
      panel:getComputedStyle(n).backgroundColor,fg:getComputedStyle(get('.hero-lede')).color,
      emphasis:getComputedStyle(get('h1 em')).color,photoPosition:getComputedStyle(image).objectPosition,
      source:new URL(image.currentSrc).pathname,photoSize:[image.naturalWidth,image.naturalHeight],
      width:innerWidth,scroll:document.documentElement.scrollWidth,
      buttons:[...n.querySelectorAll('.hero-actions a')].map(a=>({box:rect(a),text:a.innerText.split('\n')[0]})),
      fonts:performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.woff2')).map(e=>new URL(e.name).pathname)};
  });
}
(async()=>{
 if(out)fs.mkdirSync(out,{recursive:true});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true});
 const results={};let stoppedExternal=0;
 try{
  for(const width of [320,390,1440])for(const [lang,route] of Object.entries(pages)){
   const ctx=await browser.newContext({viewport:{width,height:width===1440?900:844},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'});
   await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin!==base){stoppedExternal++;return r.abort();}return r.continue()});
   const p=await ctx.newPage();let errors=[];p.on('pageerror',e=>errors.push(e.name));
   try{
    await p.goto(base+route.home);await p.evaluate(()=>document.fonts.ready);await p.locator('.hero-image img').evaluate(img=>img.decode());
    const name=lang+'-'+width,state=await hero(p);assert.equal(await p.locator('html').getAttribute('lang'),lang);
    assert.deepEqual(state.fonts,['/assets/fonts/wavelink-public-latin.woff2']);assert.equal(state.width,state.scroll);
    const mobile=width<741;assert(state.source.endsWith(mobile?'offshore-operations-small.webp':'offshore-operations.webp'));
    assert(state.photoSize[0]>0&&state.photo.h>100);assert(state.buttons.every(a=>a.box.b<844));
    if(mobile){assert(state.photo.y>=state.copy.b-1);assert.equal(state.panel,'rgb(255, 255, 255)');assert(contrast(state.fg,state.panel)>=4.5);assert(contrast(state.emphasis,state.panel)>=4.5);}
    else assert(state.photo.y<state.lede.y&&state.photo.b>=state.lede.b);
    await capture(p,name+'-home');await capture(p,name+'-hero',p.locator('.hero'));
    await p.keyboard.press('Tab');assert.equal(await p.locator(':focus').getAttribute('href'),'#main');
    await p.keyboard.press('Enter');await p.keyboard.press('Tab');assert(await p.locator(':focus').evaluate(e=>!!e.closest('.hero-actions')));
    if(lang==='en'){
      const tint=await p.locator('.consumption-card .inline-link').first().evaluate(e=>[getComputedStyle(e).color,getComputedStyle(e.closest('.consumption-card')).backgroundColor]);
      const step=await p.locator('.import-steps span').first().evaluate(e=>[getComputedStyle(e).color,(()=>{for(let p=e;p;p=p.parentElement){const bg=getComputedStyle(p).backgroundColor;if(bg!=='transparent'&&bg!=='rgba(0, 0, 0, 0)')return bg;}return 'rgb(255, 255, 255)';})()]);
      assert(contrast(...tint)>=4.5);assert(contrast(...step)>=4.5);
    }else assert(/Home.*Português/.test(await p.locator('#demo-idioma').innerText()));
    await p.addStyleTag({content:'*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}'});
    await p.evaluate(()=>scrollTo(0,0));const spacing=await hero(p);
    if(mobile){
     assert(spacing.title.b<=spacing.lede.y+1&&spacing.copy.b<=spacing.photo.y+1);
     for(const item of [spacing.title,spacing.lede,...spacing.buttons.map(x=>x.box)])assert(item.x>=0&&item.r<=width+1);
     await capture(p,name+'-spacing');
    }
    if(width===1440&&out&&process.env.WL_HERO_BASELINE){
      await p.goto(base+'/_base/'+(route.home==='/'?'index.html':route.home.slice(1)));
      await p.evaluate(()=>document.fonts.ready);await p.locator('.hero-image img').evaluate(img=>img.decode());
      await capture(p,name+'-baseline-hero',p.locator('.hero'));
    }
    await p.goto(base+route.fleet);await p.evaluate(()=>document.fonts.ready);
    const fleet=p.locator('main a[href="https://demo.mywavelink.com/__demo/public?area=fleet"]');
    assert.equal(await fleet.count(),1);assert(await fleet.isVisible());
    const first=await fleet.evaluate(a=>{const l=document.querySelector('.page-lede');return{next:l.nextElementSibling.contains(a),y:a.getBoundingClientRect().top,h:a.getBoundingClientRect().height,
      section:a.closest('main').querySelector('section').getBoundingClientRect().top,desc:a.getAttribute('aria-describedby'),warn:a.querySelector('.sr-only').innerText}});
    assert(first.next&&first.h>=44&&first.y+first.h<844&&first.section>first.y);
    assert.equal(await fleet.getAttribute('target'),'_blank');
    if(lang==='pt-BR'){assert.equal(first.desc,'demo-idioma');assert(/Home.*Português/.test(await p.locator('#demo-idioma').innerText()));}
    await p.keyboard.press('Tab');await p.keyboard.press('Enter');await p.keyboard.press('Tab');assert(await fleet.evaluate(e=>e===document.activeElement));
    await p.evaluate(()=>scrollTo(0,0));await capture(p,name+'-fleet');
    results[name]={state,spacedHero:spacing,fleet:first,errors};assert.deepEqual(errors,[]);
   }finally{await ctx.close();}
  }
  assert.equal(stoppedExternal,0);
  if(out)fs.writeFileSync(path.join(out,'first-pass.json'),JSON.stringify({browser:browser.version(),results,stoppedExternal},null,2));
  console.log('PASS: EN/PT homes and Fleet, 320/390/1440, photo, contrast, spacing, keyboard, subset, new-tab warning, no external requests.');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
