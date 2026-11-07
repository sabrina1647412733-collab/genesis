export type Project = { id: string; title: string };
export type Job = {
  id: string;
  algorithm: string;
  status: string;
  created_at: string;
  error: string | null;
  project_id: string | null;
  comparison_id?: string | null;
};
