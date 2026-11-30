from pathlib import Path
from threading import Thread
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from playwright.sync_api import sync_playwright
from xml.etree import ElementTree as ET
from urllib.parse import urlsplit
import os
site=Path(__file__).resolve().parents[1]/'site'
class Silent(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Silent,directory=site))
Thread(target=server.serve_forever,daemon=True).start()
root=f'http://127.0.0.1:{server.server_port}/'
urls=[n.text for n in ET.parse(site/'sitemap.xml').findall('.//{*}loc')]
assert len(urls)==9
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('BROWSER_EXECUTABLE'),args=['--no-sandbox','--disable-gpu'])
 for width,height in [(320,740),(390,844),(1440,900)]:
  ctx=b.new_context(viewport={'width':width,'height':height},has_touch=width<400)
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(root) else r.abort())
  page=ctx.new_page()
  for url in urls+['https://www.mywavelink.com/404.html']:
   name=urlsplit(url).path.strip('/')
   assert page.goto(root+name,wait_until='networkidle').status==200
   page.evaluate('document.fonts.ready')
   d=page.evaluate('''() => ({over:Math.max(0,document.documentElement.scrollWidth-innerWidth), h1:document.querySelectorAll("h1").length, fonts:performance.getEntriesByType("resource").filter(e=>e.name.includes(".woff2")).map(e=>e.name.split("/").pop()), canonical:document.querySelector("link[rel=canonical]")?.href, alternates:[...document.querySelectorAll("link[hreflang]")].map(a=>[a.hreflang,a.href]), noindex:document.querySelector("meta[name=robots]")?.content.includes("noindex")||false})''')
   assert d['h1']==1 and d['over']==0,(width,name,d)
   assert d['fonts']==['wavelink-public-latin.woff2'],(width,name,d)
   if '404' not in name: assert d['canonical']==url and not d['noindex'],(name,d)
   if name in ('','operacoes-offshore.html','offshore-fleet-operations.html','operacoes-de-frota-offshore.html'):assert sorted(a[0] for a in d['alternates'])==['en','pt-BR','x-default']
  page.goto(root)
  for s in ['See timesheet and approval tools','See travel and expense tools','See personal document tools']:
   summary=page.locator('summary',has_text=s)
   summary.focus();page.keyboard.press('Enter')
   assert summary.evaluate('e=>e.parentElement.open')
   page.keyboard.press('Enter');assert not summary.evaluate('e=>e.parentElement.open')
  page.goto(root+'operacoes-offshore.html')
  page.locator('header a[lang=en]').click();assert page.locator('html').get_attribute('lang').startswith('en')

  page.locator('.hero-demo-paths a[href="operacoes-offshore.html"]').first.click()
  assert page.locator('html').get_attribute('lang').lower()=='pt-br'
  page.goto(root+'offshore-cargo-manifests.html')
  a=page.get_by_role('link',name='Open Fleet in the demo',exact=False)
  assert a.get_attribute('href')=='https://demo.mywavelink.com/__demo/public?area=fleet'
  assert a.is_visible()
  print(f'{width}x{height}: all 10 pages, font, SEO, no overflow; HR keyboard activation, language links and cargo CTA PASS',flush=True)
  ctx.close()
 b.close()
server.shutdown()
