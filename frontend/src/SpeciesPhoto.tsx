import { useEffect, useId, useRef, useState } from 'react';
import verified from './data/species-media.json';
import gbif from './data/dinosaur-photos.json';
import CladeDrawing from './CladeDrawing';

type Photo = {
  src: string;
  width: number;
  height: number;
  caption: string;
  kind: string;
  author: string;
  license: string;
  licenseUrl?: string;
  source: string;
  disclaimer?: string;
};

type CuratedEntry = {
  species: string;
  src: string;
  width: number;
  height: number;
  caption: string;
  kind: string;
  author: string;
  license: string;
  licenseUrl?: string;
  source: string;
};

type GbifEntry = {
  file: string;
  width: number;
  height: number;
  author?: string;
  license: string;
  source: string;
};

// 两个来源：手工核验的博物馆照片（优先）→ GBIF 记录里的标本影像（CC0/CC BY）
const curatedEntries = verified as CuratedEntry[];
const gbifPhotos = (gbif as { photos?: Record<string, GbifEntry> }).photos || {};

function lookup(scientificName: string): Photo | null {
  const curated = curatedEntries.find((entry) => entry.species === scientificName);
  if (curated) {
    return {
      src: curated.src,
      width: curated.width,
      height: curated.height,
      caption: curated.caption,
      kind: curated.kind,
      author: curated.author,
      license: curated.license,
      licenseUrl: curated.licenseUrl,
      source: curated.source,
      disclaimer:
        '卡片使用缩略图、裁切及轻度去饱和；大图保留完整画面。图片按原授权提供，不作为 DNA、测序或种级鉴定证据。',
    };
  }
  // 先精确匹配学名，再退到「属名相同」的条目
  const exact = gbifPhotos[scientificName];
  const genus = scientificName.split(' ')[0];
  const found = exact || Object.entries(gbifPhotos).find(([k]) => k.split(' ')[0] === genus)?.[1];
  if (!found) return null;
  return {
    src: found.file,
    width: found.width,
    height: found.height,
    caption: `${scientificName} 标本影像（来源：GBIF 记录）`,
    kind: '标本影像',
    author: found.author || '未署名',
    license: found.license,
    licenseUrl: 'https://creativecommons.org/',
    source: found.source,
    disclaimer:
      '该图为标本或馆藏影像，来源与授权来自 GBIF 记录，不是物种复原图，也不作为 DNA 或种级鉴定证据。',
  };
}

export const hasSpeciesPhoto = (name: string) => lookup(name) !== null;

export function speciesPhotoRank(scientificName: string): number {
  const curatedIdx = curatedEntries.findIndex((entry) => entry.species === scientificName);
  if (curatedIdx !== -1) return 200 - curatedIdx;
  const exact = gbifPhotos[scientificName];
  const genus = scientificName.split(' ')[0];
  if (exact || Object.keys(gbifPhotos).some((k) => k.split(' ')[0] === genus)) return 100;
  return 0;
}

export default function SpeciesPhoto({
  scientificName,
  compact = false,
  clade,
}: {
  scientificName: string;
  compact?: boolean;
  clade?: string | null;
}) {
  const item = lookup(scientificName);
  const [open, setOpen] = useState(false),
    [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    title = useId();
  useEffect(() => {
    setFailed(false);
    setOpen(false);
  }, [scientificName]);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    else if (!open && node.open) node.close();
  }, [open]);
  if (!item)
    return compact ? (
      <div className="photo-unavailable">暂无可用图源</div>
    ) : (
      <CladeDrawing clade={clade} />
    );
  return (
    <>
      <figure className={`species-photo${compact ? ' compact' : ''}`}>
        <button
          className="species-photo-open"
          aria-label={`查看${scientificName}大图与图片来源`}
          onClick={() => setOpen(true)}
        >
          {failed ? (
            <span className="photo-unavailable">图片暂不可用 · 查看来源</span>
          ) : (
            <img
              src={item.src}
              alt={item.caption}
              width={item.width}
              height={item.height}
              loading="lazy"
              decoding="async"
              onError={() => setFailed(true)}
            />
          )}
          <span className="photo-kind">{item.kind}</span>
          <span className="photo-expand" aria-hidden="true">
            ↗
          </span>
        </button>
        <figcaption>
          <span>
            {item.author} · {item.license}
          </span>
          <button onClick={() => setOpen(true)} aria-label={`查看${scientificName}图片署名与授权`}>
            图片来源 ↗
          </button>
        </figcaption>
      </figure>
      <dialog
        className="photo-dialog"
        ref={dialog}
        aria-labelledby={title}
        onCancel={() => setOpen(false)}
        onClose={() => setOpen(false)}
      >
        {open && (
          <>
            <header>
              <div>
                <label>博物馆与标本影像</label>
                <h2 id={title}>{scientificName}</h2>
              </div>
              <button autoFocus onClick={() => setOpen(false)} aria-label="关闭图片大图">
                关闭 ×
              </button>
            </header>
            <div className="photo-full">
              <img src={item.src} alt={item.caption} width={item.width} height={item.height} />
            </div>
            <p>{item.caption}</p>
            <div className="photo-attribution">
              <span>摄影／版权：{item.author}</span>
              <a href={item.source} target="_blank" rel="noreferrer">
                原始图片来源 ↗
              </a>
              {item.licenseUrl && (
                <a href={item.licenseUrl} target="_blank" rel="noreferrer">
                  {item.license} 授权 ↗
                </a>
              )}
            </div>
            <p className="photo-disclaimer">{item.disclaimer}</p>
          </>
        )}
      </dialog>
    </>
  );
}
