import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export default function ExhibitViewer() {
  const host = useRef<HTMLDivElement>(null),
    reset = useRef<() => void>(() => {}),
    focusHead = useRef<() => void>(() => {});
  const [status, setStatus] = useState('正在读取博物馆扫描模型…'),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = host.current!;
    let alive = true,
      frame = 0,
      object: T.Group | undefined;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
    } catch {
      setFailed(true);
      setStatus('此设备无法显示 3D，可切换回标本照片。');
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.setClearColor(0, 0);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute(
      'aria-label',
      'SUE 霸王龙完整骨架复制品扫描；拖拽旋转，滚轮缩放，方向键旋转，Home 复位',
    );
    el.appendChild(renderer.domElement);
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(34, 1, 0.01, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 2;
    controls.maxDistance = 12;
    scene.add(new T.HemisphereLight('#dce7ec', '#333127', 2.4));
    const light = new T.DirectionalLight('#e6e3d8', 3.5);
    light.position.set(-3, 6, 5);
    scene.add(light);
    const rim = new T.DirectionalLight('#8eb1c7', 3);
    rim.position.set(2, 3, -5);
    scene.add(rim);
    const dispose = (root: T.Object3D) =>
      root.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
            Object.values(m).forEach((v) => {
              if (v instanceof T.Texture) v.dispose();
            });
            m.dispose();
          });
        }
      });
    const render = () => {
      if (!alive) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => renderer.render(scene, camera));
    };
    const resize = () => {
      if (!el.clientWidth || !el.clientHeight) return;
      renderer.setSize(el.clientWidth, el.clientHeight);
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      render();
    };
    reset.current = () => {
      if (object) object.rotation.set(0, 0, 0);
      const aspect = el.clientWidth / Math.max(1, el.clientHeight);
      camera.position.set(
        0.3,
        0.45,
        Math.max(5, 2.31 / Math.tan(T.MathUtils.degToRad(17)) / aspect),
      );
      controls.target.set(0, 0, 0);
      controls.update();
      render();
    };
    reset.current();
    focusHead.current = () => {
      if (object) object.rotation.set(0, 0, 0);
      camera.position.set(1.9, 0.6, 2.1);
      controls.target.set(1.65, 0.4, 0);
      controls.update();
      render();
    };
    controls.addEventListener('change', render);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Home') {
        e.preventDefault();
        reset.current();
      } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && object) {
        e.preventDefault();
        object.rotation.y += e.key === 'ArrowLeft' ? -0.12 : e.key === 'ArrowRight' ? 0.12 : 0;
        object.rotation.x += e.key === 'ArrowUp' ? -0.08 : e.key === 'ArrowDown' ? 0.08 : 0;
        render();
      }
    };
    renderer.domElement.addEventListener('keydown', key);
    const lost = (e: Event) => {
      e.preventDefault();
      setFailed(true);
      setStatus('3D 显示已中断，请切换照片或重新打开模型。');
    };
    renderer.domElement.addEventListener('webglcontextlost', lost);
    new GLTFLoader().load(
      '/models/sue-cast.glb',
      (gltf) => {
        if (!alive) {
          dispose(gltf.scene);
          return;
        }
        const model = gltf.scene;
        // The file contains a Sketchfab display rotation. Present its OBJ Z-up
        // coordinates upright, retaining the original geometry and cast assembly.
        model.children[0].rotation.set(-Math.PI / 2, 0, 0);
        model.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(model),
          size = box.getSize(new T.Vector3()),
          center = box.getCenter(new T.Vector3());
        const scale = 4.2 / Math.max(size.x, size.y, size.z);
        model.scale.setScalar(scale);
        model.position.copy(center.multiplyScalar(-scale));
        object = new T.Group();
        object.add(model);
        scene.add(object);
        setStatus('');
        resize();
        reset.current();
      },
      undefined,
      () => {
        if (alive) {
          setFailed(true);
          setStatus('模型未能加载，可使用照片继续浏览。');
        }
      },
    );
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('keydown', key);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      if (object) dispose(object);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  return (
    <div className="exhibit-viewer">
      <div ref={host} className="exhibit-canvas" />
      {status && (
        <p role={failed ? 'alert' : 'status'} className="exhibit-status">
          {status}
        </p>
      )}
      <div className="exhibit-tools">
        <span>拖拽观察 · 滚轮缩放</span>
        <button disabled={!!status} onClick={() => focusHead.current()}>
          近看头部
        </button>
        <button onClick={() => reset.current()}>全身视角</button>
      </div>
      <p className="exhibit-credit">
        SUE · 完整骨架复制品扫描（PR 2081）
        <br />
        <a href="https://www.fieldmuseum.org/page/sue-3d-model" target="_blank" rel="noreferrer">
          © Field Museum ↗
        </a>{' '}
        ·{' '}
        <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer">
          CC BY-NC 4.0 ↗
        </a>
        <span>展品扫描，不代表每块骨骼均为原始化石；仅限非商业使用。</span>
      </p>
    </div>
  );
}
