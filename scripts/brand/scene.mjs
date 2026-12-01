import * as THREE from "/three.module.js";

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
const studio = new THREE.Scene();
studio.background = new THREE.Color(0x312b46);
for (const [position, radius, color, intensity] of [
  [[-3.8, 5.5, 4], 2.5, 0xfff1fa, 4],
  [[4.5, 0.2, -1], 2.2, 0x9fe9ff, 2.6],
  [[1.2, 3.5, -5], 2.9, 0xe6a8ff, 2.2],
  [[-0.4, -5.5, 1], 3.2, 0x777bff, 2.1],
]) {
  const softbox = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 64),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      toneMapped: false,
    }),
  );
  softbox.position.set(...position);
  softbox.lookAt(0, 0, 0);
  studio.add(softbox);
}
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(studio, 0.065).texture;
scene.environmentIntensity = 0.52;
pmrem.dispose();
for (const mesh of studio.children) {
  mesh.geometry.dispose();
  mesh.material.dispose();
}

const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
camera.position.set(0, 0.9, 12.2);
camera.lookAt(0, -0.05, 0);
const key = new THREE.DirectionalLight(0xfff4fb, 2.25);
key.position.set(-3.5, 4.5, 5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.radius = 3;
key.shadow.bias = -0.0004;
Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
scene.add(key);
const fill = new THREE.DirectionalLight(0x67e8f9, 1.15);
fill.position.set(5.5, -1.8, -0.6);
scene.add(fill);
const bounce = new THREE.DirectionalLight(0x8d9aff, 0.55);
bounce.position.set(0, -4, 0.8);
scene.add(bounce);
const rim = new THREE.DirectionalLight(0xe879f9, 2.2);
rim.position.set(2.5, 2, -5);
scene.add(rim);

function gradient(stops, horizontal = false) {
  const canvas = document.createElement("canvas");
  canvas.width = horizontal ? 512 : 4;
  canvas.height = horizontal ? 4 : 256;
  const ctx = canvas.getContext("2d");
  const colors = ctx.createLinearGradient(0, 0, horizontal ? 512 : 0, horizontal ? 0 : 256);
  for (const [offset, color] of stops) colors.addColorStop(offset, color);
  ctx.fillStyle = colors;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const radius = 1.55;
const surfaces = {
  perla: {
    stops: [[0, "#e6defe"], [0.2, "#9b83f3"], [0.52, "#4c3fd6"], [1, "#292880"]],
    roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.24,
    iridescence: 0.5, iridescenceIOR: 1.6, iridescenceThicknessRange: [220, 480],
    sheen: 0.7, sheenRoughness: 0.35, sheenColor: new THREE.Color("#7dd3fc"),
  },
  vidrio: {
    stops: [[0, "#e9e4ff"], [0.35, "#a78bfa"], [0.7, "#5b4fe0"], [1, "#2a2470"]],
    roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.06,
    transmission: 0.32, thickness: 2.4, ior: 1.42, iridescence: 0.35,
    emissive: new THREE.Color("#5b46c9"), emissiveIntensity: 0.4,
  },
  ceramica: {
    stops: [[0, "#c9bafb"], [0.26, "#8a72ec"], [0.6, "#4535c9"], [1, "#16224f"]],
    roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.45,
    sheen: 0.45, sheenRoughness: 0.55, sheenColor: new THREE.Color("#5eead4"),
  },
};

function createOrb(concept) {
  const root = new THREE.Group();
  const { stops, ...surface } = surfaces[concept];
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 160, 120),
    new THREE.MeshPhysicalMaterial({ ...surface, map: gradient(stops), envMapIntensity: 0.6 }),
  );
  sphere.castShadow = concept !== "vidrio";
  sphere.receiveShadow = true;
  root.add(sphere);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.38, 0.105, 48, 400),
    new THREE.MeshPhysicalMaterial({
      map: gradient([[0,"#22d3ee"], [0.28,"#6366f1"], [0.5,"#d946ef"], [0.72,"#6366f1"], [1,"#22d3ee"]], true),
      roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12,
      emissive: new THREE.Color("#6d28d9"), emissiveIntensity: 0.18, iridescence: 0.3,
    }),
  );
  ring.rotation.set(Math.PI / 2 + 0.22, 0, 0.24, "ZXY");
  ring.position.y = -0.18;
  ring.scale.z = 0.42;
  ring.castShadow = true;
  ring.receiveShadow = true;
  root.add(ring);

  const eyes = new THREE.Group();
  const eyeMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#f4fdff"), emissive: new THREE.Color("#cffafe"),
    emissiveIntensity: 0.55, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12,
  });
  root.add(eyes);
  return { root, sphere, ring, eyes, eyeMaterial };
}

function setEyes({ eyes, eyeMaterial }, [gx, gy], blink) {
  for (const eye of eyes.children) eye.geometry.dispose();
  eyes.clear();
  const thickness = 0.05 * (1 - blink * 0.35);
  for (const side of [-1, 1]) {
    const cx = side * 0.27 + gx * 0.14;
    const cy = 0.07 + gy * 0.09;
    const points = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24 - 0.5;
      const theta = cx + t * 0.24;
      const phi = cy + 0.085 * (1 - blink) * (1 - 4 * t * t);
      const r = radius + 0.012;
      return new THREE.Vector3(r * Math.sin(theta) * Math.cos(phi), r * Math.sin(phi), r * Math.cos(theta) * Math.cos(phi));
    });
    const arc = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, thickness, 16, false);
    eyes.add(new THREE.Mesh(arc, eyeMaterial));
    for (const point of [points[0], points.at(-1)]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(thickness, 16, 12), eyeMaterial);
      cap.position.copy(point);
      eyes.add(cap);
    }
  }
}

const front = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const back = front.clone().negate();

window.renderOrb = ({ concept, size, yaw, pitch, gaze, blink, breath }, passes) => {
  renderer.setSize(size, size);
  const orb = createOrb(concept);
  const { root, sphere, ring, eyes, eyeMaterial } = orb;
  root.rotation.set(pitch, yaw, 0);
  root.scale.setScalar(1 + breath * 0.012);
  scene.add(root);
  setEyes(orb, gaze, blink);

  try {
    // Conserva la misma sombra de contacto en todos los pases.
    renderer.shadowMap.autoUpdate = true;
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = false;

    const images = {};
    for (const { name, layer, blink: openness = blink, gaze: direction = gaze } of passes) {
      if (layer === "eyes" || layer === "full") setEyes(orb, direction, openness);
      ring.visible = layer === "full" || layer.startsWith("ring-");
      ring.material.clippingPlanes = layer === "ring-front" ? [front] : layer === "ring-back" ? [back] : [];
      eyes.visible = layer === "full" || layer === "eyes";
      sphere.visible = layer !== "ring-back";
      sphere.material.colorWrite = layer === "full" || layer === "body";
      renderer.render(scene, camera);
      images[name] = renderer.domElement.toDataURL("image/png").split(",")[1];
    }
    return images;
  } finally {
    scene.remove(root);
    root.traverse((object) => {
      if (object.isMesh) object.geometry.dispose();
    });
    for (const material of [sphere.material, ring.material, eyeMaterial]) {
      material.map?.dispose();
      material.dispose();
    }
  }
};

const gl = renderer.getContext();
const debug = gl.getExtension("WEBGL_debug_renderer_info");
window.orbRenderer = {
  three: THREE.REVISION,
  gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
};
