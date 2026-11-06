"""Idempotent import of the existing verified cache and sourced species catalogue."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
from sqlalchemy import select
from .db import ROOT, SessionLocal
from . import models as m
from .repository import store_fasta

FOSSILS=[
 ('tyrannosaurus','Tyrannosaurus rex','霸王龙','白垩纪晚期','北美洲','兽脚类 · 暴龙科','头骨、牙齿及骨架化石支持形态研究；行为解释需要多类证据。'),
 ('triceratops','Triceratops horridus','三角龙','白垩纪晚期','北美洲','鸟臀类 · 角龙科','角与颈盾为重要形态特征，个体差异需谨慎解释。'),
 ('velociraptor','Velociraptor mongoliensis','蒙古伶盗龙','白垩纪晚期','蒙古','兽脚类 · 驰龙科','骨骼形态用于近鸟类特征比较；影视形象不是标本证据。'),
 ('stegosaurus','Stegosaurus stenops','狭脸剑龙','侏罗纪晚期','美国','鸟臀类 · 剑龙科','背板、尾刺和骨架提供形态证据；背板功能仍有多种解释。'),
 ('allosaurus','Allosaurus fragilis','脆弱异特龙','侏罗纪晚期','北美洲','兽脚类 · 异特龙科','多件骨架及咬痕提供研究材料；成群发现不直接证明群体捕猎。'),
 ('spinosaurus','Spinosaurus aegyptiacus','埃及棘龙','白垩纪晚期','北非','兽脚类 · 棘龙科','颌骨、神经棘及尾部化石用于形态研究；运动方式仍有争论。'),
]

CATALOG=ROOT/'data/catalog/dinosaurs.json'
SPECIES_MEDIA=ROOT/'frontend/src/data/species-media.json'

# Avialae members are not non-avian dinosaurs. The catalogue's Chinese clade label
# (e.g. 兽脚类) cannot separate Avialae from non-avian theropods, so keep an explicit
# name list instead of fragile field inference. Archaeopteryx: PBDB txn:39240, prl=Avialae.
AVIALAE_EXCLUDED = {'Archaeopteryx'}

def seed_catalogue(session, path=None):
    """Idempotent upsert of the curated dinosaur catalogue.

    Keyed on the scientific name, so re-running never duplicates a record; catalogue-owned
    fields are refreshed while hand-written evidence notes on existing rows are preserved.
    """
    source_path=Path(path or os.environ.get('GENESIS_CATALOG', CATALOG))
    if not source_path.exists():return 0
    payload=json.loads(source_path.read_text(encoding='utf-8'))
    entries=payload.get('entries') or []
    media=set()
    if SPECIES_MEDIA.exists():
        media={item.get('species') for item in json.loads(SPECIES_MEDIA.read_text(encoding='utf-8'))}
    for entry in entries:
        name=entry['scientific_name'].strip()
        source_name=f"{entry['source_name']} · {name}"
        source=session.scalar(select(m.DataSource).where(m.DataSource.name==source_name))
        if not source:
            source=m.DataSource(name=source_name,url=entry['source_url'],kind='CATALOGUE',
                license_note='档案资料链接；内容为综合整理，正式引用前需核验原文')
            session.add(source);session.flush()
        item=session.scalar(select(m.Species).where(m.Species.scientific_name==name))
        if item is None:
            item=m.Species(scientific_name=name,is_non_avian_dinosaur=name not in AVIALAE_EXCLUDED,dna_evidence='NO_VERIFIED_DNA',source_id=source.id)
            session.add(item);session.flush()
        item.is_non_avian_dinosaur = name not in AVIALAE_EXCLUDED
        item.common_name=entry['common_name']
        item.taxonomy=entry['taxonomy']
        item.evolutionary_period=entry['period']
        item.region=entry['region']
        item.taxon_rank=entry['rank']
        item.clade=entry['clade']
        item.description=entry['description']
        item.uncertainty=entry.get('uncertainty','')
        item.image_status='available' if name in media else entry.get('image_status','missing')
        if not item.research_notes:item.research_notes=entry.get('evidence_note','')
        item.source_id=source.id
    return len(entries)

def seed(session):
    for slug,name,common,period,region,taxonomy,notes in FOSSILS:
        source=session.scalar(select(m.DataSource).where(m.DataSource.name==f'NHM / {slug}'))
        if not source:
            source=m.DataSource(name=f'NHM / {slug}',url=f'https://www.nhm.ac.uk/discover/dino-directory/{slug}.html',kind='MUSEUM',license_note='仅引用资料链接，不复制馆藏图片')
            session.add(source);session.flush()
        if not session.scalar(select(m.Species.id).where(m.Species.scientific_name==name)):
            session.add(m.Species(scientific_name=name,common_name=common,evolutionary_period=period,region=region,taxonomy=taxonomy,
                is_non_avian_dinosaur=True,dna_evidence='NO_VERIFIED_DNA',research_notes=notes,source_id=source.id))
    data=Path(os.environ.get('GENESIS_DATA',ROOT/'data'))
    manifest=json.loads((data/'manifests/birds_cox1.json').read_text(encoding='utf-8'))
    text=(data/'samples/birds_cox1.fasta').read_text(encoding='utf-8')
    if hashlib.sha256(text.encode()).hexdigest()!=manifest['fasta_sha256']:
        raise ValueError('缓存 FASTA 哈希与来源清单不匹配，拒绝导入')
    source=session.scalar(select(m.DataSource).where(m.DataSource.name=='NCBI RefSeq / COX1 cache'))
    if not source:
        source=m.DataSource(name='NCBI RefSeq / COX1 cache',url='https://www.ncbi.nlm.nih.gov/nuccore/',kind='NCBI_REFSEQ',
                license_note='NCBI 公开记录，保留原始记录与引用；物种与基因依据数据库注释')
        session.add(source);session.flush()
    file,sequences,_=store_fasta(session,text,'birds_cox1.fasta')
    mapping={seq.label:seq for seq in sequences}
    for entry in manifest['records']:
        raw=(data/'samples'/f"{entry['accession']}.gb").read_bytes()
        if hashlib.sha256(raw).hexdigest()!=entry['record_sha256']:raise ValueError('原始 GenBank 记录哈希失配')
        sequence=mapping[entry['id']]
        if sequence.sha256!=entry['sequence_sha256']:raise ValueError('提取序列哈希失配')
        species=session.scalar(select(m.Species).where(m.Species.scientific_name==entry['organism']))
        if not species:
            species=m.Species(scientific_name=entry['organism'],taxonomy='Aves',dna_evidence='MODERN_REFERENCE_SEQUENCE',source_id=source.id)
            session.add(species);session.flush()
        accession,version=entry['accession'].rsplit('.',1)
        sequence.species_id=species.id;sequence.source_id=source.id;sequence.gene_name=entry['gene']
        sequence.accession=accession;sequence.accession_version=int(version);sequence.retrieved_at=datetime.fromisoformat(entry['retrieved_at'])
        sequence.evidence_type='REAL_DATA';sequence.provenance={**entry,'source_url':entry['source'],'dataset':'birds_cox1',
            'dataset_order':manifest['records'].index(entry)}
    source.last_successful_sync=max(datetime.fromisoformat(e['retrieved_at']) for e in manifest['records'])
    source.sync_error=None
    imported=seed_catalogue(session)
    session.commit()
    return imported

if __name__=='__main__':
    with SessionLocal() as session:
        imported=seed(session)
    print(f'Imported sourced species, verified COX1 cache and {imported} catalogue entries into PostgreSQL; no invented specimens.')
