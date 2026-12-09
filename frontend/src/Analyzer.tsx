import { useEffect, useRef, useState } from 'react';
import { Scan } from '@phosphor-icons/react';
import { format, patchUrl, request } from './api';
import { Scatter } from './Charts';
import { FeatureProfile, Notice, Panel } from './UI';
import AnalysisResult from './analyzer/AnalysisResult';
import UploadPanel from './analyzer/UploadPanel';
import type { Analysis, Capabilities, PatchContext, Run, Study } from './types';
import './analyzer/analyzer.css';

interface AnalyzerProps {
  study: Study;
  run: Run;
  capabilities: Capabilities;
  selectPatch: (id: string, context?: PatchContext) => void;
}

const imageFormats = ['image/jpeg', 'image/png', 'image/webp'];

const PRESET_PATCHES = [
  { id: 'pe0bce20c66ac24a69c02', label: 'Dense Forest', hint: 'Canopy' },
  { id: 'p4c4d3414ff772fda8d8b', label: 'River Waterway', hint: 'Hydrology' },
  { id: 'pc3e5311f7c0a3428ea84', label: 'Industrial Complex', hint: 'Built' },
  { id: 'p4ad8538c80a0317ebcc1', label: 'Residential Area', hint: 'Urban' },
  { id: 'pf86a09867b8db213f801', label: 'Agricultural Crops', hint: 'Farmland' },
];

export default function Analyzer({ study, run, capabilities, selectPatch }: AnalyzerProps) {
  const [file, setFile] = useState<File | null>(null);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [result, setResult] = useState<Analysis | null>(null);
  const [activity, setActivity] = useState<'example' | 'analysis' | null>(null);
  const [error, setError] = useState('');
  const activeRequest = useRef<AbortController | null>(null);
  const cohortPoints = study.points;

  useEffect(() => () => activeRequest.current?.abort(), []);

  function clearImage() {
    setFile(null);
    setActivePreset(null);
    setResult(null);
    setError('');
  }

  function chooseImage(next: File) {
    clearImage();
    if (!imageFormats.includes(next.type)) {
      setError('Choose a JPEG, PNG, or WebP image.');
    } else if (next.size > capabilities.upload_max_bytes) {
      setError('Choose a file up to ' + format(capabilities.upload_max_bytes / 1024 / 1024, 0) + ' MB.');
    } else if (!next.size) {
      setError('This file is empty. Choose another image.');
    } else {
      setFile(next);
    }
  }

  function inspectPatch(id: string) {
    const point = cohortPoints.find(item => item.id === id);
    selectPatch(id, { runId: run.id, clusterId: point?.cluster ?? result?.cluster, point });
  }

  async function analyze() {
    if (!file || activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setActivity('analysis');
    setError('');
    setResult(null);

    try {
      const body = new FormData();
      body.append('file', file);
      const analysis = await request<Analysis>('/analyze', {
        method: 'POST', body, signal: controller.signal,
      });
      if (!controller.signal.aborted) setResult(analysis);
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (!controller.signal.aborted) setActivity(null);
      activeRequest.current = null;
    }
  }

  async function loadPresetPatch(id: string) {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setActivity('example');
    setError('');
    try {
      const response = await fetch(patchUrl(id), { signal: controller.signal });
      if (!response.ok) throw new Error('Could not load preset patch.');
      const blob = await response.blob();
      const presetFile = new File([blob], `${id}.jpg`, { type: 'image/jpeg' });
      chooseImage(presetFile);
      setActivePreset(id);
      const body = new FormData();
      body.append('file', presetFile);
      setActivity('analysis');
      const analysis = await request<Analysis>('/analyze', { method: 'POST', body, signal: controller.signal });
      if (!controller.signal.aborted) setResult(analysis);
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (!controller.signal.aborted) setActivity(null);
      activeRequest.current = null;
    }
  }

  async function useExample() {
    if (activeRequest.current) return;
    const id = run.clusters[0]?.representatives[0] || study.points[0]?.id;
    if (!id) {
      setError('No example patch is available. Choose an image from your computer.');
      return;
    }

    const controller = new AbortController();
    activeRequest.current = controller;
    setActivity('example');
    setError('');
    try {
      const response = await fetch(patchUrl(id), { signal: controller.signal });
      if (!response.ok) throw new Error('The example patch could not be loaded. Choose an image from your computer.');
      const blob = await response.blob();
      if (!controller.signal.aborted) {
        chooseImage(new File([blob], 'eurosat-example.jpg', { type: 'image/jpeg' }));
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (!controller.signal.aborted) setActivity(null);
      activeRequest.current = null;
    }
  }

  return (
    <>
      <section className="hero-header">
        <div>
          <span className="hero-kicker"><Scan size={14} weight="bold"/> Orbital Patch Telemetry</span>
          <h1>Satellite Photo Detector</h1>
          <p className="hero-lead">
            Drop any top-down satellite image to classify its land-cover signature and locate nearest reference terrain patches.
          </p>
        </div>
      </section>

      <section className="preset-dock" aria-label="Quick-test satellite presets">
        <span className="preset-dock-label">Quick-Test Satellite Samples</span>
        <div className="preset-grid">
          {PRESET_PATCHES.map(preset => (
            <button
              key={preset.id}
              type="button"
              className={`preset-card ${activePreset === preset.id ? 'is-active' : ''}`}
              onClick={() => { void loadPresetPatch(preset.id); }}
              disabled={activity !== null}
            >
              <img className="preset-thumb" src={patchUrl(preset.id)} alt={preset.label} width="40" height="40"/>
              <span className="preset-meta">
                <strong>{preset.label}</strong>
                <small>{preset.hint}</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="detector-grid">
        <UploadPanel
          file={file}
          maxBytes={capabilities.upload_max_bytes}
          analyzing={activity === 'analysis'}
          loadingExample={activity === 'example'}
          error={error}
          onChoose={chooseImage}
          onClear={clearImage}
          onAnalyze={() => { void analyze(); }}
          onExample={() => { void useExample(); }}
        />
        <AnalysisResult
          result={result}
          run={run}
          analyzing={activity === 'analysis'}
          selectPatch={inspectPatch}
        />
      </div>

      {result && (
        <div className="analytics-grid">
          <Panel
            title="PCA Manifold Position"
            detail={`Crosshair marks your uploaded photo across ${format(cohortPoints.length, 0)} reference patches (${run.k} visual groups).`}
          >
            {cohortPoints.length ? (
              <Scatter
                points={cohortPoints}
                marker={result.pca}
                filter={result.cluster}
                onSelect={inspectPatch}
              />
            ) : <Notice>The reference cohort points are unavailable.</Notice>}
          </Panel>
          <Panel title="Spectral & Texture Profile" detail="Top feature deviations relative to the study mean.">
            <FeatureProfile features={result.features} title="Uploaded photo signature"/>
          </Panel>
        </div>
      )}

      <Notice>
        GeoScope evaluates visual land-cover similarity using colour, texture, and edge measurements. Ground-level photos or off-scale screenshots may produce unreliable matches.
      </Notice>
    </>
  );
}
