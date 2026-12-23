/**
 * 3D Demon Slayer (Kimetsu no Yaiba) Octocat character rig,
 * Flame Breathing flight aura, Hinokami Flame Wheel portals,
 * and contact shadow.
 *
 * Zero-build ES module; dynamically imports Three.js so offline/CDN failures reject cleanly.
 *
 * Coordinate convention:
 *   1 world unit === 1 CSS pixel at z = 0.
 *   CSS (x, y) maps to Three.js (x, -y, z).
 *   Octocat's seated bottom is aligned to (0, 0, 0) of octocatRoot.
 */

export async function createOctocatScene(canvas) {
  const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');

  const geometries = [];
  const materials = [];
  const textures = [];

  const trackGeo = (g) => (geometries.push(g), g);
  const trackMat = (m) => (materials.push(m), m);
  const trackTex = (t) => (textures.push(t), t);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // NoToneMapping keeps cel-shaded anime colors crisp and faithful to --accent (#e05a33)
  renderer.toneMapping = THREE.NoToneMapping;

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 1);
  const scene = new THREE.Scene();

  const initW = Math.max(1, canvas.clientWidth || window.innerWidth || 1);
  const initH = Math.max(1, canvas.clientHeight || window.innerHeight || 1);
  const camera = new THREE.PerspectiveCamera(38, initW / initH, 10, 4000);

  function applyViewport(width, height, dpr) {
    const w = Math.max(1, width || 1);
    const h = Math.max(1, height || 1);
    const safeDpr = Math.min(dpr || window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(safeDpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const camZ = (h / 2) / Math.tan(THREE.MathUtils.degToRad(19));
    camera.position.set(w / 2, -h / 2, camZ);
    camera.lookAt(w / 2, -h / 2, 0);
    camera.updateProjectionMatrix();
  }
  applyViewport(initW, initH, window.devicePixelRatio || 1);

  // ---------- Cel-Shading Gradient & Smooth-Normal Outline Helpers ----------

  function createToonGradientMap() {
    // 4-band crisp anime cel ramp: deep shadow, mid shadow, lit, highlight
    const data = new Uint8Array([
      78, 78, 78, 255,
      146, 146, 146, 255,
      214, 214, 214, 255,
      255, 255, 255, 255,
    ]);
    const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return trackTex(tex);
  }

  const toonGradient = createToonGradientMap();

  const outlineMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0x11131b,
    side: THREE.BackSide,
  }));

  function createOutlineGeometry(srcGeo, thickness = 0.82) {
    const geo = srcGeo.clone();
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;

    // Average normals across coincident vertices so sharp edges/UV seams don't split
    const accum = new Map();
    for (let i = 0; i < pos.count; i++) {
      const key = `${Math.round(pos.getX(i) * 500)}_${Math.round(pos.getY(i) * 500)}_${Math.round(pos.getZ(i) * 500)}`;
      let entry = accum.get(key);
      if (!entry) {
        entry = [0, 0, 0];
        accum.set(key, entry);
      }
      entry[0] += norm.getX(i);
      entry[1] += norm.getY(i);
      entry[2] += norm.getZ(i);
    }

    for (let i = 0; i < pos.count; i++) {
      const key = `${Math.round(pos.getX(i) * 500)}_${Math.round(pos.getY(i) * 500)}_${Math.round(pos.getZ(i) * 500)}`;
      const entry = accum.get(key);
      const len = Math.hypot(entry[0], entry[1], entry[2]) || 1;
      const nx = entry[0] / len;
      const ny = entry[1] / len;
      const nz = entry[2] / len;
      pos.setXYZ(
        i,
        pos.getX(i) + nx * thickness,
        pos.getY(i) + ny * thickness,
        pos.getZ(i) + nz * thickness
      );
    }
    pos.needsUpdate = true;
    return trackGeo(geo);
  }

  function makeOutlinedMesh(geom, mat, outlineThickness = 0.82) {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(geom, mat);
    const outline = new THREE.Mesh(createOutlineGeometry(geom, outlineThickness), outlineMat);
    group.add(mesh, outline);
    group.userData.mesh = mesh;
    group.userData.outline = outline;
    return group;
  }

  // ---------- Procedural Anime Textures ----------

  function createShadowTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.translate(64, 32);
    ctx.scale(1, 0.5);
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 60);
    grad.addColorStop(0, 'rgba(18, 16, 22, 0.92)');
    grad.addColorStop(0.42, 'rgba(18, 16, 22, 0.45)');
    grad.addColorStop(0.75, 'rgba(18, 16, 22, 0.10)');
    grad.addColorStop(1, 'rgba(18, 16, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  }

  function createHaoriTexture() {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');

    const cells = 4;
    const cellSize = size / cells;

    for (let r = 0; r < cells; r++) {
      for (let col = 0; col < cells; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#e05a33' : '#191e2c';
        ctx.fillRect(col * cellSize, r * cellSize, cellSize, cellSize);
      }
    }

    // Subtle dark-ink weave / seam lines for crisp anime hand-inked look
    ctx.strokeStyle = 'rgba(10, 12, 18, 0.45)';
    ctx.lineWidth = 3;
    for (let i = 1; i < cells; i++) {
      const p = i * cellSize;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Warm cream + gold bottom hem trim (v = 0 in Three.js is bottom of canvas)
    ctx.fillStyle = '#11131b';
    ctx.fillRect(0, size - 36, size, 36);
    ctx.fillStyle = '#ffbe55';
    ctx.fillRect(0, size - 30, size, 10);
    ctx.fillStyle = '#f5eadb';
    ctx.fillRect(0, size - 16, size, 12);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return trackTex(tex);
  }

  function createSlayerMarkTexture() {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    // Bold vermilion flame-crest Demon Slayer forehead mark with dark ink edge
    const drawFlame = () => {
      ctx.beginPath();
      ctx.moveTo(40, 108);
      ctx.bezierCurveTo(18, 92, 18, 56, 38, 34);
      ctx.quadraticCurveTo(32, 54, 48, 56);
      ctx.bezierCurveTo(46, 28, 66, 12, 86, 8);
      ctx.quadraticCurveTo(72, 32, 82, 48);
      ctx.bezierCurveTo(96, 34, 108, 36, 112, 56);
      ctx.bezierCurveTo(116, 84, 92, 106, 68, 112);
      ctx.quadraticCurveTo(52, 116, 40, 108);
      ctx.closePath();
    };

    drawFlame();
    ctx.fillStyle = '#e05a33';
    ctx.fill();
    ctx.strokeStyle = '#191318';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Inner bright flame highlight
    ctx.beginPath();
    ctx.moveTo(52, 94);
    ctx.quadraticCurveTo(46, 70, 68, 52);
    ctx.quadraticCurveTo(74, 72, 86, 78);
    ctx.quadraticCurveTo(74, 98, 52, 94);
    ctx.closePath();
    ctx.fillStyle = '#ffbe55';
    ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return trackTex(tex);
  }

  function createHanafudaTexture() {
    const w = 64;
    const h = 128;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // Crisp cream-white card base
    ctx.fillStyle = '#f8f2e8';
    ctx.fillRect(0, 0, w, h);

    // Subtle golden sun rays radiating from upper disc
    ctx.save();
    ctx.translate(w / 2, 44);
    ctx.fillStyle = '#ffbe55';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - 0.14) * 32, Math.sin(a - 0.14) * 32);
      ctx.lineTo(Math.cos(a + 0.14) * 32, Math.sin(a + 0.14) * 32);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Rising vermilion sun disc
    ctx.beginPath();
    ctx.arc(w / 2, 44, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#e05a33';
    ctx.fill();

    // Dark stylized mountain / cloud silhouette at bottom
    ctx.fillStyle = '#191e2c';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, 92);
    ctx.quadraticCurveTo(18, 72, 34, 88);
    ctx.quadraticCurveTo(48, 78, w, 96);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Tiny vermilion stripe accent near base
    ctx.fillStyle = '#e05a33';
    ctx.fillRect(6, 108, w - 12, 5);

    // Bold dark ink frame border
    ctx.strokeStyle = '#14131a';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return trackTex(tex);
  }

  function createAnimeHairTexture() {
    const w = 128;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // Vertical root (y=0, UV v=1) -> tip (y=256, UV v=0) Demon Slayer gradient
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#1e2436');
    grad.addColorStop(0.56, '#1e2436');
    grad.addColorStop(0.74, '#4e1d22');
    grad.addColorStop(0.9, '#8f2c26');
    grad.addColorStop(1.0, '#a3352b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle anime hair-sheen highlight band near upper-mid strand
    const sheen = ctx.createLinearGradient(0, 52, 0, 86);
    sheen.addColorStop(0.0, 'rgba(255, 224, 206, 0)');
    sheen.addColorStop(0.5, 'rgba(255, 224, 206, 0.14)');
    sheen.addColorStop(1.0, 'rgba(255, 224, 206, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 52, w, 34);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return trackTex(tex);
  }

  function createAnimeEyeBaseTexture(side) {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    // Mirror horizontally for the right eye so the winged upper lash sweeps outward
    if (side > 0) {
      ctx.translate(size, 0);
      ctx.scale(-1, 1);
    }

    // Almond sclera fill
    ctx.beginPath();
    ctx.moveTo(28, 126);
    ctx.bezierCurveTo(60, 44, 178, 38, 224, 118);
    ctx.bezierCurveTo(214, 198, 152, 226, 78, 214);
    ctx.bezierCurveTo(44, 204, 24, 168, 28, 126);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Subtle cool upper-lid ambient shadow across top of sclera
    ctx.save();
    ctx.clip();
    const sclGrad = ctx.createLinearGradient(0, 42, 0, 112);
    sclGrad.addColorStop(0, 'rgba(62, 50, 74, 0.28)');
    sclGrad.addColorStop(1, 'rgba(62, 50, 74, 0)');
    ctx.fillStyle = sclGrad;
    ctx.fillRect(0, 30, size, 90);
    ctx.restore();

    // Lower lash crisp ink line
    ctx.beginPath();
    ctx.moveTo(52, 204);
    ctx.quadraticCurveTo(136, 228, 208, 182);
    ctx.strokeStyle = '#14131c';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Inner corner subtle edge
    ctx.beginPath();
    ctx.moveTo(222, 116);
    ctx.quadraticCurveTo(228, 148, 210, 182);
    ctx.strokeStyle = '#14131c';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Bold upper anime lash with winged outer flick
    ctx.beginPath();
    ctx.moveTo(8, 92);
    ctx.bezierCurveTo(38, 34, 178, 22, 232, 108);
    ctx.lineTo(220, 124);
    ctx.bezierCurveTo(170, 56, 62, 62, 34, 134);
    ctx.quadraticCurveTo(14, 118, 8, 92);
    ctx.closePath();
    ctx.fillStyle = '#12121a';
    ctx.fill();

    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return trackTex(tex);
  }

  function createAnimeIrisTexture() {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    ctx.clearRect(0, 0, size, size);

    // Outer dark ink rim
    ctx.beginPath();
    ctx.ellipse(cx, cy, 48, 56, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1c0c10';
    ctx.fill();

    // Multi-band amber-vermilion Demon Slayer iris
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 42, 50, 0, 0, Math.PI * 2);
    ctx.clip();

    const irisGrad = ctx.createLinearGradient(0, cy - 50, 0, cy + 50);
    irisGrad.addColorStop(0, '#3d1216');
    irisGrad.addColorStop(0.32, '#7d201c');
    irisGrad.addColorStop(0.62, '#e05a33');
    irisGrad.addColorStop(0.88, '#ffbe55');
    irisGrad.addColorStop(1, '#fff0b3');
    ctx.fillStyle = irisGrad;
    ctx.fillRect(0, 0, size, size);

    // Crisp luminous lower crescent glow
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, 30, 18, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd573';
    ctx.fill();

    // Vertical-oval dark anime pupil
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 16, 26, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#140b0e';
    ctx.fill();

    // Subtle iris inner rim accent
    ctx.strokeStyle = 'rgba(255, 190, 85, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 38, 46, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();

    // Large upper-right specular catchlight
    ctx.beginPath();
    ctx.ellipse(cx + 22, cy - 22, 15, 13, -0.35, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Secondary crisp lower-left catchlight
    ctx.beginPath();
    ctx.arc(cx - 20, cy + 22, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fff9eb';
    ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return trackTex(tex);
  }

  function createFlameWheelTexture() {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    // Radiant Hinokami sun-ember glow core
    const core = ctx.createRadialGradient(cx, cy, 8, cx, cy, size * 0.48);
    core.addColorStop(0, 'rgba(255, 232, 168, 0.94)');
    core.addColorStop(0.28, 'rgba(255, 174, 72, 0.72)');
    core.addColorStop(0.62, 'rgba(224, 90, 51, 0.36)');
    core.addColorStop(1, 'rgba(224, 90, 51, 0)');
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(cx, cy);

    // Ukiyo-e / Demon Slayer swirling fire-wave arcs
    const arms = 6;
    for (let i = 0; i < arms; i++) {
      ctx.save();
      ctx.rotate((i / arms) * Math.PI * 2);

      // Dark ink flame silhouette edge
      ctx.beginPath();
      ctx.moveTo(42, 0);
      ctx.bezierCurveTo(64, -46, 108, -38, 114, 14);
      ctx.bezierCurveTo(96, -12, 68, -10, 58, 16);
      ctx.closePath();
      ctx.fillStyle = '#1b1318';
      ctx.fill();

      // Vermilion outer flame wave
      ctx.beginPath();
      ctx.moveTo(44, 0);
      ctx.bezierCurveTo(64, -40, 102, -32, 108, 10);
      ctx.bezierCurveTo(92, -10, 68, -8, 58, 12);
      ctx.closePath();
      ctx.fillStyle = '#e05a33';
      ctx.fill();

      // Golden inner flame tongue
      ctx.beginPath();
      ctx.moveTo(52, 0);
      ctx.bezierCurveTo(68, -22, 92, -18, 96, 2);
      ctx.bezierCurveTo(84, -8, 68, -6, 62, 6);
      ctx.closePath();
      ctx.fillStyle = '#ffbe55';
      ctx.fill();

      ctx.restore();
    }

    // Double crisp sun-ring center
    ctx.strokeStyle = '#ffbe55';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#fff0b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return trackTex(tex);
  }

  // ---------- Procedural Geometry Builders ----------

  function createTaperedTentacleGeometry(curve, tubularSegments, rStart, rEnd, radialSegments) {
    const frames = curve.computeFrenetFrames(tubularSegments, false);
    const positions = [];
    const indices = [];
    const vertex = new THREE.Vector3();

    for (let i = 0; i <= tubularSegments; i++) {
      const t = i / tubularSegments;
      const P = curve.getPointAt(t);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      let radius = rStart + (rEnd - rStart) * Math.pow(t, 0.85);
      // Taper cleanly to a blunt rounded tip so BackSide outline stays closed
      if (t > 0.92) {
        const capT = (t - 0.92) / 0.08;
        radius *= Math.max(0.08, Math.cos(capT * Math.PI * 0.46));
      }
      radius = Math.max(radius, 0.08);

      for (let j = 0; j <= radialSegments; j++) {
        const v = (j / radialSegments) * Math.PI * 2;
        const sin = Math.sin(v);
        const cos = -Math.cos(v);
        vertex.x = P.x + radius * (cos * N.x + sin * B.x);
        vertex.y = P.y + radius * (cos * N.y + sin * B.y);
        vertex.z = P.z + radius * (cos * N.z + sin * B.z);
        positions.push(vertex.x, vertex.y, vertex.z);
      }
    }

    const stride = radialSegments + 1;
    for (let i = 1; i <= tubularSegments; i++) {
      for (let j = 1; j <= radialSegments; j++) {
        const a = (i - 1) * stride + (j - 1);
        const b = i * stride + (j - 1);
        const c = i * stride + j;
        const d = (i - 1) * stride + j;
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return trackGeo(geom);
  }

  function createAnimeHeadGeometry() {
    const geom = new THREE.SphereGeometry(14.8, 32, 24);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Taper chin slightly for crisp chibi-anime silhouette
      if (y < -2.5) {
        const t = Math.min(1, (-2.5 - y) / 12.3);
        const pinch = 1 - t * 0.24;
        x *= pinch;
        z *= 1 - t * 0.14;
      }
      // Subtle cheek fullness near lower-mid face
      if (y > -6.5 && y < 2.0 && z > -2) {
        const cheek = Math.cos(((y + 2.25) / 4.25) * (Math.PI * 0.5));
        x *= 1 + Math.max(0, cheek) * 0.08;
      }
      // Gently flatten front face plane so anime eyes/brows sit flush without bulging
      if (z > 6.5) {
        z = 6.5 + (z - 6.5) * 0.72;
      }
      pos.setXYZ(i, x, y, z);
    }
    geom.computeVertexNormals();
    return trackGeo(geom);
  }

  function createAnimeEarGeometry(width, height, depth, bevelSize) {
    const hw = width / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-hw * 0.92, 0);
    shape.quadraticCurveTo(-hw * 0.48, height * 0.58, -hw * 0.06, height * 1.0);
    shape.lineTo(0, height * 1.08);
    shape.lineTo(hw * 0.07, height * 0.99);
    shape.quadraticCurveTo(hw * 0.52, height * 0.54, hw * 0.92, 0);
    shape.quadraticCurveTo(0, -height * 0.12, -hw * 0.92, 0);

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevelSize,
      bevelSize: bevelSize * 0.75,
      bevelSegments: 2,
      curveSegments: 8,
    });
    geom.translate(0, 0, -depth / 2);
    geom.computeVertexNormals();
    return trackGeo(geom);
  }

  function createHairCapGeometry() {
    const segW = 32;
    const segH = 18;
    const baseR = 15.25;
    const sphere = new THREE.SphereGeometry(baseR, segW, segH, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const srcPos = sphere.attributes.position;
    const srcIdx = sphere.index;

    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i < srcPos.count; i++) {
      let x = srcPos.getX(i);
      let y = srcPos.getY(i);
      let z = srcPos.getZ(i);
      const r = Math.hypot(x, y, z) || 1;
      const frontFrac = Math.max(0, z / r);
      const backFrac = Math.max(0, -z / r);

      // Keep front hairline cleanly lifted above brows & upper-left Demon Slayer Mark;
      // sweep temples and back hair lower to hug skull seamlessly.
      const leftLift = (x < -1.0 && z > 3.0) ? Math.min(1, (-x - 1.0) / 5.0) * frontFrac * 1.9 : 0;
      const targetRimY = -1.2 - backFrac * 1.8 + Math.pow(frontFrac, 1.15) * 10.6 + leftLift;
      if (y < targetRimY) {
        const horizR = Math.sqrt(Math.max(0.01, baseR * baseR - targetRimY * targetRimY));
        const curHoriz = Math.hypot(x, z) || 1;
        x = (x / curHoriz) * horizR;
        z = (z / curHoriz) * horizR;
        y = targetRimY;
      }

      // Match sculpted head front flattening
      if (z > 6.5) {
        z = 6.5 + (z - 6.5) * 0.72;
      }

      positions.push(x, y, z);
      // Map crown to v=0.92 (dark root) and lower rim to v=0.45 (dark root edge)
      const hNorm = THREE.MathUtils.clamp((y + 3.0) / (baseR + 3.0), 0, 1);
      uvs.push(0.5, 0.45 + hNorm * 0.47);
    }

    for (let i = 0; i < srcIdx.count; i++) {
      indices.push(srcIdx.getX(i));
    }

    // Close bottom rim so BackSide outline is completely solid
    const centerIdx = positions.length / 3;
    positions.push(0, 4.0, 0);
    uvs.push(0.5, 0.92);
    const rimStart = segH * (segW + 1);
    for (let ix = 0; ix < segW; ix++) {
      indices.push(rimStart + ix + 1, rimStart + ix, centerIdx);
    }

    sphere.dispose();

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return trackGeo(geom);
  }

  function createHairStrandGeometry(points, rBase, rMid, rTip, flattenZ = 0.62, tubularSegments = 10, radialSegments = 8) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const frames = curve.computeFrenetFrames(tubularSegments, false);
    const positions = [];
    const uvs = [];
    const indices = [];
    const vertex = new THREE.Vector3();

    for (let i = 0; i <= tubularSegments; i++) {
      const t = i / tubularSegments;
      const P = curve.getPointAt(t);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      const radius = t < 0.25
        ? THREE.MathUtils.lerp(rBase, rMid, t / 0.25)
        : THREE.MathUtils.lerp(rMid, rTip, Math.pow((t - 0.25) / 0.75, 0.82));
      const rSafe = Math.max(0.08, radius);

      for (let j = 0; j <= radialSegments; j++) {
        const u = j / radialSegments;
        const vAngle = u * Math.PI * 2;
        const sin = Math.sin(vAngle);
        const cos = -Math.cos(vAngle);
        const rN = rSafe * flattenZ;
        const rB = rSafe;
        vertex.x = P.x + cos * rN * N.x + sin * rB * B.x;
        vertex.y = P.y + cos * rN * N.y + sin * rB * B.y;
        vertex.z = P.z + cos * rN * N.z + sin * rB * B.z;
        positions.push(vertex.x, vertex.y, vertex.z);
        // v = 1 at buried root (dark charcoal), v = 0 at tip (crimson-vermilion)
        uvs.push(u, 1 - t);
      }
    }

    const stride = radialSegments + 1;
    for (let i = 1; i <= tubularSegments; i++) {
      for (let j = 1; j <= radialSegments; j++) {
        const a = (i - 1) * stride + (j - 1);
        const b = i * stride + (j - 1);
        const c = i * stride + j;
        const d = (i - 1) * stride + j;
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    // Close root cap at t = 0 so outline stays sealed
    const rootP = curve.getPointAt(0);
    const rootCenterIdx = positions.length / 3;
    positions.push(rootP.x, rootP.y, rootP.z);
    uvs.push(0.5, 1.0);
    for (let j = 0; j < radialSegments; j++) {
      indices.push(j + 1, j, rootCenterIdx);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return trackGeo(geom);
  }

  function createHaoriPanelGeometry(widthTop, widthBottom, height, thickness, curveZ = 2.0, flareZ = 1.6, segX = 6, segY = 6) {
    // Closed curved trapezoidal panel pivoting at top edge (y = 0) and hanging down to y = -height
    const positions = [];
    const uvs = [];
    const indices = [];

    const samplePoint = (u, v, isFront) => {
      // v = 0 at bottom (-height), v = 1 at top (0)
      const drop = 1 - v;
      const w = widthTop + (widthBottom - widthTop) * drop;
      const x = (u - 0.5) * w;
      const y = -drop * height;
      const arch = Math.sin(u * Math.PI) * curveZ;
      const flare = drop * drop * flareZ;
      const z = arch + flare + (isFront ? thickness * 0.5 : -thickness * 0.5);
      return [x, y, z];
    };

    const gridFront = [];
    const gridBack = [];
    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY;
      const rowF = [];
      const rowB = [];
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        rowF.push(samplePoint(u, v, true));
        rowB.push(samplePoint(u, v, false));
      }
      gridFront.push(rowF);
      gridBack.push(rowB);
    }

    const addQuad = (a, b, c, d, ua, ub, uc, ud) => {
      const base = positions.length / 3;
      positions.push(...a, ...b, ...c, ...d);
      uvs.push(...ua, ...ub, ...uc, ...ud);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    for (let iy = 0; iy < segY; iy++) {
      const v0 = iy / segY;
      const v1 = (iy + 1) / segY;
      for (let ix = 0; ix < segX; ix++) {
        const u0 = ix / segX;
        const u1 = (ix + 1) / segX;
        // Front face (+Z)
        addQuad(
          gridFront[iy][ix],
          gridFront[iy][ix + 1],
          gridFront[iy + 1][ix + 1],
          gridFront[iy + 1][ix],
          [u0, v0], [u1, v0], [u1, v1], [u0, v1]
        );
        // Back face (-Z)
        addQuad(
          gridBack[iy][ix + 1],
          gridBack[iy][ix],
          gridBack[iy + 1][ix],
          gridBack[iy + 1][ix + 1],
          [u1, v0], [u0, v0], [u0, v1], [u1, v1]
        );
      }
    }

    // Perimeter caps (solid closed volume so BackSide outline is crisp)
    for (let ix = 0; ix < segX; ix++) {
      const u0 = ix / segX;
      const u1 = (ix + 1) / segX;
      // Bottom cap
      addQuad(
        gridBack[0][ix], gridBack[0][ix + 1],
        gridFront[0][ix + 1], gridFront[0][ix],
        [u0, 0.02], [u1, 0.02], [u1, 0.06], [u0, 0.06]
      );
      // Top cap
      addQuad(
        gridFront[segY][ix], gridFront[segY][ix + 1],
        gridBack[segY][ix + 1], gridBack[segY][ix],
        [u0, 0.94], [u1, 0.94], [u1, 0.98], [u0, 0.98]
      );
    }
    for (let iy = 0; iy < segY; iy++) {
      const v0 = iy / segY;
      const v1 = (iy + 1) / segY;
      // Left edge
      addQuad(
        gridBack[iy][0], gridFront[iy][0],
        gridFront[iy + 1][0], gridBack[iy + 1][0],
        [0.02, v0], [0.06, v0], [0.06, v1], [0.02, v1]
      );
      // Right edge
      addQuad(
        gridFront[iy][segX], gridBack[iy][segX],
        gridBack[iy + 1][segX], gridFront[iy + 1][segX],
        [0.94, v0], [0.98, v0], [0.98, v1], [0.94, v1]
      );
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return trackGeo(geom);
  }

  function createFourPointStarGeometry(outerR = 3.2, innerR = 1.05, depth = 0.7) {
    const shape = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / 8) * Math.PI * 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geom.translate(0, 0, -depth / 2);
    geom.computeVertexNormals();
    return trackGeo(geom);
  }

  function createFlamePlumeGeometry(radius, height) {
    const profile = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(radius * 0.65, height * 0.14),
      new THREE.Vector2(radius * 1.0, height * 0.34),
      new THREE.Vector2(radius * 0.68, height * 0.64),
      new THREE.Vector2(radius * 0.25, height * 0.88),
      new THREE.Vector2(0.01, height),
    ];
    const geom = new THREE.LatheGeometry(profile, 8);
    geom.rotateX(Math.PI); // tip points downward/backward
    geom.computeVertexNormals();
    return trackGeo(geom);
  }

  // ---------- Crisp Directional Cel-Shading Lighting ----------

  const hemiLight = new THREE.HemisphereLight(0xfff7ec, 0x3b445c, 1.0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff7ee, 2.35);
  keyLight.position.set(-150, 260, 340);
  scene.add(keyLight);

  const warmRimLight = new THREE.DirectionalLight(0xe05a33, 1.45);
  warmRimLight.position.set(220, 140, -180);
  scene.add(warmRimLight);

  const coolRimLight = new THREE.DirectionalLight(0x7cb0ff, 1.05);
  coolRimLight.position.set(-220, 90, -210);
  scene.add(coolRimLight);

  // ---------- Cel-Shaded Materials ----------

  const bodyMat = trackMat(new THREE.MeshToonMaterial({
    color: 0x232a3d,
    gradientMap: toonGradient,
    emissive: 0x000000,
    emissiveIntensity: 0,
  }));

  const faceMaskMat = trackMat(new THREE.MeshToonMaterial({
    color: 0xfde2cc,
    gradientMap: toonGradient,
    emissive: 0x000000,
    emissiveIntensity: 0,
  }));

  const innerEarMat = trackMat(new THREE.MeshToonMaterial({
    color: 0xf2a88c,
    gradientMap: toonGradient,
  }));

  const accentMat = trackMat(new THREE.MeshToonMaterial({
    color: 0xe05a33,
    gradientMap: toonGradient,
    emissive: 0xe05a33,
    emissiveIntensity: 0.14,
  }));

  const clothDarkMat = trackMat(new THREE.MeshToonMaterial({
    color: 0x191e2c,
    gradientMap: toonGradient,
  }));

  const wrapCreamMat = trackMat(new THREE.MeshToonMaterial({
    color: 0xf5eadb,
    gradientMap: toonGradient,
  }));

  const goldMat = trackMat(new THREE.MeshToonMaterial({
    color: 0xffbe55,
    gradientMap: toonGradient,
    emissive: 0xff9a2e,
    emissiveIntensity: 0.15,
  }));

  const bladeSteelMat = trackMat(new THREE.MeshToonMaterial({
    color: 0xdbe3f0,
    gradientMap: toonGradient,
  }));

  const bladeEdgeMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xe05a33,
  }));

  const bladeCoreEdgeMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xffd270,
  }));

  const hairTex = createAnimeHairTexture();
  const hairMat = trackMat(new THREE.MeshToonMaterial({
    map: hairTex,
    color: 0xffffff,
    gradientMap: toonGradient,
    emissive: 0x000000,
    emissiveIntensity: 0,
  }));

  const haoriTex = createHaoriTexture();
  const haoriMat = trackMat(new THREE.MeshToonMaterial({
    map: haoriTex,
    color: 0xffffff,
    gradientMap: toonGradient,
  }));

  const slayerMarkMat = trackMat(new THREE.MeshBasicMaterial({
    map: createSlayerMarkTexture(),
    transparent: true,
    depthWrite: false,
  }));

  const hanafudaMat = trackMat(new THREE.MeshBasicMaterial({
    map: createHanafudaTexture(),
  }));

  const eyeBaseMatL = trackMat(new THREE.MeshBasicMaterial({
    map: createAnimeEyeBaseTexture(-1),
    transparent: true,
    depthWrite: false,
  }));

  const eyeBaseMatR = trackMat(new THREE.MeshBasicMaterial({
    map: createAnimeEyeBaseTexture(1),
    transparent: true,
    depthWrite: false,
  }));

  const eyeIrisMat = trackMat(new THREE.MeshBasicMaterial({
    map: createAnimeIrisTexture(),
    transparent: true,
    depthWrite: false,
  }));

  const browMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0x11131b,
  }));

  const blushMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xf08c7d,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  }));

  const featureDarkMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0x2a181a,
  }));

  const whiskerMat = trackMat(new THREE.MeshToonMaterial({
    color: 0x141722,
    gradientMap: toonGradient,
    emissive: 0x000000,
    emissiveIntensity: 0,
  }));

  const sweatMat = trackMat(new THREE.MeshToonMaterial({
    color: 0x67c6ff,
    gradientMap: toonGradient,
  }));

  const dizzyStarMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xffd24c,
  }));

  const flameOuterMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xe05a33,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  }));

  const flameInnerMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xffbe55,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  }));

  // ---------- Character Hierarchy ----------

  const octocatRoot = new THREE.Group();
  octocatRoot.visible = false;
  scene.add(octocatRoot);

  // Squash & stretch anchored at seat bottom (0, 0, 0)
  const characterPivot = new THREE.Group();
  octocatRoot.add(characterPivot);

  // Center-of-mass pivot adjusts smoothly between seat (seated/wobble) and torso center (airborne)
  const spinPivot = new THREE.Group();
  spinPivot.rotation.order = 'YXZ';
  characterPivot.add(spinPivot);

  const bodyOffset = new THREE.Group();
  spinPivot.add(bodyOffset);

  const torsoGroup = new THREE.Group();
  bodyOffset.add(torsoGroup);

  // --- Demon Slayer Corps Uniform (Gakuran) Under-Suit (bottom at y = 0, neck at y = 19) ---
  const torsoProfile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(5.4, 0.25),
    new THREE.Vector2(8.0, 2.0),
    new THREE.Vector2(9.1, 5.5),
    new THREE.Vector2(8.5, 10.2),
    new THREE.Vector2(8.0, 14.5),
    new THREE.Vector2(7.0, 18.0),
    new THREE.Vector2(0.01, 19.2),
  ];
  const torsoGeo = trackGeo(new THREE.LatheGeometry(torsoProfile, 22));
  const torsoObj = makeOutlinedMesh(torsoGeo, bodyMat, 0.85);
  torsoObj.scale.set(1.0, 1.0, 0.82);
  torsoGroup.add(torsoObj);

  // Crisp Gakuran stand collar + white inner shirt rim
  const collarGeo = trackGeo(new THREE.CylinderGeometry(7.2, 7.8, 3.0, 20));
  const collarObj = makeOutlinedMesh(collarGeo, clothDarkMat, 0.52);
  collarObj.position.set(0, 17.6, 0.2);
  collarObj.scale.set(1.04, 1.0, 0.86);
  torsoGroup.add(collarObj);

  const innerShirtRimGeo = trackGeo(new THREE.TorusGeometry(7.05, 0.48, 6, 22));
  innerShirtRimGeo.rotateX(Math.PI / 2);
  const innerShirtRim = new THREE.Mesh(innerShirtRimGeo, wrapCreamMat);
  innerShirtRim.position.set(0, 19.0, 0.2);
  innerShirtRim.scale.set(1.04, 1.0, 0.86);
  torsoGroup.add(innerShirtRim);

  // Gold Demon Slayer Corps uniform buttons
  const buttonGeo = trackGeo(new THREE.SphereGeometry(0.72, 8, 6));
  const buttonTop = makeOutlinedMesh(buttonGeo, goldMat, 0.22);
  buttonTop.position.set(0, 15.2, 7.6);
  const buttonMid = makeOutlinedMesh(buttonGeo, goldMat, 0.22);
  buttonMid.position.set(0, 11.8, 8.2);
  torsoGroup.add(buttonTop, buttonMid);

  // Crisp white Corps waist belt + rectangular gold belt buckle
  const obiGeo = trackGeo(new THREE.CylinderGeometry(8.9, 9.2, 3.0, 20));
  const obiObj = makeOutlinedMesh(obiGeo, wrapCreamMat, 0.55);
  obiObj.position.set(0, 7.6, 0);
  obiObj.scale.set(1.01, 1.0, 0.85);
  torsoGroup.add(obiObj);

  const buckleGeo = trackGeo(new THREE.BoxGeometry(3.4, 2.5, 1.3));
  const beltBuckle = makeOutlinedMesh(buckleGeo, goldMat, 0.42);
  beltBuckle.position.set(0, 7.6, 8.1);
  torsoGroup.add(beltBuckle);

  // --- Demon Slayer Checkered Haori Coat (3 articulated panels) ---
  const haoriBackPivot = new THREE.Group();
  haoriBackPivot.position.set(0, 16.4, -7.0);
  const haoriBackGeo = createHaoriPanelGeometry(14.5, 22.0, 15.8, 1.35, -2.4, -3.2, 6, 5);
  haoriBackPivot.add(makeOutlinedMesh(haoriBackGeo, haoriMat, 0.65));
  torsoGroup.add(haoriBackPivot);

  const haoriLeftPivot = new THREE.Group();
  haoriLeftPivot.position.set(-7.2, 16.2, 1.4);
  haoriLeftPivot.rotation.y = -Math.PI * 0.44;
  const haoriSideGeo = createHaoriPanelGeometry(8.2, 12.2, 15.2, 1.25, 1.6, 1.4, 4, 5);
  haoriLeftPivot.add(makeOutlinedMesh(haoriSideGeo, haoriMat, 0.62));
  torsoGroup.add(haoriLeftPivot);

  const haoriRightPivot = new THREE.Group();
  haoriRightPivot.position.set(7.2, 16.2, 1.4);
  haoriRightPivot.rotation.y = Math.PI * 0.44;
  haoriRightPivot.add(makeOutlinedMesh(haoriSideGeo, haoriMat, 0.62));
  torsoGroup.add(haoriRightPivot);

  // --- Nichirin Katana (sheathed diagonally on back) ---
  const katanaBackGroup = new THREE.Group();
  katanaBackGroup.position.set(0.6, 13.8, -9.8);
  katanaBackGroup.rotation.set(0.08, 0.08, -0.58);
  torsoGroup.add(katanaBackGroup);

  const sayaGeo = trackGeo(new THREE.CylinderGeometry(1.15, 0.95, 28, 8));
  const sayaObj = makeOutlinedMesh(sayaGeo, clothDarkMat, 0.5);
  sayaObj.position.y = -3.0;
  katanaBackGroup.add(sayaObj);

  // Vermilion wrap bands on scabbard
  const bandGeo = trackGeo(new THREE.CylinderGeometry(1.24, 1.24, 1.6, 8));
  for (const by of [-10.0, -3.5, 3.0, 9.2]) {
    const band = makeOutlinedMesh(bandGeo, accentMat, 0.3);
    band.position.y = by;
    katanaBackGroup.add(band);
  }
  const kojiriGeo = trackGeo(new THREE.CylinderGeometry(1.05, 0.85, 2.0, 8));
  const kojiri = makeOutlinedMesh(kojiriGeo, goldMat, 0.35);
  kojiri.position.y = -16.8;
  katanaBackGroup.add(kojiri);

  // Hilt + Flame Tsuba (hidden when blade is drawn!)
  const katanaBackHilt = new THREE.Group();
  katanaBackHilt.position.y = 11.4;
  const tsubaGeo = trackGeo(new THREE.CylinderGeometry(3.2, 3.2, 0.85, 8));
  const backTsuba = makeOutlinedMesh(tsubaGeo, goldMat, 0.45);
  const tsukaGeo = trackGeo(new THREE.CylinderGeometry(1.15, 1.05, 9.4, 8));
  const backTsuka = makeOutlinedMesh(tsukaGeo, accentMat, 0.48);
  backTsuka.position.y = 5.0;
  const pommelGeo = trackGeo(new THREE.CylinderGeometry(1.22, 1.22, 1.2, 8));
  const backPommel = makeOutlinedMesh(pommelGeo, goldMat, 0.35);
  backPommel.position.y = 9.7;
  katanaBackHilt.add(backTsuba, backTsuka, backPommel);
  katanaBackGroup.add(katanaBackHilt);

  // --- Sculpted Anime Head ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 29.8, 0.3);
  torsoGroup.add(headGroup);

  const headGeo = createAnimeHeadGeometry();
  const headObj = makeOutlinedMesh(headGeo, bodyMat, 0.92);
  headObj.scale.set(1.12, 0.94, 0.92);
  headGroup.add(headObj);

  // Pointed anime cat ears
  const outerEarGeo = createAnimeEarGeometry(10.0, 13.6, 2.2, 0.48);
  const innerEarGeo = createAnimeEarGeometry(5.8, 9.2, 0.9, 0.2);

  function buildEar(side) {
    const ear = new THREE.Group();
    ear.position.set(side * 10.6, 8.8, 0.2);
    ear.rotation.set(0.06, -side * 0.16, -side * 0.38);
    const outer = makeOutlinedMesh(outerEarGeo, bodyMat, 0.72);
    const inner = new THREE.Mesh(innerEarGeo, innerEarMat);
    inner.position.set(0, 1.2, 1.48);
    ear.add(outer, inner);
    return ear;
  }
  const earLeft = buildEar(-1);
  const earRight = buildEar(1);
  headGroup.add(earLeft, earRight);

  // --- Unified Deeply-Rooted Demon Slayer Hair (continuous cap + curved gradient locks) ---
  const hairCapObj = makeOutlinedMesh(createHairCapGeometry(), hairMat, 0.52);
  hairCapObj.scale.set(1.13, 0.95, 0.94);
  headGroup.add(hairCapObj);

  const hairLocks = [
    // 3 Swept Crown Locks (fanning gracefully upward & back between cat ears)
    { pts: [[-1.5, 9.5, 0.5], [-4.2, 14.5, -1.8], [-7.2, 16.8, -5.2]], rBase: 3.4, rMid: 3.0, rTip: 0.1, flat: 0.62 },
    { pts: [[0.0, 10.0, 1.0], [1.0, 15.6, -1.0], [2.2, 18.4, -4.6]], rBase: 3.6, rMid: 3.2, rTip: 0.1, flat: 0.62 },
    { pts: [[2.0, 9.5, 0.5], [5.0, 14.2, -1.8], [8.0, 16.0, -5.0]], rBase: 3.3, rMid: 2.9, rTip: 0.1, flat: 0.62 },
    // 2 Sweeping Forehead Bangs (clearing upper-left Slayer Mark & both brows)
    { pts: [[0.8, 11.0, 6.5], [2.4, 9.6, 12.2], [4.6, 5.2, 12.8]], rBase: 3.2, rMid: 2.8, rTip: 0.1, flat: 0.58 },
    { pts: [[5.5, 10.5, 5.8], [8.8, 8.6, 10.6], [10.6, 4.4, 11.0]], rBase: 2.9, rMid: 2.5, rTip: 0.1, flat: 0.58 },
    // 2 Cheek-Framing Sideburns (tucked snugly along cheeks above Hanafuda earrings)
    { pts: [[-11.5, 5.5, 2.5], [-15.4, 2.4, 4.6], [-14.8, -2.6, 5.8]], rBase: 3.0, rMid: 2.5, rTip: 0.1, flat: 0.66 },
    { pts: [[11.5, 5.5, 2.5], [15.4, 2.4, 4.6], [14.8, -2.6, 5.8]], rBase: 3.0, rMid: 2.5, rTip: 0.1, flat: 0.66 },
  ];
  for (const lock of hairLocks) {
    const strandGeo = createHairStrandGeometry(lock.pts, lock.rBase, lock.rMid, lock.rTip, lock.flat);
    headGroup.add(makeOutlinedMesh(strandGeo, hairMat, 0.42));
  }

  // --- Demon Slayer Forehead Mark (upper-left forehead above left brow) ---
  const slayerMarkGeo = trackGeo(new THREE.PlaneGeometry(5.6, 5.6));
  const slayerMark = new THREE.Mesh(slayerMarkGeo, slayerMarkMat);
  slayerMark.position.set(-5.6, 6.2, 11.45);
  slayerMark.rotation.set(-0.34, -0.32, 0.12);
  slayerMark.renderOrder = 2;
  headGroup.add(slayerMark);

  // --- Hanafuda-Inspired Earrings (swinging secondary motion) ---
  const earringGeo = trackGeo(new THREE.BoxGeometry(3.0, 5.8, 0.4));
  const earringRingGeo = trackGeo(new THREE.TorusGeometry(0.65, 0.2, 6, 12));

  function buildHanafudaEarring(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 14.8, -1.6, 3.2);
    const ring = new THREE.Mesh(earringRingGeo, goldMat);
    ring.position.set(0, -0.3, 0);
    const card = makeOutlinedMesh(earringGeo, hanafudaMat, 0.2);
    card.position.set(0, -3.6, 0);
    card.rotation.y = -side * 0.26;
    pivot.add(ring, card);
    return pivot;
  }
  const hanafudaLeft = buildHanafudaEarring(-1);
  const hanafudaRight = buildHanafudaEarring(1);
  headGroup.add(hanafudaLeft, hanafudaRight);

  // --- Flush Cream-Peach Anime Face Mask ---
  const faceMaskGeo = trackGeo(new THREE.SphereGeometry(1, 28, 20));
  const faceMaskMesh = new THREE.Mesh(faceMaskGeo, faceMaskMat);
  faceMaskMesh.position.set(0, -2.5, 7.6);
  faceMaskMesh.scale.set(12.6, 8.6, 5.6);
  headGroup.add(faceMaskMesh);

  // Subtle rosy anime blush cheeks
  const blushGeo = trackGeo(new THREE.CircleGeometry(2.05, 16));
  const blushLeft = new THREE.Mesh(blushGeo, blushMat);
  blushLeft.position.set(-8.6, -4.6, 12.15);
  blushLeft.scale.set(1.28, 0.65, 1);
  blushLeft.rotation.y = -0.38;
  const blushRight = new THREE.Mesh(blushGeo, blushMat);
  blushRight.position.set(8.6, -4.6, 12.15);
  blushRight.scale.set(1.28, 0.65, 1);
  blushRight.rotation.y = 0.38;
  headGroup.add(blushLeft, blushRight);

  // Sharper tapered anime whiskers (2 per cheek)
  const whiskerGeo = trackGeo(new THREE.ConeGeometry(0.45, 9.6, 6));
  function addWhiskers(side) {
    const upper = new THREE.Mesh(whiskerGeo, whiskerMat);
    upper.rotation.z = -side * Math.PI * 0.45;
    upper.rotation.y = -side * 0.35;
    upper.position.set(side * 16.5, -1.8, 7.2);
    const lower = new THREE.Mesh(whiskerGeo, whiskerMat);
    lower.rotation.z = -side * Math.PI * 0.55;
    lower.rotation.y = -side * 0.32;
    lower.position.set(side * 16.1, -4.3, 7.3);
    headGroup.add(upper, lower);
  }
  addWhiskers(-1);
  addWhiskers(1);

  // Tiny anime nose
  const noseGeo = trackGeo(new THREE.SphereGeometry(0.68, 10, 8));
  const noseMesh = new THREE.Mesh(noseGeo, featureDarkMat);
  noseMesh.position.set(0, -4.1, 13.85);
  noseMesh.scale.set(1.18, 0.78, 0.7);
  headGroup.add(noseMesh);

  // --- Expressive Anime Eyes (pushed cleanly in front of face mask so sclera/iris never clip) ---
  const eyeBaseGeo = trackGeo(new THREE.PlaneGeometry(8.2, 8.0));
  const eyeIrisGeo = trackGeo(new THREE.PlaneGeometry(4.9, 5.5));
  const eyelidGeo = trackGeo(new THREE.PlaneGeometry(8.8, 8.6));
  const happyArcGeo = trackGeo(new THREE.TorusGeometry(2.6, 0.58, 6, 16, Math.PI));
  const dizzyBarGeo = trackGeo(new THREE.BoxGeometry(4.7, 0.9, 0.5));

  function buildEye(side) {
    const group = new THREE.Group();
    group.position.set(side * 5.2, -0.7, 13.75);
    group.rotation.y = side * 0.16;

    const normalEye = new THREE.Group();
    const baseMesh = new THREE.Mesh(eyeBaseGeo, side < 0 ? eyeBaseMatL : eyeBaseMatR);
    baseMesh.renderOrder = 2;
    normalEye.add(baseMesh);

    const pupilGroup = new THREE.Group();
    const irisMesh = new THREE.Mesh(eyeIrisGeo, eyeIrisMat);
    irisMesh.position.set(-side * 0.15, -0.1, 0.22);
    irisMesh.renderOrder = 3;
    pupilGroup.add(irisMesh);
    normalEye.add(pupilGroup);

    // Flat mask eyelid sliding downward from top of eye socket for crisp blink/squint
    const eyelidPivot = new THREE.Group();
    eyelidPivot.position.set(0, 4.3, 0.42);
    const eyelidMesh = new THREE.Mesh(eyelidGeo, faceMaskMat);
    eyelidMesh.position.set(0, -4.3, 0);
    eyelidMesh.renderOrder = 4;
    eyelidPivot.add(eyelidMesh);
    eyelidPivot.scale.y = 0.001;
    normalEye.add(eyelidPivot);

    // Happy anime ^ eye arc (on click / joyful burst)
    const happyEye = new THREE.Mesh(happyArcGeo, featureDarkMat);
    happyEye.position.set(0, -1.0, 0.3);
    happyEye.visible = false;

    // Stunned X eye
    const dizzyGroup = new THREE.Group();
    const barA = new THREE.Mesh(dizzyBarGeo, featureDarkMat);
    barA.position.z = 0.42;
    barA.rotation.z = Math.PI / 4;
    const barB = new THREE.Mesh(dizzyBarGeo, featureDarkMat);
    barB.position.z = 0.42;
    barB.rotation.z = -Math.PI / 4;
    dizzyGroup.add(barA, barB);
    dizzyGroup.visible = false;

    group.add(normalEye, happyEye, dizzyGroup);
    return { group, normalEye, pupilGroup, eyelidPivot, happyEye, dizzyGroup };
  }

  const eyeLeft = buildEye(-1);
  const eyeRight = buildEye(1);
  headGroup.add(eyeLeft.group, eyeRight.group);

  // Expressive anime eyebrows (clearly separated above eyes)
  const browGeo = trackGeo(new THREE.BoxGeometry(5.8, 1.05, 0.55));
  const browLeft = new THREE.Mesh(browGeo, browMat);
  browLeft.position.set(-5.2, 3.85, 13.95);
  browLeft.rotation.y = -0.16;
  const browRight = new THREE.Mesh(browGeo, browMat);
  browRight.position.set(5.2, 3.85, 13.95);
  browRight.rotation.y = 0.16;
  headGroup.add(browLeft, browRight);

  // --- State-driven Anime Mouths ---
  const mouthAnchor = new THREE.Group();
  mouthAnchor.position.set(0, -6.1, 13.55);
  headGroup.add(mouthAnchor);

  // Cat-smile :3 happy mouth
  const catArcGeo = trackGeo(new THREE.TorusGeometry(1.15, 0.32, 6, 12, Math.PI));
  const mouthHappy = new THREE.Group();
  const catL = new THREE.Mesh(catArcGeo, featureDarkMat);
  catL.position.x = -1.08;
  catL.rotation.z = Math.PI;
  const catR = new THREE.Mesh(catArcGeo, featureDarkMat);
  catR.position.x = 1.08;
  catR.rotation.z = Math.PI;
  mouthHappy.add(catL, catR);

  // Confident battle smirk (walk / jump / fly)
  const smirkGeo = trackGeo(new THREE.TorusGeometry(2.3, 0.34, 6, 12, Math.PI * 0.65));
  const mouthSmirk = new THREE.Mesh(smirkGeo, featureDarkMat);
  mouthSmirk.rotation.z = Math.PI * 1.15;
  mouthSmirk.position.set(0.35, 1.25, 0);
  mouthSmirk.visible = false;

  // Surprised O mouth (wobble / falling)
  const mouthOGeo = trackGeo(new THREE.TorusGeometry(1.15, 0.34, 8, 16));
  const mouthO = new THREE.Mesh(mouthOGeo, featureDarkMat);
  const mouthOFill = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.0, 14)), featureDarkMat);
  mouthOFill.position.z = -0.04;
  const mouthSurprised = new THREE.Group();
  mouthSurprised.add(mouthO, mouthOFill);
  mouthSurprised.scale.set(0.92, 1.18, 1);
  mouthSurprised.visible = false;

  // Stunned wavy mouth
  const mouthStunned = new THREE.Mesh(mouthOGeo, featureDarkMat);
  mouthStunned.scale.set(1.25, 0.62, 1);
  mouthStunned.visible = false;

  mouthAnchor.add(mouthHappy, mouthSmirk, mouthSurprised, mouthStunned);

  // --- Anime Emotion Props ---
  // Blue cel-shaded temple sweatdrop (wobble / falling)
  const sweatProfile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(1.45, 1.1),
    new THREE.Vector2(1.65, 2.0),
    new THREE.Vector2(1.05, 3.3),
    new THREE.Vector2(0.01, 5.2),
  ];
  const sweatDrop = makeOutlinedMesh(trackGeo(new THREE.LatheGeometry(sweatProfile, 12)), sweatMat, 0.42);
  sweatDrop.position.set(13.6, 5.2, 8.8);
  sweatDrop.visible = false;
  headGroup.add(sweatDrop);

  // Orbiting 4-point dizzy stars above head (stunned)
  const dizzyStarsGroup = new THREE.Group();
  dizzyStarsGroup.position.set(0, 21.8, 0);
  dizzyStarsGroup.visible = false;
  const starGeo = createFourPointStarGeometry(3.0, 1.0, 0.7);
  const dizzyStars = [];
  for (let i = 0; i < 4; i++) {
    const star = makeOutlinedMesh(starGeo, dizzyStarMat, 0.35);
    dizzyStarsGroup.add(star);
    dizzyStars.push({ obj: star, phase: (i / 4) * Math.PI * 2 });
  }
  headGroup.add(dizzyStarsGroup);

  // --- 5 Articulated Sleek Tentacles (with Corps wrist wraps & outlines) ---

  const armCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-4.8, -1.2, 1.0),
    new THREE.Vector3(-9.6, -0.2, 3.0),
    new THREE.Vector3(-12.2, 2.8, 3.8),
  ]);
  const armCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(4.8, -1.2, 1.0),
    new THREE.Vector3(9.6, -0.2, 3.0),
    new THREE.Vector3(12.2, 2.8, 3.8),
  ]);
  const wristWrapGeo = trackGeo(new THREE.CylinderGeometry(2.05, 2.25, 3.2, 10));

  const armLeftPivot = new THREE.Group();
  armLeftPivot.position.set(-7.2, 13.0, 0.6);
  armLeftPivot.add(makeOutlinedMesh(createTaperedTentacleGeometry(armCurveL, 18, 2.8, 0.95, 9), bodyMat, 0.68));
  const wrapL = makeOutlinedMesh(wristWrapGeo, wrapCreamMat, 0.42);
  wrapL.position.set(-8.6, -0.35, 2.55);
  wrapL.rotation.set(0.32, 0.1, Math.PI * 0.44);
  armLeftPivot.add(wrapL);
  torsoGroup.add(armLeftPivot);

  const armRightPivot = new THREE.Group();
  armRightPivot.position.set(7.2, 13.0, 0.6);
  armRightPivot.add(makeOutlinedMesh(createTaperedTentacleGeometry(armCurveR, 18, 2.8, 0.95, 9), bodyMat, 0.68));
  const wrapR = makeOutlinedMesh(wristWrapGeo, wrapCreamMat, 0.42);
  wrapR.position.set(8.6, -0.35, 2.55);
  wrapR.rotation.set(0.32, -0.1, -Math.PI * 0.44);
  armRightPivot.add(wrapR);
  torsoGroup.add(armRightPivot);

  // --- Drawn Nichirin Katana (attached to right arm, ignited during jump/fly/click) ---
  const katanaHandGroup = new THREE.Group();
  katanaHandGroup.position.set(11.6, 2.4, 3.8);
  katanaHandGroup.rotation.set(0.22, 0.18, -0.46);
  katanaHandGroup.visible = false;

  const handTsuka = makeOutlinedMesh(trackGeo(new THREE.CylinderGeometry(1.0, 0.92, 6.8, 8)), accentMat, 0.35);
  handTsuka.position.y = -2.2;
  const handTsuba = makeOutlinedMesh(trackGeo(new THREE.CylinderGeometry(2.8, 2.8, 0.72, 8)), goldMat, 0.38);
  handTsuba.position.y = 1.4;
  // Slightly curved silver-graphite steel blade
  const bladeGeo = trackGeo(new THREE.BoxGeometry(1.55, 23.0, 0.52));
  const handBlade = makeOutlinedMesh(bladeGeo, bladeSteelMat, 0.38);
  handBlade.position.set(0, 13.2, 0);
  // Flame Breathing glowing edge layers along cutting edge
  const edgeGlowOuter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 22.8, 0.72)), bladeEdgeMat);
  edgeGlowOuter.position.set(0.95, 13.2, 0);
  const edgeGlowInner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 21.8, 0.86)), bladeCoreEdgeMat);
  edgeGlowInner.position.set(1.15, 13.0, 0);
  const bladeTipAnchor = new THREE.Object3D();
  bladeTipAnchor.position.set(0.4, 24.5, 0);
  katanaHandGroup.add(handTsuka, handTsuba, handBlade, edgeGlowOuter, edgeGlowInner, bladeTipAnchor);
  armRightPivot.add(katanaHandGroup);

  // Lower leg tentacles
  const legCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-1.3, -3.2, 2.6),
    new THREE.Vector3(-2.4, -7.8, 3.3),
    new THREE.Vector3(-3.8, -10.8, 2.0),
  ]);
  const legCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(1.3, -3.2, 2.6),
    new THREE.Vector3(2.4, -7.8, 3.3),
    new THREE.Vector3(3.8, -10.8, 2.0),
  ]);
  const legLeftPivot = new THREE.Group();
  legLeftPivot.position.set(-4.0, 3.6, 3.8);
  legLeftPivot.add(makeOutlinedMesh(createTaperedTentacleGeometry(legCurveL, 18, 2.95, 0.98, 9), bodyMat, 0.68));
  torsoGroup.add(legLeftPivot);

  const legRightPivot = new THREE.Group();
  legRightPivot.position.set(4.0, 3.6, 3.8);
  legRightPivot.add(makeOutlinedMesh(createTaperedTentacleGeometry(legCurveR, 18, 2.95, 0.98, 9), bodyMat, 0.68));
  torsoGroup.add(legRightPivot);

  // Curled rear tail tentacle
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(3.6, 1.4, -4.4),
    new THREE.Vector3(9.4, 5.4, -5.6),
    new THREE.Vector3(13.2, 11.6, -3.4),
    new THREE.Vector3(11.4, 15.8, -1.6),
  ]);
  const tailPivot = new THREE.Group();
  tailPivot.position.set(1.2, 4.4, -6.2);
  tailPivot.add(makeOutlinedMesh(createTaperedTentacleGeometry(tailCurve, 22, 3.0, 0.92, 9), bodyMat, 0.68));
  torsoGroup.add(tailPivot);

  // --- Flame Breathing / Chakra Flight Aura (replaces sci-fi jetpack) ---
  const auraGroup = new THREE.Group();
  auraGroup.position.set(0, 10.5, -5.5);
  auraGroup.visible = false;
  torsoGroup.add(auraGroup);

  const flameOuterGeo = createFlamePlumeGeometry(4.4, 21.0);
  const flameInnerGeo = createFlamePlumeGeometry(2.5, 13.5);
  const flameMeshes = [];
  const auraAnchors = [];

  for (const side of [-1, 1]) {
    const plume = new THREE.Group();
    plume.position.set(side * 6.4, 2.2, -3.2);
    plume.rotation.z = side * 0.24;

    const outer = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    const inner = new THREE.Mesh(flameInnerGeo, flameInnerMat);
    inner.position.y = -1.2;
    inner.position.z = 0.6;
    flameMeshes.push({ outer, inner, phase: side * 1.9 });

    const anchor = new THREE.Object3D();
    anchor.position.set(0, -14.0, 0);
    auraAnchors.push(anchor);

    plume.add(outer, inner, anchor);
    auraGroup.add(plume);
  }

  // Orbiting Flame Breathing / Chakra energy ring
  const chakraRingOuter = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(18.5, 0.95, 8, 36)),
    flameOuterMat
  );
  chakraRingOuter.position.set(0, 2.0, 3.8);
  chakraRingOuter.rotation.set(Math.PI * 0.36, 0.28, 0);
  const chakraRingInner = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(16.2, 0.48, 8, 32)),
    flameInnerMat
  );
  chakraRingInner.position.copy(chakraRingOuter.position);
  chakraRingInner.rotation.copy(chakraRingOuter.rotation);
  auraGroup.add(chakraRingOuter, chakraRingInner);

  // ---------- Pooled Sharp Fire-Diamond Embers (22 recycled particles) ----------
  const SPARK_COUNT = 22;
  const sparkGeo = trackGeo(new THREE.OctahedronGeometry(1, 0));
  const sparkColorHot = new THREE.Color(0xffd270);
  const sparkColorCool = new THREE.Color(0xe05a33);
  const sparkPool = [];
  let sparkSpawnAccum = 0;
  let sparkCursor = 0;
  const tmpWorldPos = new THREE.Vector3();

  for (let i = 0; i < SPARK_COUNT; i++) {
    const mat = trackMat(new THREE.MeshBasicMaterial({
      color: 0xffd270,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }));
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    sparkPool.push({
      mesh,
      mat,
      life: 0,
      maxLife: 0.42,
      vx: 0,
      vy: 0,
      vz: 0,
      baseSize: 2.8,
      spinRate: 4.5,
    });
  }

  function spawnSpark(worldOrigin, simVx, simVy) {
    const p = sparkPool[sparkCursor];
    sparkCursor = (sparkCursor + 1) % SPARK_COUNT;
    p.life = 0;
    p.maxLife = 0.28 + Math.random() * 0.24;
    p.baseSize = 2.2 + Math.random() * 2.5;
    p.spinRate = (Math.random() > 0.5 ? 1 : -1) * (4.0 + Math.random() * 5.0);
    p.mesh.position.set(
      worldOrigin.x + (Math.random() - 0.5) * 6.0,
      worldOrigin.y + (Math.random() - 0.5) * 4.0,
      worldOrigin.z + (Math.random() - 0.5) * 4.0
    );
    p.vx = -simVx * 0.14 + (Math.random() - 0.5) * 38;
    p.vy = -56 - Math.random() * 68 - simVy * 0.12;
    p.vz = (Math.random() - 0.5) * 24;
    p.mesh.visible = true;
    p.mesh.scale.set(p.baseSize * 0.72, p.baseSize * 1.45, p.baseSize * 0.72);
    p.mat.color.copy(sparkColorHot);
    p.mat.opacity = 0.94;
  }

  // ---------- Hinokami Flame Wheel Portals (origin & target) ----------
  const portalOuterRingGeo = trackGeo(new THREE.TorusGeometry(30, 2.2, 8, 40));
  const portalInnerRingGeo = trackGeo(new THREE.TorusGeometry(22.5, 1.15, 8, 32));
  const portalDiscGeo = trackGeo(new THREE.CircleGeometry(29.5, 36));
  const slashCrescentGeo = trackGeo(new THREE.TorusGeometry(5.5, 0.85, 6, 12, Math.PI * 0.72));
  const emberGeo = trackGeo(new THREE.OctahedronGeometry(2.6, 0));
  const flameWheelTex = createFlameWheelTexture();

  function createPortalGroup(phaseOffset) {
    const group = new THREE.Group();
    group.visible = false;

    const vortexMat = trackMat(new THREE.MeshBasicMaterial({
      map: flameWheelTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const vortex = new THREE.Mesh(portalDiscGeo, vortexMat);
    vortex.position.z = -0.8;

    const outerMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0xe05a33,
      transparent: true,
      opacity: 0.95,
    }));
    const outerRing = new THREE.Mesh(portalOuterRingGeo, outerMat);

    const innerMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0xffbe55,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }));
    const innerRing = new THREE.Mesh(portalInnerRingGeo, innerMat);
    innerRing.position.z = 0.8;

    const slashes = [];
    for (let i = 0; i < 6; i++) {
      const sMat = trackMat(new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffbe55 : 0xe05a33,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      }));
      const sMesh = new THREE.Mesh(slashCrescentGeo, sMat);
      group.add(sMesh);
      slashes.push({
        mesh: sMesh,
        mat: sMat,
        angle: (i / 6) * Math.PI * 2 + phaseOffset,
        radius: 31.5,
        speed: 2.3,
        bobPhase: i * 1.05 + phaseOffset,
      });
    }

    const embers = [];
    for (let i = 0; i < 8; i++) {
      const eMat = trackMat(new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffd270 : 0xe05a33,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }));
      const eMesh = new THREE.Mesh(emberGeo, eMat);
      group.add(eMesh);
      embers.push({
        mesh: eMesh,
        mat: eMat,
        angle: (i / 8) * Math.PI * 2 + phaseOffset + 0.3,
        radius: 24 + (i % 3) * 7.0,
        speed: -2.1 - (i % 3) * 0.45,
        bobPhase: i * 1.3 + phaseOffset,
      });
    }

    group.add(vortex, outerRing, innerRing);
    scene.add(group);
    return { group, vortex, outerRing, innerRing, vortexMat, outerMat, innerMat, slashes, embers };
  }

  const portalOriginObj = createPortalGroup(0);
  const portalTargetObj = createPortalGroup(1.1);

  function updatePortal(obj, portalData, time, dt) {
    if (!portalData || portalData.progress <= 0.002) {
      obj.group.visible = false;
      return;
    }
    const p = THREE.MathUtils.clamp(portalData.progress, 0, 1);
    const eased = p * p * (3 - 2 * p);
    obj.group.visible = true;
    obj.group.position.set(portalData.x, -portalData.y, -4);
    obj.group.scale.setScalar(Math.max(0.01, eased));

    obj.outerRing.rotation.z += dt * 2.2;
    obj.innerRing.rotation.z -= dt * 3.8;
    obj.vortex.rotation.z += dt * 1.9;

    obj.vortexMat.opacity = 0.92 * p;
    obj.outerMat.opacity = Math.min(1, p * 1.2);
    obj.innerMat.opacity = 0.86 * p;

    for (let i = 0; i < obj.slashes.length; i++) {
      const s = obj.slashes[i];
      s.angle += s.speed * dt;
      const r = s.radius + Math.sin(time * 3.6 + s.bobPhase) * 2.4;
      s.mesh.position.set(
        Math.cos(s.angle) * r,
        Math.sin(s.angle) * r,
        2.5 + Math.sin(time * 4.2 + s.bobPhase) * 4.0
      );
      s.mesh.rotation.set(0, 0, s.angle + Math.PI * 0.14);
      s.mesh.scale.setScalar(Math.max(0.01, p));
      s.mat.opacity = Math.min(1, p * 0.92);
    }

    for (let i = 0; i < obj.embers.length; i++) {
      const s = obj.embers[i];
      s.angle += s.speed * dt;
      const r = s.radius + Math.sin(time * 3.8 + s.bobPhase) * 3.0;
      s.mesh.position.set(
        Math.cos(s.angle) * r,
        Math.sin(s.angle) * r,
        Math.sin(time * 4.6 + s.bobPhase) * 5.0
      );
      s.mesh.rotation.x += dt * 4.2;
      s.mesh.rotation.y += dt * 3.1;
      const twinkle = 0.65 + 0.45 * Math.sin(time * 6.5 + s.bobPhase * 1.5);
      s.mesh.scale.setScalar(Math.max(0.01, twinkle * p));
      s.mat.opacity = Math.min(1, p * twinkle);
    }
  }

  // ---------- Contact Shadow ----------
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(58, 19));
  const shadowTex = createShadowTexture();
  const shadowMat = trackMat(new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  }));
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.visible = false;
  scene.add(shadowMesh);

  // ---------- Theme Management ----------
  const CHARACTER_SCALE = 1.34;
  let darkMode = false;

  function setTheme(isDark) {
    darkMode = Boolean(isDark);
    if (darkMode) {
      // Lifted steel-indigo silhouette + crisp deep ink outline for #17191f dark canvas
      bodyMat.color.setHex(0x3b4866);
      bodyMat.emissive.setHex(0x161c2e);
      bodyMat.emissiveIntensity = 0.42;
      hairMat.emissive.setHex(0x1b1f33);
      hairMat.emissiveIntensity = 0.42;
      outlineMat.color.setHex(0x080a0f);
      whiskerMat.color.setHex(0x526285);
      whiskerMat.emissive.setHex(0x1b2338);
      whiskerMat.emissiveIntensity = 0.35;
      faceMaskMat.emissive.setHex(0x3d2418);
      faceMaskMat.emissiveIntensity = 0.1;

      hemiLight.color.setHex(0xf6f3ff);
      hemiLight.groundColor.setHex(0x323b52);
      hemiLight.intensity = 1.1;
      keyLight.intensity = 2.45;
      warmRimLight.color.setHex(0xff7b4d);
      warmRimLight.intensity = 2.1;
      coolRimLight.color.setHex(0x90c2ff);
      coolRimLight.intensity = 1.6;
    } else {
      // Crisp deep graphite-navy silhouette against warm light #f8f5ef
      bodyMat.color.setHex(0x232a3d);
      bodyMat.emissive.setHex(0x000000);
      bodyMat.emissiveIntensity = 0;
      hairMat.emissive.setHex(0x000000);
      hairMat.emissiveIntensity = 0;
      outlineMat.color.setHex(0x11131b);
      whiskerMat.color.setHex(0x141722);
      whiskerMat.emissive.setHex(0x000000);
      whiskerMat.emissiveIntensity = 0;
      faceMaskMat.emissive.setHex(0x000000);
      faceMaskMat.emissiveIntensity = 0;

      hemiLight.color.setHex(0xfff7ec);
      hemiLight.groundColor.setHex(0x454e66);
      hemiLight.intensity = 1.0;
      keyLight.intensity = 2.35;
      warmRimLight.color.setHex(0xe05a33);
      warmRimLight.intensity = 1.45;
      coolRimLight.color.setHex(0x7cb0ff);
      coolRimLight.intensity = 1.05;
    }
  }
  setTheme(false);

  // ---------- Animation State ----------
  let elapsedTime = 0;
  let blinkTimer = 2.4 + Math.random() * 1.9;
  let blinkElapsed = -1;
  const blinkDuration = 0.16;
  let pendingDoubleBlink = false;
  let smoothPivotY = 2;
  let smoothGazeX = 0;
  let smoothGazeY = 0;
  let disposed = false;

  function setMouthExpression(state) {
    mouthHappy.visible = false;
    mouthSmirk.visible = false;
    mouthSurprised.visible = false;
    mouthStunned.visible = false;

    if (state === 'falling' || state === 'wobble') {
      mouthSurprised.visible = true;
    } else if (state === 'walk' || state === 'jump' || state === 'fly') {
      mouthSmirk.visible = true;
    } else if (state === 'stunned') {
      mouthStunned.visible = true;
    } else {
      mouthHappy.visible = true;
    }
  }

  function updateEyebrows(state, clickImpulse, time) {
    if (state === 'walk' || state === 'jump' || state === 'fly') {
      // Fierce determined slayer V-angle brows
      browLeft.position.y = 3.2;
      browRight.position.y = 3.2;
      browLeft.rotation.z = -0.34;
      browRight.rotation.z = 0.34;
    } else if (state === 'wobble' || state === 'falling') {
      // Panicked arched anime brows
      const shiver = Math.sin(time * 22) * 0.12;
      browLeft.position.y = 4.45 + shiver;
      browRight.position.y = 4.45 - shiver;
      browLeft.rotation.z = 0.32;
      browRight.rotation.z = -0.32;
    } else if (state === 'stunned') {
      browLeft.position.y = 4.05;
      browRight.position.y = 3.15;
      browLeft.rotation.z = 0.28;
      browRight.rotation.z = 0.24;
    } else {
      const lift = clickImpulse * 0.9;
      browLeft.position.y = 3.85 + lift;
      browRight.position.y = 3.85 + lift;
      browLeft.rotation.z = -0.08 + clickImpulse * 0.15;
      browRight.rotation.z = 0.08 - clickImpulse * 0.15;
    }
  }

  function updateBlinkAndSquint(state, dt) {
    // Subtle fierce upper-lid drop during action states
    const baseSquint = (state === 'walk' || state === 'jump' || state === 'fly') ? 0.18 : 0.0;
    let blinkAmt = 0;

    if (blinkElapsed >= 0) {
      blinkElapsed += dt;
      const t = blinkElapsed / blinkDuration;
      if (t < 0.32) blinkAmt = t / 0.32;
      else if (t < 0.56) blinkAmt = 1;
      else if (t < 1.0) blinkAmt = 1 - (t - 0.56) / 0.44;
      else {
        blinkAmt = 0;
        blinkElapsed = -1;
        if (pendingDoubleBlink) {
          pendingDoubleBlink = false;
          blinkTimer = 0.11;
        } else {
          blinkTimer = 2.8 + Math.random() * 2.2;
          if (Math.random() < 0.22) pendingDoubleBlink = true;
        }
      }
    } else {
      blinkTimer -= dt;
      if (blinkTimer <= 0) blinkElapsed = 0;
    }

    const lidScale = Math.max(0.001, Math.min(1, Math.max(baseSquint, blinkAmt)));
    eyeLeft.eyelidPivot.scale.y = lidScale;
    eyeRight.eyelidPivot.scale.y = lidScale;
  }

  function updatePoseAndCloth(state, vx, vy, walkPhase, jumpProgress, wobbleAmount, clickImpulse, time) {
    const breath = Math.sin(time * 2.8);
    const sway = Math.sin(time * 2.0);
    const speedFactor = THREE.MathUtils.clamp(Math.hypot(vx, vy) / 420, 0, 1);

    // Swinging Hanafuda earrings (reactive to velocity & idle breeze)
    const swing = Math.sin(time * 3.4) * 0.08;
    const trailBack = speedFactor * 0.42;
    if (state === 'walk' || state === 'fly') {
      hanafudaLeft.rotation.set(0.28 + trailBack, 0, -0.18 - Math.sin(time * 12) * 0.18);
      hanafudaRight.rotation.set(0.28 + trailBack, 0, 0.18 + Math.cos(time * 12) * 0.18);
    } else if (state === 'falling' || state === 'wobble') {
      hanafudaLeft.rotation.set(0.55 + Math.sin(time * 18) * 0.22, 0, -0.35 + Math.cos(time * 16) * 0.24);
      hanafudaRight.rotation.set(0.55 - Math.sin(time * 18) * 0.22, 0, 0.35 - Math.cos(time * 16) * 0.24);
    } else {
      hanafudaLeft.rotation.set(0.05 + swing * 0.5, 0, -0.06 - swing - clickImpulse * 0.28);
      hanafudaRight.rotation.set(0.05 - swing * 0.5, 0, 0.06 + swing + clickImpulse * 0.28);
    }

    // Haori coat panels flaring dynamically
    if (state === 'walk') {
      const flutter = Math.sin(walkPhase * 1.5) * 0.12;
      haoriBackPivot.rotation.set(0.58 + flutter, 0, Math.sin(walkPhase) * 0.06);
      haoriLeftPivot.rotation.set(0.18 + flutter, -Math.PI * 0.48, -0.28);
      haoriRightPivot.rotation.set(0.18 - flutter, Math.PI * 0.48, 0.28);
    } else if (state === 'fly' || state === 'jump') {
      const flap = Math.sin(time * 16) * 0.1;
      haoriBackPivot.rotation.set(0.72 + flap, 0, 0);
      haoriLeftPivot.rotation.set(0.22 + flap, -Math.PI * 0.52, -0.44);
      haoriRightPivot.rotation.set(0.22 - flap, Math.PI * 0.52, 0.44);
    } else if (state === 'falling' || state === 'wobble') {
      const billow = Math.sin(time * 19) * 0.18;
      haoriBackPivot.rotation.set(0.85 + billow, 0, 0);
      haoriLeftPivot.rotation.set(0.05, -Math.PI * 0.56, -0.58 + billow);
      haoriRightPivot.rotation.set(0.05, Math.PI * 0.56, 0.58 - billow);
    } else {
      haoriBackPivot.rotation.set(0.12 + breath * 0.04, 0, 0);
      haoriLeftPivot.rotation.set(0.02, -Math.PI * 0.44, -0.06 - clickImpulse * 0.25);
      haoriRightPivot.rotation.set(0.02, Math.PI * 0.44, 0.06 + clickImpulse * 0.25);
    }

    // Subtle ear twitch
    const twitch = Math.sin(time * 3.7) > 0.94 ? 0.12 : 0;
    earLeft.rotation.z = 0.38 + twitch * 0.6;
    earRight.rotation.z = -0.38 - twitch * 0.6;

    // Torso lean & 5-tentacle animations (featuring Demon Slayer Dash on 'walk')
    if (state === 'seated') {
      const kick = clickImpulse * 0.45;
      torsoGroup.rotation.x = 0;
      armLeftPivot.rotation.set(0.08 + breath * 0.04, 0, 0.44 - breath * 0.05 - kick);
      armRightPivot.rotation.set(0.08 + breath * 0.04 - kick * 0.9, 0, -0.44 + breath * 0.05 + kick * 1.15);
      legLeftPivot.rotation.set(0.18 + Math.sin(time * 2.2) * 0.14, 0, 0.06);
      legRightPivot.rotation.set(0.18 - Math.sin(time * 2.2 + 0.5) * 0.14, 0, -0.06);
      tailPivot.rotation.set(0.04, Math.sin(time * 2.5) * 0.26, Math.sin(time * 2.5 + 0.8) * 0.14 + kick * 0.45);
    } else if (state === 'walk') {
      // Demon Slayer Dash: athletic slight lean + energetic alternating arm swing
      const stride = Math.sin(walkPhase || time * 10.0);
      const bounce = Math.abs(Math.cos(walkPhase || time * 10.0));
      torsoGroup.rotation.x = 0.16;
      armLeftPivot.rotation.set(stride * 0.52, -0.15, 0.34 + bounce * 0.08);
      armRightPivot.rotation.set(-stride * 0.52, 0.15, -0.34 - bounce * 0.08);
      legLeftPivot.rotation.set(-0.34 - stride * 0.58, 0, 0.04);
      legRightPivot.rotation.set(-0.34 + stride * 0.58, 0, -0.04);
      tailPivot.rotation.set(0.24, stride * 0.3, 0.08 * bounce);
    } else if (state === 'jump') {
      const jp = THREE.MathUtils.clamp(jumpProgress || 0.5, 0, 1);
      const lift = Math.sin(jp * Math.PI);
      torsoGroup.rotation.x = 0.1 * lift;
      armLeftPivot.rotation.set(-0.22, 0, -0.78 * lift + 0.18);
      armRightPivot.rotation.set(-0.48 * lift, 0.25, 0.35 * lift - 0.18);
      legLeftPivot.rotation.set(-0.6 * lift, 0, 0.14 * lift);
      legRightPivot.rotation.set(-0.6 * lift, 0, -0.14 * lift);
      tailPivot.rotation.set(0.28 * lift, Math.sin(time * 8.5) * 0.2, 0.14 * lift);
    } else if (state === 'fly') {
      const buzz = Math.sin(time * 14.0);
      torsoGroup.rotation.x = 0.18;
      armLeftPivot.rotation.set(-0.36, -0.45, 0.22 + buzz * 0.08);
      armRightPivot.rotation.set(-0.52, 0.22, -0.12 - buzz * 0.08);
      legLeftPivot.rotation.set(-0.56 + buzz * 0.1, 0, 0.08);
      legRightPivot.rotation.set(-0.56 - buzz * 0.1, 0, -0.08);
      tailPivot.rotation.set(-0.18, buzz * 0.18, 0.06);
    } else if (state === 'wobble') {
      const w = 0.4 + Math.min(1, wobbleAmount || 0.6) * 0.8;
      const frantic = Math.sin(time * 16.0);
      torsoGroup.rotation.x = -0.06;
      armLeftPivot.rotation.set(0.15, 0, -0.35 - w * 0.55 + frantic * 0.35 * w);
      armRightPivot.rotation.set(0.15, 0, 0.35 + w * 0.55 + frantic * 0.35 * w);
      legLeftPivot.rotation.set(-0.2 + frantic * 0.16, 0, 0.18);
      legRightPivot.rotation.set(-0.2 - frantic * 0.16, 0, -0.18);
      tailPivot.rotation.set(0.18, frantic * 0.32, 0.2 * frantic);
    } else if (state === 'falling') {
      const flail = Math.sin(time * 20.0);
      const flail2 = Math.cos(time * 17.0);
      torsoGroup.rotation.x = -0.12;
      armLeftPivot.rotation.set(0.25, flail2 * 0.28, -0.95 + flail * 0.34);
      armRightPivot.rotation.set(0.25, -flail2 * 0.28, 0.95 + flail * 0.34);
      legLeftPivot.rotation.set(-0.35 + flail * 0.32, 0, 0.16);
      legRightPivot.rotation.set(-0.35 - flail * 0.32, 0, -0.16);
      tailPivot.rotation.set(0.32, flail2 * 0.4, 0.22);
    } else if (state === 'stunned') {
      const twitchS = Math.sin(time * 9.0) * 0.08;
      torsoGroup.rotation.x = 0.08;
      armLeftPivot.rotation.set(0.2, 0, 0.72 + twitchS);
      armRightPivot.rotation.set(0.2, 0, -0.72 - twitchS);
      legLeftPivot.rotation.set(-0.14, 0, 0.36);
      legRightPivot.rotation.set(-0.14, 0, -0.36);
      tailPivot.rotation.set(-0.28, sway * 0.08, -0.2);
    } else {
      torsoGroup.rotation.x = 0;
      armLeftPivot.rotation.set(0.05, 0, 0.34 + breath * 0.05);
      armRightPivot.rotation.set(0.05, 0, -0.34 - breath * 0.05);
      legLeftPivot.rotation.set(0.12, 0, 0.06);
      legRightPivot.rotation.set(0.12, 0, -0.06);
      tailPivot.rotation.set(0.04, sway * 0.22, 0);
    }
  }

  function update(simState, dtRaw) {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, dtRaw || 0.016));
    elapsedTime += dt;

    // Advance pooled sharp fire-diamond embers so shutoff fades smoothly
    for (let i = 0; i < SPARK_COUNT; i++) {
      const p = sparkPool[i];
      if (!p.mesh.visible) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.mesh.visible = false;
        continue;
      }
      const u = p.life / p.maxLife;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.z += p.spinRate * dt;
      p.vx *= 0.94;
      p.vy *= 0.96;
      const scale = p.baseSize * (1 - u * 0.62);
      p.mesh.scale.set(
        Math.max(0.01, scale * 0.72),
        Math.max(0.01, scale * 1.45),
        Math.max(0.01, scale * 0.72)
      );
      p.mat.color.lerpColors(sparkColorHot, sparkColorCool, Math.min(1, u * 1.35));
      p.mat.opacity = (1 - u) * (1 - u) * 0.92;
    }

    if (!simState || !simState.initialized) {
      octocatRoot.visible = false;
      shadowMesh.visible = false;
      portalOriginObj.group.visible = false;
      portalTargetObj.group.visible = false;
      return;
    }

    const {
      x = 0,
      y = 0,
      z = 0,
      vx = 0,
      vy = 0,
      state = 'seated',
      facing = 0,
      tiltX = 0,
      tiltY = 0,
      spinZ = 0,
      squashX = 1,
      squashY = 1,
      cursorX = x,
      cursorY = y,
      perchX = x,
      perchY = y,
      groundY = y,
      wobbleAmount = 0,
      clickImpulse = 0,
      walkPhase = 0,
      jumpProgress = 0,
      portalOrigin = null,
      portalTarget = null,
      jetpackActive = false,
    } = simState;

    // Position root (CSS +y down -> Three.js -y down)
    octocatRoot.visible = true;
    octocatRoot.position.set(x, -y, z);

    // Squash & stretch (never exact 0; hide cleanly when scaled out for teleport)
    const sx = Math.max(0.001, squashX);
    const sy = Math.max(0.001, squashY);
    const sz = Math.max(0.001, (sx + sy) * 0.5);
    characterPivot.scale.set(
      sx * CHARACTER_SCALE,
      sy * CHARACTER_SCALE,
      sz * CHARACTER_SCALE
    );
    characterPivot.visible = !(squashX < 0.015 && squashY < 0.015);

    // Pivot near seat when perched, center-of-mass when airborne/walking
    const targetPivotY = (state === 'seated' || state === 'wobble') ? 2 : 22;
    smoothPivotY = THREE.MathUtils.lerp(smoothPivotY, targetPivotY, Math.min(1, dt * 12));
    spinPivot.position.y = smoothPivotY;
    bodyOffset.position.y = -smoothPivotY;

    // Orientation (facing + tiltY + tiltX + CSS spinZ sign inversion)
    const clampedFacing = THREE.MathUtils.clamp(facing, -1, 1);
    const facingStrength = state === 'seated' ? 0.14 : (state === 'walk' || state === 'fly' ? 0.46 : 0.28);
    const facingYaw = clampedFacing * facingStrength;
    spinPivot.rotation.set(
      tiltX || 0,
      facingYaw + (tiltY || 0),
      -(spinZ || 0)
    );

    // Expressive head tilt (counters slight Slayer Dash lean so eyes stay forward)
    if (state === 'stunned') {
      headGroup.rotation.set(0.12, Math.sin(elapsedTime * 7) * 0.14, 0.22 + Math.sin(elapsedTime * 11) * 0.12);
    } else if (state === 'walk') {
      headGroup.rotation.set(-0.14, 0, Math.sin(walkPhase) * 0.06);
    } else if (state === 'wobble') {
      headGroup.rotation.set(-0.08, 0, Math.sin(elapsedTime * 15) * 0.09);
    } else if (state === 'fly') {
      headGroup.rotation.set(-0.16, 0, 0);
    } else {
      headGroup.rotation.set(
        Math.sin(elapsedTime * 2.3) * 0.035,
        clampedFacing * 0.08,
        Math.sin(elapsedTime * 1.6) * 0.03
      );
    }

    // Expressions, eyes, eyebrows & emotion props
    const isStunned = state === 'stunned';
    const isHappyBurst = !isStunned && state === 'seated' && clickImpulse > 0.25;
    eyeLeft.normalEye.visible = !isStunned && !isHappyBurst;
    eyeRight.normalEye.visible = !isStunned && !isHappyBurst;
    eyeLeft.happyEye.visible = isHappyBurst;
    eyeRight.happyEye.visible = isHappyBurst;
    eyeLeft.dizzyGroup.visible = isStunned;
    eyeRight.dizzyGroup.visible = isStunned;

    setMouthExpression(state);
    updateEyebrows(state, clickImpulse, elapsedTime);
    if (!isStunned && !isHappyBurst) updateBlinkAndSquint(state, dt);

    // Sweatdrop during wobble / falling
    const showSweat = state === 'wobble' || state === 'falling';
    sweatDrop.visible = showSweat;
    if (showSweat) {
      const slide = (elapsedTime * 2.2) % 1;
      sweatDrop.position.y = 5.8 - slide * 2.8;
    }

    // Orbiting dizzy stars during stunned
    dizzyStarsGroup.visible = isStunned;
    if (isStunned) {
      for (let i = 0; i < dizzyStars.length; i++) {
        const s = dizzyStars[i];
        const a = elapsedTime * 4.6 + s.phase;
        s.obj.position.set(Math.cos(a) * 14.5, Math.sin(a * 2) * 1.8, Math.sin(a) * 9.5);
        s.obj.rotation.z += dt * 4.0;
      }
    }

    // Tight iris tracking toward cursor (kept neatly inside sclera bounds)
    const dx = cursorX - x;
    const dy = cursorY - (y - 30);
    const dist = Math.hypot(dx, dy) || 1;
    const trackGain = state === 'seated' ? 0.42 : 1.0;
    const targetGazeX = THREE.MathUtils.clamp(dx / Math.max(80, dist), -1, 1) * 0.56 * trackGain;
    const targetGazeY = THREE.MathUtils.clamp(-dy / Math.max(80, dist), -1, 1) * 0.36 * trackGain;
    smoothGazeX = THREE.MathUtils.lerp(smoothGazeX, targetGazeX, Math.min(1, dt * 10));
    smoothGazeY = THREE.MathUtils.lerp(smoothGazeY, targetGazeY, Math.min(1, dt * 10));
    eyeLeft.pupilGroup.position.set(smoothGazeX, smoothGazeY, 0);
    eyeRight.pupilGroup.position.set(smoothGazeX, smoothGazeY, 0);

    // Katana draw state: unsheathed during fly, jump, or click flash
    const swordDrawn = state === 'fly' || state === 'jump' || clickImpulse > 0.15;
    katanaHandGroup.visible = swordDrawn;
    katanaBackHilt.visible = !swordDrawn;

    // Articulated pose, Demon Slayer Dash, haori & Hanafuda earring physics
    updatePoseAndCloth(state, vx, vy, walkPhase, jumpProgress, wobbleAmount, clickImpulse, elapsedTime);

    // Flame Breathing / Chakra Flight Aura & fire-diamond embers
    auraGroup.visible = Boolean(jetpackActive);
    if (jetpackActive && characterPivot.visible) {
      for (let i = 0; i < flameMeshes.length; i++) {
        const f = flameMeshes[i];
        const flicker = 0.82 + 0.32 * Math.sin(elapsedTime * 40 + f.phase) + 0.14 * Math.cos(elapsedTime * 64 + i);
        f.outer.scale.set(0.9 + flicker * 0.16, flicker, 0.9 + flicker * 0.16);
        f.inner.scale.set(0.88 + flicker * 0.12, flicker * 0.96, 0.88 + flicker * 0.12);
      }
      chakraRingOuter.rotation.z += dt * 5.2;
      chakraRingInner.rotation.z -= dt * 7.4;

      sparkSpawnAccum += dt;
      if (sparkSpawnAccum >= 0.022) {
        sparkSpawnAccum = 0;
        octocatRoot.updateMatrixWorld(true);
        const pickTip = swordDrawn && Math.random() < 0.32;
        if (pickTip) {
          bladeTipAnchor.getWorldPosition(tmpWorldPos);
        } else {
          auraAnchors[Math.floor(Math.random() * auraAnchors.length)].getWorldPosition(tmpWorldPos);
        }
        spawnSpark(tmpWorldPos, vx, vy);
      }
    } else {
      sparkSpawnAccum = 0;
    }

    // Hinokami Flame Wheel portals & fiery slash crescents
    updatePortal(portalOriginObj, portalOrigin, elapsedTime, dt);
    updatePortal(portalTargetObj, portalTarget, elapsedTime, dt);

    // Contact shadow anchored near perch or projected on groundY
    const usePerch = state === 'seated' || state === 'wobble' || state === 'teleport_in';
    const baseShadowY = usePerch ? perchY : groundY;
    const baseShadowX = (state === 'seated' || state === 'wobble')
      ? THREE.MathUtils.lerp(perchX, x, 0.45)
      : x;
    const elevation = Math.max(0, baseShadowY - y);
    const elevScale = THREE.MathUtils.clamp(1 - elevation / 420, 0.34, 1.08);
    const bodyScaleFactor = THREE.MathUtils.clamp((sx + sy) * 0.5, 0, 1.35);
    const baseAlpha = darkMode ? 0.46 : 0.28;
    const elevAlpha = THREE.MathUtils.clamp(1 - elevation / 360, 0.12, 1);

    shadowMesh.visible = bodyScaleFactor > 0.06;
    shadowMesh.position.set(baseShadowX, -baseShadowY - 1, -6);
    shadowMesh.scale.set(elevScale * Math.max(0.25, bodyScaleFactor), elevScale * Math.max(0.25, bodyScaleFactor), 1);
    shadowMat.opacity = baseAlpha * elevAlpha * Math.min(1, bodyScaleFactor);
  }

  function render() {
    if (disposed) return;
    renderer.render(scene, camera);
  }

  function clear() {
    if (disposed) return;
    renderer.clear();
  }

  function resize(width, height, dpr) {
    if (disposed) return;
    applyViewport(width, height, dpr);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (let i = 0; i < geometries.length; i++) geometries[i].dispose();
    for (let i = 0; i < materials.length; i++) materials[i].dispose();
    for (let i = 0; i < textures.length; i++) textures[i].dispose();
    geometries.length = 0;
    materials.length = 0;
    textures.length = 0;
    renderer.dispose();
  }

  return {
    resize,
    setTheme,
    update,
    render,
    clear,
    dispose,
  };
}
