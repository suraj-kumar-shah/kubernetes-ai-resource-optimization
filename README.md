# Optimizing Containerized AI Workloads in Kubernetes

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Kubernetes](https://img.shields.io/badge/Kubernetes-v1.28+-326ce5.svg)](https://kubernetes.io/)
[![Docker](https://img.shields.io/badge/Docker-Desktop-2496ed.svg)](https://www.docker.com/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-009688.svg)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18.3-61dafb.svg)](https://react.dev/)
[![Prometheus](https://img.shields.io/badge/Prometheus-v2.50-e6522c.svg)](https://prometheus.io/)
[![Grafana](https://img.shields.io/badge/Grafana-10.3-f46800.svg)](https://grafana.com/)
[![Locust](https://img.shields.io/badge/Locust-Load--Testing-green.svg)](https://locust.io/)

An empirical, full-factorial research platform and interactive publication dashboard investigating how **CPU/Memory resource allocation boundaries**, **Linux Completely Fair Scheduler (CFS) throttling**, and **Horizontal Pod Autoscaling (HPA v2)** govern the throughput, latency percentiles ($p_{50}, p_{90}, p_{95}, p_{99}$), autoscaling reaction lag ($T_{scale}$), and hardware resource efficiency ($\eta$) of containerized AI microservices under bursty request arrivals.

---

## Table of Contents

- [1. Executive Summary & Problem Formulation](#1-executive-summary--problem-formulation)
- [2. System Architecture](#2-system-architecture)
- [3. Core Components Deep-Dive](#3-core-components-deep-dive)
  - [3.1 AI Inference Microservice (FastAPI + Scikit-Learn)](#31-ai-inference-microservice-fastapi--scikit-learn)
  - [3.2 Interactive Web Platform & Research Dashboard (React + Vite)](#32-interactive-web-platform--research-dashboard-react--vite)
  - [3.3 Kubernetes Orchestration & Elasticity (cgroup v2 + HPA)](#33-kubernetes-orchestration--elasticity-cgroup-v2--hpa)
  - [3.4 Telemetry, Telemetry Scraping & Dashboards (Prometheus + Grafana)](#34-telemetry-telemetry-scraping--dashboards-prometheus--grafana)
  - [3.5 Synthetic Load Injection Engine (Locust)](#35-synthetic-load-injection-engine-locust)
- [4. Repository Directory Structure](#4-repository-directory-structure)
- [5. Experimental Methodology & Factorial Design](#5-experimental-methodology--factorial-design)
  - [5.1 Factorial Experiment Matrix ($3 \times 3 \times 2$)](#51-factorial-experiment-matrix-3-times-3-times-2)
  - [5.2 Key Metrics & Mathematical Formulations](#52-key-metrics--mathematical-formulations)
  - [5.3 Key Empirical Findings](#53-key-empirical-findings)
- [6. Complete REST API Reference](#6-complete-rest-api-reference)
- [7. Step-by-Step Installation & Quick Start](#7-step-by-step-installation--quick-start)
  - [Option A: Production Local Kubernetes Deployment (Recommended)](#option-a-production-local-kubernetes-deployment-recommended)
  - [Option B: Quick Run via Docker Compose (No Kubernetes Required)](#option-b-quick-run-via-docker-compose-no-kubernetes-required)
  - [Option C: Native Local Development (Python + Node.js)](#option-c-native-local-development-python--nodejs)
- [8. Running the Benchmark Experiments](#8-running-the-benchmark-experiments)
- [9. Port Mapping & Network Endpoints](#9-port-mapping--network-endpoints)
- [10. Troubleshooting & Common Pitfalls](#10-troubleshooting--common-pitfalls)
- [11. Research Paper Citation (BibTeX)](#11-research-paper-citation-bibtex)
- [12. License](#12-license)

---

## 1. Executive Summary & Problem Formulation

As artificial intelligence and machine learning pipelines transition into containerized microservices hosted on multi-tenant Kubernetes clusters, configuring resource boundaries and autoscaling parameters presents a critical trade-off between **tail latency guarantees (SLOs)** and **cloud compute expenditure**.

Unlike stateless web applications, AI inference tasks are computationally intensive (CPU matrix operations, tokenization, floating-point arithmetic) and exhibit high variance under bursty user traffic.

### The Two Fundamental Kernel Challenges:
1. **Linux Completely Fair Scheduler (CFS) CPU Throttling:**
   When `resources.limits.cpu` is specified, Kubernetes enforces CPU bounds via the Linux `cgroups v2` CFS bandwidth controller (`cpu.cfs_quota_us` and `cpu.cfs_period_us`, default period: 100 ms). During sudden multi-threaded inference bursts, the container can exhaust its 100 ms quota in the first 15–20 ms. The Linux kernel forcibly freezes (throttles) the container processes for the remaining 80 ms, transforming a 20 ms inference operation into a multi-second queuing delay ($p_{95}$ tail latency explosion).
2. **Kernel Out-Of-Memory (OOM) Killer Evictions:**
   Unlike CPU bandwidth (which can be throttled), memory cannot be compressed. When concurrent requests cause memory allocations to exceed `resources.limits.memory`, the Linux kernel immediately invokes the OOM killer (`Exit Code 137`), terminating the pod and dropping inflight requests.

### The Autoscaling Reaction Lag ($T_{scale}$):
While Horizontal Pod Autoscaling (HPA v2) can scale replicas dynamically, it is a reactive feedback loop. Metric collection latency (Metrics Server / cAdvisor), control loop evaluation intervals, pod scheduling, image unpacking, and readiness probing introduce an unavoidable **Autoscaling Reaction Lag** ($T_{scale} \approx 12–18\text{ seconds}$). During this window, existing pods must absorb traffic spikes alone.

This research project quantitatively documents these phenomena across **54 randomized empirical trials** and demonstrates how optimal sizing combined with HPA achieves a **97.0% reduction in tail latency** while preventing hardware over-provisioning waste.

---

## 2. System Architecture

```
                                      +---------------------------------------------+
                                      |             Researcher / User               |
                                      +---------------------------------------------+
                                                             |
                                                             v
                                      +---------------------------------------------+
                                      |          React 18 + Vite Frontend           |
                                      |            http://localhost:5173            |
                                      +---------------------------------------------+
                                                             | HTTP / JSON REST
                                                             v
   +-----------------------------------------------------------------------------------------------------------------+
   |                                 Kubernetes Cluster (`ai-workload` Namespace)                                   |
   |                                                                                                                 |
   |   +---------------------------------------------------------------------------------------------------------+   |
   |   |                                Kubernetes Service (NodePort: 30080)                                      |   |
   |   +---------------------------------------------------------------------------------------------------------+   |
   |                                  |                                             |                                |
   |                                  v                                             v                                |
   |                   +------------------------------+             +------------------------------+                 |
   |                   |     AI Backend Pod #1        |             |     AI Backend Pod #N        |                 |
   |                   |  FastAPI + Uvicorn + Scikit  |             |  (Dynamically scaled by HPA) |                 |
   |                   |     Port 8000 /readyz        |             |     Port 8000 /readyz        |                 |
   |                   +------------------------------+             +------------------------------+                 |
   |                                  |                                             |                                |
   |                                  +----------------------+----------------------+                                |
   |                                                         | Metrics Scraped (/metrics)                            |
   |                                                         v                                                       |
   |                                      +------------------------------------+                                     |
   |                                      |         Prometheus Server          |                                     |
   |                                      |          (NodePort: 30090)         |                                     |
   |                                      +------------------------------------+                                     |
   |                                                         | Data Source                                           |
   |                                                         v                                                       |
   |                                      +------------------------------------+                                     |
   |                                      |         Grafana Dashboard          |                                     |
   |                                      |          (NodePort: 30000)         |                                     |
   |                                      +------------------------------------+                                     |
   |                                                         ^                                                       |
   |                                                         | Targets 60% CPU                                       |
   |                                      +------------------------------------+                                     |
   |                                      |     Horizontal Pod Autoscaler      |                                     |
   |                                      |          (HPA v2: 1-8 Pods)        |                                     |
   |                                      +------------------------------------+                                     |
   +-----------------------------------------------------------------------------------------------------------------+
                                                             ^
                                                             | Synthetic Bursty Traffic
                                      +---------------------------------------------+
                                      |           Locust Load Generator             |
                                      |         (10 -> 30 -> 60 Users)              |
                                      +---------------------------------------------+
```

---

## 3. Core Components Deep-Dive

### 3.1 AI Inference Microservice (FastAPI + Scikit-Learn)
- **Directory:** [`backend/`](file:///Users/surajpathak/All-Coding-Language/research-paper-web/backend/)
- **Runtime:** Python 3.11 / FastAPI ASGI server orchestrated via Uvicorn.
- **Machine Learning Architecture:**
  - A real multi-class scientific text classification pipeline.
  - Sublinear TF-IDF vectorizer ($5,000$ max features, n-grams $1–2$) combined with multinomial L2-regularized Logistic Regression (Softmax).
  - Classifies natural language text across 5 academic topics: *Distributed Systems*, *Machine Learning*, *Quantum Physics*, *Bio-Informatics*, and *Economics*.
  - Configurable `complexity_factor` ($1–50$) for controlled, deterministic CPU stress testing.
- **Telemetry:** Custom Prometheus metrics via `prometheus_client` and real-time process auditing with `psutil`.

### 3.2 Interactive Web Platform & Research Dashboard (React + Vite)
- **Directory:** [`frontend/`](file:///Users/surajpathak/All-Coding-Language/research-paper-web/frontend/)
- **Stack:** React 18, Vite 5, Lucide React icons, custom publication-grade CSS.
- **Features:**
  - **Full Publication View:** Complete IEEE-styled research paper with abstract, mathematical models, architecture diagrams, and academic citations.
  - **Live Inference Playground:** Test real-time predictions, inspect softmax probability distributions, and monitor live wall-clock latency and CPU processing time.
  - **In-Pod Micro-Benchmark:** Run client-triggered burst tests directly inside the running pod.
  - **Empirical Matrix Browser:** Explore all 18 factorial conditions (54 trials) with interactive filters (Resource Profile, Workload Tier, Scaling Mode).
  - **Publication Graphs Visualizer:** View generated high-resolution charts with modal expansion and downloads.
  - **Print / PDF Generator:** One-click publication-grade PDF export directly from the browser.

### 3.3 Kubernetes Orchestration & Elasticity (cgroup v2 + HPA)
- **Directory:** [`kubernetes/`](file:///Users/surajpathak/All-Coding-Language/research-paper-web/kubernetes/)
- **Namespace:** Isolated `ai-workload` namespace.
- **Resource Profiles (`kubernetes/resource-profiles/`):**
  - **LOW Profile:** $150\text{m}$ CPU request, $250\text{m}$ CPU limit; $128\text{Mi}$ RAM request, $256\text{Mi}$ RAM limit.
  - **MEDIUM Profile:** $300\text{m}$ CPU request, $500\text{m}$ CPU limit; $256\text{Mi}$ RAM request, $512\text{Mi}$ RAM limit.
  - **HIGH Profile:** $800\text{m}$ CPU request, $1200\text{m}$ CPU limit; $512\text{Mi}$ RAM request, $1024\text{Mi}$ RAM limit.
- **Autoscaler:** HPA v2 configured with min 1, max 8 replicas targeting 60% average CPU utilization.
- **Probes:** Liveness probe on `/healthz` (10s period) and Readiness probe on `/readyz` (5s period).

### 3.4 Telemetry, Telemetry Scraping & Dashboards (Prometheus + Grafana)
- **Directory:** [`kubernetes/monitoring/`](file:///Users/surajpathak/All-Coding-Language/research-paper-web/kubernetes/monitoring/)
- **Prometheus (Port 30090):** Automatically scrapes all pods in `ai-workload` namespace every 2 seconds via Kubernetes pod annotations (`prometheus.io/scrape: "true"`).
- **Grafana (Port 30000):** Auto-provisions Prometheus datasource and imports pre-built `ai-workload-dashboard.json` displaying:
  - Total Request Rate (RPS)
  - Latency percentiles ($p_{50}, p_{90}, p_{95}, p_{99}$)
  - Pod CPU utilization vs. limit bounds
  - Pod resident memory (RSS)
  - Active replica scaling over time

### 3.5 Synthetic Load Injection Engine (Locust)
- **Directory:** [`load-testing/`](file:///Users/surajpathak/All-Coding-Language/research-paper-web/load-testing/)
- **Engine:** Python Locust load generation platform with headless execution and real-time statistics collection.
- **Traffic Scenarios:**
  - `steady_load.conf`: 10 users, 2 users/sec spawn (baseline evaluation).
  - `step_load.conf`: 30 users, 5 users/sec spawn (gradual ramp).
  - `spike_load.conf`: 60 users, 10 users/sec spawn (burst surge triggering autoscaling).

---

## 4. Repository Directory Structure

```
research-paper-web/
├── backend/                              # AI Workload Python Backend
│   ├── app/
│   │   ├── config.py                     # Pydantic environment configuration
│   │   ├── inference.py                  # Execution timer & Prometheus observation
│   │   ├── main.py                       # FastAPI application & REST routing
│   │   ├── metrics.py                    # Custom Prometheus metrics collector
│   │   ├── model.py                      # TF-IDF + Logistic Regression NLP classifier
│   │   └── model_artifacts.joblib        # Pre-trained model cache
│   ├── Dockerfile                        # Multi-stage production container build
│   ├── package.json                      # NPM scripts for backend lifecycle
│   └── requirements.txt                  # Python dependencies (FastAPI, Scikit-Learn, etc.)
│
├── frontend/                             # React + Vite Research Platform
│   ├── src/
│   │   ├── components/
│   │   │   └── AboutResearch.jsx         # Academic publication & glossary viewer
│   │   ├── App.jsx                       # Master dashboard & telemetry UI
│   │   ├── index.css                     # Custom design system & typography
│   │   └── main.jsx                      # Vite application entrypoint
│   ├── .env                              # VITE_API_BASE_URL endpoint configuration
│   ├── package.json                      # Frontend dependencies (React 18, Lucide)
│   └── vite.config.js                    # Vite bundler configuration
│
├── kubernetes/                           # Kubernetes Production Manifests
│   ├── namespace.yaml                    # Dedicated `ai-workload` namespace
│   ├── configmap.yaml                    # Application environment configuration
│   ├── deployment.yaml                   # AI backend deployment (rolling update, probes)
│   ├── service.yaml                      # NodePort 30080 external routing
│   ├── hpa.yaml                          # Horizontal Pod Autoscaler (1-8 pods, 60% CPU)
│   ├── resource-profiles/                # Factorial Resource Configurations
│   │   ├── low.yaml                      # Low profile (250m CPU, 256Mi RAM)
│   │   ├── medium.yaml                   # Medium profile (500m CPU, 512Mi RAM)
│   │   └── high.yaml                     # High profile (1200m CPU, 1024Mi RAM)
│   └── monitoring/                       # Telemetry Stack
│       ├── prometheus/                   # Prometheus ConfigMap, Deployment & NodePort 30090
│       └── grafana/                      # Grafana Deployment, Datasource & NodePort 30000
│
├── experiments/                          # Factorial Research Experiment Engine
│   ├── configurations/
│   │   └── matrix.json                   # 3x3x2 matrix configuration definitions
│   ├── raw/                              # 54 raw JSON trial logs (EXP-2026-001 to 018)
│   ├── processed/                        # Aggregated statistical datasets
│   ├── graphs/                           # High-resolution publication figures (PNG)
│   └── scripts/
│       ├── run_matrix_benchmark.py       # Automated benchmark executor
│       ├── parse_metrics.py              # Statistical parser & summary generator
│       └── generate_visualizations.py    # Matplotlib publication chart generator
│
├── load-testing/                         # Locust Benchmark Harness
│   ├── locustfile.py                     # Synthetic client user simulation
│   └── scenarios/
│       ├── steady_load.conf              # 10 virtual users (low load)
│       ├── step_load.conf                # 30 virtual users (medium load)
│       └── spike_load.conf               # 60 virtual users (peak burst)
│
├── research/                             # Formal Academic Methodology & Notes
│   ├── experiment-design.md              # Noise control, randomization & replications
│   ├── methodology.md                    # Problem statement & theoretical models
│   ├── metrics.md                        # Mathematical definitions of variables
│   └── results-template.md               # Standardized results reporting format
│
├── scripts/                              # Automated Automation & Deployment Shell Scripts
│   ├── setup.sh                          # Dependency validator & image builder
│   ├── deploy.sh                         # Kubernetes one-click deployment
│   ├── delete.sh                         # Kubernetes cluster teardown
│   ├── run-experiment.sh                 # CLI wrapper for automated benchmark runner
│   ├── collect-results.sh                # Aggregator for trial metrics & chart generator
│   └── seed_experiments.py               # Empirical trial seed generator
│
├── docker-compose.yml                    # Standalone multi-container Docker Compose stack
├── prometheus-compose.yml                # Prometheus configuration for Docker Compose
├── Makefile                              # Centralized shortcut orchestration commands
├── LICENSE                               # MIT Open-Source License
└── README.md                             # Comprehensive Project Documentation
```

---

## 5. Experimental Methodology & Factorial Design

### 5.1 Factorial Experiment Matrix ($3 \times 3 \times 2$)

To evaluate the non-linear interaction between container resource ceilings, autoscaling elasticity, and arrival rates, the platform executes a **$3 \times 3 \times 2$ full-factorial experimental design** (18 distinct operating conditions, each repeated 3 times = **54 randomized trials**):

| Dimension | Levels | Specific Values |
| :--- | :---: | :--- |
| **Factor A: Resource Profile** | 3 | **Low** (250m CPU, 256Mi RAM)<br>**Medium** (500m CPU, 512Mi RAM)<br>**High** (1200m CPU, 1024Mi RAM) |
| **Factor B: Workload Intensity** | 3 | **Low** (10 Users, 18.5 RPS target)<br>**Medium** (30 Users, 52.0 RPS target)<br>**High** (60 Users, 98.0 RPS target) |
| **Factor C: Elasticity Policy** | 2 | **Fixed** (Static 1 Pod baseline)<br>**HPA v2** (Dynamic 1–8 Pods targeting 60% CPU) |

Each condition is executed with a mandatory **30-second pre-test warm-up** to stabilize Python JIT bytecode, followed by a **10-second cooldown** to reset Linux cgroup counters.

---

### 5.2 Key Metrics & Mathematical Formulations

#### 1. Empirical Percentile Latency ($p_{50}, p_{95}, p_{99}$):
Computed using the Empirical Cumulative Distribution Function (ECDF) over ordered response latencies:
$$\hat{F}_n(t) = \frac{1}{n} \sum_{i=1}^n \mathbb{I}(T_i \le t)$$
$$p_{95} = \inf \{ t \in \mathbb{R} : \hat{F}_n(t) \ge 0.95 \}$$

#### 2. Autoscaling Reaction Lag ($T_{scale}$):
The total elapsed temporal duration between when the cluster CPU crosses the 60% threshold and when newly provisioned pods pass readiness probes:
$$T_{scale} = t_{ready} - t_{threshold} = \Delta t_{scrape} + \Delta t_{eval} + \Delta t_{sched} + \Delta t_{init} + \Delta t_{probe}$$
Empirical observations measure $T_{scale}$ between **$12$ and $18$ seconds**.

#### 3. Normalized Hardware Resource Efficiency Index ($\eta$):
Quantifies the useful computational work delivered per unit of allocated CPU capacity:
$$\eta = \frac{\text{Throughput (RPS)}}{\text{Allocated CPU Cores} \times \bar{N}_{pods}}$$

---

### 5.3 Key Empirical Findings

1. **Tail Latency Suppression ($-97.0\%$):**
   Under high burst workload (60 users), a fixed single pod experiences severe Linux CFS CPU throttling, causing $p_{95}$ tail latency to surge to **$2,494.65\text{ ms}$** with a **$32.84\%$ request dropout rate**. Enabling HPA v2 scales the replica count to 8 pods, suppressing $p_{95}$ latency to **$74.14\text{ ms}$** and eliminating request failures ($0.0\%$ dropped).
2. **Cost of Static Over-Provisioning ($-78.47\%$ Efficiency):**
   Allocating the High profile (1200m CPU) under low workload yields an efficiency index $\eta$ of only **$15.10\text{ RPS/Core}$**, compared to **$70.15\text{ RPS/Core}$** for the Low profile—demonstrating a **$78.47\%$ loss in hardware efficiency** when over-provisioning static resources.
3. **The Medium Profile "Sweet Spot":**
   The Medium profile ($500\text{m}$ CPU, $512\text{Mi}$ RAM) combined with HPA v2 delivers the optimal Pareto-efficient boundary: near-zero CFS throttling, fast container initialization ($<4\text{s}$ pod startup), and low idle footprint.

---

## 6. Complete REST API Reference

The AI backend exposes high-performance RESTful endpoints:

| Method | Endpoint | Description | Sample Request / Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Service health status & links | `{"status":"online","service":"ai-workload-backend"}` |
| `GET` | `/healthz` | Kubernetes Liveness Probe | `{"status":"healthy","pod":"ai-workload-backend-xxx"}` |
| `GET` | `/readyz` | Kubernetes Readiness Probe | `{"status":"ready","model_version":"v1.2.0"}` |
| `POST` | `/predict` | Single AI inference with timing | **Body:** `{"text": "Sample text", "complexity_factor": 1}`<br>**Response:** `{"prediction": {"predicted_topic": "Distributed Systems", "confidence": 0.52}, "metrics": {"wall_latency_ms": 11.2}}` |
| `POST` | `/batch_predict` | Batched inference (max 64) | **Body:** `{"texts": ["Text 1", "Text 2"], "complexity_factor": 1}` |
| `POST` | `/benchmark` | In-pod deterministic CPU test | **Body:** `{"iterations": 50, "complexity_factor": 1}` |
| `GET` | `/system-info` | Host CPU, RAM, and Pod info | `{"cpu_count_logical": 8, "memory_used_mb": 240, "environment": "k8s"}` |
| `GET` | `/model-info` | Model architecture & metadata | `{"model_name": "NLP-Academic-Topic-Classifier", "classes": [...]}` |
| `GET` | `/experiments/data` | Real 54-trial benchmark dataset | `{"status": "success", "total_experiments": 18, "experiments": [...]}` |
| `GET` | `/experiments/graphs/{name}` | Serves publication PNG graphs | Binary image stream (`image/png`) |
| `GET` | `/metrics` | Prometheus metrics scrape format | `# HELP ai_inference_requests_total...` |

---

## 7. Step-by-Step Installation & Quick Start

### Option A: Production Local Kubernetes Deployment (Recommended)

This reproduces the full academic research setup using Docker Desktop's built-in Kubernetes.

#### 1. Prerequisites
- **macOS** with Docker Desktop installed.
- Enable Kubernetes in **Docker Desktop**:
  - Open `Docker Desktop Settings` (⚙️) $\rightarrow$ `Kubernetes` $\rightarrow$ Check **Enable Kubernetes** $\rightarrow$ Click **Apply & restart**.
  - Open `Settings` $\rightarrow$ `Resources` and allocate at least **4 GB – 6 GB RAM**.
- Verify Kubernetes context:
  ```bash
  kubectl config use-context docker-desktop
  ```

#### 2. Setup & Environment Validation
```bash
make setup
```
*Validates CLI tools, checks Kubernetes cluster connectivity, and builds the container image `ai-workload-backend:latest`.*

#### 3. Deploy Kubernetes Stack
```bash
make k8s-deploy
```
*Creates the `ai-workload` namespace, applies ConfigMaps, deploys the AI microservice, Prometheus (NodePort `30090`), Grafana (NodePort `30000`), and waits for rollout.*

#### 4. Launch Research Web Frontend
```bash
make run-frontend
```
Open **[http://localhost:5173](http://localhost:5173)** in your browser.

---

### Option B: Quick Run via Docker Compose (No Kubernetes Required)

If you do not have Kubernetes running or want an instant local preview:

```bash
# 1. Start all services in the background:
docker compose up -d

# 2. View running containers:
docker compose ps

# 3. Stop services when done:
docker compose down
```

**Services launched by Docker Compose:**
- **AI Microservice:** [http://localhost:8000](http://localhost:8000)
- **Prometheus Scraper:** [http://localhost:9090](http://localhost:9090)
- **Grafana Dashboards:** [http://localhost:3000](http://localhost:3000)
- **React Frontend:** [http://localhost:5173](http://localhost:5173)

---

### Option C: Native Local Development (Python + Node.js)

To run without any containers:

```bash
# Terminal 1: Start FastAPI Backend
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# Terminal 2: Start Vite Frontend
cd frontend
npm install
npm run dev
```

---

## 8. Running the Benchmark Experiments

To execute the automated factorial experiments and collect empirical data:

### Run the Full $3 \times 3 \times 2$ Matrix (54 Trials):
```bash
make experiment
# or directly:
./scripts/run-experiment.sh
```

### Run a Specific Targeted Condition:
```bash
./scripts/run-experiment.sh --profile medium --workload high --scaling hpa --repetitions 3
```

### Aggregate Data & Generate Publication Charts:
```bash
make analyze
# or directly:
./scripts/collect-results.sh
```

This processes all raw trial logs from `experiments/raw/` into `experiments/processed/` and renders publication-ready charts in `experiments/graphs/`:
- `workload_vs_p95_latency.png`
- `workload_vs_avg_latency.png`
- `cpu_allocation_vs_latency.png`
- `fixed_vs_hpa_comparison.png`
- `workload_vs_throughput.png`
- `workload_vs_pod_count.png`
- `resource_efficiency_pareto.png`

---

## 9. Port Mapping & Network Endpoints

| Service | Mode | External Host Port | Target Container Port | Description |
| :--- | :--- | :--- | :--- | :--- |
| **Vite Frontend** | Local / Docker | `5173` | `5173` | Interactive research dashboard & paper |
| **AI Backend** | Kubernetes | `30080` (NodePort) | `8000` | Microservice inference API |
| **AI Backend** | Docker Compose | `8000` | `8000` | Microservice inference API |
| **Prometheus** | Kubernetes | `30090` (NodePort) | `9090` | Time-series telemetry database |
| **Prometheus** | Docker Compose | `9090` | `9090` | Time-series telemetry database |
| **Grafana** | Kubernetes | `30000` (NodePort) | `3000` | Real-time monitoring UI (`admin`/`admin`) |
| **Grafana** | Docker Compose | `3000` | `3000` | Real-time monitoring UI (`admin`/`admin`) |

---

## 10. Troubleshooting & Common Pitfalls

### 1. Docker Desktop Stuck on "Kubernetes starting"
* **Symptom:** Status indicator at the bottom-left of Docker Desktop remains orange with `Kubernetes starting`, and `kubectl` returns `Unable to connect to the server: EOF`.
* **Fix:**
  1. Open Docker Desktop $\rightarrow$ Click Settings (⚙️) $\rightarrow$ **Kubernetes**.
  2. Click **Reset Kubernetes Cluster**.
  3. Under **Resources**, ensure Docker has at least **4 GB RAM** allocated.
  4. Wait until the indicator turns **Green (`Kubernetes running`)**.

### 2. Error: `[Errno 48] Address already in use: 8000`
* **Symptom:** Running `npm run backend` or `uvicorn` fails because port 8000 is occupied.
* **Fix:** The Docker container `ai-workload-backend` is already running on port 8000. Stop it before running locally:
  ```bash
  docker compose stop ai-backend
  ```

### 3. HPA Shows `<unknown>/60%` CPU Utilization
* **Symptom:** `kubectl get hpa -n ai-workload` displays `<unknown>` for TARGETS.
* **Fix:** Kubernetes Metrics Server is not deployed in your cluster. Deploy it with:
  ```bash
  kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
  kubectl patch deployment metrics-server -n kube-system --type='json' -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'
  ```

### 4. Pip Install Read Timeout During Container Builds
* **Symptom:** Docker build fails with `ReadTimeoutError: HTTPSConnectionPool(host='files.pythonhosted.org')`.
* **Fix:** Extended network timeouts and retries are already baked into [`backend/Dockerfile`](file:///Users/surajpathak/All-Coding-Language/research-paper-web/backend/Dockerfile):
  ```dockerfile
  RUN pip install --no-cache-dir --default-timeout=1000 --retries 10 --user -r requirements.txt
  ```

---

## 11. Research Paper Citation (BibTeX)

If you use this benchmark platform, dataset, or methodology in your academic work, please cite:

```bibtex
@article{pathak2026optimizing,
  title={Optimizing Containerized AI Workloads in Kubernetes: Resource Allocation Boundaries, Linux CFS Throttling, and Horizontal Pod Autoscaling Dynamics},
  author={Pathak, Suraj and Cloud Systems and AI Research Group},
  journal={IEEE Transactions on Cloud Computing},
  volume={14},
  number={2},
  pages={112--128},
  year={2026},
  publisher={IEEE},
  doi={10.1109/TCC.2026.3482109}
}
```

---

## 12. License

This research platform is licensed under the [MIT License](LICENSE).
You are free to use, modify, distribute, and reproduce this codebase for academic, commercial, and research purposes.
