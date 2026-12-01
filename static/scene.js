// PayScope 3D background: San Francisco at night - a city grid of lit towers, the bay with a
// red suspension bridge, gold coins drifting up, and one glowing "salary tower" that rises to
// match each estimate. Pure three.js, no external assets.
import * as THREE from "./vendor/three.module.min.js";

export function createCity(canvas) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060414);
  scene.fog = new THREE.FogExp2(0x0a0620, 0.0075);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 800);

  scene.add(new THREE.HemisphereLight(0x8b5cf6, 0x0b1020, 0.6));
  const moon = new THREE.DirectionalLight(0xc7d2fe, 0.9);
  moon.position.set(60, 120, -40);
  scene.add(moon);

  // ---------- sky gradient dome ----------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x05030f) }, bottom: { value: new THREE.Color(0x3b1d5e) } },
      vertexShader: "varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }",
      fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y*2.2+0.15,0.,1.); gl_FragColor = vec4(mix(bottom, top, h),1.); }",
    })
  );
  scene.add(sky);

  // stars
  const starGeo = new THREE.BufferGeometry();
  const sp = new Float32Array(1500 * 3);
  for (let i = 0; i < 1500; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.45;
    sp[i * 3] = 350 * Math.sin(ph) * Math.cos(th);
    sp[i * 3 + 1] = 350 * Math.cos(ph);
    sp[i * 3 + 2] = 350 * Math.sin(ph) * Math.sin(th);
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.1, fog: false, transparent: true, opacity: 0.8 })));

  // ---------- ground + water ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), new THREE.MeshStandardMaterial({ color: 0x0b0a1a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -20;
  scene.add(ground);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(900, 400),
    new THREE.MeshStandardMaterial({ color: 0x140a35, roughness: 0.25, metalness: 0.7 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.3, 260);
  scene.add(water);

  // ---------- windows texture ----------
  function windowsTexture() {
    const cv = document.createElement("canvas");
    cv.width = 64; cv.height = 128;
    const g = cv.getContext("2d");
    g.fillStyle = "#0b0b1a"; g.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 128; y += 8) {
      for (let x = 4; x < 64; x += 8) {
        const r = Math.random();
        g.fillStyle = r > 0.55 ? (r > 0.9 ? "#fde68a" : r > 0.75 ? "#fcd34d" : "#a5b4fc") : "#151530";
        g.fillRect(x, y, 4, 5);
      }
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.NearestFilter;
    return t;
  }
  const winTex = windowsTexture();
  const buildingMat = new THREE.MeshStandardMaterial({
    color: 0x1e1b4b, map: winTex, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.9, roughness: 0.6, metalness: 0.3,
  });

  // ---------- city grid (instanced) ----------
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const lots = [];
  for (let x = -110; x <= 110; x += 7) {
    for (let z = -100; z <= 60; z += 7) {
      if (Math.abs(x) < 9 && Math.abs(z) < 9) continue; // plaza for the salary tower
      if (Math.random() < 0.18) continue;
      const d = Math.hypot(x, z * 1.3);
      const h = Math.max(3, (Math.random() ** 2) * 55 * Math.exp(-d / 70) + Math.random() * 6);
      lots.push({ x: x + (Math.random() - 0.5) * 2, z: z + (Math.random() - 0.5) * 2, w: 3 + Math.random() * 2.5, d: 3 + Math.random() * 2.5, h });
    }
  }
  const city = new THREE.InstancedMesh(box, buildingMat, lots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const col = new THREE.Color();
  lots.forEach((l, i) => {
    m4.compose(pos.set(l.x, 0, l.z), q, scl.set(l.w, l.h, l.d));
    city.setMatrixAt(i, m4);
    city.setColorAt(i, col.setHSL(0.68 + Math.random() * 0.12, 0.45, 0.35 + Math.random() * 0.25));
  });
  scene.add(city);

  // Transamerica-style pyramid as a landmark
  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(4.2, 62, 4), new THREE.MeshStandardMaterial({
    color: 0xe2e8f0, emissive: 0x94a3b8, emissiveIntensity: 0.25, roughness: 0.4, metalness: 0.5 }));
  pyramid.position.set(-26, 31, -18);
  pyramid.rotation.y = Math.PI / 4;
  scene.add(pyramid);
  const beacon = new THREE.PointLight(0xff3355, 40, 40);
  beacon.position.set(-26, 63, -18);
  scene.add(beacon);

  // ---------- suspension bridge over the bay ----------
  const red = new THREE.MeshStandardMaterial({ color: 0xc2410c, emissive: 0x7c2d12, emissiveIntensity: 0.6, roughness: 0.5 });
  const bridge = new THREE.Group();
  const span = 260, towerH = 58;
  [-span / 4, span / 4].forEach((x) => {
    [-3, 3].forEach((z) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2.2, towerH, 2.2), red);
      leg.position.set(x, towerH / 2, z); bridge.add(leg);
    });
    [0.55, 0.8, 0.98].forEach((k) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2, 1.6, 8), red);
      beam.position.set(x, towerH * k, 0); bridge.add(beam);
    });
  });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(span * 1.1, 1.4, 9), red);
  deck.position.y = 14; bridge.add(deck);
  const cableMat = new THREE.LineBasicMaterial({ color: 0xfb923c });
  [-3.5, 3.5].forEach((z) => {
    const pts = [];
    for (let i = 0; i <= 80; i++) {
      const x = -span * 0.55 + (i / 80) * span * 1.1;
      const ax = Math.abs(x);
      let y;
      if (ax <= span / 4) y = 15 + (towerH - 15) * (x / (span / 4)) ** 2;
      else y = towerH - (towerH - 15) * ((ax - span / 4) / (span * 0.3));
      pts.push(new THREE.Vector3(x, Math.max(15, y), z));
    }
    bridge.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
  });
  // deck lights
  const lightPts = [];
  for (let i = 0; i < 90; i++) lightPts.push(new THREE.Vector3(-span * 0.55 + (i / 90) * span * 1.1, 15.2, (i % 2 ? 4.6 : -4.6)));
  bridge.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(lightPts),
    new THREE.PointsMaterial({ color: 0xfde68a, size: 1.2 })));
  bridge.position.set(10, 0, 150);
  bridge.rotation.y = -0.18;
  scene.add(bridge);

  // ---------- the salary tower ----------
  const towerMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.4, transparent: true, opacity: 0.88, roughness: 0.2, metalness: 0.4 });
  const tower = new THREE.Mesh(box, towerMat);
  tower.scale.set(6, 1, 6);
  scene.add(tower);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(5.5, 6.2, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);
  const towerLight = new THREE.PointLight(0x22d3ee, 120, 80);
  scene.add(towerLight);
  let towerTarget = 20, towerH2 = 1;

  // ---------- gold coins ----------
  const coinGeo = new THREE.CylinderGeometry(0.9, 0.9, 0.18, 24);
  coinGeo.rotateX(Math.PI / 2);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xb45309, emissiveIntensity: 0.6, metalness: 0.9, roughness: 0.25 });
  const N = 140;
  const coins = new THREE.InstancedMesh(coinGeo, coinMat, N);
  const coinState = Array.from({ length: N }, () => ({
    x: (Math.random() - 0.5) * 160, y: Math.random() * 90, z: (Math.random() - 0.5) * 140,
    s: 0.4 + Math.random() * 0.8, r: Math.random() * Math.PI * 2, v: 0.03 + Math.random() * 0.06,
  }));
  scene.add(coins);
  const e = new THREE.Euler();
  let burst = 0;

  // ---------- interaction / loop ----------
  const mouse = { x: 0, y: 0 };
  window.addEventListener("pointermove", (ev) => {
    mouse.x = (ev.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (ev.clientY / window.innerHeight) * 2 - 1;
  });
  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  const clock = new THREE.Clock();
  function frame() {
    const t = clock.getElapsedTime();
    const sp = reduceMotion ? 0.15 : 1;
    const ang = -Math.PI / 2 + Math.sin(t * 0.05 * sp) * 0.9 + mouse.x * 0.2;
    camera.position.set(Math.cos(ang) * 120, 42 - mouse.y * 8, Math.sin(ang) * -120 + 40);
    camera.lookAt(0, 16, 0);

    towerH2 += (towerTarget - towerH2) * 0.05;
    tower.scale.y = towerH2;
    towerLight.position.set(0, towerH2 + 4, 0);
    ring.position.y = ((t * 12) % Math.max(4, towerH2)) + 0.1;
    ringMat.opacity = 0.85 * (1 - ring.position.y / Math.max(4, towerH2));
    beacon.intensity = 20 + Math.sin(t * 3) * 20;

    burst *= 0.97;
    coinState.forEach((c, i) => {
      c.y += (c.v + burst * 0.6) * sp;
      c.r += 0.03 * sp;
      if (c.y > 95) { c.y = -2; c.x = (Math.random() - 0.5) * 160; c.z = (Math.random() - 0.5) * 140; }
      e.set(0, c.r, 0);
      m4.compose(pos.set(c.x, c.y, c.z), q.setFromEuler(e), scl.setScalar(c.s));
      coins.setMatrixAt(i, m4);
    });
    coins.instanceMatrix.needsUpdate = true;

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame();

  return {
    /** ratio = predicted pay / city median; the tower grows with it */
    setSalary(ratio) {
      towerTarget = THREE.MathUtils.clamp(8 + ratio * 26, 6, 95);
      const hue = THREE.MathUtils.clamp(0.52 - (ratio - 1) * 0.18, 0.08, 0.6);
      towerMat.color.setHSL(hue, 0.85, 0.55);
      towerMat.emissive.setHSL(hue, 0.9, 0.35);
      towerLight.color.setHSL(hue, 0.9, 0.6);
      ringMat.color.setHSL(hue, 0.9, 0.7);
      burst = 1;
    },
  };
}
