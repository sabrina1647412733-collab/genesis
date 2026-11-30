import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { api } from './api';
import type { Result } from './types';
export default function Figure({
  title,
  caption,
  filename,
  result,
  onSaved,
  controls,
  children,
}: {
  title: string;
  caption: string;
  filename: string;
  result: Result;
  onSaved: () => void;
  controls?: ReactNode;
  children: (ref: RefObject<SVGSVGElement | null>) => ReactNode;
}) {
  const ref = useRef<SVGSVGElement>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  function svg() {
    if (!ref.current) throw Error('图表尚未就绪');
    const image = ref.current.cloneNode(true) as SVGSVGElement;
    const metadata = document.createElementNS('http://www.w3.org/2000/svg', 'metadata');
    metadata.textContent = JSON.stringify({
      job_id: result.job_id,
      input_sha256: result.sha256,
      created_at: result.created_at,
      evidence: result.classification,
    });
    image.prepend(metadata);
    return image;
  }
  function saveBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportSvg() {
    try {
      saveBlob(
        new Blob([new XMLSerializer().serializeToString(svg())], { type: 'image/svg+xml' }),
        filename + '.svg',
      );
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  async function png(save: boolean) {
    setBusy(true);
    setMessage('');
    let url = '';
    try {
      const image = svg(),
        box = image.viewBox.baseVal,
        width = 1800,
        height = Math.ceil((width * box.height) / box.width);
      image.setAttribute('width', String(width));
      image.setAttribute('height', String(height));
      image.style.width = width + 'px';
      image.style.height = height + 'px';
      url = URL.createObjectURL(
        new Blob([new XMLSerializer().serializeToString(image)], { type: 'image/svg+xml' }),
      );
      const bitmap = new Image();
      bitmap.src = url;
      await bitmap.decode();
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error('设备无法生成图表');
      ctx.fillStyle = '#101922';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG 生成失败'))), 'image/png'),
      );
      if (save && result.job_id) {
        const body = new FormData();
        body.append('file', blob, filename + '.png');
        await api(`/api/jobs/${result.job_id}/artifacts`, { method: 'POST', body });
        setMessage(title + '已保存到研究档案。');
        onSaved();
      } else saveBlob(blob, filename + '.png');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      if (url) URL.revokeObjectURL(url);
      setBusy(false);
    }
  }
  return (
    <article className="panel scientific-figure">
      <div className="panel-title">
        <div>
          <label>
            {result.simulation ? '教学模拟' : result.evolution ? '系统发育推断' : '序列统计'}
          </label>
          <h2>{title}</h2>
        </div>
        <div className="figure-actions">
          {controls}
          <button disabled={busy} onClick={exportSvg} aria-label={`导出${title} SVG`}>
            SVG ↓
          </button>
          <button disabled={busy} onClick={() => png(false)} aria-label={`导出${title} PNG`}>
            PNG ↓
          </button>
          {result.job_id && (
            <button disabled={busy} onClick={() => png(true)} aria-label={`保存${title}到档案`}>
              {busy ? '保存中…' : '存入研究档案'}
            </button>
          )}
        </div>
      </div>
      <div className="figure-canvas">{children(ref)}</div>
      <p className="figure-caption">{caption}</p>
      {message && (
        <p role="status" className="green">
          {message}
        </p>
      )}
    </article>
  );
}
