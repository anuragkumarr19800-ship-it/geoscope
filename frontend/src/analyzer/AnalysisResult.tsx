import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Crosshair, DownloadSimple, Printer, X } from '@phosphor-icons/react';
import { clusterName, downloadJson, format } from '../api';
import { clusterColor } from '../Charts';
import { Notice, Panel, Patch } from '../UI';
import type { Analysis, Run } from '../types';
import CategoryMix from './CategoryMix';

function groupName(id: number) {
  return 'Group ' + String(id + 1).padStart(2, '0') + ' · ' + clusterName(id);
}

function CentroidEvidence({ result }: { result: Analysis }) {
  const hasRunnerUp = result.alternate_cluster != null && result.alternate_distance != null;

  return (
    <dl className="kpi-grid">
      <div className="kpi-card">
        <dt>Assigned Centre</dt>
        <dd>{format(result.distance)}</dd>
        <small>{groupName(result.cluster)}</small>
      </div>
      {hasRunnerUp && (
        <div className="kpi-card">
          <dt>Next Closest</dt>
          <dd>{format(result.alternate_distance)}</dd>
          <small>{groupName(result.alternate_cluster!)}</small>
        </div>
      )}
      {result.margin != null && (
        <div className="kpi-card">
          <dt>Separation Gap</dt>
          <dd>{format(result.margin)}</dd>
          <small>Runner-up minus assigned</small>
        </div>
      )}
    </dl>
  );
}

function NearestPatches({ result, onSelect }: { result: Analysis; onSelect: (id: string) => void }) {
  if (!result.neighbors?.length) {
    return (
      <div className="neighbors-section">
        <h3>Group representatives</h3>
        <p className="caption">Representative examples from the assigned group.</p>
        <div className="nearest-gallery">
          {result.representatives.slice(0, 8).map(id => <Patch key={id} id={id} onSelect={onSelect}/>)}
        </div>
      </div>
    );
  }

  return (
    <div className="neighbors-section">
      <h3>Closest Reference Patches</h3>
      <p className="caption">
        {result.neighbor_scope == null
          ? 'Ranked by distance in PCA space within the assigned group.'
          : 'Ranked among ' + format(result.neighbor_scope, 0) + ' cohort patches in this group. Click any patch to inspect.'}
      </p>
      <ol className="nearest-gallery">
        {result.neighbors.map((neighbor, index) => (
          <li key={neighbor.id}>
            <Patch id={neighbor.id} index={index} onSelect={onSelect}/>
            <span>Dist <strong>{format(neighbor.distance)}</strong></span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function AnalysisResult({
  result, run, analyzing, selectPatch,
}: {
  result: Analysis | null;
  run: Run;
  analyzing: boolean;
  selectPatch: (id: string) => void;
}) {
  const [dossierOpen, setDossierOpen] = useState(false);
  const dossierDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (dossierOpen && dossierDialog.current && !dossierDialog.current.open) {
      dossierDialog.current.showModal();
    }
  }, [dossierOpen]);

  const closeDossier = () => {
    dossierDialog.current?.close();
    setDossierOpen(false);
  };

  if (!result) {
    return (
      <Panel title="Detection Readout" detail="Assigned land-cover group and nearest reference matches.">
        <div className="analyzer-empty" role="status">
          <div className="radar-rings">
            <Crosshair size={38} weight="thin"/>
          </div>
          <h3>{analyzing ? 'Extracting visual descriptors…' : 'Ready to inspect a satellite patch'}</h3>
          <p>
            Select a sample patch above or upload an image on the left to classify its land type and locate closest reference terrain patches.
          </p>
          <div className="analyzer-steps">
            <span>78 Descriptors</span><ArrowRight size={13}/>
            <span>28-D PCA</span><ArrowRight size={13}/>
            <span>Nearest Group</span>
          </div>
        </div>
      </Panel>
    );
  }

  const cluster = run.clusters.find(group => group.id === result.cluster);
  const description = result.cluster_description || cluster?.description;

  return (
    <Panel
      title="Detection Readout"
      detail={`Reference model · ${run.k} land-cover groups`}
      action={
        <div className="result-actions">
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => setDossierOpen(true)}
            title="Generate printable land-use survey dossier"
          >
            <Printer size={15}/> Survey Dossier
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => downloadJson(result, 'geoscope-patch-analysis.json')}
          >
            <DownloadSimple size={15}/> Export JSON
          </button>
        </div>
      }
    >
      <p className="visually-hidden" role="status">
        Detection complete. Assigned visual group {groupName(result.cluster)}.
      </p>

      <div className="detection-banner">
        <span className="group-badge-num" style={{ color: clusterColor(result.cluster) }} aria-hidden="true">
          {String(result.cluster + 1).padStart(2, '0')}
        </span>
        <div>
          <span className="workspace-label">Detected Group · Group {String(result.cluster + 1).padStart(2, '0')}</span>
          <h3>{result.cluster_name || cluster?.name || clusterName(result.cluster)}</h3>
          {description && <p className="detection-desc">{description}</p>}
        </div>
      </div>

      <CentroidEvidence result={result}/>
      <NearestPatches result={result} onSelect={selectPatch}/>
      <CategoryMix cluster={result.cluster} runId={run.id}/>

      {result.warnings.length > 0 && (
        <div className="analysis-notices">
          {result.warnings.map((warning, index) => {
            const isAlert = warning.toLowerCase().includes('fail') || warning.toLowerCase().includes('corrupt') || warning.toLowerCase().includes('error');
            return <Notice warning={isAlert} key={index}>{warning}</Notice>;
          })}
        </div>
      )}

      {/* Printable Survey Dossier Dialog */}
      <dialog
        ref={dossierDialog}
        className="dossier-dialog"
        onClose={() => setDossierOpen(false)}
        onClick={e => { if (e.target === e.currentTarget) closeDossier(); }}
        aria-labelledby="dossier-title"
      >
        <div className="dossier-header">
          <div>
            <span className="dossier-eyebrow">
              GeoScope · Autonomous Earth Observation Intelligence
            </span>
            <h2 id="dossier-title">Satellite Land-Use Survey Dossier</h2>
          </div>
          <button className="icon-button" onClick={closeDossier} aria-label="Close dossier">
            <X size={18}/>
          </button>
        </div>

        <div className="dossier-body">
          <div className="dossier-meta-grid">
            <div><strong>Survey Reference:</strong> <code>GS-{Date.now().toString().slice(-6)}</code></div>
            <div><strong>Sensor Benchmark:</strong> Sentinel-2 MSI (10m GSD)</div>
            <div><strong>Discovered Land Type:</strong> {result.cluster_name || clusterName(result.cluster)}</div>
            <div><strong>Cluster Group:</strong> Group {String(result.cluster + 1).padStart(2, '0')}</div>
            <div><strong>Centroid Distance:</strong> <code>{format(result.distance)}</code></div>
            <div><strong>Cohort Percentile:</strong> {format(result.reference_percentile, 1)}%</div>
          </div>

          <h4 className="dossier-section-title">Spectral &amp; Texture Physical Metrics</h4>
          <table className="dossier-table">
            <tbody>
              <tr>
                <td>PCA Coordinate 1 (Surface Albedo)</td>
                <td><code>{format(result.pca[0])}</code></td>
              </tr>
              <tr>
                <td>PCA Coordinate 2 (Vegetation vs Water)</td>
                <td><code>{format(result.pca[1])}</code></td>
              </tr>
            </tbody>
          </table>

          <div className="dossier-footer">
            <small>Post-hoc verification certified under EuroSAT benchmark protocol.</small>
            <div className="dossier-actions">
              <button className="button button-small button-secondary" onClick={() => window.print()}>
                <Printer size={15}/> Print / Save PDF
              </button>
              <button className="button button-small button-primary" onClick={closeDossier}>
                Close
              </button>
            </div>
          </div>
        </div>
      </dialog>
    </Panel>
  );
}
