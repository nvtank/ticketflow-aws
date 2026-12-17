import * as THREE from 'three';
import type { zones } from './seat-preview';
type Seat = (typeof zones)[number];

const ink = '#161312';
const paper = '#fff0cd';

// Reuse the same grain on every proof without reading two full textures per keystroke.
function makeGrain() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 192;
  const ctx = tile.getContext('2d')!;
  const noise = ctx.createImageData(tile.width, tile.height);
  for (let i = 0; i < noise.data.length; i += 4) {
    const shade = Math.random() * 255;
    noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = shade;
    noise.data[i + 3] = 21;
  }
  ctx.putImageData(noise, 0, 0);
  return tile;
}

function printFace(
  canvas: HTMLCanvasElement,
  grain: HTMLCanvasElement,
  seat: Seat,
  photo: HTMLImageElement,
  back: boolean,
  color: string,
  title: string,
) {
  const ctx = canvas.getContext('2d')!;
  canvas.width = 1600;
  canvas.height = 800;
  const block = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const type = (label: string, x: number, y: number, font: string, color = ink) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(label, x, y);
  };
  const seam = back ? 320 : 1280;
  const base = back ? 320 : 0;
  block(back ? paper : color, 0, 0, 1600, 800);
  ctx.save();
  ctx.translate(base, 0);
  if (photo.naturalWidth) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 1280, 800);
    ctx.clip();
    ctx.filter = 'grayscale(1) contrast(1.45)';
    ctx.globalCompositeOperation = 'multiply';
    const scale = Math.max(1280 / photo.width, 800 / photo.height);
    ctx.drawImage(
      photo,
      (1280 - photo.width * scale) / 2,
      (800 - photo.height * scale) / 2,
      photo.width * scale,
      photo.height * scale,
    );
    ctx.restore();
  }
  const fade = ctx.createLinearGradient(0, 0, 1190, 0);
  fade.addColorStop(0, back ? paper : color);
  fade.addColorStop(0.48, back ? '#fff0cde5' : color + 'bc');
  fade.addColorStop(1, 'transparent');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 1280, 800);
  const printInk = back || color === '#FF4A1C' ? ink : paper;
  ctx.fillStyle = printInk;
  ctx.font = 'bold 38px Arial';
  ctx.fillText(title || 'T I C K F L O W    ✦    L I V E', 62, 96, 850);
  block(printInk, 60, 132, 602, 4);
  ctx.letterSpacing = '-14px';
  type(back ? 'BACK' : 'ALL', 44, 345, '900 250px Arial', printInk);
  type(back ? 'STAGE' : 'ACCESS', 42, 540, '900 221px Arial', printInk);
  ctx.letterSpacing = '0px';
  block(ink, 0, 624, 1280, 176);
  for (const [x, caption, value] of [
    [62, 'SECTION', seat.section],
    [606, 'ROW', seat.row],
    [930, 'SEAT', seat.seatCode],
  ] as const) {
    type(caption, x, 685, '32px monospace', paper);
    type(value, x, 760, 'bold 64px Arial', paper);
  }
  // Foil seal, cut into alternating rays.
  ctx.translate(1088, 168);
  ctx.beginPath();
  for (let i = 0; i < 56; i++) {
    const a = (i * Math.PI) / 28,
      r = i % 2 ? 108 : 126;
    ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  ctx.closePath();
  const foil = ctx.createConicGradient(0.5, 0, 0);
  ['#d1bcff', '#fffed2', '#a8e5ff', '#fffff3', '#e6b0f3', '#a1fcee', '#fffad4', '#d1bcff'].forEach(
    (c, i) => foil.addColorStop(i / 7, c),
  );
  ctx.fillStyle = foil;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 91, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(0.18);
  type('✦', -64, 47, 'bold 154px Arial');
  ctx.restore();
  ctx.save();
  ctx.translate(back ? 0 : 1280, 0);
  block(paper, 0, 0, 320, 800);
  ctx.translate(320, 0);
  ctx.rotate(Math.PI / 2);
  type('ADMIT ONE', 52, 84, 'bold 58px Arial');
  type('№ 0001', 555, 81, 'bold 43px monospace');
  for (let i = 0, x = 54; x < 744; i++) {
    const width = 3 + ((i * i + 7 * i) % 11);
    block(ink, x, 119, width, 112);
    x += width + 4 + (i % 6);
  }
  type('T F   /   L I V E   /   0 1', 59, 282, 'bold 34px monospace');
  ctx.restore();
  for (let y = 45; y < 757; y += 26) block(ink, seam - 2, y, 4, 14);
  ctx.fillStyle = ctx.createPattern(grain, 'repeat')!;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function ticketGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0.025, 0);
  shape.lineTo(1.55, 0);
  shape.absarc(1.6, 0, 0.05, Math.PI, 0, true);
  shape.lineTo(1.975, 0);
  shape.quadraticCurveTo(2, 0, 2, 0.025);
  shape.lineTo(2, 0.427);
  shape.absarc(2, 0.5, 0.073, -Math.PI / 2, -Math.PI * 1.5, true);
  shape.lineTo(2, 0.975);
  shape.quadraticCurveTo(2, 1, 1.975, 1);
  shape.lineTo(1.65, 1);
  shape.absarc(1.6, 1, 0.05, 0, -Math.PI, true);
  shape.lineTo(0.025, 1);
  shape.quadraticCurveTo(0, 1, 0, 0.975);
  shape.lineTo(0, 0.573);
  shape.absarc(0, 0.5, 0.073, Math.PI / 2, -Math.PI / 2, true);
  shape.lineTo(0, 0.025);
  shape.quadraticCurveTo(0, 0, 0.025, 0);
  for (let i = 1; i < 19; i++) {
    const hole = new THREE.Path();
    hole.absarc(1.6, 0.05 + i * 0.047, 0.006, 0, 2 * Math.PI, false);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelSize: 0.002,
    bevelThickness: 0.002,
    bevelSegments: 1,
    curveSegments: 10,
  });
  const pos = geo.getAttribute('position'),
    uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / 2;
    uv.setXY(i, pos.getZ(i) > 0 ? x : 1 - x, pos.getY(i));
  }
  // ExtrudeGeometry puts the back and front cap triangles before the edge.
  const caps = geo.groups[0]!.count;
  geo.clearGroups();
  geo.addGroup(0, caps / 2, 1);
  geo.addGroup(caps / 2, caps / 2, 0);
  geo.addGroup(caps, pos.count - caps, 2);
  return geo.center();
}

export function makePass(el: HTMLDivElement) {
  const grain = makeGrain();
  const faces = [document.createElement('canvas'), document.createElement('canvas')];
  const photo = new Image();
  let dirty = true;
  photo.onload = () => {
    dirty = true;
  };
  let source = '';
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  let renderer: THREE.WebGLRenderer | undefined;
  const model = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.1, 10);
  camera.position.z = 3.04;
  const maps = faces.map((face) => {
    const map = new THREE.CanvasTexture(face);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  });
  const materials = maps.map(
    (map) => new THREE.MeshPhongMaterial({ map, specular: 0x545047, shininess: 30 }),
  );
  materials.push(new THREE.MeshPhongMaterial({ color: 0xf3c391 }));
  const mesh = new THREE.Mesh(ticketGeometry(), materials);
  const key = new THREE.DirectionalLight(0xfff6ea, 1.7);
  key.position.set(-2, 4, 5);
  const rim = new THREE.DirectionalLight(0xffe3d0, 1.7);
  rim.position.set(3, 2, -4);
  model.add(mesh, key, rim, new THREE.AmbientLight(0xfffaf6, 1.95));
  if (gl) {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
    renderer.setSize(
      Math.min(1200, Math.max(680, innerWidth * 0.75)),
      Math.min(900, Math.max(510, innerWidth * 0.5625)),
      false,
    );
    el.append(canvas);
  }
  const fallback = () => {
    el.dataset.flat = '';
    el.replaceChildren(faces[0]!);
    el.style.aspectRatio = '2';
    el.style.height = 'auto';
  };
  if (!renderer) fallback();
  else delete el.dataset.flat;
  canvas.addEventListener('webglcontextlost', fallback);
  let current: Seat | undefined;
  let printKey = '';
  let previous = '';

  return {
    draw(
      rx: number,
      ry: number,
      seat: Seat,
      reduced: boolean,
      color: string,
      title: string,
      src: string,
    ) {
      if (source !== src) {
        source = src;
        photo.src = src;
      }
      if (printKey !== color + title) {
        printKey = color + title;
        dirty = true;
      }
      const flat = el.hasAttribute('data-flat');
      const signature = rx.toFixed(3) + '/' + ry.toFixed(3) + flat;
      if (!dirty && current === seat && signature === previous) return;
      previous = signature;
      if (current !== seat || dirty) {
        faces.forEach((face, i) => {
          printFace(face, grain, seat, photo, i === 1, color, title);
          maps[i]!.needsUpdate = true;
        });
        current = seat;
        dirty = false;
      }
      if (flat) {
        const side = Math.cos(ry) < 0 ? 1 : 0;
        const face = faces[side]!;
        if (el.firstChild !== face) el.replaceChildren(face);
        face.style.transform = reduced
          ? 'none'
          : 'perspective(900px) rotateX(' + rx + 'rad) rotateY(' + (ry - side * Math.PI) + 'rad)';
      } else {
        mesh.rotation.set(rx, ry, 0, 'YXZ');
        renderer?.render(model, camera);
      }
    },
    dispose() {
      photo.onload = null;
      canvas.removeEventListener('webglcontextlost', fallback);
      maps.forEach((m) => m.dispose());
      materials.forEach((m) => m.dispose());
      mesh.geometry.dispose();
      renderer?.dispose();
      el.replaceChildren();
    },
  };
}
