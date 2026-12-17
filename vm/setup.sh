#!/usr/bin/env bash
# Sets up a Locker AI server VM (Ubuntu 24.04). Safe to run again: it updates things and keeps the key.
# Run it in the VM's SSH window:
#   curl -fsSL https://www.getlocker.co.uk/vm/setup.sh | sudo DOMAIN=vm.getlocker.co.uk SITES=sites.getlocker.co.uk bash
# DOMAIN is the manager's address. SITES is where pupils' websites appear (name.SITES); it needs a wildcard
# DNS record (*.sites -> this VM). Leave SITES out to switch website hosting off.
set -euo pipefail

DOMAIN="${DOMAIN:-}"
SITES="${SITES:-}"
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

say "Setting up the sandbox network and its firewall"
# Google Cloud's network carries packets of at most 1460 bytes, so the sandbox network must match,
# or big downloads and some HTTPS sites (GitHub, npm) hang. An older network with the wrong size is
# rebuilt; sandboxes on it are stopped first (their files are kept in their volumes).
MTU="$(ip -o link show "$(ip route show default | awk '{print $5; exit}')" | sed -n 's/.* mtu \([0-9]*\).*/\1/p')"
MTU="${MTU:-1460}"
if docker network inspect lkweb >/dev/null 2>&1 && [ "$(docker network inspect -f '{{index .Options "com.docker.network.driver.mtu"}}' lkweb)" != "$MTU" ]; then
  docker ps -aq --filter name=^lk- | xargs -r docker stop -t 2 >/dev/null
  docker ps -aq --filter name=^lk- | xargs -r docker container rm >/dev/null
  docker network rm lkweb lkhost >/dev/null 2>&1 || true
fi
# Sandboxes with internet use this network. They can't see each other (icc off).
docker network inspect lkweb >/dev/null 2>&1 || docker network create --driver bridge --subnet 172.30.0.0/16 \
  -o com.docker.network.bridge.name=lkweb0 -o com.docker.network.bridge.enable_icc=false -o com.docker.network.driver.mtu=$MTU lkweb
# Sandboxes without internet use this one: only the manager can reach them (to show their website).
docker network inspect lkhost >/dev/null 2>&1 || docker network create --driver bridge --internal --subnet 172.31.0.0/16 \
  -o com.docker.network.bridge.name=lkhost0 -o com.docker.network.bridge.enable_icc=false -o com.docker.network.driver.mtu=$MTU lkhost
cat > /usr/local/sbin/locker-firewall <<'FW'
#!/usr/bin/env bash
# Hard limits for sandboxes with internet. The AI decides what to do online, but it can never:
# reach private networks or Google's metadata server (it holds this VM's cloud login), reach this VM,
# send email, use chat/IRC or crypto-mining ports, send odd UDP traffic, open lots of connections,
# or move data faster than a few MB/s.
set -e
IF=lkweb0
ipt() { iptables -w "$@"; }
ipt -N LOCKER-WEB 2>/dev/null || ipt -F LOCKER-WEB
ipt -N DOCKER-USER 2>/dev/null || true
ipt -C DOCKER-USER -i $IF -j LOCKER-WEB 2>/dev/null || ipt -I DOCKER-USER -i $IF -j LOCKER-WEB
ipt -C DOCKER-USER -o $IF -m hashlimit --hashlimit-mode dstip --hashlimit-above 4mb/s --hashlimit-burst 16mb --hashlimit-name lkdown -j DROP 2>/dev/null \
  || ipt -I DOCKER-USER -o $IF -m hashlimit --hashlimit-mode dstip --hashlimit-above 4mb/s --hashlimit-burst 16mb --hashlimit-name lkdown -j DROP
for net in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 224.0.0.0/3; do
  ipt -A LOCKER-WEB -d $net -j DROP
done
ipt -A LOCKER-WEB -p tcp -m multiport --dports 25,465,587,2525,6660:6669,6697 -j DROP
ipt -A LOCKER-WEB -p tcp -m multiport --dports 3333,4444,5555,7777,8333,9999,14433,14444,45560,45700 -j DROP
ipt -A LOCKER-WEB -p udp -m multiport --dports 53,123,443 -m hashlimit --hashlimit-mode srcip --hashlimit-upto 50/sec --hashlimit-name lkudp -j RETURN
ipt -A LOCKER-WEB -p udp -j DROP
ipt -A LOCKER-WEB -p tcp --syn -m connlimit --connlimit-above 32 --connlimit-mask 32 -j DROP
ipt -A LOCKER-WEB -p tcp --syn -m hashlimit --hashlimit-mode srcip --hashlimit-above 20/sec --hashlimit-burst 40 --hashlimit-name lksyn -j DROP
ipt -A LOCKER-WEB -m hashlimit --hashlimit-mode srcip --hashlimit-above 2mb/s --hashlimit-burst 8mb --hashlimit-name lkup -j DROP
ipt -A LOCKER-WEB -j RETURN
# nothing from the sandboxes may reach this VM itself (the manager can still open their websites:
# its connections start on the VM, so the replies count as established)
for B in $IF lkhost0; do
  ipt -C INPUT -i $B -j DROP 2>/dev/null || ipt -I INPUT -i $B -j DROP
  ipt -C INPUT -i $B -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT 2>/dev/null || ipt -I INPUT -i $B -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
  # no IPv6 for sandboxes
  ip6tables -w -C FORWARD -i $B -j DROP 2>/dev/null || ip6tables -w -I FORWARD -i $B -j DROP
done
FW
chmod 755 /usr/local/sbin/locker-firewall
cat > /etc/systemd/system/locker-firewall.service <<'UNIT'
[Unit]
Description=Firewall for Locker AI sandboxes
After=docker.service
Requires=docker.service
PartOf=docker.service

[Service]
Type=oneshot
RemainAfterExit=true
ExecStart=/usr/local/sbin/locker-firewall

[Install]
WantedBy=multi-user.target docker.service
UNIT
systemctl daemon-reload
systemctl enable locker-firewall
systemctl restart locker-firewall

say "Creating the manager's user and secret key"
id lockermgr >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin lockermgr
usermod -aG docker lockermgr
if [ ! -s /etc/locker-manager.env ]; then
  umask 077
  echo "LOCKER_VM_KEY=$(openssl rand -hex 32)" > /etc/locker-manager.env
fi
sed -i '/^SITES_DOMAIN=/d' /etc/locker-manager.env
echo "SITES_DOMAIN=$SITES" >> /etc/locker-manager.env
chown root:lockermgr /etc/locker-manager.env && chmod 640 /etc/locker-manager.env

cat > /etc/systemd/system/locker-manager.service <<'UNIT'
[Unit]
Description=Locker AI server manager
After=docker.service network-online.target locker-firewall.service
Requires=docker.service locker-firewall.service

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
if [ -n "$SITES" ]; then
cat > /etc/caddy/Caddyfile <<CADDY
{
	on_demand_tls {
		ask http://127.0.0.1:8787/tls-ok
	}
}
$DOMAIN {
	reverse_proxy 127.0.0.1:8787
	request_body {
		max_size 2MB
	}
}
# pupils' websites: a certificate is fetched for each name the first time it's visited,
# but only after the manager confirms the name belongs to someone (the ask above)
https:// {
	tls {
		on_demand
	}
	request_body {
		max_size 20MB
	}
	reverse_proxy 127.0.0.1:8787
}
CADDY
else
cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
	reverse_proxy 127.0.0.1:8787
	request_body {
		max_size 2MB
	}
}
CADDY
fi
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
$( [ -n "$SITES" ] && printf '   LOCKER_SITES_DOMAIN = %s\n' "$SITES" )

 Keep the key private. Don't paste it in chats or code.
 To see it again later: sudo cat /etc/locker-manager.env
==========================================================
DONE
