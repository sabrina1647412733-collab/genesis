"""从 GBIF 为每个恐龙属取一张可授权图片（方案 C 的自动部分）。

- 只读查询 GBIF 公开 API，按授权白名单挑选
- 下载后校验 magic bytes，压缩到统一尺寸，写入 frontend/public/media/dinos/
- 输出 frontend/src/data/dinosaur-photos.json（含作者/授权/来源/哈希）
- 无图物种写入 .runtime/photo-needed.csv
用法：python fetch_dino_photos.py --limit 10          只跑前 10 个（试跑）
      python fetch_dino_photos.py                   跑全部
"""
import argparse
import csv
import hashlib
import io
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path('E:/AI-Platform/Projects/genesis')
CATALOG = ROOT / 'data/catalog/dinosaurs.json'
OUT_DIR = ROOT / 'frontend/public/media/dinos'
OUT_JSON = ROOT / 'frontend/src/data/dinosaur-photos.json'
MISSING_CSV = ROOT / '.runtime/photo-needed.csv'
UA = {'User-Agent': 'GENESIS-course-project/0.1 (educational use)'}

# 授权优先级（数字越小越优先）；只接受这些
LICENSES = [
    ('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0 1.0', 0),
    ('http://creativecommons.org/publicdomain/zero/1.0/', 'CC0 1.0', 0),
    ('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0', 1),
    ('http://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0', 1),
    ('https://creativecommons.org/licenses/by/3.0/', 'CC BY 3.0', 1),
    ('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0', 2),
    ('https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY-NC 4.0', 3),
    ('https://creativecommons.org/licenses/by-nc-sa/4.0/', 'CC BY-NC-SA 4.0', 4),
    ('http://creativecommons.org/licenses/by-nc-sa/4.0/', 'CC BY-NC-SA 4.0', 4),
    ('https://creativecommons.org/licenses/by-nc-sa/3.0/', 'CC BY-NC-SA 3.0', 5),
    ('http://creativecommons.org/licenses/by-nc-sa/3.0/', 'CC BY-NC-SA 3.0', 5),
]
LOCKED = {'https://creativecommons.org/publicdomain/zero/1.0/legalcode': 'CC0 1.0'}
BLOCK_HOSTS = ('arctos.database.museum',)  # 实测超时


def get_json(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode('utf-8'))


def license_rank(value):
    if not value:
        return None
    v = value.strip()
    if v in LOCKED:
        return LOCKED[v], 0
    for prefix, label, rank in LICENSES:
        if v == prefix or v.rstrip('/') == prefix.rstrip('/'):
            return label, rank
    return None


def slug(name):
    base = name.split()[0] if ' ' in name else name
    return re.sub(r'[^a-z0-9-]', '', base.lower())


def match_key(name):
    for candidate in (name, name.split()[0]):
        try:
            info = get_json('https://api.gbif.org/v1/species/match?name=' + urllib.parse.quote(candidate))
        except Exception:
            continue
        key = info.get('usageKey')
        if key and (info.get('confidence') or 0) >= 80:
            return key, info
        time.sleep(0.2)
    return None, None


def candidates(key):
    """返回按授权优先级排序的候选图片。"""
    try:
        data = get_json(f'https://api.gbif.org/v1/occurrence/search?taxonKey={key}&mediaType=StillImage&limit=60')
    except Exception:
        return []
    picked = []
    for rec in data.get('results', []):
        for media in rec.get('media', []):
            if media.get('type') not in (None, 'StillImage'):
                continue
            url = media.get('identifier') or ''
            if not url.startswith('http') or any(h in url for h in BLOCK_HOSTS):
                continue
            parsed = license_rank(media.get('license') or rec.get('license'))
            if not parsed:
                continue
            label, rank = parsed
            picked.append({
                'url': url,
                'license': label,
                'rank': rank,
                'creator': media.get('creator') or rec.get('recordedBy') or rec.get('rightsHolder') or '',
                'publisher': media.get('publisher') or '',
                'source': media.get('references') or rec.get('references') or url,
            })
    picked.sort(key=lambda item: item['rank'])
    return picked


def download(url, timeout=30):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        if resp.status != 200:
            return None
        data = resp.read(8 * 1024 * 1024)
    if not (data[:3] == b'\xff\xd8\xff' or data[:8] == b'\x89PNG\r\n\x1a\n' or data[:4] == b'RIFF'):
        return None
    return data


def normalise(raw):
    image = Image.open(io.BytesIO(raw))
    if image.mode not in ('RGB', 'L'):
        image = image.convert('RGB')
    image.thumbnail((900, 900))
    buffer = io.BytesIO()
    image.save(buffer, 'JPEG', quality=78, optimize=True, progressive=True)
    return buffer.getvalue(), image.size


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--limit', type=int, default=0)
    parser.add_argument('--force', action='store_true')
    args = parser.parse_args()

    entries = json.loads(CATALOG.read_text(encoding='utf-8'))['entries']
    existing = json.loads(OUT_JSON.read_text(encoding='utf-8')) if OUT_JSON.exists() else {'photos': {}}
    photos = existing.get('photos', {})
    missing = []
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    todo = entries[:args.limit] if args.limit else entries
    for index, entry in enumerate(todo, 1):
        name = entry['scientific_name']
        file_slug = slug(name)
        target = OUT_DIR / f'{file_slug}.jpg'
        if not args.force and name in photos and target.exists():
            print(f'[{index}/{len(todo)}] {name} 已有，跳过')
            continue
        key, info = match_key(name)
        if not key:
            print(f'[{index}/{len(todo)}] {name} GBIF 无匹配')
            missing.append([name, entry.get('common_name', ''), 'GBIF 无匹配'])
            continue
        got = None
        for cand in candidates(key)[:8]:
            try:
                raw = download(cand['url'])
            except Exception:
                continue
            if not raw:
                continue
            try:
                data, size = normalise(raw)
            except Exception:
                continue
            if len(data) < 6000:
                continue
            target.write_bytes(data)
            got = {
                'file': f'/media/dinos/{file_slug}.jpg',
                'width': size[0],
                'height': size[1],
                'bytes': len(data),
                'sha256': hashlib.sha256(data).hexdigest(),
                'author': cand['creator'] or '未署名',
                'license': cand['license'],
                'source': cand['source'],
                'publisher': cand['publisher'],
                'retrieved_at': time.strftime('%Y-%m-%d'),
                'gbif_key': key,
                'note': '来自 GBIF 记录的物种图片；用途为课程展示，正式引用请核对原始出处与授权。',
            }
            photos[name] = got
            break
        if got:
            print(f"[{index}/{len(todo)}] {name} OK {got['license']} {got['bytes'] // 1024}KB")
        else:
            print(f'[{index}/{len(todo)}] {name} -- 无可用授权图片')
            missing.append([name, entry.get('common_name', ''), '无白名单授权图片'])
        time.sleep(0.25)

    OUT_JSON.write_text(json.dumps({'generated_at': time.strftime('%Y-%m-%d'), 'photos': photos},
                                   ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    with MISSING_CSV.open('w', encoding='utf-8-sig', newline='') as fh:
        writer = csv.writer(fh)
        writer.writerow(['scientific_name', 'common_name', 'reason'])
        writer.writerows(missing)
    print(f'\n完成：有图 {len(photos)} / {len(entries)}，待补 {len(missing)}（清单 {MISSING_CSV}）')


if __name__ == '__main__':
    main()
