# 1) 클라이언트 빌드
FROM node:22-alpine AS web
WORKDIR /web
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# 2) 서버 런타임
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 GREYZONE_STATIC=/app/static
WORKDIR /app
COPY server/requirements.txt server/requirements-postgres.txt ./
RUN pip install --no-cache-dir -r requirements-postgres.txt
COPY server/app ./app
COPY --from=web /web/dist ./static
RUN useradd -r -u 10001 gz && mkdir -p /data && chown gz /data
USER gz
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
