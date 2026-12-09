export interface PatchContext {
  runId: string;
  clusterId?: number;
  run?: Run;
  point?: Point;
}

export type XY = [number, number];

export interface Point {
  id: string;
  pca: XY;
  cluster: number;
}

export interface Feature {
  name: string;
  value: number;
  zscore: number;
}

export interface AnomalyInfo {
  is_anomaly: boolean;
  status: 'NORMAL' | 'BORDERLINE' | 'ANOMALY_DETECTED';
  score: number;
  description: string;
}

export interface Cluster {
  id: number;
  count: number;
  name?: string;
  description: string;
  representatives: string[];
  boundary_samples: string[];
  feature_profile: Feature[];
}

export interface Run {
  id: string;
  k: number;
  variance: number | null;
  components: number;
  seed: number;
  clusters: Cluster[];
}

export interface Study {
  dataset: {
    name: string;
    total_images: number;
    valid_images: number;
    image_width: number;
    image_height: number;
    channels: number;
  };
  feature_names: string[];
  selected_run_id: string;
  runs: Run[];
  points: Point[];
}

export interface Capabilities {
  upload_max_bytes: number;
  reference_run_id: string | null;
  analysis_runs?: string[];
}

export interface Analysis {
  run_id?: string;
  cluster: number;
  cluster_name?: string;
  cluster_description?: string;
  pca: XY;
  distance: number;
  relative_distance: number | null;
  reference_percentile: number;
  anomaly?: AnomalyInfo;
  alternate_cluster?: number | null;
  alternate_distance?: number | null;
  margin?: number | null;
  neighbors?: { id: string; distance: number }[];
  neighbor_scope?: number;
  representatives: string[];
  features: Feature[];
  warnings: string[];
}
