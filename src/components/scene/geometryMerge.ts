import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface MergeBucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  meshes: THREE.Mesh[];
}

/**
 * Merges static leaf meshes sharing the same material and shadow flags
 * inside `root` into single BufferGeometry draw calls, skipping any
 * object in `exclude` (and its subtree) as well as InstancedMeshes.
 */
export function mergeStaticMeshesInGroup(
  root: THREE.Group,
  exclude?: ReadonlySet<THREE.Object3D>
): THREE.BufferGeometry[] {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, MergeBucket>();

  const collect = (obj: THREE.Object3D): void => {
    if (exclude?.has(obj)) return;

    if (
      obj instanceof THREE.Mesh &&
      !(obj instanceof THREE.InstancedMesh) &&
      obj.geometry &&
      !Array.isArray(obj.material)
    ) {
      const mat = obj.material;
      const key = `${mat.uuid}_${obj.castShadow ? 1 : 0}_${obj.receiveShadow ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: mat,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          meshes: [],
        };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(obj);
    }

    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      collect(children[i]);
    }
  };

  for (let i = 0; i < root.children.length; i++) {
    collect(root.children[i]);
  }

  const mergedGeometries: THREE.BufferGeometry[] = [];
  const tempMat = new THREE.Matrix4();

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const prepared: THREE.BufferGeometry[] = [];
    const originalGeos = new Set<THREE.BufferGeometry>();
    let allHaveUv = true;

    for (const mesh of bucket.meshes) {
      originalGeos.add(mesh.geometry);
      const geom = mesh.geometry.index
        ? mesh.geometry.toNonIndexed()
        : mesh.geometry.clone();

      tempMat.multiplyMatrices(invRoot, mesh.matrixWorld);
      geom.applyMatrix4(tempMat);

      if (!geom.getAttribute('normal')) {
        geom.computeVertexNormals();
      }
      if (!geom.getAttribute('uv')) {
        allHaveUv = false;
      }

      for (const attrName of Object.keys(geom.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          geom.deleteAttribute(attrName);
        }
      }

      prepared.push(geom);
    }

    if (!allHaveUv) {
      for (const geom of prepared) {
        if (geom.getAttribute('uv')) {
          geom.deleteAttribute('uv');
        }
      }
    }

    const merged = mergeGeometries(prepared, false);
    for (const geom of prepared) {
      geom.dispose();
    }

    if (!merged) {
      continue;
    }

    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.name = 'MergedStaticMesh';
    root.add(mergedMesh);
    mergedGeometries.push(merged);

    for (const mesh of bucket.meshes) {
      mesh.parent?.remove(mesh);
    }
    for (const oldGeo of originalGeos) {
      oldGeo.dispose();
    }
  }

  return mergedGeometries;
}
