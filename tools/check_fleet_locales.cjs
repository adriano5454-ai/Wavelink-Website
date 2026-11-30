/* Browser smoke for the bilingual public fleet guides, using only repository files. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
let chromium;
try{({chromium}=require('playwright-core'))}catch{({chromium}=require('playwright'))}
const site=path.resolve(__dirname,'../site'),origin='https://www.mywavelink.com',pages={
'en':'offshore-fleet-operations.html','pt-BR':'operacoes-de-frota-offshore.html'};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
 try{
  for(const width of [320,390,1360]){
   const ctx=await browser.newContext({viewport:{width,height:920}});
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    let f=u.pathname.slice(1)||'index.html';
    if(pages.en===f.replace(/\/$/,'')+'.html'||pages['pt-BR']===f.replace(/\/$/,'')+'.html')f=f.replace(/\/$/,'')+'.html';
    if(!fs.existsSync(path.join(site,f)))return r.abort();
    return r.fulfill({path:path.join(site,f)});
   });
   const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.goto(origin+'/#panel-operations');
   for(const [lang,file] of Object.entries(pages)){
    const peer=lang==='en'?'pt-BR':'en';
    const link=p.locator('#panel-operations a[href="'+file+'"]');
    assert(await link.isVisible());
    await link.click();
    assert.equal(await p.locator('html').getAttribute('lang'),lang);
    assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'),origin+'/'+file);
    assert.equal(await p.locator('link[rel=alternate][hreflang="'+peer+'"]').getAttribute('href'),origin+'/'+pages[peer]);
    assert.equal(await p.locator('h1').count(),1);
    const demo = p.locator('a[href^="https://demo.mywavelink.com"]');
    assert.equal(await demo.getAttribute('href'),'https://demo.mywavelink.com/__demo/public?area=fleet');
    assert(await demo.isVisible());
    assert(await demo.evaluate(a=>{
     const intro=document.querySelector('main .page-lede');
     const firstSection=document.querySelector('main section');
     return intro.nextElementSibling.contains(a) &&
      Boolean(a.compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),lang+' Fleet demo follows the lead and precedes the guide sections');
    if(lang==='pt-BR'){
     assert.match(await demo.getAttribute('aria-describedby'),/demo-idioma/);
     assert.match(await p.locator('#demo-idioma').innerText(),/Home.*Português/);
     for(const link of [p.locator('header .brand'),p.locator('footer a').first()]){
      assert.equal(await link.getAttribute('href'),'operacoes-offshore.html');
     }
     await p.getByRole('link',{name:'Solicitar uma apresentação'}).click();
     assert.equal(new URL(p.url()).pathname,'/operacoes-offshore.html');
     assert.equal(new URL(p.url()).hash,'#contato');
     assert.equal(await p.locator('html').getAttribute('lang'),'pt-BR');
     const heroDemo=p.locator('.hero a[aria-describedby="demo-idioma"]');
     assert.equal(await heroDemo.getAttribute('href'),'https://demo.mywavelink.com/__demo/public?area=inventory');
     assert.match(await p.locator('#demo-idioma').innerText(),/demo abre em inglês.*Home.*Português/);
     assert.equal(await p.locator('link[hreflang=en]').getAttribute('href'),origin+'/');
     assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     await p.goBack();
    }
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.QA_OUTPUT&&((width===1360&&lang==='en')||(width===390&&lang==='pt-BR')))
     await p.screenshot({path:path.join(process.env.QA_OUTPUT,'fleet-guide-'+lang+'.png'),fullPage:true});
    await p.getByRole('navigation').locator('a').click();
    assert.equal(await p.locator('html').getAttribute('lang'),peer);
    await p.goto(origin+'/'+file.replace(/\.html$/,'/'));
    assert.equal(await p.locator('a[href="privacy.html"]').evaluate(e=>e.href),origin+'/privacy.html');
    assert.equal(await p.locator('a.skip-link').evaluate(e=>new URL(e.href).pathname),'/'+file);
    await p.goto(origin+'/#panel-operations');
   }
   await p.locator('#tab-safety').click();
   assert(await p.locator('#panel-safety a[href$="?area=readiness"]').isVisible());
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);
   await ctx.close();
   console.log('PASS',width,'EN/PT switching, canonical URLs, guide aliases and readiness link');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
