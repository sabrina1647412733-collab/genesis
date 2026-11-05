"""Build a traceable offline COX1 cache from NCBI annotated RefSeq records."""
from pathlib import Path
import hashlib
import io
import json
import time
import ssl
import sys
from datetime import datetime, timezone
from urllib.request import urlopen, Request
from Bio import SeqIO

ROOT = Path(__file__).resolve().parents[1]
# These identifiers are candidates; species/gene are validated from fetched records.
CANDIDATES = ['NC_001323', 'NC_009684', 'NC_002069', 'NC_007897', 'NC_002785']
records, metadata = [], []
for candidate in CANDIDATES:
    url = f'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=nuccore&id={candidate}&rettype=gb&retmode=text'
    context = ssl.create_default_context()
    # Use the Windows trusted certificate store, including local enterprise roots.
    if hasattr(ssl, 'enum_certificates'):
        for cert, encoding, trust in ssl.enum_certificates('ROOT'):
            if encoding == 'x509_asn':
                context.load_verify_locations(cadata=ssl.DER_cert_to_PEM_cert(cert))
    cache = ROOT / 'data/samples' / f'{candidate}.download.gb'
    raw = cache.read_bytes() if '--from-downloads' in sys.argv else urlopen(Request(url, headers={'User-Agent': 'GENESIS-Research-MVP/0.2'}), context=context, timeout=60).read()
    record = SeqIO.read(io.StringIO(raw.decode()), 'genbank')
    genes = [f for f in record.features if f.type == 'CDS' and any(x.upper() in ('COX1', 'COI', 'CO1') for x in f.qualifiers.get('gene', []))]
    if len(genes) != 1:
        raise RuntimeError(f'{record.id}: COX1 annotation not unique')
    feature = genes[0]
    sequence = str(feature.extract(record.seq)).upper()
    organism = record.annotations['organism']
    if 'Aves' not in record.annotations.get('taxonomy', []):
        raise RuntimeError(f'{organism}: not annotated Aves')
    header = f'{record.id}_{organism.replace(" ", "_")}_COX1'
    records.append(f'>{header}\n{sequence}\n')
    dest = ROOT / 'data' / 'samples' / f'{record.id}.gb'
    dest.write_bytes(raw)
    metadata.append({'id': header, 'accession': record.id, 'organism': organism, 'gene': 'COX1',
                     'location': str(feature.location), 'length': len(sequence),
                     'source': f'https://www.ncbi.nlm.nih.gov/nuccore/{record.id}',
                     'retrieved_at': datetime.now(timezone.utc).isoformat(),
                     'record_sha256': hashlib.sha256(raw).hexdigest(),
                     'sequence_sha256': hashlib.sha256(sequence.encode()).hexdigest(),
                     'validation': 'NCBI annotation and Aves taxonomy checked; not independent taxonomic verification'})
    print(record.id, organism, len(sequence), flush=True)
    time.sleep(0.5)
text = ''.join(records)
(ROOT / 'data/samples/birds_cox1.fasta').write_text(text, encoding='utf-8')
(ROOT / 'data/manifests/birds_cox1.json').write_text(json.dumps({'title': '现代鸟类线粒体 COX1',
    'classification': 'REAL DATA', 'records': metadata, 'fasta_sha256': hashlib.sha256(text.encode()).hexdigest(),
    'limitations': 'RefSeq annotation based extraction; gene tree is not a species tree; no bootstrap'}, ensure_ascii=False, indent=2), encoding='utf-8')

