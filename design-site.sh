#!/bin/sh
# Rebuild the static design system snapshot and publish it to https://moodyboards-design.pages.dev
# The live page (moody.localhost/design.html) reads the local server; this bakes its CSS, icons,
# 9 recent image thumbnails and 3 board names into design-site/, then deploys with the main Cloudflare account.
set -e
cd "$(dirname "$0")"
D=design-site; rm -rf $D; mkdir -p $D/thumb $D/api
cp public/tokens.css public/style.css public/icons.js $D/
curl -s 'http://moody.localhost/api/items?kind=image&limit=9&sort=new' > $D/api/items.json
curl -s 'http://moody.localhost/api/boards' > $D/api/boards.json
python3 - "$D" <<'PY'
import json, sys, urllib.request
D = sys.argv[1]
items = json.load(open(D + '/api/items.json'))['items']
boards = json.load(open(D + '/api/boards.json'))[:3]
for i in [x['id'] for x in items] + [b['cover_id'] for b in boards if b.get('cover_id')]:
    try: open(f'{D}/thumb/{i}', 'wb').write(urllib.request.urlopen(f'http://moody.localhost/thumb/{i}').read())
    except Exception as e: print('missing thumb', i, e)
json.dump(boards, open(D + '/api/boards.json', 'w'))
json.dump({'items': [{'id': x['id'], 'title': x['title']} for x in items]}, open(D + '/api/items.json', 'w'))
s = open('public/design.html').read()
s = s.replace('get("/api/items?kind=image&limit=9&sort=new")', 'get("/api/items.json")').replace('get("/api/boards")', 'get("/api/boards.json")')
s = s.replace('<a href="/">Open MoodyBoards</a>', '<a href="http://moody.nightbrew/">Open MoodyBoards</a>')
open(D + '/index.html', 'w').write(s)
PY
printf '/thumb/*\n  Content-Type: image/jpeg\n' > $D/_headers
bash -c 'eval "$(grep "^export MAIN_CLOUDFLARE_" ~/.env)"; export CLOUDFLARE_EMAIL="$MAIN_CLOUDFLARE_EMAIL" CLOUDFLARE_API_KEY="$MAIN_CLOUDFLARE_API_KEY"; wrangler pages deploy design-site --project-name moodyboards-design --branch main --commit-dirty=true'
