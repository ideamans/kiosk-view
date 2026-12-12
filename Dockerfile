FROM node:24-slim

WORKDIR /app

COPY .next/standalone ./
COPY .next/static ./.next/static

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# 動画の棚。compose でボリュームを当てる
ENV VIDEO_DIR=/data/videos
RUN mkdir -p /data/videos

CMD ["node", "server.js"]
