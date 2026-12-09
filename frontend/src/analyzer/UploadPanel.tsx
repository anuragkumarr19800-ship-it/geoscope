import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Crosshair, ImageSquare, UploadSimple, X } from '@phosphor-icons/react';
import { format } from '../api';
import { Notice, Panel } from '../UI';

const acceptedFiles = 'image/jpeg,image/png,image/webp';

interface UploadPanelProps {
  file: File | null;
  maxBytes: number;
  analyzing: boolean;
  loadingExample: boolean;
  error: string;
  onChoose: (file: File) => void;
  onClear: () => void;
  onAnalyze: () => void;
  onExample: () => void;
}

export default function UploadPanel({
  file, maxBytes, analyzing, loadingExample, error,
  onChoose, onClear, onAnalyze, onExample,
}: UploadPanelProps) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  const [dragging, setDragging] = useState(false);
  const busy = analyzing || loadingExample;

  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <Panel title="Image Acquisition" detail="Upload an RGB satellite image (cropped & normalized to 64 × 64)." className="upload-panel">
      <form onSubmit={event => { event.preventDefault(); onAnalyze(); }}>
        <div
          className={['viewfinder', dragging && 'is-dragging', file && 'has-image'].filter(Boolean).join(' ')}
          onDragOver={event => {
            event.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={event => {
            event.preventDefault();
            setDragging(false);
            const dropped = event.dataTransfer.files[0];
            if (dropped && !busy) onChoose(dropped);
          }}
        >
          <span className="reticle reticle-tl" aria-hidden="true"/>
          <span className="reticle reticle-tr" aria-hidden="true"/>
          <span className="reticle reticle-bl" aria-hidden="true"/>
          <span className="reticle reticle-br" aria-hidden="true"/>

          {file ? (
            <>
              {preview && <img className="upload-preview" src={preview} alt="Selected satellite image"/>}
              {analyzing && <span className="scan-beam" aria-hidden="true"/>}
              <button
                type="button"
                className="icon-button remove-upload"
                aria-label="Remove selected image"
                disabled={busy}
                onClick={onClear}
              >
                <X size={17}/>
              </button>
            </>
          ) : (
            <>
              <div className="upload-symbol"><UploadSimple size={28} weight="duotone"/></div>
              <h3>Drop satellite image here</h3>
              <p>Drag &amp; drop a patch or select a local file</p>
              <button
                type="button"
                className="button button-outline"
                onClick={() => input.current?.click()}
                disabled={busy}
              >
                Browse Image <ArrowRight size={15}/>
              </button>
              <small id="image-upload-formats">
                JPEG · PNG · WebP · Max {format(maxBytes / 1024 / 1024, 0)} MB
              </small>
            </>
          )}
          <input
            ref={input}
            type="file"
            accept={acceptedFiles}
            aria-label="Upload a satellite image"
            className="visually-hidden"
            tabIndex={-1}
            disabled={busy}
            onChange={event => {
              const selected = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (selected) onChoose(selected);
            }}
          />
        </div>

        {file ? (
          <div className="uploaded-file">
            <ImageSquare size={20}/>
            <span>
              <strong>{file.name}</strong>
              <small>{format(file.size / 1024, 1)} KB · normalized to 64 × 64 RGB</small>
            </span>
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              Replace
            </button>
          </div>
        ) : (
          <div className="upload-actions-row">
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={onExample}
            >
              {loadingExample ? 'Loading sample…' : 'Load sample EuroSAT patch'} <ArrowRight size={14}/>
            </button>
          </div>
        )}

        <button className="button button-primary run-button" type="submit" disabled={!file || busy}>
          {analyzing ? <span className="loading-dots"/> : <Crosshair size={18}/>}
          {analyzing ? 'Scanning Spectral Signature…' : 'Detect Land Cover'}
        </button>

        {error && <Notice warning>{error}</Notice>}

        <p className="upload-footnote">
          Extracts 78 colour, GLCM texture, LBP, and Sobel edge features locally on-device.
        </p>
      </form>
    </Panel>
  );
}
