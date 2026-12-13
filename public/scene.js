/* 3D 무대 (고퀄리티 버전)
 * 도서관 홀 + 샹들리에 + 원형 게임 테이블 + 슬롯머신 + 캐릭터 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const FONT = '"Black Han Sans", "Noto Sans KR", sans-serif';
const V2 = (x, y) => new THREE.Vector2(x, y);
const GLYPHS = 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎΑΒΓΔΘΛΞΠΣΦΨΩABCDEFGHIJKLMNOPQRSTUVWXYZ';
const rand = (a, b) => a + Math.random() * (b - a);

// 지금 제시어 사전의 그림 문자 (글자 → 이미지)
let glyphImgs = new Map();
const glyphImg = (ch) => {
  const img = glyphImgs.get(ch);
  return img && img.complete && img.naturalWidth ? img : null;
};

export function createScene(canvas, opts = {}) {
  let high = opts.quality !== 'low';

  // ================= 렌더러 =================
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0912);
  scene.fog = new THREE.FogExp2(0x0d0912, 0.028);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
  const camTarget = new THREE.Vector3(0, 3.1, 0);
  const camLook = camTarget.clone();

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.5, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ================= 재질 =================
  const M = {
    gold: new THREE.MeshStandardMaterial({ color: 0xd9a845, metalness: 1, roughness: 0.26, envMapIntensity: 1.3 }),
    darkGold: new THREE.MeshStandardMaterial({ color: 0x8a6320, metalness: 1, roughness: 0.4 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xd8d8e0, metalness: 1, roughness: 0.18, envMapIntensity: 0.9 }),
    lacquer: new THREE.MeshPhysicalMaterial({ color: 0x9c1426, roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06 }),
    lacquerDark: new THREE.MeshPhysicalMaterial({ color: 0x4a0a14, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.1 }),
    black: new THREE.MeshPhysicalMaterial({ color: 0x07060a, roughness: 0.15, clearcoat: 1 }),
    wood: new THREE.MeshPhysicalMaterial({ map: woodTexture('#5b321a'), roughness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.25 }),
    woodDark: new THREE.MeshPhysicalMaterial({ map: woodTexture('#33190c'), roughness: 0.5, clearcoat: 0.5 }),
    velvet: new THREE.MeshPhysicalMaterial({ color: 0x5a0f22, roughness: 0.85, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xff6a8a) }),
    marble: new THREE.MeshStandardMaterial({ map: marbleTexture('#e8e1d4', '#b9ab95'), roughness: 0.22 }),
    skin: new THREE.MeshPhysicalMaterial({ color: 0xffdcc4, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffb3a0) }),
    eyeWhite: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, clearcoat: 1 }),
    iris: new THREE.MeshPhysicalMaterial({ color: 0x241433, roughness: 0.05, clearcoat: 1 }),
    glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    blush: new THREE.MeshBasicMaterial({ color: 0xff8fa8, transparent: true, opacity: 0.55, depthWrite: false }),
    mouth: new THREE.MeshStandardMaterial({ color: 0x6b1f2e, roughness: 0.6 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xf6ecd2, roughness: 0.9 }),
    candle: new THREE.MeshStandardMaterial({ color: 0xfaf3e3, roughness: 0.6 }),
    flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 0.8) })
  };

  // ================= 조명 =================
  scene.add(new THREE.HemisphereLight(0x9c86ff, 0x2a160c, 0.35));
  const key = new THREE.SpotLight(0xfff0d8, 190, 40, Math.PI / 5.2, 0.5, 1.6);
  key.position.set(0, 16, 3);
  key.target.position.set(0, 2, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const rimL = new THREE.PointLight(0x6a4cff, 55, 30, 1.6);
  rimL.position.set(-9, 6, -7);
  const rimR = new THREE.PointLight(0x2ec5ff, 35, 30, 1.6);
  rimR.position.set(9, 5, -6);
  const front = new THREE.PointLight(0xffa25c, 30, 30, 1.6);
  front.position.set(0, 6, 11);
  scene.add(rimL, rimR, front);

  // 차례 표시 스포트라이트
  const turnSpot = new THREE.SpotLight(0xffe39a, 0, 16, Math.PI / 10, 0.6, 1.2);
  turnSpot.position.set(0, 12, 0);
  scene.add(turnSpot, turnSpot.target);

  // ================= 홀 (바닥·러그·책장·기둥) =================
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 96), new THREE.MeshStandardMaterial({
    map: floorTexture(), roughness: 0.18, metalness: 0.05, envMapIntensity: 0.6
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const rug = new THREE.Mesh(new THREE.CircleGeometry(8.3, 128), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 0.95 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.012;
  rug.receiveShadow = true;
  scene.add(rug);

  // 둥근 책장 벽
  const shelfTex = bookshelfTexture();
  shelfTex.wrapS = THREE.RepeatWrapping;
  shelfTex.repeat.set(7, 1);
  const shelfWall = new THREE.Mesh(
    new THREE.CylinderGeometry(19, 19, 11, 96, 1, true),
    new THREE.MeshStandardMaterial({ map: shelfTex, side: THREE.BackSide, roughness: 0.8 })
  );
  shelfWall.position.y = 5.5;
  scene.add(shelfWall);
  for (let i = 0; i <= 4; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(18.85, 0.09, 6, 160), M.woodDark);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.3 + i * 2.6;
    scene.add(ring);
  }

  // 대리석 기둥
  const colProfile = [V2(0, 0), V2(0.9, 0), V2(0.9, 0.25), V2(0.75, 0.32), V2(0.75, 0.42), V2(0.62, 0.55),
    V2(0.55, 0.7), V2(0.5, 8.6), V2(0.62, 8.75), V2(0.72, 8.95), V2(0.95, 9.1), V2(0.95, 9.35), V2(0, 9.35)];
  const colGeo = new THREE.LatheGeometry(colProfile, 40);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.31;
    const col = new THREE.Mesh(colGeo, M.marble);
    col.position.set(Math.cos(a) * 15, 0, Math.sin(a) * 15);
    col.castShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.05, 8, 40), M.gold);
    band.rotation.x = Math.PI / 2;
    band.position.set(col.position.x, 8.45, col.position.z);
    scene.add(col, band);
  }

  // ================= 샹들리에 =================
  const chandelier = new THREE.Group();
  chandelier.position.y = 11.2;
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4, 8), M.darkGold);
  chain.position.y = 2;
  const chBody = new THREE.Mesh(new THREE.LatheGeometry([V2(0, -1.1), V2(0.18, -1.0), V2(0.35, -0.6), V2(0.22, -0.3), V2(0.45, 0), V2(0.2, 0.3), V2(0, 0.35)], 32), M.gold);
  const chRing = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.06, 10, 64), M.gold);
  chRing.rotation.x = Math.PI / 2;
  chRing.position.y = -0.55;
  chandelier.add(chain, chBody, chRing);
  const flames = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const x = Math.cos(a) * 1.6, z = Math.sin(a) * 1.6;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.07, 0.12, 16), M.gold);
    cup.position.set(x, -0.48, z);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.35, 12), M.candle);
    c.position.set(x, -0.25, z);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), M.flame);
    f.scale.y = 1.8;
    f.position.set(x, -0.02, z);
    chandelier.add(cup, c, f);
    flames.push(f);
  }
  const crystalMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0, metalness: 0, transmission: 0.6, thickness: 0.2, ior: 1.6, transparent: true, opacity: 0.8 });
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), crystalMat);
    cr.scale.y = 2.2;
    cr.position.set(Math.cos(a) * 1.25, -0.9, Math.sin(a) * 1.25);
    chandelier.add(cr);
  }
  const chLight = new THREE.PointLight(0xffb866, 40, 18, 1.5);
  chLight.position.y = -0.4;
  chandelier.add(chLight);
  scene.add(chandelier);

  // ================= 테이블 =================
  const TABLE_TOP = 1.92;
  const table = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.LatheGeometry([
    V2(0, 1.6), V2(4.25, 1.6), V2(4.45, 1.64), V2(4.58, 1.72), V2(4.62, 1.8), V2(4.58, 1.88),
    V2(4.42, 1.94), V2(4.12, 1.95), V2(4.08, 1.9)
  ], 128), M.wood);
  rim.castShadow = true;
  rim.receiveShadow = true;
  const feltTop = new THREE.Mesh(new THREE.CircleGeometry(4.1, 128), new THREE.MeshStandardMaterial({ map: feltTexture(), roughness: 1 }));
  feltTop.rotation.x = -Math.PI / 2;
  feltTop.position.y = 1.905;
  feltTop.receiveShadow = true;
  const inlay = new THREE.Mesh(new THREE.TorusGeometry(4.12, 0.035, 8, 160), M.gold);
  inlay.rotation.x = Math.PI / 2;
  inlay.position.y = 1.93;
  const pedestal = new THREE.Mesh(new THREE.LatheGeometry([
    V2(0, 0), V2(1.9, 0), V2(1.95, 0.08), V2(1.7, 0.22), V2(1.15, 0.35), V2(0.7, 0.55), V2(0.5, 0.8),
    V2(0.62, 0.95), V2(0.48, 1.05), V2(0.42, 1.25), V2(0.75, 1.45), V2(1.3, 1.58), V2(0, 1.6)
  ], 64), M.wood);
  pedestal.castShadow = true;
  const pedRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.04, 8, 48), M.gold);
  pedRing.rotation.x = Math.PI / 2;
  pedRing.position.y = 0.95;
  table.add(rim, feltTop, inlay, pedestal, pedRing);
  const studGeo = new THREE.SphereGeometry(0.045, 10, 10);
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const s = new THREE.Mesh(studGeo, M.gold);
    s.position.set(Math.cos(a) * 4.6, 1.8, Math.sin(a) * 4.6);
    table.add(s);
  }
  scene.add(table);

  // ================= 슬롯머신 =================
  const machine = new THREE.Group();
  machine.position.set(0, TABLE_TOP, -0.2);
  machine.scale.setScalar(0.9);
  scene.add(machine);
  const shadowAll = (o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });

  // 받침
  const plinth = new THREE.Mesh(new RoundedBoxGeometry(5.6, 0.45, 2.0, 4, 0.1), M.woodDark);
  plinth.position.y = 0.225;
  const plinthTrim = new THREE.Mesh(new RoundedBoxGeometry(5.7, 0.07, 2.1, 2, 0.03), M.gold);
  plinthTrim.position.y = 0.45;
  machine.add(plinth, plinthTrim);

  // 몸체
  const body = new THREE.Mesh(new RoundedBoxGeometry(5.0, 3.0, 1.4, 6, 0.16), M.lacquer);
  body.position.y = 1.95;
  machine.add(body);
  for (const sx of [-1, 1]) {
    const pillarL = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.0, 20), M.chrome);
    pillarL.position.set(sx * 2.48, 1.95, 0.66);
    const sidePanel = new THREE.Mesh(new RoundedBoxGeometry(0.08, 2.5, 1.1, 3, 0.03), M.gold);
    sidePanel.position.set(sx * 2.52, 1.95, 0);
    machine.add(pillarL, sidePanel);
    // 옆면 스피커 구멍
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), M.black);
      h.position.set(sx * 2.565, 1.4 + r * 0.25, -0.25 + c * 0.25);
      h.rotation.y = sx * Math.PI / 2;
      machine.add(h);
    }
  }

  // 아치 간판
  const W = 2.5, H = 1.5;
  const arch = new THREE.Shape();
  arch.moveTo(-W, 0); arch.lineTo(-W, 0.3);
  arch.quadraticCurveTo(-W, H, 0, H);
  arch.quadraticCurveTo(W, H, W, 0.3);
  arch.lineTo(W, 0); arch.lineTo(-W, 0);
  const archGeo = new THREE.ExtrudeGeometry(arch, { depth: 1.0, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 5, curveSegments: 48 });
  archGeo.translate(0, 0, -0.5);
  const marquee = new THREE.Mesh(archGeo, M.lacquer);
  marquee.position.y = 3.45;
  machine.add(marquee);
  const inner = new THREE.Shape();
  const w2 = 2.05, h2 = 1.15;
  inner.moveTo(-w2, 0.15); inner.lineTo(-w2, 0.35);
  inner.quadraticCurveTo(-w2, h2, 0, h2);
  inner.quadraticCurveTo(w2, h2, w2, 0.35);
  inner.lineTo(w2, 0.15); inner.lineTo(-w2, 0.15);
  const signBack = new THREE.Mesh(new THREE.ExtrudeGeometry(inner, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.05, bevelSegments: 3, curveSegments: 48 }), M.gold);
  signBack.position.set(0, 3.45, 0.55);
  const signFace = new THREE.Mesh(new THREE.ShapeGeometry(inner, 48), M.black);
  signFace.position.set(0, 3.45, 0.64);
  machine.add(signBack, signFace);
  const signText = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: neonSignTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  signText.position.set(0, 4.03, 0.66);
  machine.add(signText);

  // 전구들 (간판 테두리 + 화면 위아래)
  const bulbs = [];
  const bulbGeo = new THREE.SphereGeometry(0.075, 14, 14);
  const addBulb = (x, y, z) => {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffe9b0, emissive: 0xffb340, emissiveIntensity: 0.3, roughness: 0.2 });
    const b = new THREE.Mesh(bulbGeo, mat);
    b.position.set(x, y, z);
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.05, 10), M.gold);
    socket.rotation.x = Math.PI / 2;
    socket.position.set(x, y, z - 0.05);
    machine.add(b, socket);
    bulbs.push(b);
  };
  const qb = (p0, p1, p2, t) => p0 * (1 - t) * (1 - t) + 2 * p1 * (1 - t) * t + p2 * t * t;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    addBulb(qb(-W, -W, 0, t) * 0.93, 3.45 + qb(0.3, H, H, t) * 0.93 + 0.02, 0.6);
  }
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    addBulb(qb(0, W, W, t) * 0.93, 3.45 + qb(H, H, 0.3, t) * 0.93 + 0.02, 0.6);
  }
  for (let i = 0; i < 14; i++) {
    const x = -2.15 + i * (4.3 / 13);
    addBulb(x, 3.45 - 0.08, 0.76);
    addBulb(x, 0.88, 0.76);
  }

  // 경광등
  const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.12, 24), M.chrome);
  beaconBase.position.set(0, 3.45 + H + 0.13, 0);
  const beaconMat = new THREE.MeshPhysicalMaterial({ color: 0xffa020, emissive: 0xff7a00, emissiveIntensity: 0.2, roughness: 0.1, transmission: 0.3, transparent: true, opacity: 0.9 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), beaconMat);
  beacon.position.set(0, 3.45 + H + 0.19, 0);
  const beaconLight = new THREE.SpotLight(0xff9a30, 0, 14, Math.PI / 7, 0.5, 1);
  beaconLight.position.set(0, 3.45 + H + 0.35, 0);
  const beaconTarget = new THREE.Object3D();
  machine.add(beaconBase, beacon, beaconLight, beaconTarget);
  beaconLight.target = beaconTarget;

  // 릴 창 (검은 배경 + 크롬 프레임 + 유리)
  const REEL_Y = 2.15;
  const windowBack = new THREE.Mesh(new THREE.PlaneGeometry(4.55, 2.3), new THREE.MeshStandardMaterial({ color: 0x050308, roughness: 0.9 }));
  windowBack.position.set(0, REEL_Y, 0.705);
  machine.add(windowBack);
  const frameBars = [
    [4.85, 0.16, 0, 1.23], [4.85, 0.16, 0, -1.23], [0.16, 2.62, -2.36, 0], [0.16, 2.62, 2.36, 0]
  ];
  for (const [w, h, x, y] of frameBars) {
    const bar = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.18, 3, 0.06), M.chrome);
    bar.position.set(x, REEL_Y + y, 0.76);
    machine.add(bar);
  }
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(4.55, 2.3), new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.05, envMapIntensity: 0.6, depthWrite: false
  }));
  glass.position.set(0, REEL_Y, 0.83);
  const glare = new THREE.Mesh(new THREE.PlaneGeometry(4.55, 2.3), new THREE.MeshBasicMaterial({ map: glareTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.16 }));
  glare.position.set(0, REEL_Y, 0.835);
  machine.add(glass, glare);
  const reelGroup = new THREE.Group();
  reelGroup.position.set(0, REEL_Y, 0.72);
  machine.add(reelGroup);

  // 조작판 + 버튼
  const panel = new THREE.Group();
  panel.position.set(0, 0.62, 0.86);
  panel.rotation.x = 0.45;
  const panelBox = new THREE.Mesh(new RoundedBoxGeometry(4.7, 0.14, 0.7, 3, 0.05), M.lacquerDark);
  panel.add(panelBox);
  const btnColors = [0xff3045, 0xffc21a, 0x2ee06a, 0x2aa4ff, 0xc04bff];
  const buttons = [];
  btnColors.forEach((c, i) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 24), M.chrome);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.17, 0.1, 24), new THREE.MeshPhysicalMaterial({ color: c, emissive: c, emissiveIntensity: 0.25, clearcoat: 1, roughness: 0.2 }));
    const x = -1.6 + i * 0.8;
    ring.position.set(x, 0.08, 0);
    cap.position.set(x, 0.13, 0);
    panel.add(ring, cap);
    buttons.push(cap);
  });
  machine.add(panel);

  // 코인 트레이
  const tray = new THREE.Group();
  tray.position.set(0, 0.5, 0.95);
  const trayBottom = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.06, 0.55, 2, 0.02), M.chrome);
  const trayLip = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.22, 0.06, 2, 0.02), M.chrome);
  trayLip.position.set(0, 0.08, 0.25);
  const traySideL = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.22, 0.55, 2, 0.02), M.chrome);
  traySideL.position.set(-0.88, 0.08, 0);
  const traySideR = traySideL.clone();
  traySideR.position.x = 0.88;
  tray.add(trayBottom, trayLip, traySideL, traySideR);
  for (let i = 0; i < 9; i++) {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.025, 20), M.gold);
    coin.position.set(rand(-0.7, 0.7), 0.05 + Math.random() * 0.03, rand(-0.15, 0.15));
    coin.rotation.set(rand(-0.2, 0.2), 0, rand(-0.2, 0.2));
    tray.add(coin);
  }
  machine.add(tray);

  // 레버
  const leverHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.35, 24), M.chrome);
  leverHousing.rotation.z = Math.PI / 2;
  leverHousing.position.set(2.72, 2.0, 0.1);
  const leverArm = new THREE.Group();
  leverArm.position.set(2.92, 2.0, 0.1);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.6, 12), M.chrome);
  shaft.position.y = 0.8;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.24, 28, 28), new THREE.MeshPhysicalMaterial({ color: 0xe0102a, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 }));
  knob.position.y = 1.65;
  leverArm.add(shaft, knob);
  machine.add(leverHousing, leverArm);
  shadowAll(machine);
  glass.castShadow = glare.castShadow = signText.castShadow = false;

  // ================= 자리 (의자 + 캐릭터) =================
  const SEATS = 8;
  const R = 6.0;
  const seatPos = [];
  for (let i = 0; i < SEATS; i++) {
    // i가 커질수록 위에서 봤을 때 시계방향 (화면 아래 → 왼쪽 → 위 → 오른쪽)
    const a = (i + 0.5) * (Math.PI * 2 / SEATS);
    seatPos.push(new THREE.Vector3(-R * Math.sin(a), 0, R * Math.cos(a)));
  }
  for (const p of seatPos) {
    const chair = buildChair(M);
    chair.position.copy(p);
    chair.lookAt(0, 0, 0);
    scene.add(chair);
  }

  // 차례 표시: 바닥 룬 원 + 빛기둥
  const runeRing = new THREE.Mesh(new THREE.CircleGeometry(1.5, 64), new THREE.MeshBasicMaterial({
    map: runeTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(1.6, 1.3, 0.6)
  }));
  runeRing.rotation.x = -Math.PI / 2;
  runeRing.position.y = 0.03;
  runeRing.visible = false;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.45, 9, 40, 1, true), new THREE.MeshBasicMaterial({
    map: beamTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, color: 0xffd98a, opacity: 0.55
  }));
  beam.position.y = 4.5;
  beam.visible = false;
  scene.add(runeRing, beam);

  const avatars = new Map();
  let turnId = null;

  function setPlayers(players, myId) {
    const ids = new Set(players.map((p) => p.id));
    for (const [id, a] of avatars) {
      if (!ids.has(id)) { scene.remove(a.root); avatars.delete(id); }
    }
    players.forEach((p, i) => {
      let a = avatars.get(p.id);
      if (a && (a.seat !== i || a.color !== p.color)) { scene.remove(a.root); avatars.delete(p.id); a = null; }
      if (!a) {
        a = buildAvatar(p, i, M);
        a.root.position.copy(seatPos[i]);
        a.root.lookAt(0, 0, 0);
        scene.add(a.root);
        avatars.set(p.id, a);
      }
      const isMe = p.id === myId;
      if (a.score !== p.score || a.name !== p.name || a.isMe !== isMe) {
        if (a.label) a.root.remove(a.label);
        a.label = makeLabel(p.name, p.score, p.color, isMe);
        a.label.position.y = 4.35;
        a.root.add(a.label);
        a.score = p.score;
        a.name = p.name;
        a.isMe = isMe;
      }
    });
    setTurn(turnId);
  }

  function setTurn(id) {
    turnId = id;
    const a = id ? avatars.get(id) : null;
    runeRing.visible = beam.visible = !!a;
    if (a) {
      runeRing.position.x = beam.position.x = a.root.position.x;
      runeRing.position.z = beam.position.z = a.root.position.z;
      turnSpot.position.set(a.root.position.x * 0.8, 12, a.root.position.z * 0.8);
      turnSpot.target.position.copy(a.root.position);
    }
    for (const [pid, av] of avatars) av.bookGlow.material.opacity = pid === id ? 1 : 0;
  }
  function jump(id) { const a = avatars.get(id); if (a) a.jump = 1; }
  let fever = false;
  let feverWas = false;
  function setFever(on) { fever = !!on; }
  /** 리액션: 각자 다른 동작 + 머리 위 이모지 */
  function react(id, type) {
    const a = avatars.get(id);
    if (!a || !REACT_EMOJI[type]) return;
    a.react = { type, t: 0, dur: type === 'faint' ? 3.6 : 3.2 };
    a.emoji.material.map = emojiTexture(REACT_EMOJI[type]);
    a.emoji.material.needsUpdate = true;
    a.emoji.visible = true;
  }
  function shake(id) { const a = avatars.get(id); if (a) { a.shake = 1; a.frown = 1.6; } }

  // ================= 릴 =================
  let reels = [];
  let spinning = false;
  let spinChars = ['?'];
  let onLetter = null;
  let leverAnim = 0;
  const dividerGeo = new THREE.BoxGeometry(1, 1, 1);

  function clearReels() {
    for (const r of reels) {
      reelGroup.remove(r.mesh);
      r.tex.dispose();
      r.mesh.material.dispose();
      r.mesh.geometry.dispose();
    }
    for (const d of [...reelGroup.children]) reelGroup.remove(d);
    reels = [];
    spinning = false;
  }

  function spinWord(word, pool, per, cb) {
    clearReels();
    const letters = Array.from(word);
    const len = letters.length;
    const perRow = len <= 10 ? len : len <= 20 ? Math.ceil(len / 2) : 10;
    const rows = Math.ceil(len / perRow);
    const size = Math.min(1.05, 4.3 / perRow / 1.1, 2.1 / rows / 1.38);
    const gapX = size * 0.1;
    const gapY = size * 0.06;
    const now = performance.now();
    spinChars = pool && pool.length ? pool : ['?'];
    onLetter = cb;
    letters.forEach((ch, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const inRow = Math.min(perRow, len - row * perRow);
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 176;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 1.375), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      const x = (col - (inRow - 1) / 2) * (size + gapX);
      const y = ((rows - 1) / 2 - row) * (size * 1.375 + gapY);
      mesh.position.set(x, y, 0);
      reelGroup.add(mesh);
      // 릴 사이 크롬 칸막이
      const div = new THREE.Mesh(dividerGeo, M.chrome);
      div.scale.set(gapX * 0.6, size * 1.375 + gapY, 0.06);
      div.position.set(x + (size + gapX) / 2, y, 0.03);
      if (col < inRow - 1) reelGroup.add(div);
      const strip = Array.from({ length: 10 }, () => spinChars[Math.floor(Math.random() * spinChars.length)]);
      const r = {
        mesh, tex, canvas: c, final: ch, strip,
        stopAt: now + 900 + i * per, pos: Math.random() * 10, speed: rand(16, 22),
        state: 'spin', settleFrom: 0, settleTo: 0, settleT: 0
      };
      drawReel(r);
      reels.push(r);
    });
    spinning = true;
    leverAnim = 1;
  }

  function drawReel(r) {
    const g = r.canvas.getContext('2d');
    const Wc = r.canvas.width, Hc = r.canvas.height;
    const cell = 128;
    g.fillStyle = '#efe4cc';
    g.fillRect(0, 0, Wc, Hc);
    const base = Math.floor(r.pos);
    const frac = r.pos - base;
    const blur = r.state === 'spin';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `96px ${FONT}`;
    for (let k = -1; k <= 1; k++) {
      const idx = ((base + k) % r.strip.length + r.strip.length) % r.strip.length;
      const ch = r.strip[idx];
      const yy = Hc / 2 + (frac - k) * cell; // 위에서 아래로 굴러감
      const img = glyphImg(ch);
      if (img) {
        const sz = 96;
        g.globalAlpha = blur ? 0.6 : 1;
        g.drawImage(img, Wc / 2 - sz / 2, yy - sz / 2 + 4, sz, sz);
        if (blur) {
          g.globalAlpha = 0.22;
          g.drawImage(img, Wc / 2 - sz / 2, yy - sz / 2 - 26, sz, sz);
          g.drawImage(img, Wc / 2 - sz / 2, yy - sz / 2 + 34, sz, sz);
        }
        g.globalAlpha = 1;
        continue;
      }
      g.fillStyle = blur ? 'rgba(60,20,50,0.6)' : '#3a0d22';
      g.fillText(ch, Wc / 2, yy + 4);
      if (blur) {
        g.globalAlpha = 0.25;
        g.fillText(ch, Wc / 2, yy - 26);
        g.fillText(ch, Wc / 2, yy + 34);
        g.globalAlpha = 1;
      }
    }
    // 원통 음영
    const sh = g.createLinearGradient(0, 0, 0, Hc);
    sh.addColorStop(0, 'rgba(20,8,30,0.85)');
    sh.addColorStop(0.22, 'rgba(20,8,30,0.12)');
    sh.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    sh.addColorStop(0.78, 'rgba(20,8,30,0.12)');
    sh.addColorStop(1, 'rgba(20,8,30,0.85)');
    g.fillStyle = sh;
    g.fillRect(0, 0, Wc, Hc);
    g.strokeStyle = '#b08a3a';
    g.lineWidth = 4;
    g.strokeRect(2, 2, Wc - 4, Hc - 4);
    r.tex.needsUpdate = true;
  }

  function updateReels(dt, now) {
    if (!spinning) return;
    let done = true;
    reels.forEach((r, i) => {
      if (r.state === 'done') return;
      done = false;
      if (r.state === 'spin') {
        r.pos += r.speed * dt;
        if (now >= r.stopAt) {
          r.state = 'settle';
          r.settleFrom = r.pos;
          r.settleTo = Math.ceil(r.pos) + 2;
          r.strip[r.settleTo % r.strip.length] = r.final;
          r.settleT = 0;
        }
      } else if (r.state === 'settle') {
        r.settleT = Math.min(1, r.settleT + dt / 0.38);
        const t = r.settleT;
        const e = 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2); // 살짝 넘어갔다 돌아오는 이징
        r.pos = r.settleFrom + (r.settleTo - r.settleFrom) * e;
        if (t >= 1) {
          r.pos = r.settleTo;
          r.state = 'done';
          drawReel(r);
          if (onLetter) onLetter(i, r.final);
          return;
        }
      }
      drawReel(r);
    });
    if (done) spinning = false;
  }

  // ================= 떠다니는 글자 & 먼지 =================
  const glyphCache = new Map();
  const glyphTex = (ch) => {
    const src = glyphImgs.get(ch);
    const key = src ? ch + src.src.length + src.src.slice(-32) : ch;
    if (!glyphCache.has(key)) glyphCache.set(key, glyphTexture(ch, src));
    return glyphCache.get(key);
  };
  const glyphs = [];
  for (let i = 0; i < 46; i++) {
    const ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glyphTex(ch), color: new THREE.Color(1.2, 0.95, 0.5), transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    const a = Math.random() * Math.PI * 2;
    const rr = rand(8, 14);
    s.position.set(Math.cos(a) * rr, rand(1, 10), Math.sin(a) * rr);
    const sc = rand(0.25, 0.55);
    s.scale.set(sc, sc, 1);
    s.userData = { speed: rand(0.15, 0.4), phase: Math.random() * 10, a, rr };
    scene.add(s);
    glyphs.push(s);
  }
  function setGlyphs(chars) {
    const pool = chars && chars.length ? chars : Array.from(GLYPHS);
    for (const s of glyphs) s.material.map = glyphTex(pool[Math.floor(Math.random() * pool.length)]);
  }
  const dustGeo = new THREE.BufferGeometry();
  const dustN = 400;
  const dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    dustPos[i * 3] = rand(-12, 12);
    dustPos[i * 3 + 1] = rand(0.5, 11);
    dustPos[i * 3 + 2] = rand(-12, 12);
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: 0.05, color: 0xffd9a0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  scene.add(dust);

  // ================= 꽃가루 & 동전 =================
  const confetti = [];
  const coins = [];
  const confettiGeo = new THREE.PlaneGeometry(0.11, 0.18);
  const coinGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.025, 20);
  let sirenT = 0;
  function burst(colors) {
    const cols = colors && colors.length ? colors : ['#ffd34d', '#ff5d8f', '#4cc9f0', '#5dd879', '#b15dff'];
    const origin = new THREE.Vector3(0, TABLE_TOP + 5.2, 0.2);
    for (let i = 0; i < 220; i++) {
      const m = new THREE.Mesh(confettiGeo, new THREE.MeshStandardMaterial({
        color: cols[i % cols.length], side: THREE.DoubleSide, transparent: true, metalness: i % 5 === 0 ? 1 : 0.1, roughness: 0.4
      }));
      m.position.copy(origin);
      const a = Math.random() * Math.PI * 2;
      const s = rand(2, 6.5);
      m.userData = { v: new THREE.Vector3(Math.cos(a) * s, rand(5, 11), Math.sin(a) * s), spin: new THREE.Vector3(rand(-10, 10), rand(-10, 10), rand(-10, 10)), life: rand(2.4, 3.4) };
      scene.add(m);
      confetti.push(m);
    }
    const trayWorld = new THREE.Vector3();
    tray.getWorldPosition(trayWorld);
    for (let i = 0; i < 26; i++) {
      const c = new THREE.Mesh(coinGeo, M.gold);
      c.position.copy(trayWorld).add(new THREE.Vector3(rand(-0.5, 0.5), 0.2, 0));
      c.castShadow = true;
      c.userData = { v: new THREE.Vector3(rand(-2.2, 2.2), rand(3, 6), rand(1.2, 3.2)), spin: rand(8, 20), life: 3.2 };
      scene.add(c);
      coins.push(c);
    }
    sirenT = 3;
  }

  // ================= 크기 · 품질 =================
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = high ? Math.min(window.devicePixelRatio, 2) : 1;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function setQuality(q) {
    high = q !== 'low';
    renderer.shadowMap.enabled = high;
    key.castShadow = high;
    scene.traverse((o) => { if (o.material && !Array.isArray(o.material)) o.material.needsUpdate = true; });
    resize();
  }
  window.addEventListener('resize', resize);
  setQuality(high ? 'high' : 'low');

  // ================= 루프 =================
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    const now = performance.now();

    // 카메라
    const far = camera.aspect < 1 ? 1.5 : camera.aspect < 1.4 ? 1.15 : 1;
    camera.position.set(Math.sin(t * 0.09) * 1.6, 10.8 * far, 15.2 * far);
    const ta = turnId && avatars.get(turnId);
    tmp.copy(camTarget);
    if (ta) tmp.lerp(ta.root.position, 0.12).setY(camTarget.y);
    camLook.lerp(tmp, Math.min(1, dt * 2));
    camera.lookAt(camLook);

    updateReels(dt, now);

    // 피버 타임 조명
    if (fever) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 6);
      rimL.color.setHSL((t * 0.15) % 1, 1, 0.55);
      rimR.color.setHSL((t * 0.15 + 0.5) % 1, 1, 0.55);
      rimL.intensity = 90 + pulse * 60;
      rimR.intensity = 70 + pulse * 50;
      front.color.set(0xff4020);
      front.intensity = 40 + pulse * 30;
      key.color.setHSL(0.04, 0.6, 0.75);
    } else if (feverWas) {
      rimL.color.set(0x6a4cff); rimL.intensity = 55;
      rimR.color.set(0x2ec5ff); rimR.intensity = 35;
      front.color.set(0xffa25c); front.intensity = 30;
      key.color.set(0xfff0d8);
    }
    feverWas = fever;

    // 전구
    const chase = Math.floor(t * (fever ? 22 : 14));
    bulbs.forEach((b, i) => {
      let on;
      if (sirenT > 0) on = Math.floor(t * 8) % 2 === 0;
      else if (spinning || fever) on = (i + chase) % 3 === 0;
      else on = Math.sin(t * 1.6 + i * 0.45) > 0.2;
      const target = on ? 3.2 : 0.25;
      b.material.emissiveIntensity += (target - b.material.emissiveIntensity) * Math.min(1, dt * 18);
    });
    buttons.forEach((btn, i) => { btn.material.emissiveIntensity = 0.2 + (spinning ? Math.max(0, Math.sin(t * 9 + i)) * 1.5 : 0.15); });

    // 경광등
    if (sirenT > 0) {
      sirenT -= dt;
      beaconMat.emissiveIntensity = 3;
      beaconLight.intensity = 80;
      beaconTarget.position.set(Math.cos(t * 7) * 6, 3.45, Math.sin(t * 7) * 6);
    } else if (fever) {
      beaconMat.emissiveIntensity = 2.5;
      beaconLight.intensity = 60;
      beaconTarget.position.set(Math.cos(t * 5) * 6, 3.45, Math.sin(t * 5) * 6);
    } else {
      beaconMat.emissiveIntensity = spinning ? 1.2 + Math.sin(t * 12) : 0.25;
      beaconLight.intensity = 0;
    }

    // 레버
    if (leverAnim > 0) {
      leverAnim = Math.max(0, leverAnim - dt * 1.5);
      leverArm.rotation.x = Math.sin(leverAnim * Math.PI) * 1.25;
    }

    // 샹들리에 촛불
    flames.forEach((f, i) => { f.scale.set(1 + Math.sin(t * 13 + i) * 0.12, 1.8 + Math.sin(t * 17 + i * 2) * 0.3, 1); });
    chLight.intensity = 36 + Math.sin(t * 11) * 4 + Math.sin(t * 23) * 3;
    chandelier.rotation.y = Math.sin(t * 0.2) * 0.05;

    // 차례 표시
    if (runeRing.visible) {
      runeRing.rotation.z += dt * 0.8;
      beam.material.opacity = 0.42 + Math.sin(t * 3) * 0.1;
      turnSpot.intensity += (150 - turnSpot.intensity) * Math.min(1, dt * 4);
    } else turnSpot.intensity *= 0.9;

    // 캐릭터
    for (const [id, a] of avatars) animateAvatar(a, id === turnId, t, dt);

    // 떠다니는 글자
    for (const s of glyphs) {
      const u = s.userData;
      s.position.y += u.speed * dt;
      u.a += dt * 0.02;
      s.position.x = Math.cos(u.a) * u.rr + Math.sin(t * 0.5 + u.phase) * 0.3;
      s.position.z = Math.sin(u.a) * u.rr;
      if (s.position.z > 6) s.position.z = 6 - (s.position.z - 6);
      if (s.position.y > 10.5) s.position.y = 0.8;
      s.material.opacity = 0.55 * Math.min(1, (s.position.y - 0.8) / 1.5) * Math.min(1, (10.5 - s.position.y) / 1.5) * (0.75 + Math.sin(t * 2 + u.phase) * 0.25);
    }
    dust.rotation.y += dt * 0.01;

    // 꽃가루
    for (let i = confetti.length - 1; i >= 0; i--) {
      const m = confetti[i];
      const u = m.userData;
      u.life -= dt;
      u.v.y -= 9 * dt;
      u.v.multiplyScalar(1 - dt * 0.9);
      m.position.addScaledVector(u.v, dt);
      m.rotation.x += u.spin.x * dt;
      m.rotation.y += u.spin.y * dt;
      m.rotation.z += u.spin.z * dt;
      if (m.position.y < 0.02) { m.position.y = 0.02; u.v.set(0, 0, 0); u.spin.set(0, 0, 0); }
      m.material.opacity = Math.min(1, u.life);
      if (u.life <= 0) { scene.remove(m); m.material.dispose(); confetti.splice(i, 1); }
    }
    // 동전
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      const u = c.userData;
      u.life -= dt;
      u.v.y -= 9.8 * dt;
      c.position.addScaledVector(u.v, dt);
      c.rotation.x += u.spin * dt;
      const onTable = Math.hypot(c.position.x, c.position.z) < 4.1;
      const ground = onTable ? TABLE_TOP + 0.02 : 0.02;
      if (c.position.y < ground) { c.position.y = ground; u.v.y *= -0.35; u.v.x *= 0.6; u.v.z *= 0.6; u.spin *= 0.5; }
      if (u.life <= 0) { scene.remove(c); coins.splice(i, 1); }
    }

    if (high) composer.render();
    else renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  function setGlyphImages(map) {
    glyphImgs = new Map();
    for (const [ch, url] of Object.entries(map || {})) {
      const img = new Image();
      img.src = url;
      glyphImgs.set(ch, img);
    }
  }

  return { setPlayers, setTurn, spinWord, clearReels, burst, jump, shake, setGlyphs, setGlyphImages, setQuality, react, setFever };
}

// =====================================================================
//  의자
// =====================================================================
function buildChair(M) {
  const g = new THREE.Group();
  const legGeo = new THREE.LatheGeometry([V2(0, 0), V2(0.08, 0), V2(0.1, 0.06), V2(0.06, 0.15), V2(0.09, 0.4), V2(0.05, 0.62), V2(0.08, 0.72), V2(0, 0.74)], 16);
  for (const [x, z] of [[-0.48, -0.42], [0.48, -0.42], [-0.48, 0.42], [0.48, 0.42]]) {
    const leg = new THREE.Mesh(legGeo, M.gold);
    leg.position.set(x, 0, z);
    g.add(leg);
  }
  const frame = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.14, 1.1, 3, 0.05), M.woodDark);
  frame.position.y = 0.78;
  const seat = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.2, 1.0, 5, 0.09), M.velvet);
  seat.position.y = 0.92;
  const back = new THREE.Mesh(new RoundedBoxGeometry(1.15, 1.45, 0.22, 5, 0.1), M.velvet);
  back.position.set(0, 1.62, -0.5);
  back.rotation.x = -0.1;
  const backFrame = new THREE.Mesh(new RoundedBoxGeometry(1.25, 1.55, 0.14, 3, 0.06), M.woodDark);
  backFrame.position.set(0, 1.62, -0.6);
  backFrame.rotation.x = -0.1;
  const crest = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 10, 32, Math.PI), M.gold);
  crest.position.set(0, 2.36, -0.66);
  crest.rotation.x = -0.1;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), new THREE.MeshPhysicalMaterial({ color: 0xff2a50, emissive: 0x80001a, roughness: 0.05, clearcoat: 1 }));
  gem.position.set(0, 2.82, -0.66);
  g.add(frame, seat, back, backFrame, crest, gem);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.14, 0.95, 3, 0.06), M.woodDark);
    arm.position.set(sx * 0.6, 1.25, -0.02);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.35, 10), M.gold);
    post.position.set(sx * 0.6, 1.02, 0.35);
    const knobA = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), M.gold);
    knobA.position.set(sx * 0.6, 1.27, 0.46);
    g.add(arm, post, knobA);
  }
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}

// =====================================================================
//  캐릭터
// =====================================================================
const HAIR_COLORS = [0x3a2418, 0x1c1420, 0x7a4a26, 0xd9a35a, 0x2b2b3a, 0x5a1e2e, 0xe8d8c0, 0x4a2e1a];

function buildAvatar(p, seat, M) {
  const root = new THREE.Group();
  const col = new THREE.Color(p.color);
  const dark = col.clone().multiplyScalar(0.55);
  const robe = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.6, sheen: 1, sheenRoughness: 0.5, sheenColor: col.clone().lerp(new THREE.Color(0xffffff), 0.5), clearcoat: 0.1 });
  const robeDark = new THREE.MeshPhysicalMaterial({ color: dark, roughness: 0.55, sheen: 0.6, sheenColor: col });

  const bodyG = new THREE.Group();
  bodyG.position.y = 1.02;
  root.add(bodyG);

  const body = new THREE.Mesh(new THREE.LatheGeometry([
    V2(0, 0), V2(0.48, 0.01), V2(0.55, 0.1), V2(0.56, 0.3), V2(0.5, 0.55), V2(0.42, 0.78), V2(0.34, 0.92), V2(0.2, 1.0), V2(0, 1.02)
  ], 40), robe);
  bodyG.add(body);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.05, 10, 40), robeDark);
  hem.rotation.x = Math.PI / 2;
  hem.position.y = 0.08;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.07, 12, 32), M.gold);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.95;
  bodyG.add(hem, collar);
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), M.gold);
    const y = 0.75 - i * 0.2;
    const r = 0.42 + i * 0.045;
    btn.position.set(0, y, r);
    bodyG.add(btn);
  }

  // 머리
  const head = new THREE.Group();
  head.position.y = 1.47;
  bodyG.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 40, 32), M.skin);
  skull.scale.set(1, 0.96, 0.98);
  head.add(skull);
  const hairMat = new THREE.MeshPhysicalMaterial({ color: HAIR_COLORS[seat % HAIR_COLORS.length], roughness: 0.5, sheen: 1, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.3 });
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.525, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.46), hairMat);
  hair.rotation.x = -0.42;
  head.add(hair);
  const bangs = new THREE.Mesh(new THREE.SphereGeometry(0.52, 32, 16, -0.9, 1.8, Math.PI * 0.18, Math.PI * 0.16), hairMat);
  bangs.rotation.y = Math.PI / 2 + Math.PI;
  head.add(bangs);
  // 귀
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 16), M.skin);
    ear.scale.set(0.6, 1, 0.8);
    ear.position.set(sx * 0.49, -0.02, 0);
    head.add(ear);
  }
  // 눈
  const eyes = new THREE.Group();
  head.add(eyes);
  for (const sx of [-1, 1]) {
    const e = new THREE.Group();
    e.position.set(sx * 0.17, 0.02, 0.42);
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 20), M.eyeWhite);
    white.scale.set(0.95, 1.2, 0.5);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.072, 20, 20), M.iris);
    iris.scale.set(1, 1.2, 0.5);
    iris.position.z = 0.03;
    const g1 = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), M.glint);
    g1.position.set(sx * -0.02 + 0.02, 0.035, 0.07);
    const g2 = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), M.glint);
    g2.position.set(-0.025, -0.03, 0.07);
    e.add(white, iris, g1, g2);
    eyes.add(e);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.09, 4, 8), hairMat);
    brow.rotation.z = Math.PI / 2 + sx * 0.15;
    brow.position.set(sx * 0.17, 0.19, 0.44);
    head.add(brow);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), M.blush);
    cheek.scale.set(1.2, 0.7, 0.3);
    cheek.position.set(sx * 0.29, -0.12, 0.4);
    head.add(cheek);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), M.skin);
  nose.position.set(0, -0.07, 0.49);
  head.add(nose);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.017, 8, 20, Math.PI), M.mouth);
  mouth.position.set(0, -0.19, 0.465);
  mouth.rotation.z = Math.PI;
  head.add(mouth);

  // 리액션용 부품 (평소엔 숨김)
  const bigMouth = new THREE.Group();
  const mouthHole = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), new THREE.MeshStandardMaterial({ color: 0x3a0812, roughness: 0.8 }));
  mouthHole.scale.set(1.1, 1, 0.35);
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), new THREE.MeshStandardMaterial({ color: 0xff6f8a, roughness: 0.6 }));
  tongue.scale.set(1.2, 0.6, 0.4);
  tongue.position.set(0, -0.07, 0.03);
  bigMouth.add(mouthHole, tongue);
  bigMouth.position.set(0, -0.2, 0.44);
  bigMouth.visible = false;
  head.add(bigMouth);
  const xEyes = new THREE.Group();
  const xMat = new THREE.MeshStandardMaterial({ color: 0x1a1024 });
  for (const sx of [-1, 1]) {
    for (const r of [0.8, -0.8]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.03), xMat);
      bar.rotation.z = r;
      bar.position.set(sx * 0.17, 0.02, 0.47);
      xEyes.add(bar);
    }
  }
  xEyes.visible = false;
  head.add(xEyes);
  const tears = [];
  const tearMat = new THREE.MeshPhysicalMaterial({ color: 0x7fd4ff, roughness: 0.05, transmission: 0.3, transparent: true, opacity: 0.9, emissive: 0x2a8fd0, emissiveIntensity: 0.4 });
  for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) {
    const tear = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 10), tearMat);
    tear.scale.y = 1.4;
    tear.userData = { sx, k };
    tear.visible = false;
    head.add(tear);
    tears.push(tear);
  }

  head.add(buildHat(seat, col, dark, M));

  // 팔
  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.43, 0.82, 0.02);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.34, 6, 14), robe);
    upper.position.y = -0.2;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 8, 20), M.gold);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.4;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 16), M.skin);
    hand.position.y = -0.5;
    pivot.add(upper, cuff, hand);
    if (sx === 1) {
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.08, 4, 8), M.skin);
      thumb.position.set(0, -0.53, -0.1);
      thumb.rotation.x = Math.PI / 2;
      thumb.visible = false;
      pivot.add(thumb);
      pivot.userData.thumb = thumb;
    }
    pivot.rotation.x = -1.05;
    pivot.rotation.z = sx * 0.28;
    bodyG.add(pivot);
    arms.push(pivot);
  }

  // 펼친 책
  const book = new THREE.Group();
  book.position.set(0, 0.5, 0.58);
  book.rotation.x = -0.75;
  const cover = new THREE.MeshPhysicalMaterial({ color: dark, roughness: 0.6, clearcoat: 0.3 });
  for (const sx of [-1, 1]) {
    const half = new THREE.Group();
    half.rotation.y = sx * -0.28;
    const c = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.025, 0.46, 2, 0.01), cover);
    c.position.x = sx * 0.17;
    const pages = new THREE.Mesh(new RoundedBoxGeometry(0.31, 0.05, 0.42, 2, 0.015), M.paper);
    pages.position.set(sx * 0.165, 0.035, 0);
    half.add(c, pages);
    book.add(half);
  }
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 10), M.gold);
  spine.rotation.x = Math.PI / 2;
  book.add(spine);
  const bookGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.55), new THREE.MeshBasicMaterial({
    map: pageGlowTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(1.8, 1.4, 0.7)
  }));
  bookGlow.rotation.x = -Math.PI / 2;
  bookGlow.position.y = 0.08;
  book.add(bookGlow);
  bodyG.add(book);

  root.traverse((m) => { if (m.isMesh && m !== bookGlow) { m.castShadow = true; m.receiveShadow = true; } });

  const emoji = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, toneMapped: false }));
  emoji.position.y = 5.05;
  emoji.scale.set(0.9, 0.9, 1);
  emoji.renderOrder = 11;
  emoji.visible = false;
  root.add(emoji);

  return {
    root, bodyG, head, eyes, mouth, arms, book, bookGlow, seat, color: p.color,
    bigMouth, xEyes, tears, emoji, react: null,
    label: null, name: null, score: null, isMe: null,
    jump: 0, shake: 0, frown: 0, nextBlink: performance.now() + rand(1000, 4000), blinkT: 0, phase: Math.random() * 10
  };
}

function buildHat(seat, col, dark, M) {
  const g = new THREE.Group();
  const felt = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.75, sheen: 1, sheenColor: col.clone().lerp(new THREE.Color(0xffffff), 0.4) });
  const feltDark = new THREE.MeshPhysicalMaterial({ color: dark, roughness: 0.75, sheen: 0.8, sheenColor: col });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x15121c, roughness: 0.45, sheen: 0.6, sheenColor: new THREE.Color(0x6a5a8a) });
  switch (seat % 8) {
    case 0: { // 마법사 모자
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.04, 40), felt);
      brim.position.y = 0.33;
      const cone = new THREE.Mesh(new THREE.LatheGeometry([V2(0.46, 0), V2(0.4, 0.25), V2(0.28, 0.55), V2(0.14, 0.85), V2(0.04, 1.05), V2(0, 1.08)], 32), felt);
      cone.position.y = 0.33;
      cone.rotation.z = -0.15;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.04, 8, 32), M.gold);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.4;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffc400, emissiveIntensity: 2 }));
      star.position.set(0.17, 1.38, 0);
      g.add(brim, cone, band, star);
      break;
    }
    case 1: { // 실크햇
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.04, 40), black);
      brim.position.y = 0.4;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.3, 0.6, 40), black);
      crown.position.y = 0.72;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.11, 40), felt);
      band.position.y = 0.48;
      g.add(brim, crown, band);
      g.rotation.z = 0.12;
      break;
    }
    case 2: { // 베레모
      const beret = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 16), felt);
      beret.scale.set(1.08, 0.32, 1.08);
      beret.position.set(0.08, 0.4, -0.04);
      beret.rotation.z = -0.25;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.08, 8), feltDark);
      stem.position.set(0.1, 0.57, -0.04);
      g.add(beret, stem);
      break;
    }
    case 3: { // 왕관
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.2, 40, 1, true), M.gold);
      ring.material.side = THREE.DoubleSide;
      ring.position.y = 0.46;
      g.add(ring);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 10), M.gold);
        spike.position.set(Math.cos(a) * 0.35, 0.65, Math.sin(a) * 0.35);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 10), M.gold);
        ball.position.set(Math.cos(a) * 0.35, 0.77, Math.sin(a) * 0.35);
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.045), new THREE.MeshPhysicalMaterial({ color: i % 2 ? 0x2a7bff : 0xff2050, roughness: 0.05, clearcoat: 1, emissive: i % 2 ? 0x0a2a80 : 0x60000f }));
        gem.position.set(Math.cos(a) * 0.37, 0.46, Math.sin(a) * 0.37);
        g.add(spike, ball, gem);
      }
      break;
    }
    case 4: { // 학사모
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.2, 32), black);
      cap.position.y = 0.42;
      const board = new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.05, 0.85, 2, 0.015), black);
      board.position.y = 0.54;
      board.rotation.y = Math.PI / 4;
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), felt);
      btn.position.y = 0.58;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), M.gold);
      cord.position.set(0.3, 0.38, 0.0);
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 10), M.gold);
      tassel.position.set(0.3, 0.15, 0);
      g.add(cap, board, btn, cord, tassel);
      break;
    }
    case 5: { // 헤드폰
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.05, 12, 40, Math.PI), feltDark);
      band.position.y = 0.0;
      band.rotation.y = Math.PI / 2;
      band.rotation.x = 0;
      const b2 = new THREE.Group();
      b2.add(band);
      b2.rotation.y = Math.PI / 2;
      g.add(b2);
      for (const sx of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 28), felt);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(sx * 0.54, 0, 0);
        const pad = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.04, 10, 24), black);
        pad.rotation.y = Math.PI / 2;
        pad.position.set(sx * 0.48, 0, 0);
        const light = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2), toneMapped: false }));
        light.rotation.y = sx * Math.PI / 2;
        light.position.set(sx * 0.61, 0, 0);
        g.add(cup, pad, light);
      }
      break;
    }
    case 6: { // 중절모
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.035, 40), feltDark);
      brim.position.y = 0.36;
      brim.scale.z = 0.9;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.38, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), feltDark);
      crown.scale.set(1, 0.85, 0.9);
      crown.position.y = 0.36;
      const dent = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.035, 8, 32), felt);
      dent.rotation.x = Math.PI / 2;
      dent.position.y = 0.42;
      const feather = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.32, 4, 10), new THREE.MeshStandardMaterial({ color: 0xffe9a8, roughness: 0.6 }));
      feather.position.set(0.33, 0.55, 0);
      feather.rotation.z = -0.5;
      g.add(brim, crown, dent, feather);
      g.rotation.z = -0.08;
      break;
    }
    default: { // 리본
      const ribbon = new THREE.Group();
      for (const sx of [-1, 1]) {
        const loop = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.32, 20), felt);
        loop.rotation.z = sx * Math.PI / 2;
        loop.position.x = sx * 0.17;
        loop.scale.z = 0.5;
        ribbon.add(loop);
      }
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 16), feltDark);
      ribbon.add(knot);
      ribbon.position.set(0.22, 0.4, 0.05);
      ribbon.rotation.z = 0.4;
      g.add(ribbon);
    }
  }
  return g;
}

function animateAvatar(a, isTurn, t, dt) {
  const now = performance.now();
  // 숨쉬기
  const breathe = Math.sin(t * 2.2 + a.phase);
  a.bodyG.scale.set(1 + breathe * 0.008, 1 + breathe * 0.015, 1 + breathe * 0.008);
  let y = 1.02;
  if (isTurn) y += Math.abs(Math.sin(t * 4.5)) * 0.08;
  if (a.jump > 0) {
    a.jump = Math.max(0, a.jump - dt * 1.2);
    y += Math.abs(Math.sin(a.jump * Math.PI * 3)) * 0.7 * a.jump;
  }
  a.bodyG.position.y = y;

  // 팔
  const [L, R] = a.arms;
  if (a.jump > 0.05) {
    L.rotation.x = R.rotation.x = -2.9;
    L.rotation.z = -0.5; R.rotation.z = 0.5;
  } else if (isTurn) {
    L.rotation.x = -1.05;
    L.rotation.z = -0.28;
    R.rotation.x = -1.25 + Math.sin(t * 14) * 0.12; // 받아 적는 손
    R.rotation.z = 0.28 + Math.sin(t * 7) * 0.08;
  } else {
    L.rotation.x += (-1.05 - L.rotation.x) * Math.min(1, dt * 6);
    R.rotation.x += (-1.05 - R.rotation.x) * Math.min(1, dt * 6);
    L.rotation.z += (-0.28 - L.rotation.z) * Math.min(1, dt * 6);
    R.rotation.z += (0.28 - R.rotation.z) * Math.min(1, dt * 6);
  }

  // 머리
  let headRotY = Math.sin(t * 0.6 + a.phase) * 0.12;
  let headRotX = isTurn ? 0.28 : 0.05 + Math.sin(t * 0.8 + a.phase) * 0.04;
  if (a.shake > 0) {
    a.shake = Math.max(0, a.shake - dt * 1.8);
    headRotY = Math.sin(t * 30) * 0.35 * a.shake;
  }
  a.head.rotation.y = headRotY;
  a.head.rotation.x = headRotX;
  a.head.rotation.z = isTurn ? Math.sin(t * 2) * 0.06 : 0;

  // 입
  if (a.frown > 0) { a.frown -= dt; a.mouth.rotation.z = 0; a.mouth.position.y = -0.23; }
  else { a.mouth.rotation.z = Math.PI; a.mouth.position.y = -0.19; }
  a.mouth.scale.setScalar(a.jump > 0.05 ? 1.5 : 1);

  // 눈 깜빡임
  if (now > a.nextBlink) { a.blinkT = 0.14; a.nextBlink = now + rand(1800, 5000); }
  if (a.blinkT > 0) { a.blinkT -= dt; a.eyes.scale.y = 0.12; } else a.eyes.scale.y = 1;

  // 책 빛
  if (isTurn) a.bookGlow.material.opacity = 0.7 + Math.sin(t * 5) * 0.3;

  if (a.react) applyReaction(a, dt);
}

const REACT_EMOJI = {
  thumbs: '👍', twerk: '🍑', panic: '😱', popcat: '😮', clap: '👏', faint: '😵', dab: '😎', cry: '😭',
  headbang: '🤘', spin: '🌀', bow: '🙇', dance: '🕺', mindblown: '🤯', wave: '👋', salute: '🫡', flex: '💪'
};
const emojiCache = new Map();
function emojiTexture(e) {
  if (emojiCache.has(e)) return emojiCache.get(e);
  const [c, g] = canvas(256, 256);
  g.beginPath();
  g.arc(128, 128, 112, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = '#ffd34d';
  g.stroke();
  g.font = '150px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(e, 128, 138);
  const t = tex(c);
  emojiCache.set(e, t);
  return t;
}

const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));

function endReaction(a) {
  a.react = null;
  a.bodyG.rotation.set(0, 0, 0);
  a.bodyG.position.x = 0;
  a.bodyG.scale.x = 1;
  a.head.scale.setScalar(1);
  a.eyes.scale.set(1, 1, 1);
  a.eyes.position.z = 0;
  a.eyes.rotation.z = 0;
  a.eyes.visible = true;
  for (const c of a.eyes.children) c.scale.set(1, 1, 1);
  a.bigMouth.visible = false;
  a.xEyes.visible = false;
  a.mouth.visible = true;
  for (const t of a.tears) t.visible = false;
  const th = a.arms[1].userData.thumb;
  if (th) th.visible = false;
  a.emoji.visible = false;
}

function applyReaction(a, dt) {
  const r = a.react;
  r.t += dt;
  const u = r.t;
  if (u >= r.dur) return endReaction(a);
  // 등장·퇴장 부드럽게
  const k = ease(u / 0.25) * ease((r.dur - u) / 0.35);
  const [L, R] = a.arms;
  const b = a.bodyG;
  const h = a.head;
  const mix = (o, prop, v) => { o[prop] = o[prop] + (v - o[prop]) * k; };
  // 이모지 말풍선: 톡 튀어나와서 둥실
  const pop = Math.min(1, u / 0.2);
  const s = (0.6 + 0.4 * Math.sin(pop * Math.PI / 2) + (u < 0.35 ? Math.sin(u / 0.35 * Math.PI) * 0.25 : 0)) * 0.95;
  a.emoji.scale.set(s, s, 1);
  a.emoji.position.y = 5.05 + Math.sin(u * 3) * 0.08;
  a.emoji.material.opacity = Math.min(1, (r.dur - u) / 0.3);

  switch (r.type) {
    case 'thumbs':
      mix(R.rotation, 'x', -2.1); mix(R.rotation, 'z', 0.15);
      R.userData.thumb.visible = true;
      h.rotation.x = 0.05 + Math.sin(u * 8) * 0.12 * k;
      a.eyes.children[0].scale.y = 0.15; // 윙크
      b.position.y += Math.abs(Math.sin(u * 6)) * 0.06 * k;
      break;
    case 'twerk':
      b.rotation.y = Math.PI * k;
      b.rotation.x = -0.42 * k;
      b.rotation.z = Math.sin(u * 20) * 0.13 * k;
      b.position.y += Math.abs(Math.sin(u * 20)) * 0.1 * k;
      b.position.x = Math.sin(u * 10) * 0.06 * k;
      mix(L.rotation, 'x', -0.55); mix(R.rotation, 'x', -0.55);
      h.rotation.y = Math.sin(u * 5) * 0.3;
      break;
    case 'panic':
      L.rotation.x = -1.6 + Math.sin(u * 23) * 1.5 * k;
      L.rotation.z = -0.9 + Math.sin(u * 17) * 0.7 * k;
      R.rotation.x = -1.6 + Math.sin(u * 21 + 1.3) * 1.5 * k;
      R.rotation.z = 0.9 + Math.sin(u * 19 + 0.7) * 0.7 * k;
      a.eyes.scale.set(1 + 1.1 * k, 1 + 1.1 * k, 1 + 1.4 * k);
      a.eyes.position.z = (0.1 + Math.abs(Math.sin(u * 14)) * 0.08) * k;
      a.bigMouth.visible = k > 0.3;
      a.bigMouth.scale.set(1, 0.8 + Math.abs(Math.sin(u * 16)) * 0.5, 1);
      a.mouth.visible = !a.bigMouth.visible;
      h.rotation.y = Math.sin(u * 27) * 0.3 * k;
      b.position.x = Math.sin(u * 31) * 0.05 * k;
      b.position.y += Math.abs(Math.sin(u * 13)) * 0.12 * k;
      break;
    case 'popcat': {
      const open = Math.floor(u / 0.17) % 2 === 0;
      a.bigMouth.visible = open && k > 0.2;
      a.mouth.visible = !a.bigMouth.visible;
      a.bigMouth.scale.set(1.5, open ? 1.9 : 0.4, 1);
      h.rotation.x = open ? -0.25 * k : 0.05;
      h.scale.setScalar(1 + (open ? 0.12 : 0) * k);
      a.eyes.scale.set(1.25, open ? 1.35 : 1, 1);
      break;
    }
    case 'clap': {
      const c = (Math.sin(u * 15) + 1) / 2;
      mix(L.rotation, 'x', -1.45); mix(R.rotation, 'x', -1.45);
      L.rotation.z = (0.15 + 0.4 * c) * k + (-0.28) * (1 - k);
      R.rotation.z = -(0.15 + 0.4 * c) * k + 0.28 * (1 - k);
      b.position.y += Math.abs(Math.sin(u * 7.5)) * 0.05 * k;
      h.rotation.z = Math.sin(u * 7.5) * 0.08 * k;
      break;
    }
    case 'faint': {
      const f = ease(u / 0.45) * ease((r.dur - u) / 0.5);
      b.rotation.x = -1.15 * f;
      b.position.y += Math.sin(Math.min(u, 0.45) / 0.45 * Math.PI) * 0.2;
      L.rotation.z = -0.28 - 1.1 * f; R.rotation.z = 0.28 + 1.1 * f;
      L.rotation.x = R.rotation.x = -0.4;
      a.eyes.visible = f < 0.3;
      a.xEyes.visible = f >= 0.3;
      a.bigMouth.visible = f >= 0.3;
      a.bigMouth.scale.set(0.6, 0.5, 1);
      a.mouth.visible = !a.bigMouth.visible;
      h.rotation.z = Math.sin(u * 2) * 0.2 * f;
      break;
    }
    case 'dab':
      mix(L.rotation, 'x', -1.35); mix(L.rotation, 'z', 1.35);
      mix(R.rotation, 'x', -0.35); mix(R.rotation, 'z', 2.35);
      h.rotation.x = 0.55 * k;
      h.rotation.z = 0.45 * k;
      h.rotation.y = -0.3 * k;
      b.rotation.z = -0.12 * k;
      break;
    case 'cry':
      mix(L.rotation, 'x', -2.35); mix(L.rotation, 'z', 0.55);
      mix(R.rotation, 'x', -2.35); mix(R.rotation, 'z', -0.55);
      h.rotation.x = 0.3 * k;
      h.rotation.y = Math.sin(u * 18) * 0.08 * k;
      a.frown = 0.2;
      for (const t of a.tears) {
        t.visible = k > 0.2;
        const ph = ((u * 1.6 + t.userData.k * 0.5) % 1);
        t.position.set(t.userData.sx * (0.2 + ph * 0.04), -0.02 - ph * 0.5, 0.44 - ph * 0.05);
        t.scale.setScalar(1 - ph * 0.4);
        t.scale.y = 1.4;
      }
      b.position.y += Math.abs(Math.sin(u * 10)) * 0.03 * k;
      break;
    case 'headbang':
      h.rotation.x = (0.15 + Math.abs(Math.sin(u * 11)) * 0.6) * k;
      mix(R.rotation, 'x', -0.4); mix(R.rotation, 'z', 2.6);
      L.rotation.x = -1.25;
      L.rotation.z = 0.55 + Math.sin(u * 22) * 0.25 * k;
      b.rotation.x = Math.sin(u * 11) * 0.12 * k;
      break;
    case 'spin':
      b.rotation.y = ease(u / (r.dur - 0.3)) * Math.PI * 6;
      b.position.y += Math.sin(Math.min(1, u / (r.dur - 0.3)) * Math.PI) * 0.5;
      mix(L.rotation, 'z', -1.4); mix(R.rotation, 'z', 1.4);
      mix(L.rotation, 'x', -0.3); mix(R.rotation, 'x', -0.3);
      break;
    case 'bow': {
      const bw = Math.abs(Math.sin(u / r.dur * Math.PI * 2));
      b.rotation.x = 0.95 * bw * k;
      mix(L.rotation, 'x', -0.2); mix(R.rotation, 'x', -0.2);
      mix(L.rotation, 'z', 0.15); mix(R.rotation, 'z', -0.15);
      break;
    }
    case 'dance':
      b.position.x = Math.sin(u * 8) * 0.16 * k;
      b.rotation.z = Math.sin(u * 8) * 0.14 * k;
      b.position.y += Math.abs(Math.sin(u * 8)) * 0.08 * k;
      L.rotation.x = -1.3 + Math.sin(u * 8) * 1.4 * k;
      R.rotation.x = -1.3 - Math.sin(u * 8) * 1.4 * k;
      L.rotation.z = -0.6; R.rotation.z = 0.6;
      h.rotation.z = -Math.sin(u * 8) * 0.18 * k;
      break;
    case 'mindblown': {
      const grow = u < 1.3 ? ease(u / 1.3) : 1;
      h.scale.setScalar(1 + 0.45 * grow * k);
      h.rotation.y = Math.sin(u * 30) * 0.08 * grow * k;
      a.eyes.rotation.z = u * 12;
      a.eyes.scale.set(1.3, 1.3, 1.3);
      mix(L.rotation, 'x', -2.6); mix(R.rotation, 'x', -2.6);
      mix(L.rotation, 'z', 0.5); mix(R.rotation, 'z', -0.5);
      a.bigMouth.visible = k > 0.4;
      a.bigMouth.scale.set(0.8, 1.2, 1);
      a.mouth.visible = !a.bigMouth.visible;
      break;
    }
    case 'wave':
      mix(R.rotation, 'x', -0.5);
      R.rotation.z = 2.4 + Math.sin(u * 11) * 0.45 * k;
      b.position.y += Math.abs(Math.sin(u * 5)) * 0.1 * k;
      h.rotation.z = Math.sin(u * 5) * 0.1 * k;
      break;
    case 'salute':
      mix(R.rotation, 'x', -2.55); mix(R.rotation, 'z', -0.35);
      b.rotation.x = -0.1 * k;
      h.rotation.x = -0.12 * k;
      break;
    case 'flex': {
      const pump = 1 + Math.abs(Math.sin(u * 6)) * 0.08 * k;
      mix(L.rotation, 'x', -0.4); mix(L.rotation, 'z', -2.1);
      mix(R.rotation, 'x', -0.4); mix(R.rotation, 'z', 2.1);
      b.scale.x = pump;
      b.rotation.x = -0.12 * k;
      a.eyes.children[1].scale.y = 0.2;
      break;
    }
  }
}

// =====================================================================
//  이름표
// =====================================================================
function makeLabel(name, score, color, isMe) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 300;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 300);
  grd.addColorStop(0, 'rgba(40,28,60,0.92)');
  grd.addColorStop(1, 'rgba(14,9,22,0.92)');
  g.fillStyle = grd;
  roundRect(g, 14, 14, 996, 272, 70);
  g.fill();
  g.lineWidth = 10;
  g.strokeStyle = isMe ? '#ffd34d' : color;
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  roundRect(g, 30, 30, 964, 240, 58);
  g.stroke();
  // 색 원
  g.beginPath();
  g.arc(120, 150, 62, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = '#ffe9a8';
  g.stroke();
  g.fillStyle = '#1a1024';
  g.font = `80px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(Array.from(name)[0] || '?', 120, 156);
  // 이름 + 점수
  g.textAlign = 'left';
  g.fillStyle = '#ffffff';
  g.font = `96px ${FONT}`;
  let label = (isMe ? '★ ' : '') + name;
  while (g.measureText(label).width > 560 && label.length > 2) label = label.slice(0, -2) + '…';
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 10;
  g.fillText(label, 210, 154);
  g.textAlign = 'right';
  g.fillStyle = '#ffd34d';
  g.font = `92px ${FONT}`;
  g.fillText(String(score), 960, 154);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
  s.scale.set(2.15, 0.63, 1);
  s.renderOrder = 10;
  return s;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// =====================================================================
//  절차적 텍스처
// =====================================================================
function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function woodTexture(base) {
  const [c, g] = canvas(1024, 1024);
  g.fillStyle = base;
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 220; i++) {
    const y0 = Math.random() * 1024;
    const light = Math.random() < 0.5;
    g.strokeStyle = light ? `rgba(255,200,140,${rand(0.03, 0.09)})` : `rgba(10,4,0,${rand(0.06, 0.18)})`;
    g.lineWidth = rand(0.6, 3.2);
    g.beginPath();
    for (let x = 0; x <= 1024; x += 8) {
      const y = y0 + Math.sin(x * 0.006 + i) * 14 + Math.sin(x * 0.021 + i * 1.7) * 3;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  // 옹이
  for (let k = 0; k < 4; k++) {
    const x = Math.random() * 1024, y = Math.random() * 1024;
    for (let r = 4; r < 34; r += 4) {
      g.strokeStyle = `rgba(20,8,2,${0.25 - r * 0.006})`;
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(x, y, r * 2.2, r * 0.8, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function marbleTexture(base, vein) {
  const [c, g] = canvas(512, 1024);
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 26; i++) {
    let x = Math.random() * 512, y = 0;
    g.strokeStyle = vein;
    g.globalAlpha = rand(0.15, 0.45);
    g.lineWidth = rand(0.6, 2.4);
    g.beginPath();
    g.moveTo(x, y);
    while (y < 1024) { x += rand(-14, 14); y += rand(10, 30); g.lineTo(x, y); }
    g.stroke();
  }
  g.globalAlpha = 1;
  return tex(c);
}

function floorTexture() {
  const [c, g] = canvas(1024, 1024);
  const T = 256;
  for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
    const darkTile = (tx + ty) % 2 === 0;
    g.fillStyle = darkTile ? '#16101e' : '#2b2034';
    g.fillRect(tx * T, ty * T, T, T);
    for (let i = 0; i < 7; i++) {
      let x = tx * T + Math.random() * T, y = ty * T;
      g.strokeStyle = darkTile ? 'rgba(201,163,92,0.22)' : 'rgba(255,255,255,0.12)';
      g.lineWidth = rand(0.5, 1.6);
      g.beginPath();
      g.moveTo(x, y);
      while (y < (ty + 1) * T) { x += rand(-10, 10); y += rand(8, 22); g.lineTo(Math.min(Math.max(x, tx * T), (tx + 1) * T), Math.min(y, (ty + 1) * T)); }
      g.stroke();
    }
    g.strokeStyle = 'rgba(201,163,92,0.5)';
    g.lineWidth = 3;
    g.strokeRect(tx * T + 1.5, ty * T + 1.5, T - 3, T - 3);
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(7, 7);
  return t;
}

function rugTexture() {
  const [c, g] = canvas(2048, 2048);
  const C = 1024;
  const ring = (r, color) => { g.beginPath(); g.arc(C, C, r, 0, Math.PI * 2); g.fillStyle = color; g.fill(); };
  ring(1024, '#c9a35c');
  ring(1000, '#4a0f1e');
  ring(940, '#c9a35c');
  ring(930, '#22102c');
  // 바깥 무늬 띠
  g.save();
  g.translate(C, C);
  for (let i = 0; i < 72; i++) {
    g.rotate(Math.PI * 2 / 72);
    g.fillStyle = i % 2 ? '#c9a35c' : '#8a2a3a';
    g.beginPath();
    g.moveTo(0, -920); g.lineTo(18, -880); g.lineTo(0, -840); g.lineTo(-18, -880);
    g.closePath();
    g.fill();
  }
  g.restore();
  ring(830, '#c9a35c');
  ring(820, '#4a0f1e');
  // 글자 띠
  g.save();
  g.translate(C, C);
  g.font = '64px serif';
  g.fillStyle = '#e3c27a';
  g.textAlign = 'center';
  const ch = Array.from(GLYPHS);
  for (let i = 0; i < 60; i++) {
    g.save();
    g.rotate((i / 60) * Math.PI * 2);
    g.fillText(ch[i % ch.length], 0, -735);
    g.restore();
  }
  g.restore();
  ring(690, '#c9a35c');
  ring(680, '#2a1238');
  // 안쪽 꽃무늬
  g.save();
  g.translate(C, C);
  for (let i = 0; i < 16; i++) {
    g.rotate(Math.PI * 2 / 16);
    g.fillStyle = 'rgba(201,163,92,0.35)';
    g.beginPath();
    g.ellipse(0, -480, 60, 170, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(138,42,58,0.6)';
    g.beginPath();
    g.ellipse(0, -480, 30, 110, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  // 천 질감
  const img = g.getImageData(0, 0, 2048, 2048);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}

function feltTexture() {
  const [c, g] = canvas(1024, 1024);
  const C = 512;
  const grd = g.createRadialGradient(C, C, 50, C, C, 512);
  grd.addColorStop(0, '#2c8a5e');
  grd.addColorStop(1, '#134a32');
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 1024);
  const img = g.getImageData(0, 0, 1024, 1024);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = 'rgba(227,194,122,0.85)';
  for (const [r, w] of [[490, 4], [470, 1.5], [330, 2]]) {
    g.lineWidth = w;
    g.beginPath();
    g.arc(C, C, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.save();
  g.translate(C, C);
  g.font = '34px serif';
  g.fillStyle = 'rgba(227,194,122,0.85)';
  g.textAlign = 'center';
  const ch = Array.from(GLYPHS);
  for (let i = 0; i < 48; i++) {
    g.save();
    g.rotate((i / 48) * Math.PI * 2);
    g.fillText(ch[(i * 7) % ch.length], 0, -392);
    g.restore();
  }
  g.restore();
  return tex(c);
}

function bookshelfTexture() {
  const [c, g] = canvas(1024, 1024);
  g.fillStyle = '#1a0e08';
  g.fillRect(0, 0, 1024, 1024);
  const rowH = 1024 / 4;
  const palette = ['#5a1420', '#183a5a', '#1f4a2a', '#5a3a14', '#3a1f5a', '#6a2a14', '#2a2a3a', '#7a5a20', '#14303a'];
  for (let r = 0; r < 4; r++) {
    const top = r * rowH;
    const bottom = top + rowH - 22;
    let x = 6;
    while (x < 1018) {
      const w = rand(16, 34);
      const h = rand(rowH * 0.55, rowH * 0.85);
      const col = palette[Math.floor(Math.random() * palette.length)];
      const lean = Math.random() < 0.06;
      g.save();
      g.translate(x, bottom);
      if (lean) g.rotate(-0.15);
      const grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0.5)');
      grd.addColorStop(0.3, col);
      grd.addColorStop(0.7, col);
      grd.addColorStop(1, 'rgba(0,0,0,0.6)');
      g.fillStyle = grd;
      g.fillRect(0, -h, w, h);
      g.fillStyle = 'rgba(214,170,90,0.75)';
      g.fillRect(2, -h + 10, w - 4, 3);
      g.fillRect(2, -16, w - 4, 3);
      if (Math.random() < 0.5) g.fillRect(w / 2 - 3, -h * 0.6, 6, 10);
      g.restore();
      x += w + rand(0, 3);
      if (Math.random() < 0.04) x += rand(20, 50);
    }
    const sh = g.createLinearGradient(0, bottom, 0, bottom + 22);
    sh.addColorStop(0, '#4a2a16');
    sh.addColorStop(1, '#1a0c05');
    g.fillStyle = sh;
    g.fillRect(0, bottom, 1024, 22);
  }
  return tex(c);
}

function neonSignTexture() {
  const [c, g] = canvas(1024, 256);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `150px ${FONT}`;
  g.shadowColor = '#ff9a2a';
  g.shadowBlur = 40;
  g.fillStyle = '#ffd27a';
  g.fillText('LEXICON', 512, 136);
  g.shadowBlur = 12;
  g.fillStyle = '#fff6dc';
  g.fillText('LEXICON', 512, 136);
  return tex(c);
}

function glareTexture() {
  const [c, g] = canvas(512, 256);
  const grd = g.createLinearGradient(0, 0, 512, 256);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.32, 'rgba(255,255,255,0)');
  grd.addColorStop(0.38, 'rgba(255,255,255,0.35)');
  grd.addColorStop(0.44, 'rgba(255,255,255,0)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  grd.addColorStop(0.53, 'rgba(255,255,255,0)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 256);
  return tex(c);
}

function runeTexture() {
  const [c, g] = canvas(512, 512);
  g.translate(256, 256);
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.beginPath(); g.arc(0, 0, 240, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 2;
  g.beginPath(); g.arc(0, 0, 200, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, 130, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#fff';
  g.font = '34px serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const ch = Array.from(GLYPHS);
  for (let i = 0; i < 24; i++) {
    g.save();
    g.rotate((i / 24) * Math.PI * 2);
    g.fillText(ch[(i * 5) % ch.length], 0, -220);
    g.restore();
  }
  for (let i = 0; i < 6; i++) {
    const a1 = (i / 6) * Math.PI * 2, a2 = ((i + 2) / 6) * Math.PI * 2;
    g.beginPath();
    g.moveTo(Math.cos(a1) * 200, Math.sin(a1) * 200);
    g.lineTo(Math.cos(a2) * 200, Math.sin(a2) * 200);
    g.stroke();
  }
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 130);
  grd.addColorStop(0, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.beginPath(); g.arc(0, 0, 130, 0, Math.PI * 2); g.fill();
  return tex(c);
}

function beamTexture() {
  const [c, g] = canvas(16, 256);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0.5)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 16, 256);
  return tex(c);
}

function pageGlowTexture() {
  const [c, g] = canvas(256, 192);
  const grd = g.createRadialGradient(128, 96, 5, 128, 96, 110);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 192);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.font = '40px serif';
  g.textAlign = 'center';
  g.fillText('ㄱ Λ ㅎ Ω', 128, 110);
  return tex(c);
}

function glyphTexture(ch, img) {
  const [c, g] = canvas(128, 128);
  const t = tex(c);
  if (img) {
    // 검은 잉크 그림을 하얗게 빛나는 실루엣으로
    const paint = () => {
      const [m, mg] = canvas(96, 96);
      mg.drawImage(img, 0, 0, 96, 96);
      mg.globalCompositeOperation = 'source-in';
      mg.fillStyle = '#fff';
      mg.fillRect(0, 0, 96, 96);
      g.clearRect(0, 0, 128, 128);
      g.shadowColor = '#fff';
      g.shadowBlur = 16;
      g.drawImage(m, 16, 16);
      t.needsUpdate = true;
    };
    if (img.complete && img.naturalWidth) paint(); else img.addEventListener('load', paint, { once: true });
    return t;
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `84px ${FONT}`;
  g.shadowColor = '#fff';
  g.shadowBlur = 18;
  g.fillStyle = '#fff';
  g.fillText(ch, 64, 70);
  t.needsUpdate = true;
  return t;
}
