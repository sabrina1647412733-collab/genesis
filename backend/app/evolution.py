"""Real MAFFT alignment and neighbor joining (p-distance / JC69 / K2P) with optional outgroup rooting."""
import io
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from Bio import AlignIO, Phylo
from Bio.Phylo.BaseTree import Tree, Clade
from Bio.Phylo.TreeConstruction import DistanceMatrix, DistanceTreeConstructor


DISTANCE_MODELS = {
    'p-distance': {
        'label': 'p-距离（p-distance，成对差异比例）',
        'unit': 'p-distance',
    },
    'jc69': {
        'label': 'Jukes-Cantor（JC69，等速率多重替换校正）',
        'unit': 'JC69 替换/位点',
    },
    'k2p': {
        'label': 'Kimura 2-Parameter（K2P，转换/颠换双参数校正）',
        'unit': 'K2P 替换/位点',
    },
}

_TRANSITIONS = {('A', 'G'), ('G', 'A'), ('C', 'T'), ('T', 'C')}


def mafft_command():
    home = os.environ.get('MAFFT_HOME')
    if home and os.name == 'nt':
        # Invoke bundled bash directly: user FASTA titles never become shell text.
        return [
            str(Path(home) / 'usr/bin/bash.exe'),
            '--noprofile',
            '--norc',
            '-c',
            'export PATH=/usr/bin:$PATH; export MAFFT_BINARIES=/usr/lib/mafft; exec /usr/bin/mafft "$@"',
            'mafft',
        ]
    command = shutil.which('mafft')
    if not command:
        raise RuntimeError('MAFFT 未配置，请设置 MAFFT_HOME 或使用 Docker 部署')
    return [command]


def _normalize_model(distance_model):
    key = (distance_model or 'p-distance').strip().lower()
    if key not in DISTANCE_MODELS:
        raise ValueError(f'不支持的进化距离模型：{distance_model}（仅支持 p-distance、jc69、k2p）')
    return key


def _pair_distance(ts, tv, total, model):
    if total == 0:
        raise ValueError('没有共同有效位点')
    if ts == 0 and tv == 0:
        return 0.0
    p = ts / total
    q = tv / total
    if model == 'p-distance':
        return p + q
    if model == 'jc69':
        diff = p + q
        inner = 1.0 - (4.0 / 3.0) * diff
        if inner <= 0:
            raise ValueError('序列差异达到 Jukes-Cantor 饱和阈值（p ≥ 0.75），无法估计 JC69 距离，请改用 p-distance 或核查序列同源性')
        return -0.75 * math.log(inner)
    # Kimura 2-Parameter (K2P)
    a = 1.0 - 2.0 * p - q
    b = 1.0 - 2.0 * q
    if a <= 0 or b <= 0:
        raise ValueError('序列差异达到 Kimura 2-Parameter 饱和阈值，无法估计 K2P 距离，请改用 p-distance 或核查序列同源性')
    return -0.5 * math.log(a) - 0.25 * math.log(b)


def _compute_distance_matrix(aligned, valid, model):
    n = len(aligned)
    total = len(valid)
    matrix = [[0.0] * n for _ in range(n)]
    total_ts = 0
    total_tv = 0
    for i in range(n):
        seq_i = aligned[i]
        for j in range(i + 1, n):
            seq_j = aligned[j]
            ts = 0
            tv = 0
            for k in valid:
                a = seq_i[k]
                b = seq_j[k]
                if a != b:
                    if (a, b) in _TRANSITIONS:
                        ts += 1
                    else:
                        tv += 1
            total_ts += ts
            total_tv += tv
            d = _pair_distance(ts, tv, total, model)
            matrix[i][j] = d
            matrix[j][i] = d
    ts_tv_ratio = round(total_ts / total_tv, 3) if total_tv > 0 else None
    return matrix, ts_tv_ratio


def _split_key(clade, taxa):
    """把无根树的一个内部 clade 归一化成 bipartition 的较小一侧。"""
    leaves = frozenset(t.name for t in clade.get_terminals() if t.name)
    if not leaves or leaves == taxa:
        return None
    complement = taxa - leaves
    return leaves if len(leaves) <= len(complement) else complement


def _bootstrap_support(aligned, valid, ids, model='p-distance', replicates=200, seed=20261108):
    """对 Alignment 列做有放回重抽样，用所选进化模型重建 NJ，统计每个 bipartition 的支持率。"""
    if len(ids) < 4 or len(valid) < 50 or replicates < 10:
        return {}, 0
    try:
        import numpy as np
    except Exception:
        return {}, 0
    # Encode A=0, G=1 (purines: diff=1), C=2, T=3 (pyrimidines: diff=1)
    # Transitions: (0,1) or (2,3) -> XOR == 1; Transversions: XOR >= 2
    code_map = {'A': 0, 'G': 1, 'C': 2, 'T': 3}
    valid_cols = np.array([[code_map[s[k]] for k in valid] for s in aligned], dtype=np.uint8)
    n_sites = len(valid)
    n_taxa = len(ids)
    taxa = frozenset(ids)
    rng = np.random.default_rng(seed)
    counts = {}
    effective = 0
    for _ in range(replicates):
        columns = rng.integers(0, n_sites, n_sites)
        picked = valid_cols[:, columns]
        xor = picked[:, None, :] ^ picked[None, :, :]
        ts = (xor == 1).sum(axis=2) / n_sites
        tv = (xor >= 2).sum(axis=2) / n_sites
        if model == 'p-distance':
            distances = ts + tv
        elif model == 'jc69':
            inner = 1.0 - (4.0 / 3.0) * (ts + tv)
            if (inner <= 0).any():
                continue
            distances = -0.75 * np.log(inner)
        else:
            a = 1.0 - 2.0 * ts - tv
            b = 1.0 - 2.0 * tv
            if (a <= 0).any() or (b <= 0).any():
                continue
            distances = -0.5 * np.log(a) - 0.25 * np.log(b)
        if distances.max() == 0:
            continue
        effective += 1
        dm = DistanceMatrix(ids, [[float(v) for v in distances[i, :i + 1]] for i in range(n_taxa)])
        replicate_tree = DistanceTreeConstructor().nj(dm)
        for clade in replicate_tree.get_nonterminals():
            key = _split_key(clade, taxa)
            if key is not None:
                counts[key] = counts.get(key, 0) + 1
    if effective == 0:
        return {}, 0
    return {key: value / effective * 100 for key, value in counts.items()}, effective


def infer(aligned, labels, distance_model='p-distance', outgroup=None):
    """Global complete deletion: same canonical columns for every distance."""
    model = _normalize_model(distance_model)
    length = len(aligned[0])
    if any(len(s) != length for s in aligned):
        raise ValueError('比对序列长度不一致')
    valid = [i for i in range(length) if all(s[i] in 'ACGT' for s in aligned)]
    if not valid:
        raise ValueError('没有所有序列均为 A/C/G/T 的共同有效位点')
    if outgroup is not None and outgroup not in labels:
        raise ValueError(f'指定的外群序列不在输入序列中：{outgroup}')

    matrix, ts_tv_ratio = _compute_distance_matrix(aligned, valid, model)
    ids = [f'seq_{i+1}' for i in range(len(labels))]

    def short(label, i):
        text = str(label).strip()
        match = re.match(r'^([A-Za-z]{1,4}_?\d+(?:\.\d+)?)', text)
        if match:
            return match.group(1)
        head = re.split(r'[\s_]', text)[0]
        return head if re.fullmatch(r'[A-Za-z0-9.]+', head or '') else f'seq_{i+1}'

    pretty = {f'seq_{i+1}': short(label, i) for i, label in enumerate(labels)}
    rooted = False
    if max(max(row) for row in matrix) == 0:
        tree = Tree(root=Clade(clades=[Clade(name=ident) for ident in ids]))
        tree.rooted = False
        topology_fallback = True
    else:
        dm = DistanceMatrix(ids, [row[:i + 1] for i, row in enumerate(matrix)])
        tree = DistanceTreeConstructor().nj(dm)
        tree.rooted = False
        topology_fallback = False
        if outgroup is not None:
            outgroup_id = ids[labels.index(outgroup)]
            tree.root_with_outgroup(outgroup_id)
            tree.rooted = True
            rooted = True

    bootstrap_replicates = int(os.environ.get('GENESIS_BOOTSTRAP_REPLICATES', '200'))
    supports, effective_reps = _bootstrap_support(
        aligned, valid, ids, model=model, replicates=bootstrap_replicates
    )
    taxa = frozenset(ids)
    support_by_clade = {}
    if supports:
        for clade in tree.get_nonterminals():
            if clade is tree.root:
                continue
            key = _split_key(clade, taxa)
            if key is None or len(key) < 2:
                continue
            value = supports.get(key)
            if value is not None:
                clade.name = f'{value:.0f}'
                support_by_clade[id(clade)] = round(value, 1)

    out = io.StringIO()
    Phylo.write(tree, out, 'newick')
    newick = out.getvalue()
    for key in sorted(pretty, key=len, reverse=True):
        newick = re.sub(r'(?<![A-Za-z0-9_.])' + re.escape(key) + r'(?![0-9])', pretty[key], newick)

    def node(c):
        raw_name = c.name or ''
        is_support = raw_name.isdigit()
        return {
            'name': None if is_support else pretty.get(raw_name, raw_name),
            'support': int(raw_name) if is_support else support_by_clade.get(id(c)),
            'length': c.branch_length or 0,
            'children': [node(x) for x in c.clades],
        }

    variable = sum(len({s[i] for s in aligned}) > 1 for i in valid)
    root_desc = f'外群定根树（外群：{outgroup}）' if rooted else '无根树'
    return {
        'names': labels,
        'taxon_mapping': dict(zip(ids, labels)),
        'matrix': matrix,
        'distance_model': model,
        'distance_unit': DISTANCE_MODELS[model]['unit'],
        'ts_tv_ratio': ts_tv_ratio,
        'rooted': rooted,
        'outgroup': outgroup if rooted else None,
        'alignment_length': length,
        'valid_sites': len(valid),
        'excluded_sites': length - len(valid),
        'variable_sites': variable,
        'conserved_sites': len(valid) - variable,
        'newick': newick,
        'tree': node(tree.root),
        'negative_branches': any((c.branch_length or 0) < 0 for c in tree.find_clades()),
        'topology_fallback': topology_fallback,
        'bootstrap': {
            'replicates': effective_reps if supports else 0,
            'method': f'列重抽样 bootstrap（{model.upper()} 模型，不重新比对）',
            'supported_70': sum(1 for v in supports.values() if v >= 70),
            'supported_50': sum(1 for v in supports.values() if v >= 50),
            'total_splits': len(supports),
        },
        'model': DISTANCE_MODELS[model]['label'],
        'missing_policy': '全局完整删除：含 N 或空位的列在所有序列中一并剔除',
        'tree_method': f'邻接法（Neighbor Joining，Biopython）；{root_desc}；节点数值为列重抽样 bootstrap 支持率（%）',
    }


def evolution(records, distance_model='p-distance', outgroup=None):
    model = _normalize_model(distance_model)
    if not 3 <= len(records) <= 16:
        raise ValueError('演化分析需要 3–16 条同一基因、同方向的同源序列')
    lengths = [r['length'] for r in records]
    if min(lengths) < 50 or max(lengths) > 5000 or max(lengths) / min(lengths) > 1.5:
        raise ValueError('请统一同源区段：长度 50–5000 bp，最长不超过最短的 1.5 倍')
    labels = [r['id'] for r in records]
    if outgroup is not None and outgroup not in labels:
        raise ValueError(f'指定的外群序列不在输入序列中：{outgroup}')
    cmd = mafft_command()
    with tempfile.TemporaryDirectory(prefix='genesis-') as folder:
        path = Path(folder) / 'input.fasta'
        path.write_text(''.join(f">seq_{i+1}\n{r['sequence']}\n" for i, r in enumerate(records)), encoding='ascii')
        args = ['--auto', '--thread', '1', '--inputorder', str(path).replace('\\', '/')]
        try:
            proc = subprocess.run(cmd + args, capture_output=True, text=True, timeout=120, shell=False)
        except subprocess.TimeoutExpired:
            raise RuntimeError('MAFFT 超过 120 秒，请减少序列数量或长度') from None
        if proc.returncode:
            raise RuntimeError('MAFFT 运行失败，请检查服务器工具配置')
        try:
            msa = AlignIO.read(io.StringIO(proc.stdout), 'fasta')
            seqs = {r.id: str(r.seq).upper() for r in msa}
            aligned = [seqs[f'seq_{i+1}'] for i in range(len(records))]
            if len(seqs) != len(records) or any(s.replace('-', '') != r['sequence'] for s, r in zip(aligned, records)):
                raise ValueError('序列校验失败')
        except Exception:
            raise RuntimeError('MAFFT 输出校验失败') from None
        result = infer(aligned, labels, distance_model=model, outgroup=outgroup)
        result['aligned_fasta'] = proc.stdout
        result['aligned_sequences'] = aligned
        version = subprocess.run(cmd + ['--version'], capture_output=True, text=True, timeout=15)
        result['mafft_version'] = (version.stdout + version.stderr).strip()
        result['arguments'] = ['--auto', '--thread', '1', '--inputorder', '<input.fasta>']
        return result
