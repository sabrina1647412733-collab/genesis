import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const BASE_PAIRS = 22;
const DEFAULT_CAMERA_DISTANCE = 10.0;
const AUTO_ROTATION_SPEED = (Math.PI * 2) / 80;
const PAIR_SPACING = 0.36;
// Calibrated against rendered screenshots: the molecule's projected height runs slightly
// ahead of the geometric span because the strands sit off the focal plane.
const DNA_FIT_WORLD_HEIGHT = (BASE_PAIRS - 1) * PAIR_SPACING * 1.1;
// Projected width / height of the leaning molecule, used to keep it clear of the annotations.
const DNA_WORLD_ASPECT = 0.42;
// Horizontal safety margin kept clear for the annotation labels on both sides.
const DNA_LABEL_RESERVE = 190;
export default function DNA() {
  const host = useRef<HTMLDivElement>(null);
  const [fail, setFail] = useState(false);
  useEffect(() => {
    const el = host.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
    } catch {
      setFail(true);
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute(
      'aria-label',
      'DNA 双螺旋结构示意，自动缓慢旋转；可拖拽旋转、滚轮缩放，方向键旋转，加减键缩放，Home 复位',
    );
    el.appendChild(renderer.domElement);
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0, DEFAULT_CAMERA_DISTANCE);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 9.0;
    controls.maxDistance = 29;
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.rotateSpeed = 0.55;
    // The molecule keeps its default lean (a fixed tilt on the parent) while the spin stays on
    // the molecule's own Y axis inside it. Tilting the spinning group itself made the lean
    // precess around the vertical axis, which is what used to swing the helix sideways.
    const tilt = new T.Group();
    tilt.rotation.z = -0.2;
    scene.add(tilt);
    const group = new T.Group();
    group.rotation.y = 0.62;
    tilt.add(group);
    scene.add(new T.AmbientLight('#b9ccd8', 0.55));
    const key = new T.DirectionalLight('#edf6f5', 4);
    key.position.set(-3, 5, 7);
    scene.add(key);
    const rim = new T.DirectionalLight('#91b8d8', 3.2);
    rim.position.set(4, 1, -4);
    scene.add(rim);
    const warm = new T.PointLight('#c9a074', 4, 13, 2);
    warm.position.set(-3, -1, 3);
    scene.add(warm);
    let seed = 94017;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const count = BASE_PAIRS,
      positions: number[] = [],
      colors: number[] = [],
      white = new T.Color('#d4e0e4'),
      teal = new T.Color('#91c4ad'),
      amber = new T.Color('#d8ac77');
    const point = (i: number, j: number) => {
      const y = (i - (count - 1) / 2) * 0.36,
        a = i * ((Math.PI * 2) / 10.5) + j * Math.PI;
      const radius = 0.8 + 0.04 * Math.cos(y * 0.6);
      return new T.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius);
    };
    const colorAt = (i: number) => {
      const t = i / (count - 1);
      return t >= 0.29 && t <= 0.37
        ? amber
        : t >= 0.63 && t <= 0.69
          ? teal
          : t >= 0.975
            ? amber
            : white;
    };
    const add = (p: T.Vector3, c: T.Color, brightness = 1) => {
      positions.push(p.x, p.y, p.z);
      colors.push(c.r * brightness, c.g * brightness, c.b * brightness);
    };
    for (let strand = 0; strand < 2; strand++) {
      const curve = new T.CatmullRomCurve3(
        Array.from({ length: count }, (_, i) => point(i, strand)),
      );
      group.add(
        new T.Mesh(
          new T.TubeGeometry(curve, 480, 0.045, 10, false),
          new T.MeshStandardMaterial({
            color: '#d0dce1',
            roughness: 0.32,
            metalness: 0.5,
            transparent: true,
            opacity: 0.38,
          }),
        ),
      );
      for (let n = 0; n < 21000; n++) {
        const i = rand() * (count - 1),
          p = point(i, strand),
          a = rand() * Math.PI * 2,
          r = 0.045 + rand() * 0.09;
        p.x += Math.cos(a) * r;
        p.z += Math.sin(a) * r;
        p.y += (rand() - 0.5) * 0.075;
        const edge = Math.min(1, (i + 0.3) / 1.5, (count - 1 - i + 0.3) / 1.5);
        add(p, colorAt(i), (0.5 + rand() * 0.95) * edge);
      }
      // Fine longitudinal filaments form the granular backbone rather than large beads.
      for (let f = 0; f < 4; f++) {
        const pts = Array.from({ length: 360 }, (_, n) => {
          const p = point((n / 359) * (count - 1), strand);
          p.x += Math.cos((f * Math.PI) / 2) * 0.055;
          p.z += Math.sin((f * Math.PI) / 2) * 0.055;
          return p;
        });
        group.add(
          new T.Line(
            new T.BufferGeometry().setFromPoints(pts),
            new T.LineBasicMaterial({ color: '#b4cbd2', transparent: true, opacity: 0.15 }),
          ),
        );
      }
    }
    // Procedural molecular lattice, explicitly a schematic rather than atomic coordinates.
    const atomPoints: { p: T.Vector3; c: T.Color; r: number }[] = [],
      microBonds: { a: T.Vector3; b: T.Vector3; c: T.Color; r: number }[] = [];
    const atom = (p: T.Vector3, c: T.Color, r = 0.026) => atomPoints.push({ p, c, r });
    const bond = (a: T.Vector3, b: T.Vector3, c: T.Color, r = 0.009) =>
      microBonds.push({ a, b, c, r });
    for (let strand = 0; strand < 2; strand++) {
      for (let i = 0; i < (count - 1) * 9; i++) {
        const t = i / 9,
          p = point(t, strand),
          next = point((i + 1) / 9, strand),
          c = colorAt(t);
        atom(p, c, i % 9 === 0 ? 0.048 : 0.024);
        bond(p, next, c, 0.012);
        if (i % 3 === 0) {
          const p2 = p.clone().add(new T.Vector3(Math.sin(t) * 0.085, 0.065, Math.cos(t) * 0.085));
          atom(p2, c, 0.02);
          bond(p, p2, c, 0.006);
        }
      }
    }
    for (let i = 0; i < count; i++) {
      const p1 = point(i, 0),
        p2 = point(i, 1),
        dir = p2.clone().sub(p1),
        unit = dir.clone().normalize(),
        c = colorAt(i);
      const across = new T.Vector3(0, 1, 0),
        center = p1.clone().add(p2).multiplyScalar(0.5);
      const rings: T.Vector3[][] = [];
      for (let half = 0; half < 2; half++) {
        const origin = center.clone().addScaledVector(unit, half === 0 ? -0.46 : 0.46);
        const ring: T.Vector3[] = [];
        for (let n = 0; n < 6; n++) {
          const angle = (n * Math.PI) / 3 + 0.15;
          const p = origin
            .clone()
            .addScaledVector(unit, Math.cos(angle) * 0.27)
            .addScaledVector(across, Math.sin(angle) * 0.13);
          p.z += Math.sin(angle) * 0.035;
          ring.push(p);
          atom(p, c, n % 3 === 0 ? 0.034 : 0.025);
        }
        for (let n = 0; n < 6; n++) bond(ring[n], ring[(n + 1) % 6], c, 0.008);
        rings.push(ring);
        const side = half === 0 ? p1 : p2;
        bond(side, ring[half === 0 ? 3 : 0], c, 0.012);
        const branch = origin.clone().addScaledVector(across, 0.22).addScaledVector(unit, 0.04);
        atom(branch, c, 0.021);
        bond(ring[1], branch, c, 0.007);
      }
      bond(rings[0][0], rings[1][3], c, 0.006);
      const line = new T.Line(
        new T.BufferGeometry().setFromPoints([p1, p2]),
        new T.LineBasicMaterial({ color: c, transparent: true, opacity: 0.15 }),
      );
      group.add(line);
      for (let n = 0; n < 340; n++) {
        const p = p1.clone().lerp(p2, rand());
        p.x += (rand() - 0.5) * 0.025;
        p.y += (rand() - 0.5) * 0.04;
        p.z += (rand() - 0.5) * 0.025;
        add(p, c, 0.3 + rand() * 0.8);
      }
    }
    const atomMaterial = new T.MeshStandardMaterial({
      color: '#d0dbe1',
      metalness: 0.35,
      roughness: 0.32,
      emissive: '#273b42',
      emissiveIntensity: 0.18,
    });
    const atoms = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 1),
      atomMaterial,
      atomPoints.length,
    );
    const matrix = new T.Matrix4(),
      rotation = new T.Quaternion(),
      scale = new T.Vector3();
    atomPoints.forEach((item, i) => {
      matrix.compose(item.p, rotation, scale.setScalar(item.r));
      atoms.setMatrixAt(i, matrix);
      atoms.setColorAt(i, item.c);
    });
    group.add(atoms);
    const bonds = new T.InstancedMesh(
      new T.CylinderGeometry(1, 1, 1, 5),
      new T.MeshStandardMaterial({
        color: '#b5c7d0',
        metalness: 0.35,
        roughness: 0.4,
        transparent: true,
        opacity: 0.65,
      }),
      microBonds.length,
    );
    microBonds.forEach((item, i) => {
      const direction = item.b.clone().sub(item.a);
      rotation.setFromUnitVectors(new T.Vector3(0, 1, 0), direction.clone().normalize());
      matrix.compose(
        item.a.clone().add(item.b).multiplyScalar(0.5),
        rotation,
        scale.set(item.r, direction.length(), item.r),
      );
      bonds.setMatrixAt(i, matrix);
      bonds.setColorAt(i, item.c);
    });
    group.add(bonds);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    const sprite = document.createElement('canvas');
    sprite.width = 32;
    sprite.height = 32;
    const ctx = sprite.getContext('2d')!;
    const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.28, 'rgba(255,255,255,.8)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 32, 32);
    const texture = new T.CanvasTexture(sprite);
    const points = new T.Points(
      geometry,
      new T.PointsMaterial({
        size: 0.024,
        map: texture,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        sizeAttenuation: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    group.add(points);
    // Sparse, larger soft particles add local light spill while keeping the fine lattice sharp.
    // The canvas remains transparent; this does not paint a rectangular background behind DNA.
    const haloPositions: number[] = [],
      haloColors: number[] = [];
    for (let n = 0; n < positions.length; n += 75) {
      haloPositions.push(positions[n], positions[n + 1], positions[n + 2]);
      haloColors.push(colors[n], colors[n + 1], colors[n + 2]);
    }
    const haloGeometry = new T.BufferGeometry();
    haloGeometry.setAttribute('position', new T.Float32BufferAttribute(haloPositions, 3));
    haloGeometry.setAttribute('color', new T.Float32BufferAttribute(haloColors, 3));
    group.add(
      new T.Points(
        haloGeometry,
        new T.PointsMaterial({
          size: 0.12,
          map: texture,
          vertexColors: true,
          transparent: true,
          opacity: 0.22,
          sizeAttenuation: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      ),
    );
    // The idle spin is kept on purpose: a frozen pose can collide with the side copy and the
    // three annotation labels, so rotation is part of the layout rather than pure decoration.
    let interacting = false;
    const start = () => {
        interacting = true;
      },
      end = () => {
        interacting = false;
      };
    controls.addEventListener('start', start);
    controls.addEventListener('end', end);
    const zoom = (factor: number) => {
      camera.position.multiplyScalar(factor);
      const d = camera.position.length();
      if (d < 9.0 || d > 29) camera.position.setLength(Math.max(9.0, Math.min(29, d)));
      controls.update();
    };
    const reset = () => {
      camera.position.set(0, 0, DEFAULT_CAMERA_DISTANCE);
      group.rotation.set(0, 0.62, 0);
      controls.target.set(0, 0, 0);
      controls.update();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home'].includes(
          event.key,
        )
      ) {
        event.preventDefault();
        if (event.key === 'Home') reset();
        if (event.key === 'ArrowLeft') group.rotation.y -= 0.1;
        if (event.key === 'ArrowRight') group.rotation.y += 0.1;
        if (event.key === 'ArrowUp') group.rotation.x -= 0.1;
        if (event.key === 'ArrowDown') group.rotation.x += 0.1;
        if (event.key === '+' || event.key === '=') zoom(0.9);
        if (event.key === '-') zoom(1.1);
      }
    };
    renderer.domElement.addEventListener('keydown', keyboard);
    const resize = () => {
      if (!el.clientWidth || !el.clientHeight) return;
      // Fit the molecule to an explicit on-screen height instead of the old
      // "keep the layout-cell scale" rule. It may cross the stage rows above and below,
      // but it must never reach the copy or the three labels beside its column.
      const layoutHeight = el.parentElement?.clientHeight || el.clientHeight;
      renderer.setSize(el.clientWidth, el.clientHeight);
      const factor = innerWidth >= 851 ? 1.2 : 1.0;
      const byWidth = (el.clientWidth - DNA_LABEL_RESERVE) / DNA_WORLD_ASPECT;
      const targetPx = Math.max(220, Math.min(layoutHeight * factor, byWidth));
      const fovRad =
        2 *
        Math.atan(
          (DNA_FIT_WORLD_HEIGHT * el.clientHeight) / (2 * DEFAULT_CAMERA_DISTANCE * targetPx),
        );
      camera.fov = Math.min(85, T.MathUtils.radToDeg(fovRad));
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    observer.observe(el.parentElement!);
    let frame = 0,
      last = 0;
    function tick(time: number) {
      frame = requestAnimationFrame(tick);
      if (document.hidden) {
        last = time;
        return;
      }
      if (time - last < 32) return;
      const elapsed = last ? Math.min((time - last) / 1000, 0.1) : 0;
      if (!interacting) group.rotation.y += AUTO_ROTATION_SPEED * elapsed;
      controls.update();
      renderer.render(scene, camera);
      last = time;
    }
    resize();
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('keydown', keyboard);
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points) {
          o.geometry.dispose();
          (o.material as T.Material).dispose();
          if (o instanceof T.InstancedMesh) o.dispose();
        }
      });
      texture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  return (
    <div className="dna">
      <div className="molecule-canvas" ref={host} />
      {fail && <p className="dna-fallback">WebGL 不可用，序列分析仍可使用。</p>}
    </div>
  );
}
