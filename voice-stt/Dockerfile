FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=2700

WORKDIR /app

# The model download script needs both tools; the Vosk wheel is manylinux.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl unzip \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py download-model.sh ./
# Bake the 53 MB Apache-2.0 model into the image so cold starts do not depend
# on an external download. The image is roughly 250 MB.
RUN chmod +x download-model.sh && ./download-model.sh

EXPOSE 2700

# Render/Railway inject PORT; Fly/Hugging Face can set it explicitly.
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT}"]
