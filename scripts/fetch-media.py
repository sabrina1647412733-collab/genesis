"""Fetch the reviewed open-license museum photographs; no scientific records are created."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
from pathlib import Path
import hashlib
import json
import re
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / 'frontend/public/media'
CATALOG = ROOT / 'frontend/src/data/species-media.json'
HEADERS = {'User-Agent': 'GENESIS educational project / attributed museum media'}
REVIEWED = [
    ('Tyrannosaurus rex', 'tyrannosaurus', 'Tyrannosaurus rex Bucky - National Museum of Nature and Science.jpg', '东京国立科学博物馆的 Bucky 骨架展陈', '骨架展陈'),
    ('Triceratops horridus', 'triceratops', 'Triceratops horridus 1.jpg', '巴黎自然历史博物馆三角龙头骨展品；含修复部分', '头骨展品'),
    ('Velociraptor mongoliensis', 'velociraptor', 'Velociraptor mongoliensis AMNH 6515.jpg', '美国自然历史博物馆伶盗龙头骨展品', '头骨展品'),
    ('Stegosaurus stenops', 'stegosaurus', 'Stegosaurus stenops mounted skeleton.jpg', '伦敦自然历史博物馆 Sophie 剑龙装架骨骼；原图为反转右侧视图', '装架骨骼'),
    ('Allosaurus fragilis', 'allosaurus', 'Allosaurus fragilis skeleton.jpg', '辛辛那提博物馆中心异特龙骨架展陈', '骨架展陈'),
    ('Spinosaurus aegyptiacus', 'spinosaurus', 'Spinosaurus skull FPDM-V7011.jpg', '福井县立恐龙博物馆棘龙属头骨复制展品；图片本身不用于种级鉴定', '头骨复制品'),
]


def get(url, limit):
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=40) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError('Media response exceeds limit')
    return data


def plain(value):
    return unescape(re.sub('<[^>]+>', '', value)).strip()


def main():
    query = urllib.parse.urlencode({'action': 'query', 'format': 'json', 'prop': 'imageinfo', 'iiprop': 'url|extmetadata', 'iiurlwidth': 960, 'titles': '|'.join('File:' + row[2] for row in REVIEWED)})
    result = json.loads(get('https://commons.wikimedia.org/w/api.php?' + query, 2_000_000))
    pages = {p['title']: p['imageinfo'][0] for p in result['query']['pages'].values()}
    MEDIA.mkdir(parents=True, exist_ok=True)
    CATALOG.parent.mkdir(parents=True, exist_ok=True)
    def fetch(row):
        species, slug, title, caption, kind = row
        info = pages['File:' + title]
        meta = info['extmetadata']
        license_name = meta['LicenseShortName']['value']
        if license_name not in {'CC BY 2.0', 'CC BY 4.0', 'CC BY-SA 3.0', 'CC BY-SA 4.0'}:
            raise ValueError('Unreviewed license')
        url = info['thumburl'].split('?')[0]
        if urllib.parse.urlparse(url).hostname not in {'thumb.wikimedia.org', 'upload.wikimedia.org'}:
            raise ValueError('Unexpected media host')
        data = get(url, 2_000_000)
        if not data.startswith(b'\xff\xd8\xff'):
            raise ValueError('Expected JPEG')
        (MEDIA / (slug + '.jpg')).write_bytes(data)
        record = dict(species=species, slug=slug, src='/media/' + slug + '.jpg', title=title, caption=caption, kind=kind,
                      author=plain(meta['Artist']['value']), license=license_name, licenseUrl=meta['LicenseUrl']['value'],
                      source=info['descriptionurl'], original=info['url'], download=url,
                      width=info['thumbwidth'], height=info['thumbheight'], sha256=hashlib.sha256(data).hexdigest(),
                      retrievedAt=datetime.now(timezone.utc).isoformat(),
                      changes='Wikimedia 960px thumbnail; displayed with CSS desaturation/contrast and optional card cropping. Full-image viewer preserves framing. No anatomy edited.')
        print(f'{slug}: {len(data):,} bytes / {license_name}')
        return record
    with ThreadPoolExecutor(max_workers=3) as pool:
        records = list(pool.map(fetch, REVIEWED))
    CATALOG.write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    credits = ['# GENESIS image credits', '', 'Open-license photographs, not DNA evidence. Images retain their individual licenses; no license for the application code is implied.', '']
    for item in records:
        credits += [f"## {item['species']}", f"{item['title']} — {item['author']}", f"Source: {item['source']}", f"License: {item['license']} — {item['licenseUrl']}", f"Description: {item['caption']}", f"Changes: {item['changes']}", f"SHA256: {item['sha256']}", '']
    (MEDIA / 'CREDITS.md').write_text('\n'.join(credits), encoding='utf-8')


if __name__ == '__main__':
    main()
