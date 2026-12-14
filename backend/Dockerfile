FROM mambaorg/micromamba:1.5.10-jammy

ARG MAMBA_DOCKERFILE_ACTIVATE=1

USER root
WORKDIR /app

RUN micromamba install -y -n base -c conda-forge \
    python=3.12 \
    pip \
    xtb \
    rdkit \
    ase \
    numpy \
    scipy \
    && micromamba clean --all --yes

ENV PATH="/opt/conda/bin:$PATH" \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    MAX_CONCURRENT_XTB=1 \
    PORT=8000 \
    PYTHONUNBUFFERED=1

RUN pip install --no-cache-dir \
    fastapi==0.136.1 \
    uvicorn==0.46.0 \
    pydantic==2.13.2 \
    python-multipart==0.0.27

COPY --chown=$MAMBA_USER:$MAMBA_USER main.py ./
COPY --chown=$MAMBA_USER:$MAMBA_USER models ./models
COPY --chown=$MAMBA_USER:$MAMBA_USER routers ./routers
COPY --chown=$MAMBA_USER:$MAMBA_USER services ./services
COPY --chown=$MAMBA_USER:$MAMBA_USER utils ./utils
COPY --chown=$MAMBA_USER:$MAMBA_USER data/price_database.json ./data/price_database.json

RUN mkdir -p /app/data/uploads && chown -R $MAMBA_USER:$MAMBA_USER /app

USER $MAMBA_USER
EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
