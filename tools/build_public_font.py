"""Rebuild the EN/PT public font: python3 -m pip install fonttools[woff], then run this file.
The unmodified Inter file is retained as the out-of-range fallback; see site/assets/fonts/OFL.txt.
"""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1] / "site" / "assets" / "fonts"
RANGES = "0020-00FF,0131,0152-0153,0178,02BB-02BC,02C6,02DA,02DC,0300-0303,0308,0327,2000-206F,20AC,2122,2190-2199,2212"
options = subset.Options()
options.layout_features = ["*"]
options.name_IDs = ["*"]
options.name_languages = ["*"]
original = TTFont(ROOT / "InterVariable.woff2", recalcTimestamp=False)
selected = subset.Subsetter(options=options)
selected.populate(unicodes=subset.parse_unicodes(RANGES))
selected.subset(original)
# Rename derivative family/instances, but preserve original attribution and licensing.
for record in original["name"].names:
    if record.nameID in (1, 3, 4, 6, 16, 21, 25) or record.nameID >= 256:
        val = record.toUnicode().replace("Inter", "WavelinkPublic")
        record.string = val.encode(record.getEncoding())
original.flavor = "woff2"
original.save(ROOT / "wavelink-public-latin.woff2")
