FROM python:3.13-slim
ARG PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
RUN apt-get update && apt-get install -y --no-install-recommends mafft && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.lock.txt .
RUN pip install --no-cache-dir -i $PIP_INDEX_URL -r requirements.lock.txt
COPY app ./app
COPY migrations ./migrations
COPY alembic.ini .
RUN mkdir /storage && chown 10001:10001 /storage
ENV GENESIS_DATA=/data
ENV GENESIS_STORAGE=/storage
ENV TMPDIR=/tmp
USER 10001:10001
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health',timeout=3)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
