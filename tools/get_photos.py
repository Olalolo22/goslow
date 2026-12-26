"""Fetches the real photos that Oke Market is made from, and writes the credits.

  python3 tools/get_photos.py            download the photos into tools/photos/ (about 25 MB, a few minutes)
  python3 tools/get_photos.py --credits  only rewrite licences/Photos.md and js/credits.js

The photos are on Wikimedia Commons. tools/oke_sources.json says which ones, who took them and under what licence.
You only need this if you want to change the pictures: the finished ones are already in img/.
After this, run: python3 tools/make_oke.py   and then: node tools/pack.mjs
"""
import json, os, random, sys, time, urllib.error, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); OUT = os.path.join(HERE, 'photos')
SRC = json.load(open(os.path.join(HERE, 'oke_sources.json'), encoding='utf8'))
UA = 'GoSlowTextureBot/1.0 (https://github.com/Olalolo22/goslow) python-urllib/3'  # Wikimedia asks every script to say who it is
def get(url, tries=12):
    """One request at a time, and wait for as long as the server says."""
    for t in range(tries):
        time.sleep(1.2)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=90) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503): raise
            w = e.headers.get('Retry-After', ''); w = int(w) if w.isdigit() else 20; print(f'  asked to wait {w} seconds'); time.sleep(w + 2 + random.random() * 2 + t)
    sys.exit('Wikimedia is still busy. Try again later; finished photos are kept.')
def photos():
    os.makedirs(OUT, exist_ok=True); todo = [k for k in SRC if not os.path.exists(os.path.join(OUT, k + '.jpg'))]; print(f'{len(SRC) - len(todo)} photos here, {len(todo)} to fetch')
    for w in sorted({SRC[k]['width'] for k in todo}):  # one question per size
        ks = [k for k in todo if SRC[k]['width'] == w]; q = urllib.parse.urlencode({'action': 'query', 'format': 'json', 'formatversion': 2, 'prop': 'imageinfo', 'iiprop': 'url', 'iiurlwidth': w, 'titles': '|'.join('File:' + SRC[k]['title'] for k in ks)})
        r = json.loads(get('https://commons.wikimedia.org/w/api.php?' + q)); url = {p['title'][5:]: p['imageinfo'][0]['thumburl'] for p in r['query']['pages'] if p.get('imageinfo')}
        for k in ks:
            u = url.get(SRC[k]['title'])
            if not u: print('gone from Commons:', SRC[k]['title']); continue
            data = get(u); open(os.path.join(OUT, k + '.jpg'), 'wb').write(data); print(f'{k}.jpg  {len(data) // 1024} KB')
def credits():
    lic = lambda s: f"[{s['licence']}]({s['licence_url']})" if s['licence_url'] else s['licence']
    L = ['# Photo credits', '', 'The walls, doors, shop fronts, roofs, goods and ground in Oke Market are made from these photos on Wikimedia Commons. Thank you to everyone who took them.', '', '**What was changed:** small pieces were cut out, straightened, evened out and painted over. Brand names, phone numbers and logos were blurred. No faces were kept. The pieces were then put together in the picture files `img/oke.webp`, `img/oke-glow.webp`, `img/oke-dirt.webp` and `img/oke-tar.webp`.', '', '**Licence of those four picture files:** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0). Anyone may reuse them if they credit the photographers below and share their version under the same licence. This covers the pictures, not the rest of the game.', '', 'The photographers have nothing to do with this game and have not endorsed it. The photos come from Lagos and from other places in Nigeria.', '', '| Photo | By | Licence | Used for |', '| --- | --- | --- | --- |']
    L += [f"| [{s['title'].rsplit('.', 1)[0]}]({s['page']}) | {s['by']} | {lic(s)} | {', '.join(s['used_for'])} |" for s in SRC.values()]
    open(os.path.join(ROOT, 'licences', 'Photos.md'), 'w', encoding='utf8').write('\n'.join(L) + '\n')
    rows = [[s['title'].rsplit('.', 1)[0], s['by'], s['licence'], s['page'].split('/wiki/File:')[1]] for s in SRC.values()]
    open(os.path.join(ROOT, 'js', 'credits.js'), 'w', encoding='utf8').write('// Made by tools/get_photos.py. The photos behind Oke Market: title, who took it, licence, page on Wikimedia Commons.\nexport const PHOTOS = [\n' + ',\n'.join('  ' + json.dumps(r, ensure_ascii=False) for r in rows) + '\n];\n'); print(f'credits for {len(rows)} photos written')
if __name__ == '__main__':
    if '--credits' not in sys.argv: photos()
    credits()
