# GeoScope Patch Detector

A streamlined satellite photo-detection application focused strictly on **single-photo satellite image detection** (`Patch Analyzer`).

## What It Does

Upload any satellite image (JPEG, PNG, or WebP, up to 8 MB) or try one of the 5 Instant Test Presets:
- Extracts **78 rotation-invariant visual descriptors** (colour moments/HSV histograms, GLCM texture, LBP, Shannon entropy, and Sobel edge statistics).
- Standardizes and projects onto the frozen **28-component PCA** space and assigns the closest **K-Means++** land-cover group (`Group 01`–`Group 10`: Forest, River & Waterways, Residential Buildings, Industrial Buildings, Annual Crops, etc.).
- Runs **Spectral Anomaly Radar** based on the cohort centroid-distance percentile (`NORMAL`, `BORDERLINE`, or `ANOMALY_DETECTED`).
- Displays centroid distances, runner-up margin, closest EuroSAT reference patches (with Patch Inspector modal), PCA scatter position, feature deviation profile, reference group breakdown, JSON export, and printable Survey Dossier.

## Quick Start (Windows)

```bat
.\scripts\setup.bat
.\scripts\start.bat
```

Then open **http://127.0.0.1:8000**.

## Run Tests

```bat
.venv\Scripts\python.exe -m pytest -q
```
