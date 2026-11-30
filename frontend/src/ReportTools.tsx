import { useState } from 'react';
import type { Result } from './types';
import { api } from './api';
const escape = (s: unknown) =>
  String(s ?? '—')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ');
export default function ReportTools({ result, onSaved }: { result: Result; onSaved: () => void }) {
  const [busy, setBusy] = useState(false),
    [status, setStatus] = useState('');
  async function report(save: boolean) {
    setBusy(true);
    setStatus('');
    try {
      const job = result.job_id ? await api('/api/jobs/' + result.job_id) : null;
      const e = result.evolution;
      const lines = [
        '# GENESIS 研究报告',
        '',
        '> 本报告来自程序实际运行结果。正式论文仍需核查取样、编码框、比对质量和引用。',
        '',
        `证据类型：${result.classification}`,
        `任务 ID：${result.job_id || '当前会话'}`,
        `计算时间（UTC）：${result.created_at}`,
        `输入 SHA256：${result.sha256}`,
        '',
        '## 数据与来源',
        '',
        result.sources
          ? '数据来自已核验导入的 NCBI RefSeq 缓存，保留 accession、版本与获取时间。'
          : '用户提供序列，来源未经平台核验。',
        '',
        '| 序列 | 长度 bp | GC %（排除 N） | N 数量 |',
        '|---|---:|---:|---:|',
        ...result.records.map(
          (r) =>
            `| ${escape(r.id)} | ${r.length} | ${r.gc_percent?.toFixed(3) ?? '不适用'} | ${r.counts.N} |`,
        ),
        '',
        ...(result.sources
          ? result.sources.records.map(
              (s) =>
                `- ${escape(s.organism)} / ${s.gene} / ${s.accession} / 获取 ${s.retrieved_at} / ${s.source}`,
            )
          : []),
        '',
        '## 方法与可复现参数',
        '',
        `GC 统计：${result.method}`,
        '',
        ...(e
          ? [
              `比对：MAFFT ${e.mafft_version}`,
              `距离模型：${e.model}`,
              `缺失处理：${e.missing_policy}`,
              `树方法：${e.tree_method}`,
              '',
              `比对长度：${e.alignment_length} bp；共同有效位点：${e.valid_sites}；保守：${e.conserved_sites}；变异：${e.variable_sites}；排除：${e.excluded_sites}。`,
              '',
              '### 遗传距离矩阵',
              '',
              `| 序列 | ${e.names.map(escape).join(' | ')} |`,
              `|---|${e.names.map(() => '---:').join('|')}|`,
              ...e.matrix.map(
                (r, i) => `| ${escape(e.names[i])} | ${r.map((v) => v.toFixed(6)).join(' | ')} |`,
              ),
              '',
              '### Newick（无根；保留原始枝长）',
              '',
              '```text',
              e.newick.trim(),
              '```',
              '',
              '基因树不等于完整物种树；未进行 bootstrap 支持度评估；无外群时不推断确定演化方向；树图支持枝长与拓扑两种显示，以图内标注为准；Newick 保留准确枝长。',
            ]
          : []),
        '',
        ...(result.simulation
          ? [
              '## 教学模拟 / 简化教学重建',
              '',
              result.simulation.algorithm,
              result.simulation.limitations,
              '',
              ...Object.entries(result.simulation.metrics).map(
                ([k, v]) => `- ${k}: ${v === null ? '不适用' : v}`,
              ),
              '',
            ]
          : []),
        '### 保存的任务参数',
        '',
        '```json',
        JSON.stringify(job?.parameters ?? {}, null, 2),
        '```',
        '',
        '### 保存的软件版本',
        '',
        '```json',
        JSON.stringify(job?.software_versions ?? { genesis: result.version }, null, 2),
        '```',
        '',
        '## 科学边界',
        '',
        '没有可靠验证的非鸟类恐龙完整基因组。本实验不能用于宣称复原真实恐龙 DNA。',
        '建议同时保留完整实验 JSON、原始 FASTA、比对 FASTA、距离 CSV、Newick 和来源记录；不要只保留截图。',
        '',
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
      if (save && result.job_id) {
        const body = new FormData();
        body.append('file', blob, 'genesis-research-report.md');
        await api(`/api/jobs/${result.job_id}/artifacts`, { method: 'POST', body });
        setStatus('方法、参数与真实结果已保存为研究报告。');
        onSaved();
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'genesis-research-report.md';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus('研究报告已生成。');
      }
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="report-tools">
      <div>
        <label>可复现研究报告</label>
        <p>汇集本次输入、数据来源、方法、参数与实际结果。</p>
      </div>
      <div className="actions">
        <button disabled={busy} onClick={() => report(false)}>
          导出研究报告 ↓
        </button>
        {result.job_id && (
          <button disabled={busy} onClick={() => report(true)}>
            {busy ? '正在生成…' : '报告存入研究档案'}
          </button>
        )}
      </div>
      {status && <p role="status">{status}</p>}
    </div>
  );
}
