#!/bin/bash

echo " Pulling latest images..."

docker pull anish1144/emerald-water-backend:latest
docker pull anish1144/bottle:latest

echo " Stopping old containers..."

docker rm -f emerald-backend 2>/dev/null
docker rm -f emerald-frontend 2>/dev/null

# Ensure backend .env is valid UTF-8 (Docker rejects env files with invalid bytes)
if [ -f /home/ubuntu/Emerald-Water/backend/.env ]; then
  iconv -f UTF-8 -t UTF-8 -c /home/ubuntu/Emerald-Water/backend/.env > /tmp/backend_env_utf8 && mv /tmp/backend_env_utf8 /home/ubuntu/Emerald-Water/backend/.env
fi

echo "? Starting Backend..."

docker run -d \
  --name emerald-backend \
  --env-file /home/ubuntu/Emerald-Water/backend/.env \
  -p 5000:5000 \
  anish1144/emerald-water-backend:latest

echo "? Starting Frontend..."

docker run -d \
  --name emerald-frontend \
  -p 3000:3000 \
  anish1144/bottle:latest

echo "? Deployment Completed!"
docker ps

