"""Real MAFFT alignment and unrooted neighbor joining; no synthetic fallback."""
import io
import re
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from Bio import AlignIO, Phylo
from Bio.Phylo.BaseTree import Tree, Clade
from Bio.Phylo.TreeConstruction import DistanceMatrix, DistanceTreeConstructor


def mafft_command():
    home = os.environ.get('MAFFT_HOME')
    if home and os.name == 'nt':
        # Invoke bundled bash directly: user FASTA titles never become shell text.
        return [str(Path(home) / 'usr/bin/bash.exe'), '--noprofile', '--norc', '-c',
                'export PATH=/usr/bin:$PATH; export MAFFT_BINARIES=/usr/lib/mafft; exec /usr/bin/mafft "$@"', 'mafft']
    command = shutil.which('mafft')
    if not command:
        raise RuntimeError('MAFFT 未配置，请设置 MAFFT_HOME 或使用 Docker 部署')
    return [command]


def infer(aligned, labels):
    """Global complete deletion: same canonical columns for every distance."""
    length = len(aligned[0])
    if any(len(s) != length for s in aligned):
        raise ValueError('比对序列长度不一致')
    valid = [i for i in range(length) if all(s[i] in 'ACGT' for s in aligned)]
    if not valid:
        raise ValueError('没有所有序列均为 A/C/G/T 的共同有效位点')
    matrix = [[sum(a[k] != b[k] for k in valid) / len(valid) for b in aligned] for a in aligned]
    # Newick 只接受 ASCII 名称：内部用 seq_N，导出与展示时换成可读的短名
    # （优先 accession，如 NC_001323.1；否则退回序号），避免导出树里全是 seq_1..N。
    ids = [f'seq_{i+1}' for i in range(len(labels))]
    def short(label, i):
        head = re.split(r'[\s_]', str(label).strip())[0]
        return head if re.fullmatch(r'[A-Za-z0-9.]+', head or '') else f'seq_{i+1}'
    pretty = {f'seq_{i+1}': short(label, i) for i, label in enumerate(labels)}
    if max(max(row) for row in matrix) == 0:
        # Identical sequences: p-distance NJ would divide by zero. Fall back to a
        # topology-only star tree with zero branch lengths — no fabricated scale bars.
        tree = Tree(root=Clade(clades=[Clade(name=ident) for ident in ids]))
        tree.rooted = False
        topology_fallback = True
    else:
        dm = DistanceMatrix(ids, [row[:i+1] for i, row in enumerate(matrix)])
        tree = DistanceTreeConstructor().nj(dm)
        tree.rooted = False
        topology_fallback = False
    out = io.StringIO()
    Phylo.write(tree, out, 'newick')
    newick = out.getvalue()
    # 把 seq_N 替换成可读短名（按长度降序替换，避免 seq_1 命中 seq_10）
    for key in sorted(pretty, key=len, reverse=True):
        newick = re.sub(rf'{re.escape(key)}', pretty[key], newick)
    def node(c):
        return {'name': pretty.get(c.name, c.name), 'length': c.branch_length or 0,
                'children': [node(x) for x in c.clades]}
    variable = sum(len({s[i] for s in aligned}) > 1 for i in valid)
    return {'names': labels, 'taxon_mapping': dict(zip(ids, labels)), 'matrix': matrix,
            'alignment_length': length, 'valid_sites': len(valid), 'excluded_sites': length-len(valid),
            'variable_sites': variable, 'conserved_sites': len(valid)-variable,
            'newick': newick, 'tree': node(tree.root),
            'negative_branches': any((c.branch_length or 0) < 0 for c in tree.find_clades()),
            'topology_fallback': topology_fallback,
            'model': 'p-距离（p-distance，成对差异比例）', 'missing_policy': '全局完整删除：含 N 或空位的列在所有序列中一并剔除',
            'tree_method': '邻接法（Neighbor Joining，Biopython）；无根树；未做 bootstrap 支持度评估'}


def evolution(records):
    if not 3 <= len(records) <= 16:
        raise ValueError('演化分析需要 3–16 条同一基因、同方向的同源序列')
    lengths = [r['length'] for r in records]
    if min(lengths) < 50 or max(lengths) > 5000 or max(lengths)/min(lengths) > 1.5:
        raise ValueError('请统一同源区段：长度 50–5000 bp，最长不超过最短的 1.5 倍')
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
        result = infer(aligned, [r['id'] for r in records])
        result['aligned_fasta'] = proc.stdout
        result['aligned_sequences'] = aligned
        version = subprocess.run(cmd + ['--version'], capture_output=True, text=True, timeout=15)
        result['mafft_version'] = (version.stdout + version.stderr).strip()
        result['arguments'] = ['--auto', '--thread', '1', '--inputorder', '<input.fasta>']
        return result
