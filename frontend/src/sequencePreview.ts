export type SequencePreview = {
  id: string;
  sequence: string;
  length: number;
  gc: number | null;
  unknown: number;
};
/** A read-only preview. The backend remains the authoritative FASTA validator. */
export function sequencePreview(fasta: string): { records: SequencePreview[]; issues: string[] } {
  const records: SequencePreview[] = [],
    issues: string[] = [];
  let id = '',
    parts: string[] = [];
  const flush = () => {
    if (!id) return;
    const sequence = parts.join('').toUpperCase();
    const known = [...sequence].filter((b) => 'ACGT'.includes(b)).length;
    records.push({
      id,
      sequence,
      length: sequence.length,
      gc: known ? ([...sequence].filter((b) => 'GC'.includes(b)).length / known) * 100 : null,
      unknown: [...sequence].filter((b) => b === 'N').length,
    });
  };
  for (const raw of fasta.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('>')) {
      flush();
      id = line.slice(1).trim();
      parts = [];
      if (!id) issues.push('序列标题不能为空');
    } else if (!id) issues.push('序列必须以 > 标题开头');
    else parts.push(line);
  }
  flush();
  const ids = new Set<string>();
  for (const r of records) {
    if (ids.has(r.id)) issues.push('存在重复标题：' + r.id);
    ids.add(r.id);
    if (!r.length) issues.push('存在空序列：' + r.id);
    if (/[^ACGTN]/.test(r.sequence)) issues.push('存在 A/C/G/T/N 以外的字符：' + r.id);
  }
  return { records, issues: [...new Set(issues)] };
}
