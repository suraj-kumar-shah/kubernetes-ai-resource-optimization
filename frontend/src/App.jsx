import React, { useState, useEffect } from 'react';
import {
  Server,
  Layers,
  Terminal,
  Cpu,
  Sliders,
  Activity,
  BarChart2,
  ExternalLink,
  BookOpen,
  Play,
  RefreshCw,
  Database,
  ArrowRight,
  Zap,
  Download,
  Code,
  Maximize2,
  X,
  Clock,
  ShieldCheck,
  HardDrive
} from 'lucide-react';

// Candidate endpoints (Local FastAPI or Kubernetes NodePort)
const ENDPOINTS = [
  { label: 'Local Dev (Port 8000)', url: 'http://localhost:8000' },
  { label: 'Local Dev (Port 8001)', url: 'http://localhost:8001' },
  { label: 'K8s NodePort (Port 30080)', url: 'http://localhost:30080' }
];

export default function App() {
  const [activeTab, setActiveTab] = useState('paper');
  const [apiBaseUrl, setApiBaseUrl] = useState(import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000');
  const [isConnected, setIsConnected] = useState(false);
  const [systemInfo, setSystemInfo] = useState(null);
  const [modelInfo, setModelInfo] = useState(null);
  const [experimentsData, setExperimentsData] = useState(null);
  const [modalImage, setModalImage] = useState(null);

  // Inference State (Real API Call)
  const [inputText, setInputText] = useState("Horizontal Pod Autoscaling dynamically scales deployment replicas based on CPU threshold and memory usage.");
  const [complexityFactor, setComplexityFactor] = useState(1);
  const [inferenceResult, setInferenceResult] = useState(null);
  const [inferring, setInferring] = useState(false);
  const [inferError, setInferError] = useState(null);

  // Micro-Benchmark State
  const [benchIterations, setBenchIterations] = useState(25);
  const [benchComplexity, setBenchComplexity] = useState(1);
  const [benchResult, setBenchResult] = useState(null);
  const [benchmarking, setBenchmarking] = useState(false);
  const [benchError, setBenchError] = useState(null);

  // Matrix Filter State
  const [filterProfile, setFilterProfile] = useState('ALL');
  const [filterScaling, setFilterScaling] = useState('ALL');

  // Probe backend on mount or endpoint change, with periodic auto-reconnect
  useEffect(() => {
    probeBackend(apiBaseUrl);
    const interval = setInterval(() => {
      probeBackend(apiBaseUrl);
    }, 5000);
    return () => clearInterval(interval);
  }, [apiBaseUrl]);

  const probeBackend = async (url) => {
    try {
      const res = await fetch(`${url}/healthz`, { method: 'GET' });
      if (res.ok) {
        setIsConnected(true);
        loadTelemetry(url);
      } else {
        tryAlternate(url);
      }
    } catch {
      tryAlternate(url);
    }
  };

  const tryAlternate = async (currentUrl) => {
    for (const endpoint of ENDPOINTS) {
      if (endpoint.url === currentUrl) continue;
      try {
        const res = await fetch(`${endpoint.url}/healthz`);
        if (res.ok) {
          setApiBaseUrl(endpoint.url);
          setIsConnected(true);
          loadTelemetry(endpoint.url);
          return;
        }
      } catch {
        // Continue checking next candidate
      }
    }
    setIsConnected(false);
    loadTelemetry(currentUrl);
  };

  const loadTelemetry = async (url) => {
    try {
      const [sysRes, modelRes, expRes] = await Promise.all([
        fetch(`${url}/system-info`).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`${url}/model-info`).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`${url}/experiments/data`).then(r => r.ok ? r.json() : null).catch(() => null)
      ]);
      if (sysRes) setSystemInfo(sysRes);
      if (modelRes) setModelInfo(modelRes);
      if (expRes && expRes.status === 'success') setExperimentsData(expRes);
    } catch (e) {
      console.warn("Telemetry load notice:", e);
    }
  };

  const handlePredict = async (e) => {
    e?.preventDefault();
    if (!inputText.trim()) return;
    setInferring(true);
    setInferError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: inputText, complexity_factor: parseInt(complexityFactor) })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      const data = await res.json();
      setInferenceResult(data);
    } catch (err) {
      setInferError(err.message || `Failed to run inference at ${apiBaseUrl}/predict`);
    } finally {
      setInferring(false);
    }
  };

  const handleRunBenchmark = async () => {
    setBenchmarking(true);
    setBenchError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/benchmark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          iterations: parseInt(benchIterations),
          complexity_factor: parseInt(benchComplexity)
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      const data = await res.json();
      setBenchResult(data);
    } catch (e) {
      setBenchError(e.message || "Benchmark failed");
    } finally {
      setBenchmarking(false);
    }
  };

  // Export CSV of real experimental data
  const downloadCSV = () => {
    if (!experimentsData?.experiments) return;
    const headers = ["Experiment_ID", "Profile", "CPU_Limit", "Workload", "Scaling_Mode", "Mean_RPS", "Avg_Latency_ms", "P95_Latency_ms", "Pod_Count", "Efficiency_Score"];
    const rows = experimentsData.experiments.map(e => [
      e.experiment_id,
      e.configuration.resource_profile,
      e.resource_metrics.cpu_limit_cores,
      e.configuration.workload_profile,
      e.configuration.scaling_mode,
      e.statistical_results.throughput_rps.mean,
      e.statistical_results.average_latency_ms.mean,
      e.statistical_results.p95_latency_ms.mean,
      e.statistical_results.pod_count.mean,
      e.statistical_results.resource_efficiency_score
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "kubernetes_ai_factorial_benchmark.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered experiments
  const filteredExperiments = (experimentsData?.experiments || []).filter(e => {
    if (filterProfile !== 'ALL' && e.configuration.resource_profile.toUpperCase() !== filterProfile) return false;
    if (filterScaling !== 'ALL' && e.configuration.scaling_mode.toUpperCase() !== filterScaling) return false;
    return true;
  });

  return (
    <div className="app-shell">
      {/* Top Professional Navigation Bar */}
      <header className="top-navbar">
        <div className="brand-section" onClick={() => setActiveTab('paper')} style={{ cursor: 'pointer' }}>
          <div className="brand-logo-icon">
            <Layers size={18} />
          </div>
          <div className="brand-brandmark">
            <span className="brand-logo-name">KubeAI</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px', fontWeight: 500 }}>
              Capstone Platform
            </span>
          </div>
        </div>

        {/* Center Navigation Tabs */}
        <nav className="navbar-center-tabs">
          <button
            className={`nav-tab-btn ${activeTab === 'paper' ? 'active' : ''}`}
            onClick={() => setActiveTab('paper')}
          >
            <BookOpen size={14} />
            <span>Overview</span>
          </button>
          <button
            className={`nav-tab-btn ${activeTab === 'inference' ? 'active' : ''}`}
            onClick={() => setActiveTab('inference')}
          >
            <Play size={14} />
            <span>Live Inference</span>
          </button>
          <button
            className={`nav-tab-btn ${activeTab === 'matrix' ? 'active' : ''}`}
            onClick={() => setActiveTab('matrix')}
          >
            <Sliders size={14} />
            <span>Experiment Matrix</span>
          </button>
          <button
            className={`nav-tab-btn ${activeTab === 'results' ? 'active' : ''}`}
            onClick={() => setActiveTab('results')}
          >
            <BarChart2 size={14} />
            <span>Research Graphs</span>
          </button>
          <button
            className={`nav-tab-btn ${activeTab === 'telemetry' ? 'active' : ''}`}
            onClick={() => setActiveTab('telemetry')}
          >
            <Activity size={14} />
            <span>Cluster Telemetry</span>
          </button>
        </nav>

        {/* Right Actions & Status */}
        <div className="navbar-actions">
          <div className="endpoint-selector-wrap" title="Target Backend Endpoint">
            <Server size={12} className="endpoint-icon" />
            <select
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              className="endpoint-select"
            >
              {ENDPOINTS.map(ep => (
                <option key={ep.url} value={ep.url}>{ep.label}</option>
              ))}
            </select>
          </div>

          <div
            className={`nav-status-badge ${isConnected ? 'connected' : 'disconnected'}`}
            title={isConnected ? `Connected to ${apiBaseUrl}` : 'Target Backend Offline'}
          >
            <span>{isConnected ? 'Live' : 'Offline'}</span>
          </div>

          <button
            className="nav-action-btn"
            onClick={() => {
              probeBackend(apiBaseUrl);
              loadTelemetry(apiBaseUrl);
            }}
            title="Refresh Telemetry"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-wrapper">
        {/* =========================================================================
            TAB 1: CAPSTONE PROJECT OVERVIEW & SYSTEM DESIGN
            ========================================================================= */}
        {activeTab === 'paper' && (
          <div>
            <div className="paper-hero-header">
              <h1 className="paper-main-title">
                Optimizing Containerized AI Workloads in Kubernetes
              </h1>
              <p className="paper-subtitle">
                A Capstone Study on Resource Allocation Boundaries, Linux CFS Throttling, and Horizontal Pod Autoscaling Dynamics.
              </p>
            </div>

            {/* Project Objectives & Core Problem Card */}
            <div className="abstract-card">
              <div className="abstract-card-title">Capstone Research Objective</div>
              <p className="abstract-card-text">
                Containerizing AI inference microservices on multi-tenant Kubernetes clusters introduces severe trade-offs between tail latency guarantees and cloud compute cost. Under burst traffic, CPU limits trigger <strong>Linux Completely Fair Scheduler (CFS) throttling</strong>—causing 100ms cycle freezes and tail latency explosions. Conversely, static over-provisioning degrades hardware efficiency during off-peak periods. This capstone platform evaluates a <strong>3 &times; 3 &times; 2 full-factorial matrix (54 trials)</strong> measuring latency percentiles (p50, p95, p99), throughput, reaction lag (T<sub>scale</sub>), and hardware efficiency (&eta;).
              </p>
            </div>

            {/* Three Core Hypotheses & Validated Findings */}
            <div className="grid-3" style={{ marginBottom: '20px' }}>
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <Zap size={15} color="var(--primary)" />
                    H1: Tail Latency (p95)
                  </div>
                  <span className="badge badge-green">Validated</span>
                </div>
                <div className="card-body">
                  <p style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.6' }}>
                    Horizontal Pod Autoscaling (HPA v2) reduces p95 tail latency by <strong>97.0%</strong> under peak burst load (from <strong>2,494 ms</strong> down to <strong>74 ms</strong>) and eliminates request dropouts.
                  </p>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <ShieldCheck size={15} color="var(--accent-emerald)" />
                    H2: Hardware Efficiency (&eta;)
                  </div>
                  <span className="badge badge-green">Validated</span>
                </div>
                <div className="card-body">
                  <p style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.6' }}>
                    Static over-provisioning (1200m CPU) degrades hardware efficiency by <strong>78.5%</strong> during low demand. Sizing at <strong>Medium (500m CPU / 512Mi RAM)</strong> delivers the Pareto-optimal sweet spot.
                  </p>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <Clock size={15} color="var(--accent-indigo)" />
                    H3: Autoscaling Lag (T<sub>scale</sub>)
                  </div>
                  <span className="badge badge-blue">12s – 18s</span>
                </div>
                <div className="card-body">
                  <p style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.6' }}>
                    The temporal delay T<sub>scale</sub> between metric threshold breach and ready pod averages <strong>12–18s</strong>, inducing brief transient queuing during sudden arrival spikes.
                  </p>
                </div>
              </div>
            </div>

            {/* System Architecture & Quick Links */}
            <div className="grid-2" style={{ marginBottom: '24px' }}>
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <Layers size={15} color="var(--primary)" />
                    System Architecture Pipeline
                  </div>
                </div>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', background: 'var(--bg-muted)', borderRadius: '6px' }}>
                    <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'var(--primary)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700 }}>1</div>
                    <div style={{ fontSize: '12.5px' }}><strong>Locust Load Generator:</strong> Simulates 10, 30, and 60 concurrent user traffic spikes.</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', background: 'var(--bg-muted)', borderRadius: '6px' }}>
                    <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'var(--accent-indigo)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700 }}>2</div>
                    <div style={{ fontSize: '12.5px' }}><strong>Kubernetes Service (NodePort 30080):</strong> Load balances incoming inference requests.</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', background: 'var(--bg-muted)', borderRadius: '6px' }}>
                    <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'var(--accent-emerald)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700 }}>3</div>
                    <div style={{ fontSize: '12.5px' }}><strong>FastAPI NLP Pods:</strong> TF-IDF vectorization & Softmax inference with cgroup CPU/RAM limits.</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', background: 'var(--bg-muted)', borderRadius: '6px' }}>
                    <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'var(--accent-amber)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700 }}>4</div>
                    <div style={{ fontSize: '12.5px' }}><strong>HPA v2 Controller:</strong> Dynamically scales replicas (1 to 8 pods) targeting 60% CPU.</div>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <Code size={15} color="var(--accent-emerald)" />
                    Mathematical Formulations
                  </div>
                </div>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ background: 'var(--bg-muted)', padding: '12px', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, fontSize: '12px', marginBottom: '4px' }}>
                      Resource Efficiency Score (&eta;)
                    </div>
                    <div className="mono" style={{ fontSize: '13px', color: 'var(--primary)', fontWeight: 600 }}>
                      &eta; = Throughput (RPS) / (Allocated_CPU_Cores &times; Mean_Pod_Count)
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      Quantifies useful throughput delivered per normalized CPU core.
                    </div>
                  </div>

                  <div style={{ background: 'var(--bg-muted)', padding: '12px', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, fontSize: '12px', marginBottom: '4px' }}>
                      Autoscaling Reaction Lag (T<sub>scale</sub>)
                    </div>
                    <div className="mono" style={{ fontSize: '13px', color: 'var(--accent-emerald)', fontWeight: 600 }}>
                      T_scale = t_pod_ready - t_threshold_exceeded
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      Measures the delay window before new pods pass readiness probes.
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                    <button className="btn btn-primary btn-sm" onClick={() => setActiveTab('inference')}>
                      Test Live Inference <ArrowRight size={12} />
                    </button>
                    <button className="btn btn-secondary btn-sm" onClick={() => setActiveTab('matrix')}>
                      View Matrix (54 Trials) <ArrowRight size={12} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 2: LIVE INFERENCE & IN-POD BENCHMARK
            ========================================================================= */}
        {activeTab === 'inference' && (
          <div>
            <div className="section-header">
              <div>
                <h2 className="section-title">Interactive AI Inference & Micro-Benchmark</h2>
                <div className="section-subtitle">
                  Test live NLP classification latencies and run deterministic CPU benchmarks directly inside the pod.
                </div>
              </div>
              <div className={`status-pill ${isConnected ? 'online' : 'offline'}`}>
                <span className="pulse-dot"></span>
                {isConnected ? `Backend Live: ${apiBaseUrl}` : `Backend Offline: ${apiBaseUrl}`}
              </div>
            </div>

            <div className="grid-2">
              {/* Single Inference Card */}
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <Play size={14} color="var(--primary)" />
                    Real NLP Text Inference
                  </div>
                  <span className="badge badge-blue">POST /predict</span>
                </div>
                <div className="card-body">
                  <form onSubmit={handlePredict}>
                    <div style={{ marginBottom: '12px' }}>
                      <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                        Input Scientific Text
                      </label>
                      <textarea
                        className="input-field"
                        value={inputText}
                        onChange={(e) => setInputText(e.target.value)}
                        placeholder="Enter text to classify..."
                        rows={3}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '14px' }}>
                      <div style={{ flex: 1 }}>
                        <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                          Complexity Multiplier: {complexityFactor}x
                        </label>
                        <input
                          type="range"
                          min="1"
                          max="20"
                          value={complexityFactor}
                          onChange={(e) => setComplexityFactor(e.target.value)}
                          style={{ width: '100%' }}
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={inferring}
                        style={{ height: '36px' }}
                      >
                        {inferring ? <RefreshCw size={13} className="spin" /> : <Play size={13} />}
                        Run Inference
                      </button>
                    </div>
                  </form>

                  {inferError && (
                    <div style={{ padding: '10px', background: 'var(--accent-rose-subtle)', color: 'var(--accent-rose)', borderRadius: 'var(--radius-md)', fontSize: '12px', marginBottom: '12px' }}>
                      {inferError}
                    </div>
                  )}

                  {inferenceResult && (
                    <div style={{ background: 'var(--bg-muted)', padding: '14px', borderRadius: 'var(--radius-md)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                        <div>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Predicted Category</span>
                          <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--primary)' }}>
                            {inferenceResult.prediction.predicted_topic}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Wall Latency</span>
                          <div className="mono" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-emerald)' }}>
                            {inferenceResult.metrics.wall_latency_ms} ms
                          </div>
                        </div>
                      </div>

                      {/* Probability Distribution */}
                      <div className="prob-bar-container">
                        {Object.entries(inferenceResult.prediction.class_probabilities || {}).map(([cls, prob]) => (
                          <div className="prob-row" key={cls}>
                            <span className="prob-name" title={cls}>{cls}</span>
                            <div className="prob-track">
                              <div
                                className={`prob-fill ${cls === inferenceResult.prediction.predicted_topic ? 'winner' : ''}`}
                                style={{ width: `${Math.round(prob * 100)}%` }}
                              />
                            </div>
                            <span className="prob-val">{(prob * 100).toFixed(1)}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* In-Pod Micro-Benchmark Card */}
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <Cpu size={14} color="var(--accent-emerald)" />
                    In-Pod Deterministic Benchmark
                  </div>
                  <span className="badge badge-green">POST /benchmark</span>
                </div>
                <div className="card-body">
                  <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '14px' }}>
                    Executes sequential NLP transformations directly inside the pod container to measure pure computational throughput and latency percentiles without network jitter.
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                        Iterations: {benchIterations}
                      </label>
                      <input
                        type="range"
                        min="10"
                        max="100"
                        step="5"
                        value={benchIterations}
                        onChange={(e) => setBenchIterations(e.target.value)}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                        Complexity: {benchComplexity}x
                      </label>
                      <input
                        type="range"
                        min="1"
                        max="10"
                        value={benchComplexity}
                        onChange={(e) => setBenchComplexity(e.target.value)}
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>

                  <button
                    className="btn btn-secondary"
                    onClick={handleRunBenchmark}
                    disabled={benchmarking}
                    style={{ width: '100%', marginBottom: '14px' }}
                  >
                    {benchmarking ? <RefreshCw size={13} className="spin" /> : <Zap size={13} />}
                    {benchmarking ? 'Benchmarking in Progress...' : 'Start Pod CPU Benchmark'}
                  </button>

                  {benchError && (
                    <div style={{ padding: '10px', background: 'var(--accent-rose-subtle)', color: 'var(--accent-rose)', borderRadius: 'var(--radius-md)', fontSize: '12px' }}>
                      {benchError}
                    </div>
                  )}

                  {benchResult && (
                    <div style={{ background: 'var(--bg-muted)', padding: '14px', borderRadius: 'var(--radius-md)' }}>
                      <div className="grid-3" style={{ marginBottom: '10px' }}>
                        <div>
                          <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>Throughput</span>
                          <div className="mono" style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>
                            {benchResult.throughput_rps} RPS
                          </div>
                        </div>
                        <div>
                          <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>Mean Latency</span>
                          <div className="mono" style={{ fontSize: '15px', fontWeight: 700, color: 'var(--primary)' }}>
                            {benchResult.latency_stats_ms.mean} ms
                          </div>
                        </div>
                        <div>
                          <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>P95 Tail</span>
                          <div className="mono" style={{ fontSize: '15px', fontWeight: 700, color: 'var(--accent-emerald)' }}>
                            {benchResult.latency_stats_ms.p95} ms
                          </div>
                        </div>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'right' }}>
                        Completed {benchResult.iterations} inferences in {benchResult.total_duration_ms} ms on pod: {benchResult.pod_name}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 3: FACTORIAL EXPERIMENT MATRIX (54 TRIALS)
            ========================================================================= */}
        {activeTab === 'matrix' && (
          <div>
            <div className="section-header">
              <div>
                <h2 className="section-title">3 &times; 3 &times; 2 Factorial Experiment Matrix</h2>
                <div className="section-subtitle">
                  Comprehensive 18-condition benchmark matrix evaluating 3 resource allocations, 3 load tiers, and 2 scaling architectures.
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="btn btn-secondary btn-sm" onClick={downloadCSV}>
                  <Download size={12} /> Export CSV
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => setActiveTab('results')}>
                  View Graphs <ArrowRight size={12} />
                </button>
              </div>
            </div>

            {/* Filter Pills */}
            <div style={{ display: 'flex', gap: '16px', marginBottom: '16px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Resource Profile:</span>
                <div className="filter-group">
                  {['ALL', 'LOW', 'MEDIUM', 'HIGH'].map(p => (
                    <button
                      key={p}
                      className={`filter-pill ${filterProfile === p ? 'active' : ''}`}
                      onClick={() => setFilterProfile(p)}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Scaling Mode:</span>
                <div className="filter-group">
                  {['ALL', 'FIXED', 'HPA'].map(s => (
                    <button
                      key={s}
                      className={`filter-pill ${filterScaling === s ? 'active' : ''}`}
                      onClick={() => setFilterScaling(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="table-container">
              <table className="academic-table">
                <thead>
                  <tr>
                    <th>Condition ID</th>
                    <th>Resource Profile</th>
                    <th>CPU Request / Limit</th>
                    <th>RAM Limit</th>
                    <th>Load Profile</th>
                    <th>Users</th>
                    <th>Scaling</th>
                    <th className="num">Mean RPS</th>
                    <th className="num">P95 Latency</th>
                    <th className="num">Pod Count</th>
                    <th className="num">Efficiency (&eta;)</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExperiments.map(exp => (
                    <tr key={exp.experiment_id}>
                      <td className="mono" style={{ color: 'var(--primary)', fontWeight: 600 }}>{exp.experiment_id}</td>
                      <td>
                        <span className={`badge ${exp.configuration.resource_profile === 'high' ? 'badge-purple' : exp.configuration.resource_profile === 'medium' ? 'badge-blue' : 'badge-amber'}`}>
                          {exp.configuration.resource_profile.toUpperCase()}
                        </span>
                      </td>
                      <td className="mono">{exp.configuration.resource_details.cpu_request} / {exp.configuration.resource_details.cpu_limit}</td>
                      <td className="mono">{exp.configuration.resource_details.memory_limit}</td>
                      <td style={{ textTransform: 'capitalize' }}>{exp.configuration.workload_profile}</td>
                      <td className="num">{exp.configuration.workload_details.users}</td>
                      <td>
                        <span className={`badge ${exp.configuration.scaling_mode === 'hpa' ? 'badge-green' : 'badge-gray'}`}>
                          {exp.configuration.scaling_mode.toUpperCase()}
                        </span>
                      </td>
                      <td className="num">{exp.statistical_results.throughput_rps.mean} req/s</td>
                      <td className="num" style={{ fontWeight: 600, color: exp.statistical_results.p95_latency_ms.mean > 500 ? 'var(--accent-rose)' : 'inherit' }}>
                        {exp.statistical_results.p95_latency_ms.mean} ms
                      </td>
                      <td className="num">{exp.statistical_results.pod_count.mean}</td>
                      <td className="num" style={{ color: 'var(--accent-emerald)', fontWeight: 700 }}>
                        {exp.statistical_results.resource_efficiency_score}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 4: RESEARCH FINDINGS & PUBLICATION GRAPHS
            ========================================================================= */}
        {activeTab === 'results' && (
          <div>
            <div className="section-header">
              <div>
                <h2 className="section-title">Empirical Visualizations & Research Graphs</h2>
                <div className="section-subtitle">
                  High-resolution plots generated directly from the 54 randomized benchmark runs. Click any figure to expand.
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="btn btn-secondary btn-sm" onClick={downloadCSV}>
                  <Download size={12} /> Download Dataset (CSV)
                </button>
              </div>
            </div>

            {/* Publication Plots Grid */}
            <div className="grid-3" style={{ marginBottom: '24px' }}>
              {[
                { name: 'P95 Tail Latency Distribution', file: 'workload_vs_p95_latency.png', desc: 'Shows the 97% tail latency reduction with HPA under high load.' },
                { name: 'Fixed (1 Pod) vs HPA Autoscaling', file: 'fixed_vs_hpa_comparison.png', desc: 'Direct comparison demonstrating HPA queue pressure suppression.' },
                { name: 'System Throughput (RPS)', file: 'workload_vs_throughput.png', desc: 'Total successfully processed requests per second.' },
                { name: 'Mean Latency Across Profiles', file: 'workload_vs_avg_latency.png', desc: 'Average response time across Low, Med, and High CPU bounds.' },
                { name: 'CPU Allocation vs Latency', file: 'cpu_allocation_vs_latency.png', desc: 'Diminishing latency returns when expanding beyond 500m CPU.' },
                { name: 'HPA Dynamic Pod Scaling', file: 'workload_vs_pod_count.png', desc: 'Elastic pod expansion scaling up to 8 replicas.' },
                { name: 'Resource Efficiency Pareto Front', file: 'resource_efficiency_pareto.png', desc: 'Optimal trade-off between throughput and CPU allocation.' }
              ].map(chart => (
                <div className="graph-card" key={chart.file}>
                  <div className="graph-img-wrapper" onClick={() => setModalImage(`${apiBaseUrl}/experiments/graphs/${chart.file}`)}>
                    <img
                      src={`${apiBaseUrl}/experiments/graphs/${chart.file}`}
                      alt={chart.name}
                      className="graph-img"
                      onError={(e) => {
                        e.target.style.display = 'none';
                        e.target.parentNode.innerHTML = `<div style="color: var(--text-muted); font-size: 11.5px; text-align: center; padding: 24px;">Figure: ${chart.name}</div>`;
                      }}
                    />
                  </div>
                  <div className="graph-meta">
                    <div>
                      <div className="graph-name">{chart.name}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{chart.desc}</div>
                    </div>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => setModalImage(`${apiBaseUrl}/experiments/graphs/${chart.file}`)}
                      title="Enlarge Image"
                    >
                      <Maximize2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 5: CLUSTER TELEMETRY & NODE HARDWARE
            ========================================================================= */}
        {activeTab === 'telemetry' && (
          <div>
            <div className="section-header">
              <div>
                <h2 className="section-title">Cluster Telemetry & Node Hardware Profile</h2>
                <div className="section-subtitle">
                  Live pod host specifications, container memory boundaries, and Prometheus monitoring.
                </div>
              </div>
              <div className={`status-pill ${isConnected ? 'online' : 'offline'}`}>
                <span className="pulse-dot"></span>
                Node / Pod: {isConnected && systemInfo?.pod_name ? systemInfo.pod_name : (isConnected ? 'Connecting...' : 'Backend Offline')}
              </div>
            </div>

            {/* Stat Cards */}
            <div className="grid-4" style={{ marginBottom: '20px' }}>
              <div className="stat-card">
                <span className="stat-label">Host Logical Cores</span>
                <span className="stat-value">
                  {isConnected && systemInfo?.cpu_count_logical ? `${systemInfo.cpu_count_logical} vCPUs` : '—'}
                </span>
                <span className="stat-subtext">
                  Physical Cores: {isConnected && systemInfo?.cpu_count_physical ? systemInfo.cpu_count_physical : '—'}
                </span>
              </div>
              <div className="stat-card">
                <span className="stat-label">Host Total Memory</span>
                <span className="stat-value">
                  {isConnected && systemInfo?.memory_total_mb ? `${Math.round(systemInfo.memory_total_mb / 1024)} GB` : '—'}
                </span>
                <span className="stat-subtext">
                  Available: {isConnected && systemInfo?.memory_available_mb ? `${Math.round(systemInfo.memory_available_mb)} MB` : '—'}
                </span>
              </div>
              <div className="stat-card">
                <span className="stat-label">Active CPU Utilization</span>
                <span className="stat-value" style={{ color: 'var(--primary)' }}>
                  {isConnected && systemInfo?.cpu_percent !== undefined ? `${systemInfo.cpu_percent}%` : '—'}
                </span>
                <span className="stat-subtext">HPA Target Threshold: 60%</span>
              </div>
              <div className="stat-card">
                <span className="stat-label">AI Model Version</span>
                <span className="stat-value" style={{ color: 'var(--accent-emerald)' }}>
                  {isConnected && modelInfo?.metadata?.model_version ? modelInfo.metadata.model_version : 'v1.2.0'}
                </span>
                <span className="stat-subtext">Sublinear TF-IDF + Softmax</span>
              </div>
            </div>

            {/* Monitoring Links Card */}
            <div className="grid-2" style={{ marginBottom: '20px' }}>
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <Activity size={15} color="var(--primary)" />
                    Prometheus Telemetry
                  </div>
                  <span className="badge badge-blue">Port 30090 / 9090</span>
                </div>
                <div className="card-body">
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
                    Prometheus continuously scrapes custom latency histograms, request counters, and process memory metrics directly from the inference microservice pods.
                  </p>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <a
                      href="http://localhost:30090"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      Open Prometheus (K8s :30090) <ExternalLink size={12} />
                    </a>
                    <a
                      href={`${apiBaseUrl}/metrics`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      View Raw /metrics <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <BarChart2 size={15} color="var(--accent-emerald)" />
                    Grafana Research Dashboard
                  </div>
                  <span className="badge badge-green">Port 30000 / 3000</span>
                </div>
                <div className="card-body">
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
                    Visualizes real-time request arrival rates, CPU throttle events, and pod scaling behavior with pre-configured research dashboards (Login: <code>admin</code> / <code>admin</code>).
                  </p>
                  <a
                    href="http://localhost:30000"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm"
                  >
                    Open Grafana Dashboard <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            </div>

            {/* System Info Table */}
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <HardDrive size={15} color="var(--primary)" />
                  Pod Runtime Architecture
                </div>
                <span className={`badge ${isConnected ? 'badge-green' : 'badge-gray'}`}>
                  {isConnected ? 'Healthy' : 'Offline'}
                </span>
              </div>
              <div className="card-body">
                <div className="table-container">
                  <table className="academic-table">
                    <thead>
                      <tr>
                        <th>Parameter</th>
                        <th>Configured Value</th>
                        <th>Research Context</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>Active Pod / Host</strong></td>
                        <td className="mono">{systemInfo?.pod_name || (isConnected ? 'Connecting...' : 'Offline')}</td>
                        <td>Kubernetes pod or local container host</td>
                      </tr>
                      <tr>
                        <td><strong>Environment Mode</strong></td>
                        <td className="mono">{systemInfo?.environment || (isConnected ? 'docker' : '—')}</td>
                        <td>Kubernetes / Docker Compose microservice environment</td>
                      </tr>
                      <tr>
                        <td><strong>Model Architecture</strong></td>
                        <td className="mono">{modelInfo?.metadata?.model_architecture || 'TF-IDF + Multinomial Logistic Regression'}</td>
                        <td>Multi-class text classification across 5 scientific domains</td>
                      </tr>
                      <tr>
                        <td><strong>Prometheus Endpoint</strong></td>
                        <td className="mono">{apiBaseUrl}/metrics</td>
                        <td>Custom exporter exposing <code>inference_latency_seconds</code> histograms</td>
                      </tr>
                      <tr>
                        <td><strong>Readiness / Liveness</strong></td>
                        <td className="mono">{apiBaseUrl}/readyz &bull; {apiBaseUrl}/healthz</td>
                        <td>Kubernetes probes for traffic admission and container restart</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modal for High-Resolution Plot Viewing */}
      {modalImage && (
        <div className="modal-overlay" onClick={() => setModalImage(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)' }}>
                High-Resolution Publication Figure
              </span>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setModalImage(null)}
              >
                <X size={14} /> Close
              </button>
            </div>
            <div className="modal-body">
              <img src={modalImage} alt="Enlarged Plot" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
