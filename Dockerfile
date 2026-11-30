# The room store. One Node file, no dependencies, one volume.
#
# Node 24 is required: the server imports the TypeScript protocol directly and relies on native type stripping,
# so there is no build step and no second implementation of the protocol to drift.
FROM node:24-alpine
WORKDIR /app

# the server plus the protocol it shares with the app
COPY server ./server
COPY src/lib/net/room.ts ./src/lib/net/room.ts
COPY package.json ./

ENV ROOM_PORT=8891 \
    ROOM_HOST=0.0.0.0 \
    ROOM_STORE=/data \
    NODE_ENV=production

RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 8891

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD node -e "fetch('http://127.0.0.1:8891/room/AAAA?seat=a').then(r=>process.exit(r.status===404?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/rooms.mjs"]
