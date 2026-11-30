export type StatMethod =
  'describe' | 'compare' | 'batch' | 'logistic' | 'survival' | 'correlation' | 'roc';

export type StatColumn = {
  name: string;
  type: 'numeric' | 'binary' | 'categorical' | 'datetime' | 'empty';
  n: number;
  missing: number;
  levels?: { value: string; n: number }[];
};

export type StatDataset = {
  id: string;
  name: string;
  filename: string;
  n_rows: number;
  n_columns: number;
  sha256: string;
  created_at: string | null;
};

export type BatchRow = {
  outcome: string;
  method?: string;
  n?: number | null;
  p_value?: number | null;
  p_adjusted?: number | null;
};

export type BatchResult = {
  group: string;
  n_outcomes: number;
  rows: BatchRow[];
  note: string;
};

export type DescribeCell = {
  display?: string;
};

export type DescribeRow = {
  variable: string;
  type: string;
  overall?: DescribeCell;
  groups: Record<string, DescribeCell | undefined>;
  smd?: number | null;
};

export type DescribeResult = {
  n_rows: number;
  group_by?: string | null;
  groups: string[];
  table: DescribeRow[];
  note: string;
};

export type CompareAssumptions = {
  reason: string;
  shapiro_group1_p?: number | null;
  shapiro_group2_p?: number | null;
  levene_p?: number | null;
  min_expected?: number | null;
};

export type CompareResult = {
  method: string;
  n: number;
  statistic: number | null;
  p_value: number;
  effect?: {
    type: string;
    value: number | null;
  } | null;
  table?: Record<string, Record<string, string | number>> | null;
  assumptions?: CompareAssumptions | null;
  interpretation: string;
};

export type LogisticTerm = {
  term: string;
  or: number;
  ci_low: number;
  ci_high: number;
  p_value: number;
  significant?: boolean;
};

export type LogisticResult = {
  method: string;
  n: number;
  events: number;
  fit: { pseudo_r2: number };
  terms: LogisticTerm[];
  note: string;
};

export type CorrelationPair = {
  x: string;
  y: string;
  r: number;
  p_value: number;
};

export type CorrelationResult = {
  method: string;
  n: number;
  matrix: {
    labels: string[];
    values: number[][];
  };
  pairs: CorrelationPair[];
  note: string;
};

export type RocPoint = {
  fpr: number;
  tpr: number;
};

export type RocResult = {
  method: string;
  n: number;
  positives: number;
  negatives: number;
  auc: number;
  ci_low?: number | null;
  ci_high?: number | null;
  points: RocPoint[];
  optimal: {
    threshold?: number | null;
    sensitivity: number;
    specificity: number;
  };
  note: string;
};

export type SurvivalCurve = {
  group: string;
  n: number;
  median: number | null;
  timeline: number[];
  survival: number[];
};

export type SurvivalResult = {
  method: string;
  n: number;
  events: number;
  curves: SurvivalCurve[];
  logrank?: { p_value: number } | null;
  cox?: {
    comparison: string;
    reference: string;
    hr: number;
    note: string;
  } | null;
  note: string;
};

export type StatsPayload =
  | { method: 'batch'; data: BatchResult }
  | { method: 'describe'; data: DescribeResult }
  | { method: 'compare'; data: CompareResult }
  | { method: 'logistic'; data: LogisticResult }
  | { method: 'correlation'; data: CorrelationResult }
  | { method: 'roc'; data: RocResult }
  | { method: 'survival'; data: SurvivalResult };
