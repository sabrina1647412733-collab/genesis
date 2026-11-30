import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Result } from './types';

export default function SimulationScene({ result }: { result: Result }) {
  const host = useRef<HTMLDivElement>(null),
    [index, setIndex] = useState(0),
    [error, setError] = useState('');
  const fragments = result.simulation?.fragments || [],
    reference = result.records[0].sequence,
    consensus = result.simulation!.consensus;
  const fragment = fragments[index] || fragments[0],
    span = Math.min(180, reference.length);
  const start = Math.max(0, Math.min(reference.length - span, (fragment?.start || 0) - 20));
  useEffect(() => {
    const el = host.current!;
    let renderer: T.WebGLRenderer;
    let frame = 0,
      unfoldFrame = 0;
    try {
      renderer = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
    } catch {
      setError('此设备不支持 3D，请查看逐位对照图。');
      return;
    }
    setError('');
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setClearColor(0, 0);
    el.appendChild(renderer.domElement);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute(
      'aria-label',
      '实际模拟片段三维示意；横向对应已知参考坐标，上行为参考，下行为共识，中间为记录的模拟读段；拖动观察',
    );
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(37, 1, 0.1, 100);
    camera.position.set(0, 1.9, 12);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 5;
    controls.maxDistance = 22;
    controls.maxPolarAngle = Math.PI * 0.8;
    scene.add(new T.AmbientLight('#b5cfdd', 2));
    const light = new T.DirectionalLight('#e7f0e7', 3);
    light.position.set(-2, 5, 6);
    scene.add(light);
    const rows = fragments.slice(0, 24),
      cells: { x: number; y: number; c: string }[] = [];
    const step = 9 / span,
      colors: Record<string, string> = {
        A: '#9fc4b2',
        C: '#a2b9d5',
        G: '#c7a16d',
        T: '#ccd6cd',
        N: '#3e5261',
      };
    const put = (
      sequence: string,
      offset: number,
      y: number,
      damage: number[] = [],
      errors: number[] = [],
    ) => {
      for (let i = 0; i < sequence.length; i++) {
        const at = offset + i;
        if (at < start || at >= start + span) continue;
        cells.push({
          x: -4.5 + (at - start + 0.5) * step,
          y,
          c: damage.includes(at)
            ? '#d5a073'
            : errors.includes(at)
              ? '#c98488'
              : colors[sequence[i]] || '#3e5261',
        });
      }
    };
    put(reference.slice(start, start + span), start, 2.4);
    rows.forEach((r, i) =>
      put(r.bases, r.start, 1.75 - i * 0.14, r.damage_positions, r.error_positions),
    );
    put(consensus.slice(start, start + span), start, -2.2);
    const geometry = new T.BoxGeometry(step * 0.82, 0.075, 0.08),
      material = new T.MeshStandardMaterial({ roughness: 0.65, metalness: 0.15 });
    const mesh = new T.InstancedMesh(geometry, material, cells.length),
      matrix = new T.Matrix4();
    cells.forEach((c, i) => {
      matrix.makeTranslation(c.x, c.y, 0);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, new T.Color(c.c));
    });
    scene.add(mesh);
    const lines = new T.BufferGeometry().setFromPoints([
      new T.Vector3(-4.5, 2.65, 0),
      new T.Vector3(4.5, 2.65, 0),
      new T.Vector3(-4.5, -2.5, 0),
      new T.Vector3(4.5, -2.5, 0),
    ]);
    const lineMaterial = new T.LineBasicMaterial({
      color: '#8da9b6',
      transparent: true,
      opacity: 0.3,
    });
    scene.add(new T.LineSegments(lines, lineMaterial));
    const render = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => renderer.render(scene, camera));
    };
    controls.addEventListener('change', render);
    const resize = () => {
      if (!el.clientWidth || !el.clientHeight) return;
      renderer.setSize(el.clientWidth, el.clientHeight);
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.position.set(
        0,
        1.4,
        Math.max(9, 5 / Math.tan(T.MathUtils.degToRad(18.5)) / camera.aspect),
      );
      camera.updateProjectionMatrix();
      controls.update();
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    // Opening transition changes only display rows, never reference coordinates.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let began = 0;
      const unfold = (time: number) => {
        if (!began) began = time;
        const t = Math.min(1, (time - began) / 800),
          ease = 1 - Math.pow(1 - t, 3);
        cells.forEach((c, i) => {
          matrix.makeTranslation(c.x, 2.4 + (c.y - 2.4) * ease, 0);
          mesh.setMatrixAt(i, matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
        renderer.render(scene, camera);
        if (t < 1) unfoldFrame = requestAnimationFrame(unfold);
      };
      unfoldFrame = requestAnimationFrame(unfold);
    }
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(unfoldFrame);
      observer.disconnect();
      controls.dispose();
      geometry.dispose();
      material.dispose();
      mesh.dispose();
      lines.dispose();
      lineMaterial.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [result, index]);
  return (
    <div className="simulation-scene">
      <div className="simulation-scene-toolbar">
        <label>
          观察窗口
          <select
            aria-label="模拟片段观察窗口"
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
          >
            {fragments.map((f, i) => (
              <option key={i} value={i}>
                片段 {i + 1} · 起点 {f.start + 1} bp
              </option>
            ))}
          </select>
        </label>
        <span>
          {start + 1}—{start + span} bp
        </span>
      </div>
      <div className="simulation-canvas" ref={host} />
      {error && <p role="alert">{error}</p>}
      <p className="simulation-legend">
        <span>上：参考</span>
        <span>中：前 {Math.min(24, fragments.length)} 条实际模拟读段</span>
        <span>下：共识</span>
      </p>
      <p className="result-note">
        SIMULATION · 仅保留前 {fragments.length}{' '}
        条读段轨迹，非全部覆盖图。琥珀为损伤事件，红色为替换错误；位置来自模拟真值，不执行读段映射。拖拽可改变观察角度。
      </p>
    </div>
  );
}
