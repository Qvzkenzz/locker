#!/usr/bin/env bash
# Sets up a Locker AI server VM (Ubuntu 24.04). Safe to run again: it updates things and keeps the key.
# Run it in the VM's SSH window:
#   curl -fsSL https://www.getlocker.co.uk/vm/setup.sh | sudo DOMAIN=vm.getlocker.co.uk bash
set -euo pipefail

DOMAIN="${DOMAIN:-}"
BASE="${BASE:-https://www.getlocker.co.uk/vm}"
if [ "$(id -u)" -ne 0 ]; then echo "Run this with sudo."; exit 1; fi
if [ -z "$DOMAIN" ]; then echo "Set DOMAIN, for example: sudo DOMAIN=vm.getlocker.co.uk bash setup.sh"; exit 1; fi
export DEBIAN_FRONTEND=noninteractive
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

say "Installing Docker, Node.js and tools"
apt-get update -y
apt-get install -y ca-certificates curl gnupg docker.io nodejs unattended-upgrades
systemctl enable --now docker

say "Installing gVisor (the extra sandbox layer)"
if ! command -v runsc >/dev/null; then
  curl -fsSL https://gvisor.dev/archive.key | gpg --dearmor --yes -o /usr/share/keyrings/gvisor-archive-keyring.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/gvisor-archive-keyring.gpg] https://storage.googleapis.com/gvisor/releases release main" > /etc/apt/sources.list.d/gvisor.list
  apt-get update -y && apt-get install -y runsc
fi
runsc install
systemctl restart docker

say "Installing Caddy (gives the manager HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi

say "Downloading the Locker manager"
install -d -m 755 /opt/locker-manager
curl -fsSL "$BASE/manager.js" -o /opt/locker-manager/manager.js
curl -fsSL "$BASE/sandbox.Dockerfile" -o /opt/locker-manager/sandbox.Dockerfile

say "Building the sandbox image"
docker build -t locker-sandbox -f /opt/locker-manager/sandbox.Dockerfile /opt/locker-manager

say "Creating the manager's user and secret key"
id lockermgr >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin lockermgr
usermod -aG docker lockermgr
if [ ! -s /etc/locker-manager.env ]; then
  umask 077
  echo "LOCKER_VM_KEY=$(openssl rand -hex 32)" > /etc/locker-manager.env
fi
chown root:lockermgr /etc/locker-manager.env && chmod 640 /etc/locker-manager.env

cat > /etc/systemd/system/locker-manager.service <<'UNIT'
[Unit]
Description=Locker AI server manager
After=docker.service network-online.target
Requires=docker.service

[Service]
User=lockermgr
Group=lockermgr
EnvironmentFile=/etc/locker-manager.env
ExecStart=/usr/bin/node /opt/locker-manager/manager.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable locker-manager
systemctl restart locker-manager

say "Setting up HTTPS for $DOMAIN"
cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
	reverse_proxy 127.0.0.1:8787
	request_body {
		max_size 2MB
	}
}
CADDY
systemctl enable caddy
systemctl reload caddy || systemctl restart caddy

sleep 2
if curl -fsS http://127.0.0.1:8787/health >/dev/null; then MGR="running"; else MGR="NOT running (check: journalctl -u locker-manager)"; fi
KEY="$(sed -n 's/^LOCKER_VM_KEY=//p' /etc/locker-manager.env)"
cat <<DONE

==========================================================
 Locker AI server is set up. The manager is $MGR.

 Now add these two secrets in Supabase:
   Supabase dashboard > Edge Functions > Secrets

   LOCKER_VM_URL  = https://$DOMAIN
   LOCKER_VM_KEY  = $KEY

 Keep the key private. Don't paste it in chats or code.
 To see it again later: sudo cat /etc/locker-manager.env
==========================================================
DONE
