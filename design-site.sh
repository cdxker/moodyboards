#!/bin/sh
# Rebuild the static design system snapshot and publish it to Cloudflare Pages (moodyboards-design.pages.dev).
# The live page needs the local server; this copies its CSS, icons, a few thumbnails and board names into design-site/.
set -e
cd "$(dirname "$0")"
echo "Build steps are in the Dec 10 2026 session; rerun them, then:"
echo "wrangler pages deploy design-site --project-name moodyboards-design --branch main"
