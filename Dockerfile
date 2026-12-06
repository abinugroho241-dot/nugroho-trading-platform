FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV LAB_ENABLE_RUNNER=false
ENV LAB_PYTHON_BIN=python3
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv python3-pip && rm -rf /var/lib/apt/lists/*
COPY --from=build /app ./
RUN python3 -m venv /opt/lab-venv && /opt/lab-venv/bin/pip install --no-cache-dir "pandas>=2,<3"
ENV LAB_PYTHON_BIN=/opt/lab-venv/bin/python
EXPOSE 3000
CMD ["npm","run","start"]
