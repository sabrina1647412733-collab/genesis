export type TreeNode = {
  name: string | null;
  support?: number | null;
  length: number;
  children: TreeNode[];
};
export type Source = {
  id: string;
  accession: string;
  organism: string;
  gene: string;
  source: string;
  retrieved_at: string;
  length: number;
};
export type Manifest = { title: string; classification: string; records: Source[] };
export type Evolution = {
  names: string[];
  matrix: number[][];
  taxon_mapping: Record<string, string>;
  alignment_length: number;
  valid_sites: number;
  excluded_sites: number;
  variable_sites: number;
  conserved_sites: number;
  newick: string;
  tree: TreeNode;
  negative_branches: boolean;
  bootstrap?: {
    replicates: number;
    method: string;
    supported_70: number;
    supported_50: number;
    total_splits: number;
  };
  model: string;
  missing_policy: string;
  tree_method: string;
  aligned_fasta: string;
  aligned_sequences: string[];
  mafft_version: string;
};
export type Fragment = {
  start: number;
  bases: string;
  damage_positions: number[];
  error_positions: number[];
};
export type Result = {
  job_id?: string;
  simulation?: {
    classification: string;
    algorithm: string;
    limitations: string;
    metrics: Record<string, number | null>;
    consensus: string;
    fragments?: Fragment[];
    trace_policy?: string;
  };
  records: {
    id: string;
    length: number;
    gc_percent: number | null;
    counts: Record<string, number>;
    sequence: string;
  }[];
  classification: string;
  created_at: string;
  sha256: string;
  method: string;
  version: string;
  evolution?: Evolution;
  sources?: Manifest;
  warnings?: string[];
};
