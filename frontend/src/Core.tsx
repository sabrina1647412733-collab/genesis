import { lazy, Suspense, useEffect, useState } from 'react';
import type { Manifest } from './types';
import SpeciesPhoto from './SpeciesPhoto';
import './styles/observatory.css';
import { archiveHash, labHash } from './navigation';
const DNA = lazy(() => import('./DNA'));
type Dataset = { fasta: string; manifest: Manifest };
type FossilSpecies = {
  scientific_name: string;
  common_name: string;
  region: string;
  evolutionary_period: string;
  taxonomy: string;
  dna_evidence: string;
};

export default function Core({ navigateHash }: { navigateHash: (hash: string) => void }) {
  const [jobs, setJobs] = useState<
      { id: string; algorithm: string; status: string; created_at: string }[]
    >([]),
    [jobsError, setJobsError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    Promise.all(
      ['statistics', 'evolution', 'reconstruction'].map((algorithm) =>
        fetch('/api/jobs?limit=1&algorithm=' + algorithm, { signal: abort.signal }).then(
          async (r) => {
            if (!r.ok) throw Error('历史记录暂不可用');
            return r.json();
          },
        ),
      ),
    )
      .then((rows) => setJobs(rows.flat()))
      .catch((e) => {
        if (!abort.signal.aborted) setJobsError(e.message);
      });
    return () => abort.abort();
  }, []);
  const [fossil, setFossil] = useState<FossilSpecies | null>(null);
  const [data, setData] = useState<Dataset | null>(null),
    [error, setError] = useState(''),
    [selected, setSelected] = useState(0),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setError('');
    fetch('/api/dataset', { signal: abort.signal })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.detail || '序列数据不可用');
        setData(d);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : '数据暂不可用');
      });
    return () => abort.abort();
  }, [retry]);
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/species?q=Velociraptor%20mongoliensis&non_avian=true', { signal: abort.signal })
      .then(async (r) => {
        if (r.ok) {
          const rows = await r.json();
          setFossil(rows[0] || null);
        }
      })
      .catch(() => {});
    return () => abort.abort();
  }, [retry]);
  const sequences =
    data?.fasta
      .split('>')
      .filter(Boolean)
      .map((block) => block.split(/\r?\n/).slice(1).join('').trim()) || [];
  const sequence = sequences[selected] || '';
  const counts = 'ACGT'.split('').map((b) => [...sequence].filter((x) => x === b).length);
  const total = counts.reduce((a, b) => a + b, 0);
  const gc = total ? (((counts[1] + counts[2]) / total) * 100).toFixed(1) : '—';
  const source = data?.manifest.records[selected];
  const colors = ['#9bb9ac', '#a9b5c7', '#c4a17f', '#c5cfca'];
  let offset = 0;
  const windows = Array.from({ length: Math.ceil(sequence.length / 100) }, (_, i) => {
    const part = sequence.slice(i * 100, (i + 1) * 100),
      known = [...part].filter((b) => 'ACGT'.includes(b)).length;
    return known ? ([...part].filter((b) => 'GC'.includes(b)).length / known) * 100 : null;
  });
  const gcPath = windows
    .map((v, i) =>
      v === null
        ? ''
        : `${i ? 'L' : 'M'}${10 + (i * 240) / Math.max(1, windows.length - 1)},${83 - v * 0.7}`,
    )
    .join(' ');
  return (
    <div className="observatory" data-home-version="open-field-v2">
      <div className="observatory-stage">
        <div className="observatory-dna">
          <Suspense fallback={<div className="dna dna-loading">正在载入分子视图…</div>}>
            <DNA />
          </Suspense>
          <div className="core-dna-note note-pair">
            <span>碱基配对</span>
            <small>A–T / G–C · 互补配对</small>
          </div>
          <div className="core-dna-note note-helix">
            <span>双螺旋</span>
            <small>反向平行双链</small>
          </div>
          <div className="core-dna-note note-model">
            <span>结构示意</span>
            <small>结构示意 · 非原子坐标</small>
          </div>
        </div>
        <section className="observatory-intro" aria-label="研究中枢">
          <span className="observatory-status">
            <i /> 研究中枢
          </span>
          <h1>基因组总览</h1>
          <p className="observatory-subtitle">恐龙基因与演化研究</p>
          <p className="observatory-description">
            现代鸟类分子数据
            <br />
            与恐龙化石形态研究
          </p>
          <div className="core-dataset-summary">
            <h2>
              现代鸟类参考 <span>COX1</span>
            </h2>
            <p>
              {data
                ? `${data.manifest.records.length} 条 NCBI RefSeq 参考序列`
                : '正在读取参考数据…'}
            </p>
            <p>保留登录号与版本，来源随实验归档。</p>
          </div>
          <button className="observatory-launch" onClick={() => navigateHash(labHash('genome'))}>
            进入分子实验 <span>↗</span>
          </button>
          <div className="core-method-links">
            <button onClick={() => navigateHash(labHash('evolution'))}>
              <b>比对与构树</b>
              <span>同源比对与演化推断 ↗</span>
            </button>
            <button onClick={() => navigateHash(labHash('simulation'))}>
              <b>损伤模拟</b>
              <span>古 DNA 损伤教学模拟 ↗</span>
            </button>
            <button onClick={() => navigateHash(archiveHash())}>
              <b>研究档案</b>
              <span>项目、实验与归档导出 ↗</span>
            </button>
          </div>
        </section>
        <section className="observatory-specimen" aria-label="化石档案预览">
          <div className="observatory-section-title">
            <h2>化石档案</h2>
            <button onClick={() => navigateHash('#恐龙档案馆')}>浏览档案 ↗</button>
          </div>
          <h3>{fossil?.scientific_name.split(' ')[0] || '等待物种资料'}</h3>
          <p className="observatory-fossil-name">
            {fossil?.common_name || '正在读取档案'}
            <span>
              {fossil?.evolutionary_period || '—'} / {fossil?.region || '—'}
            </span>
          </p>
          <div
            className="observatory-fossil-photo"
            title="首页照片采用边缘渐隐与去饱和；点击可查看完整照片、来源与授权。"
          >
            <SpeciesPhoto scientificName={fossil?.scientific_name || ''} compact />
          </div>
          <dl className="core-fossil-facts">
            <div>
              <dt>证据类型</dt>
              <dd>骨骼形态</dd>
            </div>
            <div>
              <dt>分类</dt>
              <dd>{fossil?.taxonomy || '—'}</dd>
            </div>
          </dl>
          <p className="observatory-evidence">
            {fossil?.dna_evidence === 'NO_VERIFIED_DNA'
              ? '无可靠验证的直接 DNA 序列'
              : '等待证据状态'}
          </p>
        </section>
        <section className="core-recent" aria-label="最近实验">
          <div className="observatory-section-title">
            <h2>分类实验记录</h2>
            <button onClick={() => navigateHash(archiveHash())}>全部记录 ↗</button>
          </div>
          {jobsError ? (
            <p role="alert">{jobsError}</p>
          ) : jobs.length ? (
            <ol>
              {jobs.map((job) => (
                <li key={job.id}>
                  <span className={job.status === 'completed' ? 'done' : 'pending'} />
                  <div>
                    <strong>
                      {(
                        {
                          statistics: '序列统计',
                          evolution: '比对与演化',
                          reconstruction: '损伤模拟',
                        } as Record<string, string>
                      )[job.algorithm] || job.algorithm}
                    </strong>
                    <small>
                      {new Date(job.created_at).toLocaleDateString('zh-CN')} · {job.id.slice(0, 8)}
                    </small>
                  </div>
                  <em>
                    {(
                      {
                        completed: '已完成',
                        failed: '失败',
                        running: '运行中',
                        pending: '等待',
                      } as Record<string, string>
                    )[job.status] || job.status}
                  </em>
                </li>
              ))}
            </ol>
          ) : (
            <p>尚无实验记录，进入实验室开始研究。</p>
          )}
          <p className="core-record-note">
            每类展示最近一次任务。输入、方法参数与结果随任务保存，可在研究档案中重开或导出。
          </p>
        </section>
        <section className="observatory-sample" aria-label="现代鸟类参考样本">
          <div className="observatory-section-title">
            <h2>现代鸟类参考序列</h2>
            <span>{data ? '来源已核验' : '等待数据'}</span>
          </div>
          <label htmlFor="core-species">现代鸟类 / COX1</label>
          <select
            id="core-species"
            value={selected}
            disabled={!data}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {data ? (
              data.manifest.records.map((s, i) => (
                <option key={s.id} value={i}>
                  {s.organism}
                </option>
              ))
            ) : (
              <option>等待序列数据…</option>
            )}
          </select>
          <div className="observatory-barcode" aria-label="当前序列前 160 位的碱基条码">
            {sequence
              .slice(0, 160)
              .split('')
              .map((b, i) => (
                <i
                  key={i}
                  title={`位点 ${i + 1}: ${b}`}
                  style={{ background: colors['ACGT'.indexOf(b)] }}
                />
              ))}
          </div>
          <dl className="observatory-readout">
            <div>
              <dt>登录号</dt>
              <dd>{source?.accession || '—'}</dd>
            </div>
            <div>
              <dt>序列长度</dt>
              <dd>{source ? source.length.toLocaleString() + ' bp' : '—'}</dd>
            </div>
            <div>
              <dt>获取日期</dt>
              <dd>{source ? new Date(source.retrieved_at).toLocaleDateString('zh-CN') : '—'}</dd>
            </div>
          </dl>
          <div className="core-sequence-strip" aria-label="当前参考序列前 96 个碱基">
            {sequence
              .slice(0, 96)
              .split('')
              .map((b, i) => (
                <span key={i} style={{ color: colors['ACGT'.indexOf(b)] }}>
                  {b}
                </span>
              ))}
          </div>
          {source && (
            <a className="observatory-source" href={source.source} target="_blank" rel="noreferrer">
              NCBI 原始记录 ↗
            </a>
          )}
          {error && (
            <div role="alert" className="observatory-error">
              <p>{error}</p>
              <button onClick={() => setRetry((n) => n + 1)}>重新加载</button>
            </div>
          )}
        </section>
        <section className="observatory-composition" aria-label="参考序列碱基组成">
          <div className="observatory-gc">
            <svg viewBox="0 0 160 160" role="img" aria-label={`当前参考序列 GC 含量 ${gc} %`}>
              <circle
                cx="80"
                cy="80"
                r="66"
                fill="none"
                stroke="#9db4bd"
                strokeOpacity=".18"
                strokeWidth=".5"
              />
              {Array.from({ length: 48 }, (_, i) => {
                const a = (i * Math.PI) / 24;
                return (
                  <line
                    key={i}
                    x1={80 + Math.cos(a) * 59}
                    y1={80 + Math.sin(a) * 59}
                    x2={80 + Math.cos(a) * 63}
                    y2={80 + Math.sin(a) * 63}
                    stroke="#8b9ea8"
                    strokeOpacity=".5"
                    strokeWidth=".6"
                  />
                );
              })}
              {counts.map((n, i) => {
                const fraction = total ? n / total : 0;
                const start = offset;
                offset += fraction;
                return (
                  <circle
                    key={i}
                    cx="80"
                    cy="80"
                    r="49"
                    fill="none"
                    stroke={colors[i]}
                    strokeWidth="2"
                    strokeDasharray={`${fraction * 307.88} 307.88`}
                    strokeDashoffset={-start * 307.88}
                    transform="rotate(-90 80 80)"
                  />
                );
              })}
              <text
                x="80"
                y="83"
                textAnchor="middle"
                fill="#dce4e5"
                fontSize="27"
                fontFamily="Consolas,monospace"
              >
                {gc}
              </text>
              <text x="80" y="103" textAnchor="middle" fill="#9cb0b9" fontSize="9">
                GC %
              </text>
            </svg>
          </div>
          <div className="observatory-bases">
            <h2>碱基组成</h2>
            {'ACGT'.split('').map((b, i) => (
              <div key={b}>
                <i style={{ background: colors[i] }} />
                <span>{b}</span>
                <strong>{total ? ((counts[i] / total) * 100).toFixed(1) + '%' : '—'}</strong>
              </div>
            ))}
          </div>
          <p>由当前序列计数，N 不计入 GC 分母。</p>
        </section>
        <section className="core-window-gc" aria-label="分段 GC 分布">
          <div className="observatory-section-title">
            <h2>分段 GC 分布</h2>
            <span>100 bp / 非重叠</span>
          </div>
          <svg viewBox="0 0 260 100" role="img" aria-label="当前序列的真实分段 GC 百分比">
            <path
              d="M10 13H250M10 48H250M10 83H250"
              stroke="#8296a7"
              strokeOpacity=".15"
              fill="none"
            />
            {windows.map((v, i) =>
              v === null ? null : (
                <rect
                  key={i}
                  x={7 + (i * 240) / Math.max(1, windows.length - 1)}
                  y={83 - v * 0.7}
                  width="4"
                  height={v * 0.7}
                  fill="#88a99b"
                  opacity=".3"
                />
              ),
            )}
            <path d={gcPath} fill="none" stroke="#b3c9be" strokeWidth="1" />
            <text x="1" y="10">
              100%
            </text>
            <text x="1" y="45">
              50%
            </text>
            <text x="1" y="80">
              0%
            </text>
            <text x="10" y="97">
              1 bp
            </text>
            <text x="207" y="97">
              {sequence.length} bp
            </text>
          </svg>
          <p>纵轴 0–100% · N 不计入分母 · 末段可不足 100 bp</p>
        </section>
      </div>
      <footer className="observatory-footer">
        <span>
          真实序列 <i /> 模型推断 <i /> 教学模拟
        </span>
        <span>交互 DNA 为结构示意，非真实恐龙基因结构。</span>
        <span>{data ? data.manifest.records.length : '—'} 种鸟类 / COX1</span>
      </footer>
    </div>
  );
}
