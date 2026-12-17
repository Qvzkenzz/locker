# The small Linux computer each approved Locker AI gets.
# It has common tools for learning to code. Internet is switched on or off per person by the manager.
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      bash coreutils procps file less nano vim-tiny jq bc tree zip unzip git sqlite3 \
      python3 python3-venv python3-pip nodejs npm ca-certificates curl wget dnsutils \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -m -u 1000 -s /bin/bash pupil \
    && mkdir -p /work && chown 1000:1000 /work
# Starts the pupil's app when the sandbox starts, and again if it stops:
# /work/start.sh if there is one, otherwise a simple web server for /work/site. Output goes to /work/app.log.
RUN printf '%s\n' '#!/bin/bash' \
  'cd /work' \
  'export PATH=/work/.local/bin:/work/node_modules/.bin:$PATH' \
  'while true; do' \
  '  [ -f /work/app.log ] && [ "$(stat -c %s /work/app.log)" -gt 1000000 ] && tail -c 200000 /work/app.log > /tmp/app.log && cat /tmp/app.log > /work/app.log' \
  '  if [ -f /work/start.sh ]; then echo "== starting start.sh $(date)" >> /work/app.log; bash /work/start.sh >> /work/app.log 2>&1' \
  '  elif [ -d /work/site ]; then python3 -m http.server 8080 --bind 0.0.0.0 -d /work/site >> /work/app.log 2>&1' \
  '  else sleep 5; continue; fi' \
  '  sleep 3' \
  'done' > /usr/local/bin/locker-init && chmod 755 /usr/local/bin/locker-init
WORKDIR /work
USER 1000:1000
CMD ["/usr/local/bin/locker-init"]
