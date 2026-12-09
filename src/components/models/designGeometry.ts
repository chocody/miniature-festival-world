import { BufferAttribute, BufferGeometry } from "three";
import type { DesignMeshData } from "@/core/customization/designGlb";

const POSITION_ITEM_SIZE = 3;
const COLOR_ITEM_SIZE = 4;
const INDEX_ITEM_SIZE = 1;

/**
 * Design geometry from parsed or built mesh data (positions, normals, RGBA vertex colours, index); views, no copy. Shared by the
 * ornament (MFW-101) and star (MFW-140) assets. The caller owns the geometry and disposes it.
 */
export function buildDesignGeometry(data: DesignMeshData): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(data.positions, POSITION_ITEM_SIZE));
  geometry.setAttribute("normal", new BufferAttribute(data.normals, POSITION_ITEM_SIZE));
  geometry.setAttribute("color", new BufferAttribute(data.colors, COLOR_ITEM_SIZE, true));
  geometry.setIndex(new BufferAttribute(data.indices, INDEX_ITEM_SIZE));
  geometry.computeBoundingSphere();
  return geometry;
}
