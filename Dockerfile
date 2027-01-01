# The room store. One Node file, no build step, one volume.
#
# Node 24 is required: the server imports the TypeScript protocol directly and relies on native type stripping,
# so there is no build step and no second implementation of the protocol to drift.
FROM node:24-alpine
WORKDIR /app

# The server plus the full protocol import graph it shares with the app:
# rooms.mjs -> net/room.ts + net/validate.ts -> net/games/*.ts + net/beat.ts
# -> the minigame reducers those validators project with. Copying only
# room.ts (the old image) crashed on boot: validate.ts was missing.
COPY server ./server
COPY src/lib/net ./src/lib/net
COPY src/lib/minigames/blind-draw.ts src/lib/minigames/cascade.ts \
     src/lib/minigames/hot-cold.ts src/lib/minigames/pulse.ts \
     src/lib/minigames/signal.ts src/lib/minigames/trade.ts \
     src/lib/minigames/tower-async.ts src/lib/minigames/tower-room.ts \
     src/lib/minigames/tower-pull.ts ./src/lib/minigames/
# Minimal manifest only: copying the app package.json made `npm install web-push`
# also install every app production dependency. The store needs type:module + web-push.
RUN echo '{"name":"ember-rooms","private":true,"type":"module"}' > package.json

# web-push is the store's one runtime dependency (your-move pings); without it
# subscriptions are stored but never sent. Install only it, not the app tree.
RUN npm install --no-save --ignore-scripts --omit=dev web-push@4.0.0 \
 && npm cache clean --force

ENV ROOM_PORT=8891 \
    ROOM_HOST=0.0.0.0 \
    ROOM_STORE=/data \
    NODE_ENV=production

RUN mkdir -p /data && chown node:node /data /app
USER node
VOLUME ["/data"]
EXPOSE 8891

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD node -e "fetch('http://127.0.0.1:8891/room/AAAA?seat=a').then(r=>process.exit(r.status===404?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/rooms.mjs"]
