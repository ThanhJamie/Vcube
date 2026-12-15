import * as THREE from 'three';
import { parse3DFile } from '../../utils/meshParser';

/** Đọc tệp thành một khối đứng theo trục Y. STL/STEP/IGES lấy Z làm trục đứng; 3MF bộ đọc đã tự xoay. */
export async function loadModelObject(file: File): Promise<THREE.Object3D> {
  const parsed = await parse3DFile(file);
  const content = parsed.objectGroup ?? (parsed.geometry ? new THREE.Mesh(parsed.geometry) : null);
  if (!content) throw new Error('Tệp không có khối hình để hiển thị.');
  const root = new THREE.Group();
  root.add(content);
  if (/\.(stl|step|stp|iges|igs)$/i.test(file.name)) root.rotation.x = -Math.PI / 2;
  return root;
}
