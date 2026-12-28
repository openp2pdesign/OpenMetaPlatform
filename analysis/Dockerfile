# The analysis service of OpenMetaPlatform. See README.md
#
#   docker build -t openmeta-analysis analysis
#   docker build -t openmeta-analysis-test --target test analysis

FROM python:3.13.18-slim-trixie AS build
RUN python -m venv /venv
COPY requirements.txt /
# --no-deps: every package, with its version, is in the file
RUN /venv/bin/pip install --no-cache-dir --no-deps -r /requirements.txt \
    && /venv/bin/pip uninstall --yes pip

FROM python:3.13.18-slim-trixie AS service
ENV PATH=/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin analysis
COPY --from=build /venv /venv
WORKDIR /service
COPY requirements.txt ./
COPY analysis_service ./analysis_service
RUN python -m compileall -q analysis_service
USER analysis
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"]
CMD ["uvicorn", "analysis_service.web:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--no-server-header"]

# Only to run the tests in the same image: they are mounted, see README.md
FROM service AS test
USER root
COPY requirements-test.txt ./
RUN /usr/local/bin/pip --python /venv/bin/python install --no-cache-dir \
    --no-deps -r requirements-test.txt
USER analysis
CMD ["python", "-m", "pytest", "-q", "-p", "no:cacheprovider", "tests"]

# Without a target, the image is the service
FROM service
