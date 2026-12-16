"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import {
  ARCHITECTURES,
  HOURS_PER_YEAR,
  ROOM_OVERHEAD,
  formatSig,
  type EnergyFlows,
} from "@/lib/energy";

type PickId = "ups" | "busway" | "racks" | "floor" | "aisle" | "crah" | "reject" | "cdu" | "person";

const HOT = "#e25b2a";
const COLD = "#3ec2ff";
const POWER = "#3d7bff";
const WATER = "#7eb6ff";
const RETURN = "#e39a55";

function rackCount(itMw: number) {
  if (itMw <= 30) return 3;
  if (itMw <= 70) return 4;
  if (itMw <= 140) return 5;
  if (itMw <= 220) return 6;
  return 8;
}

function rowXs(count: number) {
  const gap = count >= 7 ? 0.92 : 1.2;
  const span = (count - 1) * gap;
  const start = -span / 2;
  return Array.from({ length: count }, (_, index) => start + index * gap);
}

const RACK_W = 0.78;
const RACK_H = 2.05;
const RACK_D = 1.12;
const FLOOR_Y = 0.46;
const FRONT_Z = 0.72;
const BACK_Z = -1.72;

function amount(n: number, unit: "MW" | "GWh") {
  return `${formatSig(n)} ${unit}`;
}

function share(part: number, total: number) {
  if (!(total > 0)) return "—";
  return `${Math.round((part / total) * 100)}% of facility`;
}

function standard(
  color: string,
  extra?: {
    metalness?: number;
    roughness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    map?: THREE.Texture | null;
    transparent?: boolean;
    opacity?: number;
    depthWrite?: boolean;
  }
) {
  const params: THREE.MeshStandardMaterialParameters = {
    color,
    metalness: extra?.metalness ?? 0.22,
    roughness: extra?.roughness ?? 0.46,
    emissive: new THREE.Color(extra?.emissive ?? "#000000"),
    emissiveIntensity: extra?.emissiveIntensity ?? 0,
  };
  if (extra?.map) params.map = extra.map;
  if (extra?.transparent) {
    params.transparent = true;
    params.opacity = extra.opacity ?? 1;
  }
  if (extra?.depthWrite != null) params.depthWrite = extra.depthWrite;
  return new THREE.MeshStandardMaterial(params);
}

function canvasTexture(draw: (ctx: CanvasRenderingContext2D, size: number) => void, size = 128) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function serverTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#171c24";
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = "#3c4656";
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 122, 250);
  for (let y = 12; y < 246; y += 15) {
    ctx.fillStyle = "#12161c";
    ctx.fillRect(10, y, 108, 11);
    ctx.fillStyle = "#3d7bff";
    ctx.fillRect(16, y + 3, 5, 5);
    ctx.fillStyle = y % 30 === 12 ? "#7dffb2" : "#2a3342";
    ctx.fillRect(24, y + 3, 4, 5);
    ctx.fillStyle = "#2c3544";
    ctx.fillRect(34, y + 4, 62, 3);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function tileTexture() {
  const texture = canvasTexture((ctx, size) => {
    ctx.fillStyle = "#d7e1ec";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#8ea0b4";
    for (let y = 8; y < size; y += 16) {
      for (let x = 8; x < size; x += 16) {
        ctx.beginPath();
        ctx.arc(x, y, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, 128);
  if (!texture) return null;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3.2, 1.4);
  return texture;
}

function louverTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#e7eef5";
  ctx.fillRect(0, 0, 64, 160);
  ctx.fillStyle = "#9aabbc";
  for (let y = 6; y < 154; y += 9) ctx.fillRect(5, y, 54, 3);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function tag(position: [number, number, number]) {
  const element = document.createElement("div");
  element.style.cssText = [
    "background:rgba(255,255,255,0.94)",
    "color:#1a2130",
    "font:600 11px ui-monospace,monospace",
    "letter-spacing:0.01em",
    "padding:3px 7px",
    "border-radius:999px",
    "box-shadow:0 4px 14px rgba(16,24,40,0.16)",
    "white-space:nowrap",
    "pointer-events:none",
  ].join(";");
  const label = new CSS2DObject(element);
  label.position.set(...position);
  return { label, element };
}

function place(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: [number, number, number],
  opts?: { cast?: boolean; receive?: boolean }
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.castShadow = opts?.cast ?? true;
  mesh.receiveShadow = opts?.receive ?? true;
  parent.add(mesh);
  return mesh;
}

function fanAssembly(radius: number, blade: THREE.Material, shroud: THREE.Material) {
  const root = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.028, 8, 28), shroud);
  ring.rotation.x = Math.PI / 2;
  ring.castShadow = false;
  root.add(ring);
  const blades = new THREE.Group();
  for (let index = 0; index < 6; index += 1) {
    const vane = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.92, 0.025, radius * 0.15), blade);
    vane.castShadow = false;
    vane.rotation.y = (index / 6) * Math.PI * 2;
    vane.translateX(radius * 0.4);
    blades.add(vane);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.13, radius * 0.13, 0.05, 14), blade);
  hub.castShadow = false;
  blades.add(hub);
  root.add(blades);
  return { root, blades };
}

function streaks(
  count: number,
  color: string,
  origin: THREE.Vector3,
  travel: THREE.Vector3,
  spread: THREE.Vector3,
  speed: number
) {
  const geometry = new THREE.BoxGeometry(1, 0.028, 0.028);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  const dummy = new THREE.Object3D();
  const direction = travel.clone().normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), direction);
  const seeds = Array.from({ length: count }, () => ({
    along: Math.random(),
    x: Math.random() - 0.5,
    y: Math.random() - 0.5,
    z: Math.random() - 0.5,
    phase: Math.random() * Math.PI * 2,
  }));
  const length = travel.length();
  const stream = {
    mesh,
    base: speed,
    gain: 1,
    tick(time: number) {
      const shown = stream.gain <= 0.05 ? 0 : Math.max(1, Math.min(count, Math.round(count * Math.min(stream.gain, 1))));
      mesh.count = shown;
      if (!shown) return;
      material.opacity = Math.min(0.95, 0.28 + 0.55 * Math.min(stream.gain, 1.4));
      const pace = stream.base * (0.6 + 0.55 * Math.min(stream.gain, 1.6));
      const tail = 0.1;
      for (let index = 0; index < shown; index += 1) {
        const seed = seeds[index];
        const head = (seed.along + time * pace) % 1;
        const back = Math.max(0, head - tail);
        const mid = (head + back) / 2;
        dummy.position.set(
          origin.x + seed.x * spread.x + travel.x * mid,
          origin.y + seed.y * spread.y + travel.y * mid + Math.sin(time * 1.5 + seed.phase) * 0.03,
          origin.z + seed.z * spread.z + travel.z * mid
        );
        dummy.quaternion.copy(quat);
        dummy.scale.set(Math.max((head - back) * length, 0.04), 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
  return stream;
}

function pipe(points: [number, number, number][], radius: number, material: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 28, radius, 8, false), material);
}

function pickFrom(object: THREE.Object3D | null): PickId | undefined {
  let current = object;
  while (current) {
    const id = current.userData.pick as PickId | undefined;
    if (id) return id;
    current = current.parent;
  }
  return undefined;
}

export default function FacilityHall({
  flows,
  view,
}: {
  flows: EnergyFlows;
  view: "annual" | "peak";
}) {
  const host = useRef<HTMLDivElement>(null);
  const resetRef = useRef<(() => void) | null>(null);
  const pickRef = useRef<(id: PickId) => void>(() => {});
  const cameraMemory = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const [picked, setPicked] = useState<PickId>("crah");
  pickRef.current = setPicked;

  const unit = view === "peak" ? "MW" : "GWh";
  const shares = view === "peak" ? flows.peak : flows.annual;
  const heat = shares.it * (1 + ROOM_OVERHEAD);
  const spec = ARCHITECTURES[flows.architecture];
  const machine = flows.architecture === "liquid" ? "Coolant unit" : "CRAH";
  const rejector =
    flows.architecture === "water" ? "Cooling tower" : flows.architecture === "liquid" ? "Dry cooler" : "Condenser";
  const cop =
    view === "peak"
      ? flows.peakFreeCooling
        ? "Compressor off. Outdoor air is carrying the heat."
        : `COP ${formatSig(flows.peakCop)}${flows.peakCop ? `, ${formatSig(3.517 / flows.peakCop)} kW/ton` : ""}.`
      : `Economizer ${formatSig(flows.freeCoolingHours)} h, ${formatSig((flows.freeCoolingHours / HOURS_PER_YEAR) * 100)}% of the year.`;

  const rows = rackCount(flows.itMw);
  const liquid = flows.architecture === "liquid";
  const card: Record<PickId, { title: string; body: string }> = {
    ups: {
      title: "UPS and switchgear",
      body: `${amount(shares.total, unit)} arrives from the substation. Conversion and distribution losses are ${amount(shares.loss, unit)}, ${share(shares.loss, shares.total)}.`,
    },
    busway: {
      title: "Overhead busway",
      body: `Carries ${amount(shares.it, unit)} of IT load from the UPS row to ${rows} racks a side.`,
    },
    racks: {
      title: "Server racks",
      body: liquid
        ? `Two rows of ${rows}, with a manifold on each rack. IT equipment ${amount(shares.it, unit)}, ${share(shares.it, shares.total)}. ${spec.label}.`
        : `Two rows of ${rows}. Cold aisle in front, contained hot aisle between the backs. IT equipment ${amount(shares.it, unit)}, ${share(shares.it, shares.total)}. ${spec.label}.`,
    },
    floor: {
      title: "Raised floor",
      body: liquid
        ? `Tiles still feed the room air. The IT heat leaves in the coolant. Fans and pumps ${amount(shares.transport, unit)}.`
        : `Cold supply moves in the plenum and comes up through the tiles. Fans and pumps ${amount(shares.transport, unit)}.`,
    },
    aisle: {
      title: "Hot aisle",
      body: liquid
        ? `Containment keeps the leftover room air in the aisle. Chip heat is in the manifolds. Heat to reject ${amount(heat, unit)}.`
        : `Containment keeps exhaust out of the room and sends it back to the ${machine.toLowerCase()}. Heat to reject ${amount(heat, unit)}.`,
    },
    crah: {
      title: machine,
      body: liquid
        ? `Room air only. The load is on the coolant loop. Cooling ${amount(shares.cooling, unit)}. Fans and pumps ${amount(shares.transport, unit)}. ${cop}`
        : `Draws the hot aisle and supplies the floor. Cooling ${amount(shares.cooling, unit)}. Fans and pumps ${amount(shares.transport, unit)}. ${cop}`,
    },
    reject: {
      title: rejector,
      body: `Heat leaves the building here. ${amount(heat, unit)} thermal. Tracks ${spec.outdoor}.`,
    },
    cdu: {
      title: "Coolant distribution",
      body: `Supply and return on every rack, then out to the dry cooler. Cooling ${amount(shares.cooling, unit)}. Fans and pumps ${amount(shares.transport, unit)}. ${cop}`,
    },
    person: {
      title: "Person",
      body: "About 1.8 m, so the racks and the plant read at equipment scale.",
    },
  };
  const active = card[picked] ?? card.crah;
  const itBasis = shares.it > 0 ? shares.it : 1;
  const transportFrac = shares.transport / itBasis;
  const coolingFrac = shares.cooling / itBasis;
  const lossFrac = shares.loss / itBasis;
  const duty = view === "peak" ? 1 : Math.min(1, Math.max(0.12, flows.utilization));
  const nameplate = Math.min(1.5, Math.max(0.45, flows.itMw / 100));
  const economizer =
    view === "peak" ? (flows.peakFreeCooling ? 1 : 0) : Math.min(1, flows.freeCoolingHours / HOURS_PER_YEAR);
  const live = useRef({
    totalText: "",
    itText: "",
    coolText: "",
    heatText: "",
    duty: 1,
    airGain: 1,
    liquidGain: 1,
    exhaustGain: 1,
    fan: 7,
    rejectFan: 7,
    lossGlow: 0.8,
    busSpeed: 0.28,
    led: 1,
  });
  live.current = {
    totalText: amount(shares.total, unit),
    itText: `IT ${amount(shares.it, unit)}`,
    coolText:
      view === "peak" && flows.peakFreeCooling
        ? "Economizer"
        : view === "peak" && flows.peakCop
          ? `COP ${formatSig(flows.peakCop)}`
          : amount(shares.cooling, unit),
    heatText: `${amount(heat, unit)} heat`,
    duty,
    airGain: Math.min(
      liquid ? 0.5 : 1.8,
      (0.4 * (transportFrac / 0.08) + 0.6 * (coolingFrac / 0.28)) * duty * (liquid ? 0.45 : 1)
    ),
    liquidGain:
      flows.architecture === "air"
        ? 0
        : Math.min(1.8, (flows.architecture === "water" ? 0.55 + coolingFrac / 0.22 : 0.75 + coolingFrac / 0.16) * duty),
    exhaustGain: Math.min(1.6, (0.7 + 0.3 * (1 - economizer)) * duty),
    fan: Math.min(14, (3.2 + 48 * transportFrac) * duty),
    rejectFan: Math.min(14, (3.2 + 48 * transportFrac) * duty * (1 - 0.8 * economizer)),
    lossGlow: 0.2 + Math.min(1.6, lossFrac / 0.06) * duty,
    busSpeed: (0.14 + 0.22 * nameplate) * (0.4 + 0.6 * duty),
    led: duty * nameplate,
  };

  useEffect(() => {
    setPicked(flows.architecture === "liquid" ? "cdu" : "crah");
  }, [flows.architecture]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#232a36");
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
    const homePosition = new THREE.Vector3(15.4, 7.5, 10.6);
    const homeTarget = new THREE.Vector3(-0.2, 1.4, -0.55);
    camera.position.copy(cameraMemory.current?.position ?? homePosition);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    element.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    pmrem.dispose();

    const labels = new CSS2DRenderer();
    labels.domElement.style.position = "absolute";
    labels.domElement.style.inset = "0";
    labels.domElement.style.pointerEvents = "none";
    element.appendChild(labels.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.copy(cameraMemory.current?.target ?? homeTarget);
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minDistance = 6;
    controls.maxDistance = 28;
    controls.update();
    resetRef.current = () => {
      camera.position.copy(homePosition);
      controls.target.copy(homeTarget);
      controls.update();
    };

    scene.add(new THREE.HemisphereLight("#f4f8ff", "#8b97a8", 0.72));
    scene.add(new THREE.AmbientLight("#ffffff", 0.18));
    const sun = new THREE.DirectionalLight("#fffaf4", 1.55);
    sun.position.set(9, 16, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 40;
    sun.shadow.camera.left = -14;
    sun.shadow.camera.right = 14;
    sun.shadow.camera.top = 14;
    sun.shadow.camera.bottom = -14;
    scene.add(sun);
    const fill = new THREE.DirectionalLight("#d7e6ff", 0.45);
    fill.position.set(-8, 7, 12);
    scene.add(fill);
    const warm = new THREE.PointLight("#ffb089", 1.4, 7, 2);
    warm.position.set(0, 2.1, -0.5);
    scene.add(warm);
    const cool = new THREE.PointLight("#9fd6ff", 1.1, 7, 2);
    cool.position.set(0, 0.7, 2.2);
    scene.add(cool);

    const wallMat = standard("#f5f8fb", { metalness: 0.04, roughness: 0.72 });
    const floorMat = standard("#e7eef6", { metalness: 0.05, roughness: 0.86 });
    const yardMat = standard("#d5e0ea", { metalness: 0.04, roughness: 0.9 });
    const steel = standard("#c5d0dc", { metalness: 0.62, roughness: 0.32 });
    const darkSteel = standard("#3a4352", { metalness: 0.55, roughness: 0.34 });
    const rackBody = standard("#2a3140", { metalness: 0.48, roughness: 0.32 });
    const glass = standard("#c5daf0", { metalness: 0.08, roughness: 0.06, transparent: true, opacity: 0.2, depthWrite: false });
    const shroudMat = standard("#d5dee8", { metalness: 0.7, roughness: 0.28 });
    const bladeMat = standard("#eef3f8", { metalness: 0.65, roughness: 0.25 });
    const hotAisleMat = standard("#f4e7e0", { metalness: 0.02, roughness: 0.84 });
    const pipeMat = standard(WATER, { metalness: 0.55, roughness: 0.28, emissive: WATER, emissiveIntensity: 0.18 });
    const faces = serverTexture();
    const louvers = louverTexture();
    const tiles = tileTexture();
    const faceMat = standard("#ffffff", { map: faces ?? undefined, metalness: 0.12, roughness: 0.4 });
    const louverMat = standard("#ffffff", { map: louvers ?? undefined, metalness: 0.18, roughness: 0.42 });
    const tileMat = standard("#ffffff", { map: tiles ?? undefined, metalness: 0.08, roughness: 0.55 });
    const returnMat = standard(RETURN, { metalness: 0.5, roughness: 0.3, emissive: RETURN, emissiveIntensity: 0.16 });
    const architecture = flows.architecture;
    const liquidHall = architecture === "liquid";
    const rowX = rowXs(rackCount(flows.itMw));
    const rowStart = rowX[0];
    const rowEnd = rowX[rowX.length - 1];
    const rowMid = (rowStart + rowEnd) / 2;
    const rowSpan = Math.max(1.2, rowEnd - rowStart);

    const slab = place(scene, new THREE.PlaneGeometry(22, 15), floorMat, [0.4, 0, -0.5], { cast: false });
    slab.rotation.x = -Math.PI / 2;
    const yard = place(scene, new THREE.PlaneGeometry(6.2, 9), yardMat, [9.6, 0.012, -0.6], { cast: false });
    yard.rotation.x = -Math.PI / 2;
    const grid = new THREE.GridHelper(15, 30, "#c3ceda", "#d5e0ea");
    grid.scale.set(22 / 15, 1, 1);
    grid.position.set(0.4, 0.015, -0.5);
    scene.add(grid);

    place(scene, new THREE.BoxGeometry(0.16, 4.3, 12.2), wallMat, [-7.55, 2.15, -0.7]);
    place(scene, new THREE.BoxGeometry(15.4, 4.3, 0.16), wallMat, [-0.1, 2.15, -5.35]);
    place(scene, new THREE.BoxGeometry(0.16, 4.3, 3.3), wallMat, [7.35, 2.15, -3.7]);
    const roof = place(scene, new THREE.BoxGeometry(14.6, 0.1, 4.4), wallMat, [-0.2, 4.25, -3.15]);
    roof.castShadow = true;
    place(scene, new THREE.BoxGeometry(3.2, 0.05, 0.12), standard("#f7fbff", { emissive: "#f4f7ff", emissiveIntensity: 0.7, roughness: 0.3 }), [-1.2, 3.95, -1.05], { cast: false });
    place(scene, new THREE.BoxGeometry(3.2, 0.05, 0.12), standard("#f7fbff", { emissive: "#f4f7ff", emissiveIntensity: 0.7, roughness: 0.3 }), [2.2, 3.95, -1.05], { cast: false });

    const sprinkler = place(scene, new THREE.CylinderGeometry(0.035, 0.035, 8.4, 10), standard("#8d98a6", { metalness: 0.7, roughness: 0.3 }), [-0.4, 3.85, -2.6], { cast: false });
    sprinkler.rotation.z = Math.PI / 2;
    for (const x of [-2.4, -0.6, 1.2, 2.8]) {
      place(scene, new THREE.ConeGeometry(0.05, 0.1, 8), standard("#6e7886", { metalness: 0.6, roughness: 0.35 }), [x, 3.72, -2.6], { cast: false });
    }

    const deckMat = floorMat;
    place(scene, new THREE.BoxGeometry(9.7, 0.1, 8.5), deckMat, [-2.55, 0.41, -1.05], { cast: false });
    place(scene, new THREE.BoxGeometry(4.5, 0.1, 6.55), deckMat, [4.85, 0.41, -2.02], { cast: false });
    for (const x of [2.7, 3.7, 4.7, 5.5]) {
      for (const z of [1.75, 2.45, 3.05]) {
        place(scene, new THREE.BoxGeometry(0.1, 0.36, 0.1), standard("#b7c4d2", { metalness: 0.2, roughness: 0.6 }), [x, 0.18, z], { cast: false });
      }
    }
    const floorGroup = new THREE.Group();
    floorGroup.userData.pick = "floor";
    scene.add(floorGroup);
    const tile = place(floorGroup, new THREE.BoxGeometry(rowSpan + 1.2, 0.025, 1.35), tileMat, [rowMid, FLOOR_Y + 0.02, 2.05], { cast: false });
    tile.receiveShadow = true;

    const aisle = new THREE.Group();
    aisle.userData.pick = "aisle";
    scene.add(aisle);
    const aisleEdge = rowSpan / 2 + 0.7;
    place(aisle, new THREE.BoxGeometry(rowSpan + 1.5, 0.03, 1.42), hotAisleMat, [rowMid, FLOOR_Y + 0.025, -0.5], { cast: false });
    place(aisle, new THREE.BoxGeometry(rowSpan + 1.7, 0.05, 1.55), glass, [rowMid, FLOOR_Y + RACK_H + 0.08, -0.5], { cast: false, receive: false });
    for (const x of [rowMid - aisleEdge, rowMid + aisleEdge]) {
      for (const z of [-1.22, 0.22]) {
        place(aisle, new THREE.BoxGeometry(0.06, RACK_H, 0.06), darkSteel, [x, FLOOR_Y + RACK_H / 2, z]);
      }
    }
    place(aisle, new THREE.BoxGeometry(0.04, RACK_H, 1.4), glass, [rowMid + aisleEdge, FLOOR_Y + RACK_H / 2, -0.5], { cast: false, receive: false });
    const hinge = new THREE.Group();
    hinge.position.set(rowMid - aisleEdge, 0, 0.18);
    hinge.rotation.y = -0.65;
    aisle.add(hinge);
    place(hinge, new THREE.BoxGeometry(0.04, RACK_H, 1.36), glass, [0, FLOOR_Y + RACK_H / 2, -0.68], { cast: false, receive: false });

    const racks = new THREE.Group();
    racks.userData.pick = "racks";
    scene.add(racks);
    const leds: THREE.MeshStandardMaterial[] = [];
    const rackMaterial = (front: "posZ" | "negZ"): THREE.Material[] => {
      const materials = [rackBody, rackBody, rackBody, rackBody, rackBody, rackBody];
      materials[front === "posZ" ? 4 : 5] = faceMat;
      return materials;
    };
    for (const x of rowX) {
      for (const [z, front] of [
        [FRONT_Z, "posZ"],
        [BACK_Z, "negZ"],
      ] as const) {
        const rack = new THREE.Mesh(new THREE.BoxGeometry(RACK_W, RACK_H, RACK_D), rackMaterial(front));
        rack.position.set(x, FLOOR_Y + RACK_H / 2, z);
        rack.castShadow = true;
        rack.receiveShadow = true;
        racks.add(rack);
        const led = standard(POWER, { emissive: POWER, emissiveIntensity: 0.8, roughness: 0.3 });
        leds.push(led);
        const side = front === "posZ" ? 1 : -1;
        place(racks, new THREE.BoxGeometry(0.025, 1.35, 0.04), led, [x + 0.34, FLOOR_Y + 1.05, z + side * 0.5], { cast: false });
        if (liquidHall) {
          place(racks, new THREE.BoxGeometry(0.62, 0.05, 0.08), pipeMat, [x, FLOOR_Y + RACK_H - 0.08, z + side * 0.42], { cast: false });
          place(racks, new THREE.BoxGeometry(0.62, 0.05, 0.08), returnMat, [x, FLOOR_Y + RACK_H - 0.16, z + side * 0.42], { cast: false });
        }
      }
    }

    const busway = new THREE.Group();
    busway.userData.pick = "busway";
    scene.add(busway);
    const busStart = -5.6;
    const busEnd = rowEnd + 0.5;
    const busMid = (busStart + busEnd) / 2;
    const busLen = busEnd - busStart;
    place(busway, new THREE.BoxGeometry(busLen, 0.1, 0.18), darkSteel, [busMid, 3.18, FRONT_Z]);
    place(busway, new THREE.BoxGeometry(rowSpan + 1.4, 0.05, 0.62), steel, [rowMid, 3.58, -0.5], { cast: false });
    place(busway, new THREE.BoxGeometry(rowSpan + 1.4, 0.08, 0.03), steel, [rowMid, 3.52, -0.2], { cast: false });
    place(busway, new THREE.BoxGeometry(rowSpan + 1.4, 0.08, 0.03), steel, [rowMid, 3.52, -0.8], { cast: false });
    for (const x of rowX) {
      place(busway, new THREE.BoxGeometry(0.05, 0.62, 0.05), darkSteel, [x, 2.82, FRONT_Z], { cast: false });
    }
    const pulseMat = new THREE.MeshBasicMaterial({ color: POWER });
    const pulses: THREE.Mesh[] = [];
    for (let index = 0; index < 5; index += 1) {
      const pulse = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.1), pulseMat);
      pulse.position.set(-5, 3.28, FRONT_Z);
      pulse.raycast = () => {};
      busway.add(pulse);
      pulses.push(pulse);
    }
    for (const x of [rowX[0], rowX[Math.floor(rowX.length / 2)], rowX[rowX.length - 1]]) {
      const drop = pipe(
        [
          [x, 3.45, -0.5],
          [x, 2.9, -0.5],
          [x, FLOOR_Y + RACK_H + 0.02, BACK_Z],
        ],
        0.025,
        standard("#2c3340", { metalness: 0.4, roughness: 0.45 })
      );
      drop.castShadow = false;
      busway.add(drop);
    }

    const electrical = new THREE.Group();
    electrical.userData.pick = "ups";
    scene.add(electrical);
    place(electrical, new THREE.BoxGeometry(0.85, 2.15, 1.35), darkSteel, [-6.15, FLOOR_Y + 1.08, -3.15]);
    place(electrical, new THREE.BoxGeometry(0.7, 1.9, 0.7), standard("#2f3848", { metalness: 0.5, roughness: 0.35 }), [-6.15, FLOOR_Y + 0.95, -1.85]);
    place(electrical, new THREE.BoxGeometry(0.7, 1.9, 0.7), standard("#2f3848", { metalness: 0.5, roughness: 0.35 }), [-6.15, FLOOR_Y + 0.95, -0.95]);
    const pduMat = standard("#262c38", { metalness: 0.45, roughness: 0.35 });
    place(electrical, new THREE.BoxGeometry(0.55, 1.7, 0.42), pduMat, [-6.2, FLOOR_Y + 0.85, 0.15]);
    place(electrical, new THREE.BoxGeometry(0.55, 1.7, 0.42), pduMat, [-6.2, FLOOR_Y + 0.85, 0.75]);
    const feeder = standard(POWER, { emissive: POWER, emissiveIntensity: 0.85, roughness: 0.3 });
    place(electrical, new THREE.BoxGeometry(0.08, 0.08, 1.7), feeder, [-6.15, FLOOR_Y + 1.55, -1.4], { cast: false });

    const hallFans: THREE.Object3D[] = [];
    const rejectFans: THREE.Object3D[] = [];
    const flows3d: { stream: ReturnType<typeof streaks>; role: "air" | "liquid" | "exhaust" }[] = [];
    const addFlow = (stream: ReturnType<typeof streaks>, role: "air" | "liquid" | "exhaust") => {
      flows3d.push({ stream, role });
      scene.add(stream.mesh);
    };

    const crah = new THREE.Group();
    crah.userData.pick = "crah";
    scene.add(crah);
    const crahBody = [steel, steel, steel, steel, louverMat, steel];
    for (const z of [0.55, -1.35]) {
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(liquidHall ? 1.15 : 1.45, liquidHall ? 1.9 : 2.25, 1.35), crahBody);
      cabinet.position.set(5.55, FLOOR_Y + (liquidHall ? 0.95 : 1.12), z);
      cabinet.castShadow = true;
      cabinet.receiveShadow = true;
      crah.add(cabinet);
      const fan = fanAssembly(liquidHall ? 0.3 : 0.38, bladeMat, shroudMat);
      fan.root.position.set(5.55, FLOOR_Y + (liquidHall ? 1.98 : 2.32), z);
      crah.add(fan.root);
      hallFans.push(fan.blades);
    }

    const reject = new THREE.Group();
    reject.userData.pick = "reject";
    scene.add(reject);
    const outdoorX = 8.15;
    const outdoorZ = 1.45;
    if (architecture === "water") {
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(0.78, 1.02, 2.7, 24),
        standard("#dce5ee", { metalness: 0.35, roughness: 0.4 })
      );
      tower.position.set(outdoorX, 1.35, outdoorZ);
      tower.castShadow = true;
      reject.add(tower);
      const fan = fanAssembly(0.58, bladeMat, shroudMat);
      fan.root.position.set(outdoorX, 2.75, outdoorZ);
      reject.add(fan.root);
      rejectFans.push(fan.blades);
      const supply = pipe(
        [
          [5.9, 1.15, 0.55],
          [7.2, 1.05, 0.7],
          [outdoorX - 0.2, 0.7, outdoorZ],
        ],
        0.07,
        pipeMat
      );
      const returnPipe = pipe(
        [
          [5.9, 0.85, -0.2],
          [7.2, 0.75, 0.15],
          [outdoorX - 0.2, 0.55, outdoorZ + 0.35],
        ],
        0.07,
        returnMat
      );
      supply.userData.pick = "reject";
      returnPipe.userData.pick = "reject";
      reject.add(supply, returnPipe);
    } else if (liquidHall) {
      const cooler = new THREE.Mesh(
        new THREE.BoxGeometry(2.15, 1.35, 2.05),
        standard("#d5e0ea", { metalness: 0.45, roughness: 0.35 })
      );
      cooler.position.set(outdoorX, 0.85, outdoorZ);
      cooler.castShadow = true;
      reject.add(cooler);
      for (const offset of [-0.62, 0, 0.62]) {
        const fan = fanAssembly(0.28, bladeMat, shroudMat);
        fan.root.position.set(outdoorX + offset, 1.62, outdoorZ);
        reject.add(fan.root);
        rejectFans.push(fan.blades);
      }
    } else {
      const condenser = new THREE.Mesh(
        new THREE.BoxGeometry(1.25, 1.85, 2.3),
        standard("#d7e1eb", { metalness: 0.4, roughness: 0.38 })
      );
      condenser.position.set(outdoorX, 1.05, outdoorZ);
      condenser.castShadow = true;
      reject.add(condenser);
      const fan = fanAssembly(0.5, bladeMat, shroudMat);
      fan.root.position.set(outdoorX, 2.1, outdoorZ);
      reject.add(fan.root);
      rejectFans.push(fan.blades);
      for (let index = 0; index < 6; index += 1) {
        place(
          reject,
          new THREE.BoxGeometry(0.03, 0.05, 1.9),
          standard(HOT, { emissive: HOT, emissiveIntensity: 0.28, roughness: 0.4 }),
          [outdoorX - 0.66, 0.4 + index * 0.24, outdoorZ],
          { cast: false }
        );
      }
      const duct = place(scene, new THREE.BoxGeometry(2.4, 0.28, 0.46), steel, [7.15, FLOOR_Y + 2.2, 0.55], { cast: false });
      duct.userData.pick = "reject";
    }

    if (liquidHall) {
      const cduX = Math.min(rowEnd + 1.7, 5.7);
      const cdu = new THREE.Group();
      cdu.userData.pick = "cdu";
      scene.add(cdu);
      place(cdu, new THREE.BoxGeometry(1.15, 1.7, 1.7), standard("#d5e0ea", { metalness: 0.42, roughness: 0.34 }), [cduX, FLOOR_Y + 0.85, -0.5]);
      const pump = fanAssembly(0.22, bladeMat, shroudMat);
      pump.root.position.set(cduX, FLOOR_Y + 1.7, -0.5);
      cdu.add(pump.root);
      hallFans.push(pump.blades);
      const headerY = FLOOR_Y + RACK_H + 0.18;
      for (const z of [FRONT_Z, BACK_Z]) {
        cdu.add(pipe([[cduX, headerY, z], [rowEnd, headerY, z], [rowStart, headerY, z]], 0.045, pipeMat));
        cdu.add(pipe([[cduX, headerY - 0.14, z + 0.16], [rowEnd, headerY - 0.14, z + 0.16], [rowStart, headerY - 0.14, z + 0.16]], 0.04, returnMat));
        for (const x of rowX) {
          cdu.add(pipe([[x, headerY, z], [x, FLOOR_Y + RACK_H - 0.02, z]], 0.028, pipeMat));
          cdu.add(pipe([[x, headerY - 0.14, z + 0.16], [x, FLOOR_Y + RACK_H - 0.12, z]], 0.026, returnMat));
        }
      }
      cdu.add(
        pipe(
          [
            [cduX, FLOOR_Y + 1.55, -0.15],
            [6.6, 2.25, 0.35],
            [outdoorX - 0.2, 1.7, outdoorZ],
          ],
          0.07,
          pipeMat
        )
      );
      cdu.add(
        pipe(
          [
            [cduX, FLOOR_Y + 1.2, -0.45],
            [6.6, 1.95, 0.75],
            [outdoorX - 0.2, 1.4, outdoorZ + 0.2],
          ],
          0.065,
          returnMat
        )
      );
      addFlow(streaks(56, WATER, new THREE.Vector3(cduX, headerY, FRONT_Z), new THREE.Vector3(rowStart - cduX, 0, 0), new THREE.Vector3(0.15, 0.06, 0.08), 0.24), "liquid");
      addFlow(streaks(48, RETURN, new THREE.Vector3(rowStart, headerY - 0.14, FRONT_Z + 0.16), new THREE.Vector3(cduX - rowStart, 0, 0), new THREE.Vector3(0.15, 0.06, 0.08), 0.22), "liquid");
    }

    const person = new THREE.Group();
    person.userData.pick = "person";
    person.position.set(1.55, FLOOR_Y, 2.15);
    scene.add(person);
    const cloth = standard("#343c4a", { metalness: 0.08, roughness: 0.72 });
    const skin = standard("#d2b094", { metalness: 0.02, roughness: 0.68 });
    place(person, new THREE.CapsuleGeometry(0.07, 0.48, 4, 8), cloth, [-0.09, 0.38, 0]);
    place(person, new THREE.CapsuleGeometry(0.07, 0.48, 4, 8), cloth, [0.09, 0.38, 0]);
    place(person, new THREE.CapsuleGeometry(0.16, 0.46, 4, 8), cloth, [0, 0.95, 0]);
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.22, 1.2, 0);
    leftArm.rotation.z = 0.18;
    person.add(leftArm);
    place(leftArm, new THREE.CapsuleGeometry(0.045, 0.32, 3, 6), cloth, [0, -0.2, 0], { cast: false });
    const rightArm = new THREE.Group();
    rightArm.position.set(0.22, 1.2, 0);
    rightArm.rotation.z = -0.12;
    person.add(rightArm);
    place(rightArm, new THREE.CapsuleGeometry(0.045, 0.32, 3, 6), cloth, [0, -0.2, 0], { cast: false });
    place(person, new THREE.SphereGeometry(0.13, 16, 16), skin, [0, 1.48, 0]);

    const totalTag = tag([-6.15, 3.15, -2.2]);
    const itTag = tag([rowMid, 3.55, FRONT_Z]);
    const coolTag = tag(liquidHall ? [Math.min(rowEnd + 1.7, 5.7), 3.05, -0.5] : [5.45, 3.15, 0.55]);
    const heatTag = tag([outdoorX, architecture === "water" ? 3.45 : 2.85, outdoorZ]);
    scene.add(totalTag.label, itTag.label, coolTag.label, heatTag.label);

    addFlow(streaks(72, HOT, new THREE.Vector3(rowMid, 1.15, -0.5), new THREE.Vector3(0.2, 1.55, 0), new THREE.Vector3(rowSpan + 0.8, 0.15, 0.7), 0.26), "air");
    addFlow(streaks(42, HOT, new THREE.Vector3(rowMid, 2.55, -0.5), new THREE.Vector3(4.8, 0.15, 1.4), new THREE.Vector3(rowSpan, 0.2, 0.35), 0.2), "air");
    addFlow(streaks(48, COLD, new THREE.Vector3(5.1, 0.22, 1.7), new THREE.Vector3(-4.6, 0, 0.35), new THREE.Vector3(0.35, 0.08, 0.8), 0.18), "air");
    addFlow(streaks(64, COLD, new THREE.Vector3(rowMid, 0.55, 2.05), new THREE.Vector3(0, 1.15, -0.85), new THREE.Vector3(rowSpan + 0.6, 0.1, 0.45), 0.24), "air");
    if (architecture === "water") {
      addFlow(streaks(24, WATER, new THREE.Vector3(6.1, 1.1, 0.6), new THREE.Vector3(2.4, -0.35, 0.5), new THREE.Vector3(0.12, 0.08, 0.12), 0.2), "liquid");
      addFlow(streaks(40, "#f7fbff", new THREE.Vector3(outdoorX, 3.05, outdoorZ), new THREE.Vector3(0.1, 1.6, 0), new THREE.Vector3(0.8, 0.1, 0.8), 0.28), "exhaust");
    } else {
      addFlow(
        streaks(liquidHall ? 24 : 36, HOT, new THREE.Vector3(outdoorX, liquidHall ? 1.8 : 2.2, outdoorZ), new THREE.Vector3(0.1, 1.4, 0), new THREE.Vector3(liquidHall ? 1.4 : 0.6, 0.1, 0.7), 0.3),
        "exhaust"
      );
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const pointerToRay = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
    };
    const onDown = (event: PointerEvent) => {
      downX = event.clientX;
      downY = event.clientY;
    };
    const onMove = (event: PointerEvent) => {
      pointerToRay(event);
      const hit = raycaster.intersectObjects(scene.children, true).find((item) => pickFrom(item.object));
      renderer.domElement.style.cursor = hit ? "pointer" : "grab";
    };
    const onPointer = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - downX, event.clientY - downY) > 5) return;
      pointerToRay(event);
      const hit = raycaster.intersectObjects(scene.children, true).find((item) => pickFrom(item.object));
      const id = hit ? pickFrom(hit.object) : undefined;
      if (id) pickRef.current(id);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerup", onPointer);

    const resize = () => {
      const width = element.clientWidth || 1;
      const height = element.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      labels.setSize(width, height);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);

    const timer = new THREE.Timer();
    timer.connect(document);
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      timer.update();
      const time = timer.getElapsed();
      const delta = timer.getDelta();
      const now = live.current;
      totalTag.element.textContent = now.totalText;
      itTag.element.textContent = now.itText;
      coolTag.element.textContent = now.coolText;
      heatTag.element.textContent = now.heatText;
      feeder.emissiveIntensity = now.lossGlow;
      for (const item of flows3d) {
        item.stream.gain = item.role === "air" ? now.airGain : item.role === "liquid" ? now.liquidGain : now.exhaustGain;
        item.stream.tick(time);
      }
      for (const blades of hallFans) blades.rotation.y += delta * now.fan;
      for (const blades of rejectFans) blades.rotation.y += delta * now.rejectFan;
      for (let index = 0; index < leds.length; index += 1) {
        const pulse = 0.5 + 0.5 * Math.sin(time * (1.4 + now.led) + index * 0.7);
        leds[index].emissiveIntensity = now.led * (0.25 + 0.85 * pulse);
      }
      for (let index = 0; index < pulses.length; index += 1) {
        const along = (time * live.current.busSpeed + index / pulses.length) % 1;
        pulses[index].position.x = busStart + along * busLen;
        pulses[index].scale.x = 0.7 + 0.6 * Math.sin(along * Math.PI);
      }
      controls.update();
      renderer.render(scene, camera);
      labels.render(scene, camera);
    };
    loop();

    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (event.key === "r" || event.key === "R") resetRef.current?.();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      cameraMemory.current = { position: camera.position.clone(), target: controls.target.clone() };
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerup", onPointer);
      observer.disconnect();
      controls.dispose();
      scene.environment?.dispose();
      room.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material?.dispose();
      });
      const disposed = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry && !disposed.has(mesh.geometry)) {
          disposed.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const material = mesh.material;
        const list = Array.isArray(material) ? material : material ? [material] : [];
        for (const item of list) {
          if (disposed.has(item)) continue;
          disposed.add(item);
          const mapped = item as THREE.MeshStandardMaterial;
          if (mapped.map && !disposed.has(mapped.map)) {
            disposed.add(mapped.map);
            mapped.map.dispose();
          }
          item.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
    };
  }, [flows.architecture, rows]);

  return (
    <figure className="overflow-hidden rounded-md bg-[#232a36]" aria-label={`${active.title}. ${active.body}`}>
      <div className="relative h-[min(70vh,640px)] min-h-[440px]">
        <div ref={host} className="absolute inset-0" />
        <button
          type="button"
          onClick={() => resetRef.current?.()}
          className="absolute right-3 top-3 z-10 rounded-full bg-[#151b26]/80 px-2.5 py-1 text-[11px] text-white hover:bg-[#151b26]"
        >
          Reset view
        </button>
        <div className="pointer-events-none absolute left-4 top-4 z-10 max-w-[18rem] rounded-lg border border-[#c5d4ea] bg-white px-3 py-2.5 text-[#1a2130] shadow-lg">
          <p className="text-[15px] font-semibold text-[#2f6fe0]">{active.title}</p>
          <p className="mt-1 text-[13px] leading-snug">{active.body}</p>
        </div>
      </div>
      <div className="bg-[#f3f5f7] px-4 py-3 text-[#1c2430]">
        <p className="text-[12px] text-[#3c4654]">
          <span className="font-medium">Drag</span> to orbit
          <span className="mx-2 text-[#9aa6b2]">·</span>
          <span className="font-medium">Right-drag</span> to pan
          <span className="mx-2 text-[#9aa6b2]">·</span>
          <span className="font-medium">Scroll</span> to zoom
          <span className="mx-2 text-[#9aa6b2]">·</span>
          <span className="font-medium">Click</span> equipment
          <span className="mx-2 text-[#9aa6b2]">·</span>
          <span className="font-medium">R</span> resets
        </p>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px]">
          <Legend swatch={HOT} label="Hot air" />
          <Legend swatch={COLD} label="Cold air" />
          <Legend swatch="#f4e7e0" label="Hot aisle" />
          {liquid && <Legend swatch={WATER} label="Coolant supply" />}
          {liquid && <Legend swatch={RETURN} label="Coolant return" />}
          {flows.architecture === "water" && <Legend swatch={WATER} label="Condenser water" />}
          <Legend swatch="#2f3848" label="UPS / switchgear" />
          <Legend swatch={POWER} label="Busway" />
          <Legend swatch="#2a3140" label="Server rack" />
          <Legend swatch="#d7e1ec" label="Raised floor" />
          <Legend swatch="#e7eef5" label={liquid ? "Room air handler" : machine} />
          {liquid && <Legend swatch="#d5e0ea" label="Coolant unit" />}
          <Legend swatch="#d7e1eb" label={rejector} />
          <Legend swatch="#343c4a" label="Person, for scale" />
        </ul>
      </div>
    </figure>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className="inline-block h-2.5 w-2.5 rounded-full border border-black/10" style={{ background: swatch }} />
      {label}
    </li>
  );
}
