FROM python:3.13-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements-prod.txt /app/backend/requirements-prod.txt
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.11.0+cpu \
    && pip install --no-cache-dir -r /app/backend/requirements-prod.txt

COPY ml /app/ml
COPY backend /app/backend
COPY models /app/models
COPY reports/metrics /app/reports/metrics
COPY data/field_recordings /app/data/field_recordings

RUN mkdir -p /app/backend/uploads/audio /app/backend/uploads/spectrograms /app/backend/uploads/tmp /tmp/matplotlib

ENV PYTHONPATH=/app
ENV PYTHONUNBUFFERED=1
ENV MPLCONFIGDIR=/tmp/matplotlib

EXPOSE 8000

CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
