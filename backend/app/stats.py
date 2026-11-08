"""统计分析模块：上传样本表 → 描述性统计 / 组间比较 / 回归 / 生存分析。

设计原则（与论文写作直接相关）：
- 只输出「统计量、效应量、置信区间、P 值」，不自动下因果或临床结论。
- 方法必须与数据类型匹配：连续变量用 t/Mann-Whitney，分类变量用卡方/Fisher，
  二分类结局用逻辑回归（OR），生存数据用 KM + log-rank + Cox（HR）。
- 每个数据集记录 SHA256 与行列数，分析参数随结果一起返回，保证可复现。
"""
import hashlib
import io
import json
import math
import re
from datetime import datetime, timezone
from uuid import UUID

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import get_db
from . import models as m

router = APIRouter(prefix='/api/stats', tags=['stats'])

MAX_BYTES = 2 * 1024 * 1024
MAX_ROWS = 5000
MAX_COLS = 60


# ---------- 工具 ----------

def _clean(value):
    if value is None:
        return None
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return None
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return None if math.isnan(float(value)) else float(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    return value


def _frame(dataset: m.StatDataset) -> pd.DataFrame:
    rows = dataset.rows or []
    frame = pd.DataFrame(rows)
    if frame.empty:
        raise HTTPException(422, '该数据集没有可用行')
    return frame


def _infer_type(series: pd.Series) -> str:
    values = series.dropna()
    if values.empty:
        return 'empty'
    numeric = pd.to_numeric(values, errors='coerce')
    if numeric.notna().mean() >= 0.9:
        unique = numeric.nunique()
        if unique <= 2 and set(numeric.dropna().astype(float).unique()) <= {0.0, 1.0}:
            return 'binary'
        return 'numeric'
    if pd.api.types.is_datetime64_any_dtype(values):
        return 'datetime'
    return 'categorical'


def _columns(frame: pd.DataFrame) -> list[dict]:
    out = []
    for name in frame.columns:
        series = frame[name]
        kind = _infer_type(series)
        item = {'name': str(name), 'type': kind, 'n': int(series.notna().sum()),
                'missing': int(series.isna().sum())}
        if kind in ('categorical', 'binary'):
            counts = series.dropna().astype(str).value_counts().head(12)
            item['levels'] = [{'value': str(k), 'n': int(v)} for k, v in counts.items()]
        elif kind == 'numeric':
            values = pd.to_numeric(series, errors='coerce').dropna()
            if len(values):
                item['min'] = float(values.min())
                item['max'] = float(values.max())
                item['mean'] = float(values.mean())
        out.append(item)
    return out


def _require_columns(frame: pd.DataFrame, names: list[str]) -> None:
    missing = [n for n in names if n not in frame.columns]
    if missing:
        raise HTTPException(422, '数据集中不存在这些列：' + '、'.join(missing))


def _numeric(frame: pd.DataFrame, name: str) -> pd.Series:
    return pd.to_numeric(frame[name], errors='coerce')


def _p_text(p: float | None) -> str:
    if p is None or (isinstance(p, float) and math.isnan(p)):
        return '无法计算'
    if p < 0.001:
        return 'P < 0.001'
    return f'P = {p:.3f}'


def _significance_note(p: float | None, multiple: int = 1) -> str:
    if p is None or (isinstance(p, float) and math.isnan(p)):
        return '样本量或数据分布不满足检验条件，未给出 P 值。'
    base = '差异有统计学意义（P < 0.05）' if p < 0.05 else '差异未达统计学意义（P ≥ 0.05）'
    if multiple > 1:
        base += f'；本次共做 {multiple} 项比较，未做多重检验校正，P 值仅作探索性参考。'
    base += ' 统计学关联不等于因果关系。'
    return base


# ---------- 数据集 ----------

@router.get('/datasets')
def list_datasets(db: Session = Depends(get_db)):
    rows = db.scalars(select(m.StatDataset).order_by(m.StatDataset.created_at.desc())).all()
    return [{'id': str(d.id), 'name': d.name, 'filename': d.filename, 'n_rows': d.n_rows,
             'n_columns': len(d.columns or []), 'sha256': d.sha256,
             'created_at': d.created_at.isoformat() if d.created_at else None} for d in rows]


@router.get('/datasets/{ident}')
def dataset_detail(ident: UUID, db: Session = Depends(get_db)):
    dataset = db.get(m.StatDataset, ident)
    if not dataset:
        raise HTTPException(404, '数据集不存在')
    frame = _frame(dataset)
    return {'id': str(dataset.id), 'name': dataset.name, 'filename': dataset.filename,
            'sha256': dataset.sha256, 'n_rows': dataset.n_rows, 'columns': dataset.columns,
            'preview': [{k: _clean(v) for k, v in row.items()} for row in frame.head(5).to_dict('records')]}


@router.post('/example')
def load_example(db: Session = Depends(get_db)):
    """生成一份明确标注为「合成示例」的队列数据，仅用于演示统计方法。"""
    rng = np.random.default_rng(20261108)
    rows = []
    for i in range(180):
        age = int(rng.normal(58, 11))
        sex = '男' if rng.random() < 0.52 else '女'
        exposure = int(rng.random() < 0.45)
        risk = 1 / (1 + np.exp(-(-2.6 + 1.1 * exposure + 0.025 * (age - 58) + 0.4 * (sex == '男'))))
        outcome = int(rng.random() < risk)
        follow = float(min(rng.exponential(30 if exposure == 0 else 22), 60))
        event = int(follow < 60)
        rows.append({'年龄': age, '性别': sex, '暴露': exposure, '结局事件': outcome,
                     '随访月': round(follow, 1), '结局发生': event})
    frame = pd.DataFrame(rows)
    dataset = m.StatDataset(
        name='示例：合成队列（仅演示方法，非真实研究数据）',
        filename='example-synthetic-cohort.csv',
        sha256=hashlib.sha256(frame.to_csv(index=False).encode('utf-8')).hexdigest(),
        n_rows=len(frame), columns=_columns(frame),
        rows=[{k: _clean(v) for k, v in row.items()} for row in frame.to_dict('records')],
    )
    db.add(dataset); db.commit(); db.refresh(dataset)
    return {'id': str(dataset.id), 'name': dataset.name, 'n_rows': dataset.n_rows,
            'n_columns': len(dataset.columns or []), 'sha256': dataset.sha256, 'columns': dataset.columns}


@router.post('/datasets')
async def upload_dataset(file: UploadFile = File(...), name: str = '', db: Session = Depends(get_db)):
    raw = await file.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, '文件不能超过 2 MB')
    if not raw:
        raise HTTPException(422, '文件为空')
    for encoding in ('utf-8-sig', 'utf-8', 'gbk'):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise HTTPException(422, '无法识别文件编码，请保存为 UTF-8 CSV')
    header = text.splitlines()[0] if text.splitlines() else ''
    raw_names = [n.strip() for n in header.split(',')]
    if len(set(raw_names)) != len(raw_names):
        raise HTTPException(422, '列名重复，请先去重')
    try:
        frame = pd.read_csv(io.StringIO(text))
    except Exception as exc:
        raise HTTPException(422, f'CSV 解析失败：{exc}')
    if frame.empty:
        raise HTTPException(422, 'CSV 没有数据行')
    if len(frame) > MAX_ROWS:
        raise HTTPException(422, f'最多支持 {MAX_ROWS} 行，当前 {len(frame)} 行')
    if len(frame.columns) > MAX_COLS:
        raise HTTPException(422, f'最多支持 {MAX_COLS} 列')
    frame.columns = [str(c).strip() for c in frame.columns]
    if len(set(frame.columns)) != len(frame.columns):
        raise HTTPException(422, '列名重复，请先去重')
    rows = [{k: _clean(v) for k, v in row.items()} for row in frame.to_dict('records')]
    dataset = m.StatDataset(
        name=(name or file.filename or '未命名数据集')[:120],
        filename=(file.filename or 'dataset.csv')[:200],
        sha256=hashlib.sha256(raw).hexdigest(),
        n_rows=len(frame),
        columns=_columns(frame),
        rows=rows,
    )
    db.add(dataset)
    db.commit()
    db.refresh(dataset)
    return {'id': str(dataset.id), 'name': dataset.name, 'n_rows': dataset.n_rows,
            'n_columns': len(dataset.columns or []), 'sha256': dataset.sha256,
            'columns': dataset.columns}


# ---------- 描述性统计（Table 1） ----------

class DescribeInput(BaseModel):
    dataset_id: UUID
    group_by: str | None = None


@router.post('/describe')
def describe(data: DescribeInput, db: Session = Depends(get_db)):
    dataset = db.get(m.StatDataset, data.dataset_id)
    if not dataset:
        raise HTTPException(404, '数据集不存在')
    frame = _frame(dataset)
    if data.group_by:
        _require_columns(frame, [data.group_by])
    groups = [None]
    if data.group_by:
        groups = [str(v) for v in frame[data.group_by].dropna().unique().tolist()][:8]
    table = []
    for column in frame.columns:
        if column == data.group_by:
            continue
        series = frame[column]
        kind = _infer_type(series)
        row = {'variable': str(column), 'type': kind, 'overall': _summary(series, kind)}
        if data.group_by:
            row['groups'] = {g: _summary(series[frame[data.group_by].astype(str) == g], kind) for g in groups}
            if len(groups) == 2:
                row['smd'] = _smd(series, frame[data.group_by].astype(str), groups[0], groups[1], kind)
        table.append(row)
    return {'dataset_id': str(dataset.id), 'n_rows': len(frame), 'group_by': data.group_by,
            'groups': groups, 'table': table,
            'note': '连续变量以均值 ± 标准差或中位数 [四分位距] 表示；分类变量以 n(%) 表示。缺失值单独列出，不做插补。'}


def _summary(series: pd.Series, kind: str) -> dict:
    n = int(series.notna().sum())
    missing = int(series.isna().sum())
    if kind == 'numeric':
        values = pd.to_numeric(series, errors='coerce').dropna()
        if values.empty:
            return {'n': n, 'missing': missing, 'display': '—'}
        return {'n': n, 'missing': missing, 'mean': float(values.mean()), 'sd': float(values.std(ddof=1)) if len(values) > 1 else None,
                'median': float(values.median()), 'q1': float(values.quantile(.25)), 'q3': float(values.quantile(.75)),
                'display': f'{values.mean():.2f} ± {values.std(ddof=1):.2f}' if len(values) > 1 else f'{values.mean():.2f}'}
    if kind in ('categorical', 'binary'):
        counts = series.dropna().astype(str).value_counts()
        parts = [f'{k} {v} ({v / n * 100:.1f}%)' if n else f'{k} {v}' for k, v in counts.items()]
        return {'n': n, 'missing': missing, 'counts': {str(k): int(v) for k, v in counts.items()},
                'display': '；'.join(parts) if parts else '—'}
    return {'n': n, 'missing': missing, 'display': '—'}


# ---------- 组间比较 ----------

class CompareInput(BaseModel):
    dataset_id: UUID
    outcome: str
    group: str
    test: str = Field(default='auto', pattern='^(auto|ttest|mannwhitney|chi2|fisher)$')


@router.post('/compare')
def compare(data: CompareInput, db: Session = Depends(get_db)):
    from scipy import stats as st
    dataset = db.get(m.StatDataset, data.dataset_id)
    if not dataset:
        raise HTTPException(404, '数据集不存在')
    frame = _frame(dataset)
    _require_columns(frame, [data.outcome, data.group])
    work = frame[[data.outcome, data.group]].dropna()
    if len(work) < 3:
        raise HTTPException(422, '有效样本不足 3 例，无法比较')
    outcome_kind = _infer_type(work[data.outcome])
    group_values = work[data.group].astype(str)
    levels = group_values.unique().tolist()
    if len(levels) < 2:
        raise HTTPException(422, '分组变量至少需要 2 个水平')
    if len(levels) > 10:
        raise HTTPException(422, '分组水平过多（>10），请先合并分组')

    if outcome_kind == 'numeric':
        groups = [pd.to_numeric(work.loc[group_values == g, data.outcome], errors='coerce').dropna() for g in levels]
        groups = [g for g in groups if len(g) >= 2]
        if len(groups) < 2:
            raise HTTPException(422, '每个分组至少需要 2 个有效数值')
        test = data.test if data.test != 'auto' else ('ttest' if all(len(g) >= 30 or _normal(g) for g in groups) else 'mannwhitney')
        assumptions = _assumptions(groups)
        if test == 'ttest':
            stat, p = st.ttest_ind(groups[0], groups[1], equal_var=False)
            method = "Welch's t 检验"
            effect = {'type': 'mean_difference', 'value': float(groups[0].mean() - groups[1].mean())}
        else:
            stat, p = st.mannwhitneyu(groups[0], groups[1], alternative='two-sided')
            method = 'Mann-Whitney U 检验'
            effect = {'type': 'median_difference', 'value': float(groups[0].median() - groups[1].median())}
        assumptions['chosen'] = method
        all_large = all(len(g) >= 30 for g in groups)
        normal_flags = [assumptions.get(f'shapiro_group{i}_p') for i in (1, 2)]
        normal_ok = all(p is not None and p > 0.05 for p in normal_flags)
        if test == 'ttest':
            if normal_ok:
                assumptions['reason'] = '两组均未拒绝正态性（Shapiro-Wilk P>0.05），采用 Welch t 检验'
            elif all_large:
                assumptions['reason'] = ('两组样本量均 ≥30，按中心极限定理采用 Welch t 检验；'
                                         'Shapiro-Wilk 提示偏离正态，结果解释时应谨慎')
            else:
                assumptions['reason'] = '按正态性检验结果采用 Welch t 检验'
        else:
            assumptions['reason'] = ('样本量较小且 Shapiro-Wilk 提示偏离正态，采用 Mann-Whitney U 检验（秩和检验）')
        assumptions['all_groups_n_ge_30'] = all_large
        return {'method': method, 'outcome': data.outcome, 'outcome_type': 'numeric',
                'groups': {levels[i]: {'n': int(len(groups[i])), 'mean': float(groups[i].mean()), 'sd': float(groups[i].std(ddof=1)) if len(groups[i]) > 1 else None,
                                       'median': float(groups[i].median())} for i in range(len(groups))},
                'statistic': float(stat), 'p_value': float(p), 'effect': effect,
                'assumptions': assumptions,
                'interpretation': _significance_note(float(p)), 'n': int(len(work))}

    # 分类结局 → 卡方 / Fisher
    table = pd.crosstab(group_values, work[data.outcome].astype(str))
    if table.shape[0] < 2 or table.shape[1] < 2:
        raise HTTPException(422, '交叉表维度不足（至少 2×2）')
    test = data.test if data.test in ('chi2', 'fisher') else ('fisher' if (table.values < 5).any() else 'chi2')
    if test == 'fisher':
        if table.shape != (2, 2):
            test = 'chi2'
    if test == 'fisher':
        odds, p = st.fisher_exact(table.values)
        stat = float('nan')
        method = 'Fisher 精确检验'
        effect = {'type': 'odds_ratio', 'value': float(odds) if math.isfinite(odds) else None, 'note': '存在零单元格时 OR 无法有限估计，仅报告 P 值。' if not math.isfinite(odds) else ''}
    else:
        stat, p, dof, expected = st.chi2_contingency(table.values)
        method = f'卡方检验（df={dof}）'
        denominator = len(work) * (min(table.shape) - 1)
        value = math.sqrt(stat / denominator) if stat and denominator > 0 else 0.0
        effect = {'type': 'cramers_v', 'value': float(value) if math.isfinite(value) else None}
    exp = None
    if test != 'fisher':
        exp = float(expected.min())
    return {'method': method, 'outcome': data.outcome, 'outcome_type': 'categorical',
            'assumptions': {'min_expected': exp,
                            'reason': '存在期望频数 <5 的单元格，采用 Fisher 精确检验' if test == 'fisher'
                                      else '所有单元格期望频数 ≥5，采用卡方检验'},
            'table': {str(idx): {str(col): int(val) for col, val in row.items()} for idx, row in table.iterrows()},
            'statistic': None if math.isnan(stat) else float(stat), 'p_value': float(p), 'effect': effect,
            'interpretation': _significance_note(float(p)), 'n': int(len(work))}


def _normal(values: pd.Series) -> bool:
    from scipy import stats as st
    if len(values) < 8:
        return False
    try:
        return st.shapiro(values).pvalue > 0.05
    except Exception:
        return False




def _smd(series: pd.Series, group: pd.Series, a: str, b: str, kind: str):
    """标准化均值差（SMD）：两组基线可比性常用指标，>0.1 通常视为不平衡。"""
    try:
        if kind == 'numeric':
            x = pd.to_numeric(series[group == a], errors='coerce').dropna()
            y = pd.to_numeric(series[group == b], errors='coerce').dropna()
            if len(x) < 2 or len(y) < 2:
                return None
            pooled = math.sqrt((x.var(ddof=1) + y.var(ddof=1)) / 2)
            if pooled == 0:
                return None
            return float(abs(x.mean() - y.mean()) / pooled)
        # 分类变量：多分类 SMD（每类比例差的均方根）
        levels = series.dropna().astype(str).unique().tolist()
        total = 0.0
        for level in levels:
            p1 = (series[group == a].astype(str) == level).mean()
            p2 = (series[group == b].astype(str) == level).mean()
            total += (p1 - p2) ** 2
        return float(math.sqrt(total / max(1, len(levels) - 1))) if levels else None
    except Exception:
        return None


# ---------- 相关性 ----------

class CorrelationInput(BaseModel):
    dataset_id: UUID
    variables: list[str] = Field(min_length=2, max_length=12)
    method: str = Field(default='auto', pattern='^(auto|pearson|spearman)$')


@router.post('/correlation')
def correlation(data: CorrelationInput, db: Session = Depends(get_db)):
    from scipy import stats as st
    dataset = db.get(m.StatDataset, data.dataset_id)
    if not dataset:
        raise HTTPException(404, '数据集不存在')
    frame = _frame(dataset)
    _require_columns(frame, data.variables)
    work = frame[data.variables].apply(pd.to_numeric, errors='coerce')
    work = work.dropna()
    if len(work) < 5:
        raise HTTPException(422, '有效样本不足 5 例，无法计算相关')
    method = data.method
    if method == 'auto':
        normal = all(_normal(work[c]) for c in work.columns)
        method = 'pearson' if normal else 'spearman'
    rows = []
    for i, a in enumerate(work.columns):
        for b in work.columns[i + 1:]:
            if method == 'pearson':
                r, p = st.pearsonr(work[a], work[b])
            else:
                r, p = st.spearmanr(work[a], work[b])
            rows.append({'x': a, 'y': b, 'r': float(r), 'p_value': float(p),
                         'significant': bool(p < 0.05)})
    matrix = work.corr(method=method).round(4)
    return {'method': 'Pearson 相关' if method == 'pearson' else 'Spearman 秩相关',
            'n': int(len(work)), 'pairs': rows,
            'matrix': {'labels': [str(c) for c in matrix.columns],
                       'values': [[float(v) for v in row] for row in matrix.values]},
            'note': '相关系数只描述线性/单调关联强度，不代表因果；多变量同时检验时建议做多重比较校正。'}


# ---------- ROC / AUC ----------

class RocInput(BaseModel):
    dataset_id: UUID
    outcome: str
    predictor: str


@router.post('/roc')
def roc(data: RocInput, db: Session = Depends(get_db)):
    """ROC 曲线与 AUC（Mann-Whitney 等价算法），95% CI 用分层 bootstrap。"""
    dataset = db.get(m.StatDataset, data.dataset_id)
    if not dataset:
        raise HTTPException(404, '数据集不存在')
    frame = _frame(dataset)
    _require_columns(frame, [data.outcome, data.predictor])
    work = pd.DataFrame({'y': pd.to_numeric(frame[data.outcome], errors='coerce'),
                         'x': pd.to_numeric(frame[data.predictor], errors='coerce')}).dropna()
    if work['y'].nunique() != 2:
        raise HTTPException(422, '结局变量必须是二分类（0/1）')
    if len(work) < 20:
        raise HTTPException(422, '有效样本不足 20 例，ROC 估计不稳定')
    y = (work['y'] == work['y'].max()).astype(int).to_numpy()
    x = work['x'].to_numpy()

    def auc_of(scores, labels):
        pos, neg = scores[labels == 1], scores[labels == 0]
        if len(pos) == 0 or len(neg) == 0:
            return float('nan')
        order = np.argsort(np.concatenate([pos, neg]))
        ranks = np.empty(len(order), dtype=float)
        ranks[order] = np.arange(1, len(order) + 1)
        # 处理并列：用平均秩
        all_scores = np.concatenate([pos, neg])
        frame_rank = pd.Series(all_scores).rank(method='average').to_numpy()
        r_pos = frame_rank[:len(pos)].sum()
        return float((r_pos - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))

    auc = auc_of(x, y)
    if math.isnan(auc):
        raise HTTPException(422, '两组样本不足，无法估计 AUC')
    # 曲线点
    order = np.argsort(-x)
    xs, ys = x[order], y[order]
    thresholds = sorted(set(xs), reverse=True)
    points = [{'fpr': 0.0, 'tpr': 0.0, 'threshold': None}]
    positives, negatives = int(y.sum()), int((1 - y).sum())
    tp = fp = 0
    for value in thresholds:
        mask = xs == value
        tp += int(ys[mask].sum())
        fp += int((1 - ys[mask]).sum())
        points.append({'fpr': fp / negatives, 'tpr': tp / positives, 'threshold': float(value)})
    # Youden 最佳切点
    best = max(points[1:], key=lambda p: p['tpr'] - p['fpr'])
    # bootstrap CI
    rng = np.random.default_rng(20261108)
    boots = []
    for _ in range(500):
        idx = rng.integers(0, len(y), len(y))
        if len(set(y[idx])) < 2:
            continue
        boots.append(auc_of(x[idx], y[idx]))
    ci = (float(np.percentile(boots, 2.5)), float(np.percentile(boots, 97.5))) if boots else (None, None)
    return {'method': 'ROC 曲线（AUC = Mann-Whitney 统计量）', 'outcome': data.outcome, 'predictor': data.predictor,
            'n': int(len(work)), 'positives': positives, 'negatives': negatives,
            'auc': auc, 'ci_low': ci[0], 'ci_high': ci[1],
            'points': points, 'optimal': {'threshold': best['threshold'], 'sensitivity': best['tpr'], 'specificity': 1 - best['fpr']},
            'note': 'AUC 只反映该指标区分两组的能力，不能单独作为诊断依据；最佳切点由 Youden 指数给出，需在独立样本中验证。'}




def _assumptions(groups) -> dict:
    """报告 t 检验/Mann-Whitney 的选择依据：Shapiro-Wilk 正态性 + Levene 方差齐性。"""
    from scipy import stats as st
    out = {}
    for index, values in enumerate(groups, start=1):
        if len(values) >= 3:
            try:
                out[f'shapiro_group{index}_p'] = float(st.shapiro(values).pvalue)
            except Exception:
                out[f'shapiro_group{index}_p'] = None
    if len(groups) == 2:
        try:
            out['levene_p'] = float(st.levene(*groups, center='median').pvalue)
        except Exception:
            out['levene_p'] = None
    return out


def _bh_adjust(pvalues: list[float]) -> list[float]:
    """Benjamini-Hochberg FDR 校正。"""
    n = len(pvalues)
    if n == 0:
        return []
    order = sorted(range(n), key=lambda i: pvalues[i])
    adjusted = [1.0] * n
    previous = 1.0
    for rank in range(n - 1, -1, -1):
        index = order[rank]
        value = pvalues[index] * n / (rank + 1)
        previous = min(previous, value)
        adjusted[index] = min(1.0, previous)
    return adjusted


# ---------- 多指标批量比较（FDR） ----------

class BatchCompareInput(BaseModel):
    dataset_id: UUID
    outcomes: list[str] = Field(min_length=1, max_length=20)
    group: str


@router.post('/compare-batch')
def compare_batch(data: BatchCompareInput, db: Session = Depends(get_db)):
    dataset = db.get(m.StatDataset, data.dataset_id)
    if not dataset:
        raise HTTPException(404, '数据集不存在')
    frame = _frame(dataset)
    _require_columns(frame, [data.group, *data.outcomes])
    rows, raw = [], []
    for outcome in data.outcomes:
        try:
            result = compare(CompareInput(dataset_id=data.dataset_id, outcome=outcome, group=data.group, test='auto'), db)
        except HTTPException as exc:
            rows.append({'outcome': outcome, 'error': str(exc.detail), 'p_value': None})
            continue
        rows.append({'outcome': outcome, 'method': result['method'], 'n': result['n'],
                     'statistic': result.get('statistic'), 'p_value': result['p_value'],
                     'effect': result.get('effect')})
        raw.append(result['p_value'])
    adjusted = _bh_adjust(raw)
    cursor = 0
    for row in rows:
        if row.get('p_value') is None:
            row['p_adjusted'] = None
        else:
            row['p_adjusted'] = adjusted[cursor]
            cursor += 1
    return {'group': data.group, 'n_outcomes': len(data.outcomes),
            'rows': rows,
            'note': '对同一数据集做多个指标比较会放大假阳性；此处给出 Benjamini-Hochberg FDR 校正后的 q 值。'
                    'q < 0.05 才建议作为主要发现报告，原始 P 值仅作参考。'}


# ---------- 逻辑回归（OR） ----------

class LogisticInput(BaseModel):
    dataset_id: UUID
    outcome: str
    predictors: list[str] = Field(min_length=1, max_length=12)


@router.post('/logistic')
def logistic(data: LogisticInput, db: Session = Depends(get_db)):
    import statsmodels.api as sm
    dataset = db.get(m.StatDataset, data.dataset_id)
    if not dataset:
        raise HTTPException(404, '数据集不存在')
    frame = _frame(dataset)
    _require_columns(frame, [data.outcome, *data.predictors])
    work = frame[[data.outcome, *data.predictors]].dropna()
    if len(work) < 10:
        raise HTTPException(422, '有效样本不足 10 例，不适合做回归')
    y = pd.to_numeric(work[data.outcome], errors='coerce')
    if y.nunique() != 2:
        raise HTTPException(422, '结局变量必须是二分类（0/1）')
    y = (y == y.max()).astype(int)
    parts = []
    for column in data.predictors:
        series = work[column]
        kind = _infer_type(series)
        if kind in ('numeric',):
            parts.append(pd.to_numeric(series, errors='coerce').rename(column).to_frame())
        elif kind == 'binary':
            values = pd.to_numeric(series, errors='coerce')
            levels = sorted(values.dropna().unique().tolist())
            parts.append((values == levels[-1]).astype(float).rename(f'{column}={levels[-1]}').to_frame())
        else:
            dummies = pd.get_dummies(series.astype(str), prefix=column, drop_first=True, dtype=float)
            if dummies.shape[1] > 8:
                raise HTTPException(422, f'变量「{column}」的水平过多（{dummies.shape[1] + 1}），请先合并分组')
            parts.append(dummies)
    design = pd.concat(parts, axis=1)
    if design.shape[1] == 0:
        raise HTTPException(422, '预测变量没有可用取值')
    if design.shape[1] >= len(work) - 2:
        raise HTTPException(422, '预测变量过多（接近样本量），无法估计，请减少变量')
    X = sm.add_constant(design)
    try:
        model = sm.Logit(y, X).fit(disp=False, maxiter=200)
    except Exception as exc:
        raise HTTPException(422, f'模型无法收敛：{exc}')
    params, conf, pvalues = model.params, model.conf_int(), model.pvalues
    terms = []
    for name in design.columns:
        coef = float(params[name])
        lo, hi = float(conf.loc[name, 0]), float(conf.loc[name, 1])
        terms.append({'term': name, 'or': float(math.exp(coef)), 'ci_low': float(math.exp(lo)),
                      'ci_high': float(math.exp(hi)), 'p_value': float(pvalues[name]),
                      'significant': bool(pvalues[name] < 0.05)})
    return {'method': '多因素逻辑回归（Logit）', 'outcome': data.outcome, 'n': int(len(work)),
            'events': int(y.sum()), 'terms': terms,
            'fit': {'pseudo_r2': float(model.prsquared), 'aic': float(model.aic), 'llf': float(model.llf)},
            'note': 'OR > 1 表示该因素与结局正相关，< 1 为负相关；95% 置信区间跨越 1 时不能认为关联成立。'
                    '观察性数据只能提示关联，不能推断因果。'}


# ---------- 生存分析（KM + log-rank + Cox） ----------

class SurvivalInput(BaseModel):
    dataset_id: UUID
    duration: str
    event: str
    group: str | None = None


@router.post('/survival')
def survival(data: SurvivalInput, db: Session = Depends(get_db)):
    from lifelines import CoxPHFitter, KaplanMeierFitter
    from lifelines.statistics import logrank_test
    dataset = db.get(m.StatDataset, data.dataset_id)
    if not dataset:
        raise HTTPException(404, '数据集不存在')
    frame = _frame(dataset)
    needed = [data.duration, data.event] + ([data.group] if data.group else [])
    _require_columns(frame, needed)
    work = frame[needed].dropna()
    work[data.duration] = pd.to_numeric(work[data.duration], errors='coerce')
    work[data.event] = pd.to_numeric(work[data.event], errors='coerce')
    work = work.dropna()
    if len(work) < 10:
        raise HTTPException(422, '有效样本不足 10 例，无法做生存分析')
    if work[data.duration].min() < 0:
        raise HTTPException(422, '生存时间不能为负')
    if set(work[data.event].unique()) - {0, 1}:
        raise HTTPException(422, '事件列必须是 0/1（1=事件发生，0=删失）')

    curves = []
    groups = [None]
    if data.group:
        groups = [str(v) for v in work[data.group].astype(str).unique().tolist()][:5]
    for g in groups:
        subset = work if g is None else work[work[data.group].astype(str) == g]
        km = KaplanMeierFitter()
        km.fit(subset[data.duration], subset[data.event])
        timeline = [float(t) for t in km.timeline]
        curve = [float(v) for v in km.survival_function_.iloc[:, 0]]
        # 抽样成最多 120 个点，避免传输过大
        step = max(1, len(timeline) // 120)
        curves.append({'group': g or '全体', 'n': int(len(subset)), 'events': int(subset[data.event].sum()),
                       'median': None if math.isnan(km.median_survival_time_) else float(km.median_survival_time_),
                       'timeline': timeline[::step], 'survival': curve[::step]})

    logrank = None
    if data.group and len(groups) == 2:
        a = work[work[data.group].astype(str) == groups[0]]
        b = work[work[data.group].astype(str) == groups[1]]
        result = logrank_test(a[data.duration], b[data.duration], a[data.event], b[data.event])
        logrank = {'chi2': float(result.test_statistic), 'p_value': float(result.p_value),
                   'groups': groups, 'interpretation': _significance_note(float(result.p_value))}

    cox = None
    if data.group:
        design = work[[data.duration, data.event]].copy()
        design['group'] = (work[data.group].astype(str) == groups[-1]).astype(int) if len(groups) == 2 else 0
        if len(groups) == 2:
            try:
                cph = CoxPHFitter()
                cph.fit(design, duration_col=data.duration, event_col=data.event)
                row = cph.summary.loc['group']
                cox = {'hr': float(math.exp(row['coef'])), 'ci_low': float(math.exp(row['coef lower 95%'])),
                       'ci_high': float(math.exp(row['coef upper 95%'])), 'p_value': float(row['p']),
                       'reference': groups[0], 'comparison': groups[1],
                       'note': f'以「{groups[0]}」为参照，「{groups[1]}」的风险比（HR）。HR>1 表示事件发生更快。'}
            except Exception:
                cox = None

    return {'method': 'Kaplan-Meier 生存曲线' + (' + log-rank 检验' if logrank else '') + (' + Cox 比例风险' if cox else ''),
            'duration': data.duration, 'event': data.event, 'group': data.group,
            'n': int(len(work)), 'events': int(work[data.event].sum()),
            'curves': curves, 'logrank': logrank, 'cox': cox,
            'note': '生存分析要求随访时间与删失定义明确；本工具不判断删失是否独立，也不替代临床判断。'}
