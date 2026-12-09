import { Component, useEffect, useRef, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { ArrowClockwise, Cpu, Database, Planet, ShieldCheck, X } from '@phosphor-icons/react';
import { clusterName, format, patchUrl, request } from './api';
import { clusterColor } from './Charts';
import { FeatureProfile, Notice } from './UI';
import Analyzer from './Analyzer';
import type { Capabilities, PatchContext, Study } from './types';

function LoadingView() {
  return <div className="view-skeleton" aria-label="Loading detector" role="status"><div/><div/><div/></div>;
}

class WorkspaceBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() { return { error: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Detector could not render', error.message, info.componentStack);
  }
  render() {
    return this.state.error ? (
      <div className="workspace-error">
        <h2>The detector view could not be displayed.</h2>
        <p className="caption">The reference model bundle may be incomplete. Reload the page to reconnect.</p>
        <button className="button button-primary" onClick={() => window.location.reload()}>Reload detector</button>
      </div>
    ) : this.props.children;
  }
}

export default function App() {
  const [study, setStudy] = useState<Study | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [patchContext, setPatchContext] = useState<PatchContext | null>(null);
  const patchDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    Promise.all([
      request<Study>('/study', { signal: controller.signal }),
      request<Capabilities>('/capabilities', { signal: controller.signal }),
    ])
      .then(([bundle, cap]) => {
        if (!bundle.points?.length || !bundle.runs?.length) {
          throw new Error('The reference model is still being prepared. Please try again when ready.');
        }
        setStudy(bundle);
        setCapabilities(cap);
      })
      .catch(e => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (selectedId && patchDialog.current && !patchDialog.current.open) {
      patchDialog.current.showModal();
    }
  }, [selectedId]);

  const run = study?.runs.find(r => r.id === study.selected_run_id) || study?.runs[0];
  const selectedPoint = patchContext?.point || study?.points.find(p => p.id === selectedId);
  const inspectorRun = patchContext?.run || study?.runs.find(r => r.id === patchContext?.runId) || run;
  const selectedCluster = inspectorRun?.clusters.find(c =>
    patchContext?.clusterId != null
      ? c.id === patchContext.clusterId
      : c.id === selectedPoint?.cluster ||
        (selectedId && (c.representatives.includes(selectedId) || c.boundary_samples.includes(selectedId)))
  );

  const selectPatch = (id: string, context?: PatchContext) => {
    setPatchContext(context || null);
    setSelectedId(id);
  };
  const closePatch = () => {
    patchDialog.current?.close();
    setSelectedId(null);
    setPatchContext(null);
  };

  return (
    <div className="orbital-shell">
      <a
        href="#detector-main"
        className="skip-link"
        onClick={e => {
          e.preventDefault();
          document.getElementById('detector-main')?.focus();
        }}
      >
        Skip to detector
      </a>

      <header className="command-bar">
        <div className="command-bar-inner">
          <div className="brand-lockup">
            <div className="brand-emblem">
              <Planet size={23} weight="duotone"/>
            </div>
            <div className="brand-wordmark">
              <span className="brand-name">geo<strong>scope</strong></span>
              <span className="brand-sub">Satellite Photo Detector</span>
            </div>
          </div>

          <div className="telemetry-pills">
            {study ? (
              <span className="telemetry-chip">
                <Database size={14}/>
                {format(study.dataset.valid_images, 0)} EuroSAT patches
              </span>
            ) : null}
            {run ? (
              <span className="telemetry-chip">
                <Cpu size={14}/>
                {run.components}-D PCA · {run.k} Land Groups
              </span>
            ) : null}
            <span className={`telemetry-chip is-status ${error ? 'is-error' : ''}`}>
              <span className="pulse-dot"/>
              {loading ? 'Connecting' : error ? 'Model Offline' : 'Model Online'}
            </span>
          </div>
        </div>
      </header>

      <main id="detector-main" className="detector-main" tabIndex={-1}>
        {loading ? (
          <LoadingView/>
        ) : error || !study || !run || !capabilities ? (
          <div className="connection-state">
            <div className="connection-symbol"><Planet size={46} weight="duotone"/></div>
            <span className="workspace-label">GeoScope Orbital Console</span>
            <h1>Waiting for the reference model.</h1>
            <p className="caption">{error || 'The reference model bundle could not be loaded.'}</p>
            <Notice>The detector requires the prepared EuroSAT model artifacts and the running FastAPI backend service.</Notice>
            <button className="button button-primary" onClick={() => setAttempt(a => a + 1)}>
              <ArrowClockwise size={18}/>Reconnect to model
            </button>
          </div>
        ) : (
          <WorkspaceBoundary>
            <Analyzer
              study={study}
              run={run}
              capabilities={capabilities}
              selectPatch={selectPatch}
            />
          </WorkspaceBoundary>
        )}
      </main>

      <footer className="orbital-footer">
        <div className="orbital-footer-inner">
          <span><Planet size={15}/>GeoScope · Single-Photo Land-Cover Detection</span>
          <span className="orbital-footer-meta">78 Visual Descriptors · 28-PC PCA · K-Means++</span>
        </div>
      </footer>

      <dialog
        className="patch-dialog"
        ref={patchDialog}
        onClose={() => setSelectedId(null)}
        onClick={e => { if (e.target === e.currentTarget) closePatch(); }}
        aria-labelledby="patch-dialog-title"
      >
        <div className="dialog-top">
          <span className="workspace-label">Reference Patch Inspector</span>
          <button className="icon-button" aria-label="Close patch inspector" onClick={closePatch}>
            <X size={18}/>
          </button>
        </div>
        {selectedId ? (
          <>
            <div className="patch-dialog-image">
              <img src={patchUrl(selectedId)} alt={`Satellite patch ${selectedId}`} width="64" height="64"/>
              <span>{study?.dataset.image_width} × {study?.dataset.image_height} px · RGB</span>
            </div>
            <div className="patch-dialog-body">
              <span className="patch-anonymous-id">{selectedId}</span>
              <span className="inspector-run-label">
                Frozen reference · K {inspectorRun?.k} · {inspectorRun?.variance == null ? 'Without PCA' : `PCA ${Math.round(inspectorRun.variance * 100)}%`}
              </span>
              <h2 id="patch-dialog-title">
                {selectedCluster ? (
                  <>
                    <i className="colour-dot" style={{ background: clusterColor(selectedCluster.id) }}/>
                    Group {String(selectedCluster.id + 1).padStart(2, '0')} · {clusterName(selectedCluster)}
                  </>
                ) : 'Anonymous satellite patch'}
              </h2>
              {selectedCluster ? (
                <p className="patch-dialog-descriptor">
                  <strong>Visual features:</strong> {selectedCluster.description}
                </p>
              ) : null}
              {selectedPoint ? (
                <div className="patch-coordinates">
                  <div><span>Principal component 1</span><code>{format(selectedPoint.pca[0])}</code></div>
                  <div><span>Principal component 2</span><code>{format(selectedPoint.pca[1])}</code></div>
                </div>
              ) : null}
              {selectedCluster ? (
                <FeatureProfile
                  features={selectedCluster.feature_profile.slice(0, 5)}
                  title="This group's feature profile"
                  reference="study"
                />
              ) : null}
              <div className="patch-dialog-note">
                <ShieldCheck size={16}/>
                <span>Reference land-type labels are excluded from model fitting.</span>
              </div>
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
