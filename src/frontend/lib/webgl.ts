import * as THREE from 'three';

/**
 * `new THREE.WebGLRenderer` NÉM lỗi trên máy không có WebGL (GPU bị chặn, driver cũ, máy ảo…).
 * Trả `null` để viewer hiện khung "không xem được 3D" thay vì làm sập trang.
 */
export function createWebGLRenderer(
  parameters?: THREE.WebGLRendererParameters,
): THREE.WebGLRenderer | null {
  try {
    return new THREE.WebGLRenderer(parameters);
  } catch (error) {
    console.warn('Không khởi tạo được WebGL:', error);
    return null;
  }
}
