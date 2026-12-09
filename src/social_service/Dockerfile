# syntax=docker/dockerfile:1

# ---- build stage: resolve and install dependencies into an isolated virtualenv
FROM python:3.12-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
COPY requirements.txt .
RUN pip install -r requirements.txt

# ---- runtime stage: only the virtualenv and the application code, non-root
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH" \
    MEDIA_DIR=/data/media
WORKDIR /app
RUN groupadd --system app_user && useradd --system --gid app_user --home-dir /app app_user \
    && mkdir -p /data/media && chown -R app_user:app_user /data
COPY --from=build /opt/venv /opt/venv
COPY --chown=app_user:app_user app ./app

USER app_user
# avatars/banners (mount a named volume here; the directory is created owned by app_user so a fresh volume inherits it)
VOLUME ["/data/media"]
EXPOSE 8100

HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=12 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8100/internal/health', timeout=4).status == 200 else 1)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100", "--no-access-log", "--proxy-headers"]
