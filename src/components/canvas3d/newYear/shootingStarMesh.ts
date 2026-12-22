import { BufferAttribute, Color, DynamicDrawUsage, Mesh, type BufferGeometry, type Camera, type MeshBasicMaterial } from "three";
import { SCENE_CAMERA_FAR, SCENE_CAMERA_NEAR } from "@/config/camera.config";
import { NEW_YEAR_SHOOTING_STAR_LOOK, NEW_YEAR_SHOOTING_STAR_NAME } from "@/config/events/newYear.shootingStar.config";
import { SHOOTING_STAR_TIERS, type RenderTier } from "@/config/performance.config";
import type { ShootingStarState } from "@/core/effects/shootingStar";
import { shootingStarPointAt, type MutableScreenPoint } from "@/core/effects/shootingStarPath";
import { createFanMaterial, createVertexAlphaGeometry, NO_RAYCAST } from "../blobShadowMeshes";

/*
 * MFW-176: the shooting star as one additive vertex-alpha mesh (the fan program the light pools use, so its first crossing compiles
 * nothing): a tapering tail, a soft halo and a bright core. Its geometry is in CSS px about the middle of the view, and it follows the
 * camera, so it stays where the visitor sees and taps it. Not in the scene while idle.
 */

const LOOK = NEW_YEAR_SHOOTING_STAR_LOOK;
const XYZ = 3;
const RGBA = 4;
/** Vertices across the tail: edge, middle, edge. */
const ACROSS = 3;
/** Midway in the camera's depth range: it is drawn over the scene without a depth test, it must only not be clipped. */
const DEPTH = (SCENE_CAMERA_NEAR + SCENE_CAMERA_FAR) / 2;

export interface ShootingStarMesh {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  readonly positions: BufferAttribute;
  readonly tailSegments: number;
  readonly headSegments: number;
  /** No latch (StrictMode-safe). */
  dispose(): void;
}

/** Moves the mesh with the camera: 1 unit = 1 CSS px, the origin in the middle of the view. */
function followCamera(this: Mesh, _renderer: unknown, _scene: unknown, camera: Camera & { readonly zoom?: number }): void {
  const scale = 1 / (camera.zoom ?? 1);
  this.matrixWorld.makeTranslation(0, 0, -DEPTH).premultiply(camera.matrixWorld);
  const e = this.matrixWorld.elements;
  for (let i = 0; i < RGBA + XYZ; i++) e[i] *= scale; // the x and y axes
}

export function createShootingStarMesh(tier: RenderTier): ShootingStarMesh {
  const { tailSegments, headSegments } = SHOOTING_STAR_TIERS[tier];
  const tailVertices = (tailSegments + 1) * ACROSS;
  const { rings } = LOOK;
  const vertices = tailVertices + 1 + rings.length * headSegments;
  const colors = new Float32Array(vertices * RGBA);
  const indices: number[] = [];
  const halo = new Color(LOOK.halo);
  const core = new Color(LOOK.core);
  const tail = new Color(LOOK.tail);
  const mixed = new Color();
  const paint = (vertex: number, color: Color, alpha: number) => colors.set([color.r, color.g, color.b, alpha], vertex * RGBA);

  for (let i = 0; i <= tailSegments; i++) {
    const back = i / tailSegments;
    mixed.copy(halo).lerp(tail, back);
    const a = i * ACROSS;
    paint(a, mixed, 0);
    paint(a + 1, mixed, LOOK.tailAlpha * Math.pow(1 - back, LOOK.tailFade));
    paint(a + 2, mixed, 0);
    if (i === tailSegments) break;
    const b = a + ACROSS;
    indices.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2); // facing the camera whichever way it flies
  }
  const centre = tailVertices;
  paint(centre, core, 1);
  rings.forEach((ring, r) => {
    const first = centre + 1 + r * headSegments;
    mixed.copy(core).lerp(halo, ring.glow);
    for (let i = 0; i < headSegments; i++) {
      const next = (i + 1) % headSegments;
      paint(first + i, mixed, ring.alpha);
      if (r === 0) indices.push(centre, first + i, first + next);
      else {
        const inner = first - headSegments;
        indices.push(inner + i, first + i, inner + next, first + i, first + next, inner + next);
      }
    }
  });

  const geometry = createVertexAlphaGeometry({
    vertexCount: vertices,
    positions: new Float32Array(vertices * XYZ),
    colors,
    indices: new Uint16Array(indices),
  });
  const positions = geometry.getAttribute("position") as BufferAttribute;
  positions.setUsage(DynamicDrawUsage);
  const material = createFanMaterial({ color: LOOK.core, opacity: 0, additive: true });
  material.depthTest = false;
  const mesh = new Mesh(geometry, material);
  mesh.name = NEW_YEAR_SHOOTING_STAR_NAME;
  mesh.visible = false; // no draw call while idle
  mesh.frustumCulled = false; // its place comes from the camera
  mesh.matrixAutoUpdate = false;
  mesh.matrixWorldAutoUpdate = false;
  mesh.renderOrder = 1; // over the scene's other transparent parts
  mesh.raycast = NO_RAYCAST; // the viewport tests the tap itself
  mesh.onBeforeRender = followCamera;
  return {
    mesh,
    positions,
    tailSegments,
    headSegments,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/** Module scratch (never escapes). */
const at: MutableScreenPoint = { x: 0, y: 0 };
const ahead: MutableScreenPoint = { x: 0, y: 0 };

/** Per frame while it is alive, allocation-free. `width` and `height`: CSS px of the view. */
export function writeShootingStar(m: ShootingStarMesh, s: Readonly<ShootingStarState>, width: number, height: number): void {
  const shown = s.phase !== "idle" && s.glow > 0;
  m.mesh.visible = shown;
  if (!shown) return;
  m.mesh.material.opacity = LOOK.opacity * s.glow;
  const { positions } = m;
  const cx = width / 2;
  const cy = height / 2;
  const span = s.headU - s.tailU;
  const scale = s.scale * Math.min(LOOK.sizeMax, Math.max(1, Math.min(width, height) / LOOK.sizeAt));
  for (let i = 0; i <= m.tailSegments; i++) {
    const back = i / m.tailSegments;
    const u = s.headU - span * back;
    shootingStarPointAt(s.path, u, at);
    // The way's direction here; its curve is a parabola, so a step of any length gives the chord's.
    shootingStarPointAt(s.path, u + 1 / m.tailSegments, ahead);
    const dx = ahead.x - at.x;
    const dy = ahead.y - at.y;
    const half = (LOOK.tailHalfWidth * scale * (1 - back)) / (Math.hypot(dx, dy) || 1);
    const x = at.x - cx;
    const y = cy - at.y;
    const v = i * ACROSS;
    positions.setXYZ(v, x + dy * half, y + dx * half, 0);
    positions.setXYZ(v + 1, x, y, 0);
    positions.setXYZ(v + 2, x - dy * half, y - dx * half, 0);
  }
  shootingStarPointAt(s.path, s.headU, at);
  const hx = at.x - cx;
  const hy = cy - at.y;
  const centre = (m.tailSegments + 1) * ACROSS;
  positions.setXYZ(centre, hx, hy, 0);
  for (let r = 0; r < LOOK.rings.length; r++) {
    const radius = LOOK.rings[r].radius * scale;
    for (let i = 0; i < m.headSegments; i++) {
      const angle = (i / m.headSegments) * 2 * Math.PI;
      positions.setXYZ(centre + 1 + r * m.headSegments + i, hx + Math.cos(angle) * radius, hy + Math.sin(angle) * radius, 0);
    }
  }
  positions.needsUpdate = true;
}
