from pathlib import Path
from fontTools.ttLib import TTFont
from html.parser import HTMLParser
class Text(HTMLParser):
 def __init__(self): super().__init__(); self.skip=False; self.chars=set()
 def handle_starttag(self,t,attrs):
  if t in ('script','style'): self.skip=True
  attrs=dict(attrs)
  for k in ('aria-label','alt','title'):self.chars.update(attrs.get(k,''))
 def handle_endtag(self,t):
  if t in ('script','style'):self.skip=False
 def handle_data(self,s):
  if not self.skip:self.chars.update(s)
site=Path(__file__).resolve().parents[1]/'site';fonts=site/'assets/fonts'
data=[(fonts/n) for n in ('InterVariable.woff2','wavelink-public-latin.woff2')]
a,b=[TTFont(f) for f in data];pa=Text()
for f in site.glob('*.html'): pa.feed(f.read_text())
a_c=a.getBestCmap();b_c=b.getBestCmap()
expected={ord(c) for c in pa.chars if ord(c) in a_c}
assert expected.issubset(b_c),[hex(x) for x in expected-set(b_c)]
for c in expected:assert a['hmtx'][a_c[c]]==b['hmtx'][b_c[c]],(c,a_c[c],b_c[c])
def axes(font):return [(x.axisTag,x.minValue,x.defaultValue,x.maxValue) for x in font['fvar'].axes]
assert axes(a)==axes(b)
print('PASS',len(expected),'distinct supported content characters:',axes(b),'axes unchanged. Bytes:',[f.stat().st_size for f in data], 'saving',data[0].stat().st_size-data[1].stat().st_size)
