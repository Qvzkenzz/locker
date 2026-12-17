# The small Linux computer each approved Locker AI gets.
# It has common tools for learning to code. It has no internet, so nothing can be downloaded from inside it.
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      bash coreutils procps file less nano vim-tiny jq bc tree zip unzip git sqlite3 \
      python3 python3-venv nodejs ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -m -u 1000 -s /bin/bash pupil \
    && mkdir -p /work && chown 1000:1000 /work
WORKDIR /work
USER 1000:1000
CMD ["sleep", "infinity"]
