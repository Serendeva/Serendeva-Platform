# Nightly Postgres backup + restore drill (scripts/backup). The PostgreSQL 17 client matches the server's major
# version (postgres:17-alpine). Plain Alpine instead of the postgres image: that image declares a data VOLUME
# that would create a pointless anonymous volume for this container. Build from the repo root:
#   docker build -f docker/backup.Dockerfile -t serendeva-backup .
FROM alpine:3.24
RUN apk add --no-cache postgresql17-client aws-cli openssl bash
COPY scripts/backup/lib.sh scripts/backup/pg-backup.sh scripts/backup/pg-restore-drill.sh \
     scripts/backup/backup-entrypoint.sh scripts/backup/backup-healthcheck.sh /usr/local/bin/
# Root-owned scripts the runtime user cannot rewrite; /work (a volume) holds scratch dumps and the state files.
RUN adduser -D -u 10001 backup && mkdir /work && chown backup /work && chmod 755 /usr/local/bin/*.sh
USER backup
WORKDIR /work
ENV BACKUP_TMPDIR=/work
ENTRYPOINT ["/usr/local/bin/backup-entrypoint.sh"]
