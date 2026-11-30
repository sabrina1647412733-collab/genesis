from collections import Counter
from datetime import datetime, timezone
import hashlib
from Bio.Seq import Seq


def _mitochondrial_orf_qc(seq: str):
    """Translate in 3 forward frames using NCBI Table 2 (Vertebrate Mitochondrial Code).

    Helps screen for reading-frame shifts or nuclear mitochondrial pseudogenes (NUMTs)
    by checking for internal stop codons (excluding a terminal stop codon).
    """
    if len(seq) < 30:
        return {
            'genetic_code': 'NCBI Table 2 (Vertebrate Mitochondrial)',
            'best_frame': None,
            'aa_length': 0,
            'internal_stops': None,
            'status': 'short',
            'note': '序列短于 30 bp，不做线粒体编码区翻译质控',
        }
    best = None
    for offset in range(3):
        usable = ((len(seq) - offset) // 3) * 3
        if usable < 3:
            continue
        sub = seq[offset:offset + usable]
        protein = str(Seq(sub).translate(table=2))
        body = protein[:-1] if protein.endswith('*') else protein
        internal_stops = body.count('*')
        candidate = (internal_stops, offset + 1, len(body))
        if best is None or candidate[0] < best[0]:
            best = candidate
    if best is None:
        return None
    stops, frame, aa_len = best
    if stops == 0:
        return {
            'genetic_code': 'NCBI Table 2 (Vertebrate Mitochondrial)',
            'best_frame': frame,
            'aa_length': aa_len,
            'internal_stops': 0,
            'status': 'pass',
            'note': f'正向读码框 +{frame} 无内部终止密码子（{aa_len} aa），符合脊椎动物线粒体编码区特征',
        }
    return {
        'genetic_code': 'NCBI Table 2 (Vertebrate Mitochondrial)',
        'best_frame': frame,
        'aa_length': aa_len,
        'internal_stops': stops,
        'status': 'warning',
        'note': f'3 个正向读码框均含内部终止密码子（最少 {stops} 个，框 +{frame}），提示可能为反向互补链、移码或核假基因（NUMTs）',
    }


def analyze(text):
    records = []
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith('>'):
            name = line[1:].strip()
            if not name or len(name) > 120 or any(ord(c) < 32 for c in name) or any(r['id'] == name for r in records):
                raise ValueError('标题为空、重复、超过 120 字符或含控制字符')
            records.append({'id': name, 'sequence': ''})
        else:
            if not records:
                raise ValueError('FASTA 必须以 >标题 开始')
            if set(line.upper()) - set('ACGTN'):
                raise ValueError('仅接受 A/C/G/T/N，输入必须是未比对 DNA')
            records[-1]['sequence'] += line.upper()
    if not records or len(records) > 32:
        raise ValueError('需要 1–32 条序列')
    for r in records:
        s = r['sequence']
        c = Counter(s)
        if not s or len(s) > 20000:
            raise ValueError('序列长度必须在 1–20000 bp')
        canonical = sum(c[b] for b in 'ACGT')
        r.update(
            length=len(s),
            counts={b: c[b] for b in 'ACGTN'},
            gc_percent=100 * (c['G'] + c['C']) / canonical if canonical else None,
            orf_qc=_mitochondrial_orf_qc(s),
        )
    return {
        'classification': 'USER PROVIDED · 来源未核验',
        'records': records,
        'input_fasta': text,
        'method': 'GC denominator = A+C+G+T; N excluded; ORF QC = NCBI Table 2',
        'sha256': hashlib.sha256(text.encode()).hexdigest(),
        'created_at': datetime.now(timezone.utc).isoformat(),
        'version': '0.3.0',
    }
