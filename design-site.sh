#!/bin/sh
# Rebuild the static design system snapshot and publish it to https://moodyboards-design.pages.dev
# The live page (moody.localhost/design.html) reads the local server. This builds the React design page
# into its own folder, bakes 9 recent image thumbnails beside it, then deploys with the main Cloudflare account.
# The page tries /api/items first and falls back to the baked /api/items.json.
set -e
cd "$(dirname "$0")"
D=design-site; rm -rf $D
(cd web && VITE_APP_URL=http://moody.nightbrew/ npx vite build --outDir ../$D --emptyOutDir)
mv -f $D/design.html $D/index.html
mkdir -p $D/thumb $D/api
curl -s 'http://moody.localhost/api/items?kind=image&limit=9&sort=new' > $D/api/items.json
python3 - "$D" <<'PY'
import json, sys, urllib.request
D = sys.argv[1]
items = json.load(open(D + '/api/items.json'))['items']
for i in [x['id'] for x in items]:
    try: open(f'{D}/thumb/{i}', 'wb').write(urllib.request.urlopen(f'http://moody.localhost/thumb/{i}').read())
    except Exception as e: print('missing thumb', i, e)
json.dump({'items': [{'id': x['id'], 'title': x['title']} for x in items]}, open(D + '/api/items.json', 'w'))
PY
printf '/thumb/*\n  Content-Type: image/jpeg\n/api/*\n  Content-Type: application/json\n' > $D/_headers
bash -c 'eval "$(grep "^export MAIN_CLOUDFLARE_" ~/.env)"; export CLOUDFLARE_EMAIL="$MAIN_CLOUDFLARE_EMAIL" CLOUDFLARE_API_KEY="$MAIN_CLOUDFLARE_API_KEY"; wrangler pages deploy design-site --project-name moodyboards-design --branch main --commit-dirty=true'
