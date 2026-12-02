#!/bin/sh
# Run as root (Herdr root pane): sh /home/cdxker/work/cdxker/moodyboards/caddy/install.sh
set -e
install -m 0644 -o root -g root /home/cdxker/work/cdxker/moodyboards/caddy/moody /etc/caddy/conf.d/moody
caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy
echo "moody.localhost installed"
