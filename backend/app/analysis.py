from collections import Counter
from datetime import datetime, timezone
import hashlib

def analyze(text):
    records=[]
    for line in text.splitlines():
        line=line.strip()
        if not line: continue
        if line.startswith('>'):
            name=line[1:].strip()
            if not name or len(name)>120 or any(ord(c)<32 for c in name) or any(r['id']==name for r in records): raise ValueError('标题为空、重复、超过 120 字符或含控制字符')
            records.append({'id':name,'sequence':''})
        else:
            if not records: raise ValueError('FASTA 必须以 >标题 开始')
            if set(line.upper())-set('ACGTN'): raise ValueError('仅接受 A/C/G/T/N，输入必须是未比对 DNA')
            records[-1]['sequence']+=line.upper()
    if not records or len(records)>32: raise ValueError('需要 1–32 条序列')
    for r in records:
        s=r['sequence']; c=Counter(s)
        if not s or len(s)>20000: raise ValueError('序列长度必须在 1–20000 bp')
        canonical=sum(c[b] for b in 'ACGT')
        r.update(length=len(s),counts={b:c[b] for b in 'ACGTN'},gc_percent=100*(c['G']+c['C'])/canonical if canonical else None)
    return {'classification':'USER PROVIDED · 来源未核验','records':records,'input_fasta':text,'method':'GC denominator = A+C+G+T; N excluded','sha256':hashlib.sha256(text.encode()).hexdigest(),'created_at':datetime.now(timezone.utc).isoformat(),'version':'0.2.0'}
