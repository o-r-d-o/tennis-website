/* =========================================================
   Ordo · 3D scenes: the player and the product
   Three.js loads from the CDN through the import map in index.html.
   Set ASSETS.productModel / ASSETS.athleteModel (main.js) to .glb files
   to replace the built-in models.
   ========================================================= */
(async () => {
  'use strict';

  const ASSETS = window.ASSETS || {};
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  let THREE, RoundedBoxGeometry, RoomEnvironment, GLTFLoader;
  try {
    const mods = await Promise.all([
      import('three'),
      import('three/addons/geometries/RoundedBoxGeometry.js'),
      import('three/addons/environments/RoomEnvironment.js'),
      import('three/addons/loaders/GLTFLoader.js'),
    ]);
    THREE = mods[0];
    RoundedBoxGeometry = mods[1].RoundedBoxGeometry;
    RoomEnvironment = mods[2].RoomEnvironment;
    GLTFLoader = mods[3].GLTFLoader;
  } catch (err) {
    console.warn('[Ordo] 3D libraries could not load:', err);
    document.documentElement.classList.add('no-3d');
    return;
  }

  /* ---------- helpers ---------- */
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const LERP_K = 5; // ≈ lerp 0.08 per frame at 60 fps
  const DEBUG = /[?&]debug\b/.test(location.search); // ?debug exposes the cameras for testing

  function makeRenderer(canvas, { shadows = false, exposure = 1 } = {}) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = exposure;
    r.setClearColor(0x000000, 0);
    if (shadows) {
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    return r;
  }

  function studioEnv(renderer) {
    const pm = new THREE.PMREMGenerator(renderer);
    const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    return tex;
  }

  function canvasTexture(size, draw, srgb = true) {
    const c = document.createElement('canvas');
    c.width = size[0];
    c.height = size[1];
    draw(c.getContext('2d'), c.width, c.height);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  }

  function radial(stops, srgb = true) {
    return canvasTexture([256, 256], (g, w, h) => {
      const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      stops.forEach(([o, c]) => grd.addColorStop(o, c));
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }, srgb);
  }

  // runs a render loop only while the section is near the viewport
  function runWhenVisible(el, renderer, frame) {
    let on = false;
    let last = 0;
    const loop = now => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      frame(dt, now / 1000);
    };
    new IntersectionObserver(([en]) => {
      if (en.isIntersecting && !on) { on = true; last = 0; renderer.setAnimationLoop(loop); }
      else if (!en.isIntersecting && on) { on = false; renderer.setAnimationLoop(null); }
    }, { rootMargin: '250px 0px' }).observe(el);
  }

  function fitToElement(renderer, camera, el, onSize) {
    const apply = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      if (onSize) onSize(w, h);
      camera.updateProjectionMatrix();
    };
    new ResizeObserver(apply).observe(el);
    apply();
  }

  function loadGLB(url) {
    return new GLTFLoader().loadAsync(url).then(g => g.scene);
  }

  // centre a loaded model and scale it so its largest side = size
  function normalise(obj, size, { feetOnGround = false } = {}) {
    const box = new THREE.Box3().setFromObject(obj);
    const dims = box.getSize(new THREE.Vector3());
    const s = size / Math.max(dims.x, dims.y, dims.z);
    obj.scale.multiplyScalar(s);
    box.setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    obj.position.sub(c);
    if (feetOnGround) obj.position.y += (box.max.y - box.min.y) / 2;
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return obj;
  }

  /* =========================================================
     The headset, modelled from the product renders.
     Units: 1 = distance from the centre of the head to the ear.
     +x = wearer's right, +y = up, +z = forward.
     ========================================================= */
  function buildHeadset() {
    const M = {
      shell: new THREE.MeshPhysicalMaterial({
        color: 0x17181b, roughness: 0.46, metalness: 0,
        clearcoat: 0.3, clearcoatRoughness: 0.5,
        sheen: 0.35, sheenRoughness: 0.7, sheenColor: new THREE.Color(0x3a3d44),
      }),
      pod: new THREE.MeshPhysicalMaterial({ color: 0x2b2d32, roughness: 0.34, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.28 }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0x020203, roughness: 0.04, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02 }),
      accent: new THREE.MeshBasicMaterial({ color: 0xff5a1f, toneMapped: false }),
    };
    const g = new THREE.Group();
    g.name = 'ordo-headset';
    const anchors = {};

    const add = m => { m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    const tube = (pts, r, mat) => {
      const curve = new THREE.CatmullRomCurve3(pts.map(p => V(p[0], p[1], p[2])), false, 'catmullrom', 0.5);
      add(new THREE.Mesh(new THREE.TubeGeometry(curve, 140, r, 24, false), mat));
      [0, 1].forEach(t => {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), mat);
        cap.position.copy(curve.getPoint(t));
        add(cap);
      });
    };
    const box = (w, h, d, r, mat, pos, quat) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 6, r), mat);
      m.position.copy(pos);
      if (quat) m.quaternion.copy(quat);
      return add(m);
    };
    const anchor = (name, pos) => {
      const o = new THREE.Object3D();
      o.position.copy(pos);
      g.add(o);
      anchors[name] = o;
    };

    // flexible band behind the neck
    tube([
      [0.95, -0.80, -0.83], [0.88, -1.0, -1.02], [0.62, -1.19, -1.19], [0, -1.28, -1.26],
      [-0.62, -1.19, -1.19], [-0.88, -1.0, -1.02], [-0.95, -0.80, -0.83],
    ], 0.055, M.shell);

    for (const s of [1, -1]) {
      // battery housing: the long piece that runs down behind the ear
      const top = V(1.05 * s, -0.08, -0.40);
      const bot = V(0.95 * s, -0.80, -0.83);
      const dir = top.clone().sub(bot);
      const len = dir.length();
      dir.normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir);
      const mid = top.clone().add(bot).multiplyScalar(0.5);
      box(0.2, len + 0.16, 0.28, 0.095, M.shell, mid, q);
      const out = V(s, 0, 0);
      // control strip and status light on the outer face
      box(0.03, 0.28, 0.1, 0.014, M.pod, top.clone().lerp(bot, 0.58).addScaledVector(out, 0.1), q);
      const ledPos = top.clone().lerp(bot, 0.2).addScaledVector(out, 0.101);
      const led = new THREE.Mesh(new THREE.CircleGeometry(0.026, 24), M.accent);
      led.position.copy(ledPos);
      led.lookAt(ledPos.clone().add(out));
      add(led);

      // hook over the ear
      tube([
        [1.05, -0.06, -0.40], [1.06, 0.2, -0.43], [1.06, 0.45, -0.26], [1.05, 0.53, 0.0],
        [1.05, 0.45, 0.22], [1.07, 0.26, 0.33], [1.09, 0.1, 0.36],
      ].map(p => [p[0] * s, p[1], p[2]]), 0.056, M.shell);

      // speaker pod in front of the ear
      const podPos = V(1.1 * s, -0.04, 0.36);
      box(0.32, 0.44, 0.46, 0.12, M.pod, podPos);
      box(0.03, 0.32, 0.34, 0.012, M.shell, podPos.clone().add(V(0.155 * s, 0, 0)));

      if (s === 1) {
        // camera module with the orange lens ring
        const camPos = V(1.12, -0.06, 0.70);
        box(0.34, 0.40, 0.34, 0.11, M.pod, camPos);
        const lensZ = camPos.z + 0.17;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.02, 24, 64), M.accent);
        ring.position.set(camPos.x, 0.0, lensZ + 0.004);
        add(ring);
        const disc = new THREE.Mesh(new THREE.CircleGeometry(0.075, 48), M.glass);
        disc.position.set(camPos.x, 0.0, lensZ + 0.002);
        add(disc);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.06, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
        dome.scale.set(1, 0.4, 1);
        dome.rotation.x = Math.PI / 2;
        dome.position.set(camPos.x, 0.0, lensZ + 0.003);
        add(dome);
        // depth sensor window
        box(0.15, 0.055, 0.02, 0.02, M.glass, V(camPos.x, -0.17, lensZ + 0.004));

        anchor('lens', V(camPos.x, 0, lensZ + 0.03));
        anchor('depth', V(camPos.x, -0.17, lensZ + 0.03));
        anchor('imu', top.clone().lerp(bot, 0.42).addScaledVector(out, 0.13));
        anchor('battery', top.clone().lerp(bot, 0.6).addScaledVector(out, 0.13));
        anchor('micR', V(1.12, -0.28, 0.42));
        anchor('micS', bot.clone().addScaledVector(out, 0.1).add(V(0, -0.02, 0)));
      } else {
        const led2 = new THREE.Mesh(new THREE.CircleGeometry(0.02, 24), M.accent);
        led2.position.set(-1.1, 0.1, 0.36 + 0.231);
        add(led2);
        anchor('micL', V(-1.12, -0.28, 0.42));
      }
    }
    return { group: g, anchors };
  }

  /* =========================================================
     The athlete: a sculpted mannequin in a ready stance
     (metres, feet on y = 0, facing +z)
     ========================================================= */
  function taperedCapsule(r1, r2, len, seg = 40) {
    const pts = [];
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + (i / n) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(a) * r1), Math.sin(a) * r1));
    }
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(a) * r2), len + Math.sin(a) * r2));
    }
    return new THREE.LatheGeometry(pts, seg);
  }

  function buildRacket() {
    const frameMat = new THREE.MeshPhysicalMaterial({ color: 0x0d0d0f, roughness: 0.22, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.12 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.85 });
    const g = new THREE.Group();
    const a = 0.122, b = 0.158, cy = 0.5;
    const pts = [];
    for (let i = 0; i < 128; i++) {
      const t = (i / 128) * Math.PI * 2;
      pts.push(V(Math.sin(t) * a, cy + Math.cos(t) * b, 0));
    }
    const ring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 220, 0.0095, 12, true), frameMat);
    ring.scale.z = 1.5;
    g.add(ring);
    const bar = (p, q, r) => {
      const dir = q.clone().sub(p);
      const m = new THREE.Mesh(taperedCapsule(r, r, dir.length(), 16), frameMat);
      m.position.copy(p);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
      g.add(m);
    };
    const yAt = x => cy - b * Math.sqrt(1 - (x / a) ** 2);
    bar(V(0, 0.2, 0), V(0.066, yAt(0.066), 0), 0.0085);
    bar(V(0, 0.2, 0), V(-0.066, yAt(-0.066), 0), 0.0085);
    bar(V(0, 0.18, 0), V(0, 0.215, 0), 0.012);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0158, 0.19, 8), gripMat);
    handle.position.y = 0.095;
    g.add(handle);
    const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.014, 8), frameMat);
    butt.position.y = 0.005;
    g.add(butt);
    const strings = canvasTexture([256, 332], (c, w, h) => {
      c.fillStyle = '#000';
      c.fillRect(0, 0, w, h);
      c.save();
      c.beginPath();
      c.ellipse(w / 2, h / 2, w / 2 - 3, h / 2 - 3, 0, 0, Math.PI * 2);
      c.clip();
      c.strokeStyle = '#fff';
      c.lineWidth = 2;
      for (let x = 10; x < w; x += 15) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      for (let y = 8; y < h; y += 15) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      c.restore();
    }, false);
    const stringMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(a * 2, b * 2),
      new THREE.MeshStandardMaterial({ color: 0xe2e2de, alphaMap: strings, transparent: true, side: THREE.DoubleSide, roughness: 0.6, depthWrite: false })
    );
    stringMesh.position.y = cy;
    g.add(stringMesh);
    g.traverse(o => { if (o.isMesh && o !== stringMesh) { o.castShadow = true; } });
    return g;
  }

  function buildAthlete() {
    const skin = new THREE.MeshPhysicalMaterial({ color: 0xeeece7, roughness: 0.32, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22 });
    const shirt = new THREE.MeshPhysicalMaterial({ color: 0xdad9d4, roughness: 0.9, sheen: 1, sheenRoughness: 0.75, sheenColor: new THREE.Color(0xffffff) });
    const shorts = new THREE.MeshPhysicalMaterial({ color: 0x131315, roughness: 0.82, sheen: 0.8, sheenRoughness: 0.6, sheenColor: new THREE.Color(0x55585f) });
    const shoeMat = new THREE.MeshPhysicalMaterial({ color: 0xf3f3f1, roughness: 0.5, clearcoat: 0.2 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0x0e0e0f, roughness: 0.7 });
    const sockMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ef, roughness: 0.95 });

    const g = new THREE.Group();
    g.name = 'athlete';
    const add = (m, parent = g) => { m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
    const ell = (rx, ry, rz, mat, pos, rot) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
      m.scale.set(rx, ry, rz);
      m.position.copy(pos);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      return add(m);
    };
    const limb = (a, b, r1, r2, mat) => {
      const dir = b.clone().sub(a);
      const m = new THREE.Mesh(taperedCapsule(r1, r2, dir.length()), mat);
      m.position.copy(a);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
      return add(m);
    };
    const mix = (a, b, t) => a.clone().lerp(b, t);

    // torso: shorts + shirt, lathed then flattened front-to-back
    const torso = new THREE.Group();
    torso.position.set(0, 0.86, 0);
    torso.rotation.x = 0.1;
    g.add(torso);
    const lathe = (profile, mat) => {
      const m = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 72), mat);
      m.scale.set(1.12, 1, 0.66);
      return add(m, torso);
    };
    lathe([[0.0001, 0], [0.08, 0.005], [0.13, 0.03], [0.155, 0.08], [0.163, 0.14], [0.16, 0.18], [0.0001, 0.185]], shorts);
    lathe([
      [0.0001, 0.12], [0.166, 0.125], [0.167, 0.15], [0.152, 0.22], [0.142, 0.28], [0.148, 0.34], [0.166, 0.41],
      [0.179, 0.47], [0.177, 0.51], [0.16, 0.545], [0.12, 0.57], [0.07, 0.585], [0.055, 0.59], [0.0001, 0.595],
    ], shirt);

    // neck, head (an egg that narrows into a jaw and chin), ears
    limb(V(0, 1.42, 0.055), V(0, 1.58, 0.07), 0.056, 0.046, skin);
    const headGeo = new THREE.SphereGeometry(1, 72, 56);
    const hp = headGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
      if (y < 0) {
        const k = Math.pow(-y, 1.6);
        x *= 1 - 0.3 * k;
        z = z * (1 - 0.14 * k) + 0.1 * k * Math.max(0, z + 0.2);
      }
      if (y > 0.2 && z < 0) z *= 1 + 0.06 * (y - 0.2); // fuller back of the skull
      hp.setXYZ(i, x, y, z);
    }
    headGeo.computeVertexNormals();
    const head = new THREE.Mesh(headGeo, skin);
    head.scale.set(0.08, 0.116, 0.098);
    head.position.set(0, 1.664, 0.08);
    head.rotation.x = 0.04;
    add(head);
    for (const s of [1, -1]) ell(0.011, 0.028, 0.019, skin, V(0.078 * s, 1.662, 0.072), [0, 0, -0.12 * s]);

    // arms (ready stance, racket held in front)
    const arm = (sh, el, wr) => {
      ell(0.062, 0.062, 0.062, shirt, sh);
      limb(sh, mix(sh, el, 0.5), 0.064, 0.058, shirt);
      limb(sh, el, 0.05, 0.04, skin);
      ell(0.041, 0.041, 0.041, skin, el);
      limb(el, wr, 0.04, 0.028, skin);
      const d = wr.clone().sub(el).normalize();
      limb(wr, wr.clone().addScaledVector(d, 0.085), 0.031, 0.025, skin);
    };
    const wristR = V(0.105, 0.99, 0.33);
    arm(V(0.19, 1.39, 0.05), V(0.245, 1.125, 0.13), wristR);
    arm(V(-0.19, 1.39, 0.05), V(-0.24, 1.13, 0.2), V(-0.03, 1.11, 0.44));

    // legs
    for (const s of [1, -1]) {
      const hip = V(0.095 * s, 0.9, 0.01), knee = V(0.165 * s, 0.5, 0.095), ankle = V(0.205 * s, 0.09, -0.01);
      limb(hip, knee, 0.078, 0.052, skin);
      limb(hip, mix(hip, knee, 0.52), 0.094, 0.085, shorts);
      ell(0.052, 0.052, 0.052, skin, knee);
      limb(knee, ankle, 0.05, 0.033, skin);
      limb(mix(knee, ankle, 0.12), mix(knee, ankle, 0.55), 0.054, 0.045, skin);
      limb(ankle, mix(ankle, knee, 0.2), 0.037, 0.04, sockMat);
      const shoe = new THREE.Group();
      shoe.position.set(ankle.x, 0, ankle.z + 0.05);
      shoe.rotation.y = 0.18 * s;
      g.add(shoe);
      const upper = add(new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.085, 0.27, 6, 0.04), shoeMat), shoe);
      upper.position.y = 0.055;
      const sole = add(new THREE.Mesh(new RoundedBoxGeometry(0.106, 0.026, 0.278, 4, 0.012), soleMat), shoe);
      sole.position.y = 0.014;
    }

    // racket: handle in the right hand, head up and forward
    const racket = buildRacket();
    const d = V(-0.25, 0.35, 0.55).normalize();
    const w = new THREE.Vector3().crossVectors(d, V(0, 0, 1)).normalize();
    const n = new THREE.Vector3().crossVectors(w, d).normalize();
    racket.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(w, d, n));
    racket.position.copy(wristR).addScaledVector(d, -0.03);
    g.add(racket);

    // the headset, scaled to the head (ear at x = ±0.08 m)
    const hs = buildHeadset();
    hs.group.scale.setScalar(0.08);
    hs.group.position.set(0, 1.662, 0.072);
    g.add(hs.group);

    return g;
  }

  /* =========================================================
     Scene 1: the player — turns with the cursor
     ========================================================= */
  function initPlayer() {
    const stage = document.getElementById('playerStage');
    const canvas = document.getElementById('playerCanvas');
    const hint = document.getElementById('playerHint');
    if (!stage || !canvas) return;

    const renderer = makeRenderer(canvas, { shadows: true, exposure: 1.0 });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); // full-screen canvas: keep it light
    const scene = new THREE.Scene();
    scene.environment = studioEnv(renderer);
    scene.environmentIntensity = 0.32;

    const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 60);
    // two framings: the whole player, and a close-up of the face and the headset
    const fullPos = V(0, 1.18, 6.3), fullLook = V(0, 0.98, 0);
    const facePos = V(0.16, 1.7, 1.25), faceLook = V(0, 1.648, 0.05);
    const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
    const look = camLook;

    // light: a spotlight makes the pool on the floor, two rims outline the body
    const spot = new THREE.SpotLight(0xffffff, 150, 16, 0.44, 0.8, 2);
    spot.position.set(1.3, 5.4, 3.0);
    spot.target.position.set(0, 0.6, 0);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0002;
    spot.shadow.normalBias = 0.02;
    spot.shadow.radius = 5;
    scene.add(spot, spot.target);
    const rimL = new THREE.DirectionalLight(0xffffff, 2.4);
    rimL.position.set(-3.5, 3, -4);
    const rimR = new THREE.DirectionalLight(0xffffff, 1.6);
    rimR.position.set(3.5, 2.4, -3.5);
    const front = new THREE.DirectionalLight(0xffffff, 0.35);
    front.position.set(0, 1.5, 5);
    scene.add(rimL, rimR, front);

    // floor: dark, fades to black at the edges, with a baseline and centre mark
    const floorMap = canvasTexture([1024, 1024], (c, w, h) => {
      c.fillStyle = '#1d1d1d';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(255,255,255,0.32)';
      c.lineWidth = 6;
      const y = h * 0.585;
      c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
      c.beginPath(); c.moveTo(w / 2, y); c.lineTo(w / 2, y - 26); c.stroke();
    });
    const floorAlpha = radial([[0, '#fff'], [0.5, '#fff'], [1, '#000']], false);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 96),
      new THREE.MeshStandardMaterial({ map: floorMap, alphaMap: floorAlpha, transparent: true, roughness: 0.92, metalness: 0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;

    const tilt = new THREE.Group();
    tilt.position.y = 0.95;
    scene.add(tilt);
    const world = new THREE.Group();
    world.position.y = -0.95;
    tilt.add(world);
    world.add(floor);
    const turn = new THREE.Group();
    world.add(turn);
    const athlete = buildAthlete();
    turn.add(athlete);

    if (ASSETS.athleteModel) {
      loadGLB(ASSETS.athleteModel).then(obj => {
        normalise(obj, 1.82, { feetOnGround: true });
        athlete.visible = false;
        turn.add(obj);
      }).catch(err => console.warn('[Ordo] athlete model failed to load, using the stand-in:', err));
    }

    // zoom: 0 = whole player, 1 = face close-up
    const zoom = { v: 0, e: 0, inView: false, since: 0, manual: null, want: false };
    const view = { w: 0, h: 0 };
    const applyCamera = () => {
      // the close-up sits a little closer to the middle of the screen
      if (view.w > 860) camera.setViewOffset(view.w, view.h, -view.w * (0.17 - 0.05 * zoom.e), 0, view.w, view.h);
      camPos.lerpVectors(fullPos, facePos, zoom.e);
      camLook.lerpVectors(fullLook, faceLook, zoom.e);
      camera.position.copy(camPos);
      camera.lookAt(camLook);
    };

    fitToElement(renderer, camera, stage, (w, h) => {
      const portrait = w / h < 0.75;
      fullPos.set(0, 1.18, portrait ? 7.4 : 6.3);
      facePos.set(portrait ? 0.1 : 0.16, 1.7, portrait ? 1.75 : 1.32);
      view.w = w; view.h = h;
      if (w <= 860) camera.setViewOffset(w, h, 0, -h * 0.15, w, h);
      applyCamera();
    });

    // zoom to the face after the section has been on screen for 1 second;
    // the button switches between the face and the whole player
    const zoomBtn = document.getElementById('playerZoom');
    const zoomLabel = document.getElementById('playerZoomLabel');
    new IntersectionObserver(([en]) => {
      const vis = en.intersectionRatio >= 0.6;
      if (vis && !zoom.inView) { zoom.inView = true; zoom.since = performance.now(); }
      else if (!vis && zoom.inView) zoom.inView = false;
      if (!en.isIntersecting) zoom.manual = null; // next visit starts fresh
    }, { threshold: [0, 0.6] }).observe(stage);
    if (zoomBtn) {
      zoomBtn.hidden = false;
      zoomBtn.addEventListener('click', () => { zoom.manual = !zoom.want; });
    }

    // interaction
    const st = { yaw: 0, yawV: 0, tYaw: 0, tilt: 0, tiltV: 0, tTilt: 0, inside: false, dragging: false, vel: 0, lastX: 0, touched: false };
    // critically damped spring: starts and stops softly, never overshoots
    const spring = (key, target, dt, k) => {
      const c = 2 * Math.sqrt(k);
      st[key + 'V'] += ((target - st[key]) * k - st[key + 'V'] * c) * dt;
      st[key] += st[key + 'V'] * dt;
    };
    if (DEBUG) window.__ordoPlayer = { camera, st, look, zoom };
    const hideHint = () => { if (!st.touched && hint) { st.touched = true; hint.classList.add('is-gone'); } };

    stage.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') {
        const r = stage.getBoundingClientRect();
        const nx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
        const ny = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
        const target = nx * (170 * Math.PI) / 180;
        if (!st.inside) { st.inside = true; st.yaw = target + wrap(st.yaw - target); }
        st.tYaw = target;
        st.tTilt = -ny * (8 * Math.PI) / 180;
        hideHint();
      } else if (st.dragging) {
        const dx = e.clientX - st.lastX;
        st.lastX = e.clientX;
        st.tYaw += dx * 0.012;
        st.vel = dx * 0.012;
      }
    });
    stage.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') st.inside = false; });
    stage.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;
      st.dragging = true;
      st.lastX = e.clientX;
      st.vel = 0;
      hideHint();
    });
    ['pointerup', 'pointercancel'].forEach(t => stage.addEventListener(t, e => { if (e.pointerType !== 'mouse') st.dragging = false; }));

    runWhenVisible(stage, renderer, (dt, t) => {
      const coasting = Math.abs(st.vel) > 0.0008;
      if (!st.dragging && coasting) {
        st.tYaw += st.vel;
        st.vel *= Math.pow(0.93, dt * 60);
      }
      if (!st.inside && !st.dragging && !coasting && !reduceMotion) st.tYaw += 0.28 * dt;
      if (!st.inside) st.tTilt = damp(st.tTilt, 0, 2, dt);
      spring('yaw', st.tYaw, dt, 30);
      spring('tilt', st.tTilt, dt, 30);

      // zoom in or out
      const want = zoom.manual !== null ? zoom.manual : (zoom.inView && performance.now() - zoom.since > 1000);
      if (want !== zoom.want) {
        zoom.want = want;
        if (zoomBtn) {
          zoomBtn.setAttribute('aria-pressed', String(want));
          zoomLabel.textContent = want ? 'Show full body' : 'Zoom to the face';
        }
      }
      zoom.v = reduceMotion ? (want ? 1 : 0) : damp(zoom.v, want ? 1 : 0, 2.6, dt);
      zoom.e = easeInOut(zoom.v);
      applyCamera();

      turn.rotation.y = st.yaw;
      tilt.rotation.x = st.tilt * (1 - 0.75 * zoom.e); // less lean in the close-up
      if (!reduceMotion) athlete.position.y = Math.sin(t * 1.6) * 0.004;
      renderer.render(scene, camera);
    });
  }

  /* =========================================================
     Scene 2: the product — follows the cursor, drag to spin
     ========================================================= */
  function initProduct() {
    const stage = document.getElementById('productStage');
    const canvas = document.getElementById('productCanvas');
    const hsWrap = document.getElementById('hotspots');
    if (!stage || !canvas) return;

    const renderer = makeRenderer(canvas, { exposure: 1.05 });
    const scene = new THREE.Scene();
    scene.environment = studioEnv(renderer);
    scene.environmentIntensity = 0.85;

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-3, 4, 5);
    const rim = new THREE.DirectionalLight(0xffffff, 1.5);
    rim.position.set(4, 2, -4);
    scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x9a9a96, 0.5));

    const pivot = new THREE.Group();
    scene.add(pivot);
    const bob = new THREE.Group();
    pivot.add(bob);
    const { group: headset, anchors } = buildHeadset();
    headset.position.set(0, 0.34, 0.2);
    bob.add(headset);

    // soft contact shadow under the floating headset
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 2.4),
      new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(0,0,0,0.5)'], [0.45, 'rgba(0,0,0,0.2)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false, toneMapped: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -1.42;
    scene.add(shadow);

    // 110° field-of-view cone out of the lens
    const coneLen = 1.5;
    const coneGeo = new THREE.ConeGeometry(Math.tan((55 * Math.PI) / 180) * coneLen, coneLen, 96, 1, true);
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, coneLen / 2);
    const coneMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Vector3(1.0, 0.353, 0.122) }, uOpacity: { value: 0 } },
      vertexShader: 'varying float vT; void main(){ vT = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; varying float vT; void main(){ gl_FragColor = vec4(uColor, pow(vT, 2.2) * uOpacity); }',
    });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.copy(anchors.lens.position);
    cone.renderOrder = 10;
    cone.visible = false;
    headset.add(cone);

    if (ASSETS.productModel) {
      loadGLB(ASSETS.productModel).then(obj => {
        normalise(obj, 2.5);
        headset.children.forEach(c => { if (c.isMesh && c !== cone) c.visible = false; });
        bob.add(obj);
      }).catch(err => console.warn('[Ordo] product model failed to load, using the stand-in:', err));
    }

    fitToElement(renderer, camera, stage, (w, h) => {
      const d = Math.max(5.0, 5.8 / (w / h));
      camera.position.set(0, 0.26 * (d / 5), d);
      camera.lookAt(0, -0.08, 0);
    });

    // hotspots (HTML dots projected from 3D anchor points)
    const HOTSPOTS = { battery: ['battery'], fov: ['lens'], shot: ['depth', 'imu'], mics: ['micL', 'micR', 'micS'] };
    const FOCUS = {
      battery: { yaw: -1.35, pitch: 0.1 },
      fov: { yaw: -1.0, pitch: 0.12 },
      shot: { yaw: -0.7, pitch: 0.14 },
      mics: { yaw: -0.45, pitch: -0.35 },
    };
    const hsEls = {};
    Object.keys(anchors).forEach(k => {
      const el = document.createElement('span');
      el.className = 'hotspot';
      el.innerHTML = '<i></i>';
      hsWrap.appendChild(el);
      hsEls[k] = el;
    });

    const st = {
      yaw: -0.2, pitch: Math.PI / 2, hx: 0, hy: 0,
      dragYaw: 0, dragPitch: 0, vel: 0, dragging: false, lastX: 0, lastY: 0,
      focus: null, cone: 0,
    };
    document.addEventListener('ordo:feature', e => { st.focus = e.detail || null; });
    if (DEBUG) window.__ordoProduct = { camera, st };

    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      const r = stage.getBoundingClientRect();
      st.hx = clamp((e.clientX - (r.left + r.width / 2)) / (innerWidth / 2), -1, 1);
      st.hy = clamp((e.clientY - (r.top + r.height / 2)) / (innerHeight / 2), -1, 1);
    }, { passive: true });

    canvas.addEventListener('pointerdown', e => {
      st.dragging = true;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.vel = 0;
      canvas.setPointerCapture(e.pointerId);
      stage.classList.add('is-dragging');
    });
    canvas.addEventListener('pointermove', e => {
      if (!st.dragging) return;
      const dx = e.clientX - st.lastX, dy = e.clientY - st.lastY;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.dragYaw += dx * 0.012;
      if (e.pointerType === 'mouse') st.dragPitch = clamp(st.dragPitch + dy * 0.006, -0.9, 0.9);
      st.vel = dx * 0.012;
    });
    const release = () => {
      if (!st.dragging) return;
      st.dragging = false;
      stage.classList.remove('is-dragging');
      // take the short way back to following the cursor
      const wrapped = wrap(st.dragYaw);
      st.yaw += wrapped - st.dragYaw;
      st.dragYaw = wrapped;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);

    const v = new THREE.Vector3();
    function updateHotspots() {
      const w = stage.clientWidth, h = stage.clientHeight;
      const active = st.focus ? HOTSPOTS[st.focus] : [];
      for (const k in hsEls) {
        const on = active.includes(k);
        hsEls[k].classList.toggle('is-on', on);
        if (!on) continue;
        anchors[k].getWorldPosition(v).project(camera);
        hsEls[k].style.transform = `translate3d(${((v.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * h).toFixed(1)}px, 0)`;
      }
    }

    runWhenVisible(stage, renderer, (dt, t) => {
      // scroll-in: top view -> front view
      const r = stage.getBoundingClientRect();
      const p = easeInOut(clamp((innerHeight - r.top) / (innerHeight * 0.9), 0, 1));
      const basePitch = (1 - p) * (Math.PI / 2) + 0.16;

      let tYaw, tPitch;
      if (st.focus) {
        tYaw = FOCUS[st.focus].yaw;
        tPitch = FOCUS[st.focus].pitch + (1 - p) * (Math.PI / 2);
      } else {
        const hx = finePointer ? st.hx : (reduceMotion ? 0 : Math.sin(t * 0.45) * 0.5);
        const hy = finePointer ? st.hy : 0;
        tYaw = -0.2 + hx * ((35 * Math.PI) / 180);
        tPitch = basePitch + hy * ((20 * Math.PI) / 180);
      }

      if (!st.dragging) {
        if (Math.abs(st.vel) > 0.0015) {
          st.dragYaw += st.vel;
          st.vel *= Math.pow(0.92, dt * 60);
        } else {
          st.vel = 0;
          st.dragYaw = damp(st.dragYaw, 0, 2.4, dt);
          st.dragPitch = damp(st.dragPitch, 0, 2.4, dt);
        }
      }

      st.yaw = damp(st.yaw, tYaw + st.dragYaw, LERP_K, dt);
      st.pitch = damp(st.pitch, tPitch + st.dragPitch, LERP_K, dt);
      pivot.rotation.set(st.pitch, st.yaw, 0, 'XYZ');

      const b = reduceMotion ? 0 : Math.sin(t * 1.3) * 0.05;
      bob.position.y = b;
      shadow.material.opacity = 0.9 - b * 2.5;
      shadow.scale.setScalar(1 - b * 0.6);

      st.cone = damp(st.cone, st.focus === 'fov' ? 1 : 0, 6, dt);
      cone.visible = st.cone > 0.01;
      cone.scale.setScalar(Math.max(0.001, st.cone));
      coneMat.uniforms.uOpacity.value = 0.32 * st.cone;

      renderer.render(scene, camera);
      updateHotspots();
    });
  }

  try {
    initPlayer();
    initProduct();
  } catch (err) {
    console.warn('[Ordo] 3D scenes could not start (WebGL unavailable?):', err);
    document.documentElement.classList.add('no-3d');
  }
})();
