import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Environment, TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

const UVMapVisualizer: React.FC<{ model: THREE.Object3D; uvVersion?: number }> = ({ model, uvVersion }) => {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    if (!model || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    ctx.fillStyle = '#1e1e1e';
    ctx.fillRect(0, 0, width, height);

    let imageDrawn = false;
    let drawnMeshes = 0;

    model.traverse((child: any) => {
      // Chỉ lấy mesh đầu tiên có UV map để tránh rối rắm
      if (child.isMesh && child.geometry && child.geometry.attributes.uv && drawnMeshes === 0) {
        
        // Cố gắng vẽ texture lên làm nền trước
        if (!imageDrawn) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const mat of mats) {
                let img = null;
                // Ưu tiên texture hiện tại (có thể đã flatten) trước, fallback về original
                if (mat.map && mat.map.image) {
                   img = mat.map.image;
                } else if (mat.userData && mat.userData.originalMap && mat.userData.originalMap.image) {
                   img = mat.userData.originalMap.image;
                }
                
                if (img) {
                    try {
                       ctx.drawImage(img, 0, 0, width, height);
                       imageDrawn = true;
                       break;
                    } catch (e) {
                       // Bỏ qua lỗi nếu ảnh không render được
                    }
                }
            }
        }

        // Vẽ các nét đứt lưới UV (wireframe 2D)
        ctx.strokeStyle = 'rgba(0, 255, 200, 0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();

        const uvAttr = child.geometry.attributes.uv;
        const indexAttr = child.geometry.index;

        if (indexAttr) {
          for (let i = 0; i < indexAttr.count; i += 3) {
            const a = indexAttr.getX(i);
            const b = indexAttr.getX(i + 1);
            const c = indexAttr.getX(i + 2);

            const flipY = child.material?.map?.flipY !== false; // glTF default flipY is false in Three.js sometimes, but let's assume standard behavior
            
            const u1 = uvAttr.getX(a) * width;
            const v1 = flipY ? (1 - uvAttr.getY(a)) * height : uvAttr.getY(a) * height;
            const u2 = uvAttr.getX(b) * width;
            const v2 = flipY ? (1 - uvAttr.getY(b)) * height : uvAttr.getY(b) * height;
            const u3 = uvAttr.getX(c) * width;
            const v3 = flipY ? (1 - uvAttr.getY(c)) * height : uvAttr.getY(c) * height;

            ctx.moveTo(u1, v1);
            ctx.lineTo(u2, v2);
            ctx.lineTo(u3, v3);
            ctx.lineTo(u1, v1);
          }
        } else {
          for (let i = 0; i < uvAttr.count; i += 3) {
            const flipY = child.material?.map?.flipY !== false;
            const u1 = uvAttr.getX(i) * width;
            const v1 = flipY ? (1 - uvAttr.getY(i)) * height : uvAttr.getY(i) * height;
            const u2 = uvAttr.getX(i+1) * width;
            const v2 = flipY ? (1 - uvAttr.getY(i+1)) * height : uvAttr.getY(i+1) * height;
            const u3 = uvAttr.getX(i+2) * width;
            const v3 = flipY ? (1 - uvAttr.getY(i+2)) * height : uvAttr.getY(i+2) * height;

            ctx.moveTo(u1, v1);
            ctx.lineTo(u2, v2);
            ctx.lineTo(u3, v3);
            ctx.lineTo(u1, v1);
          }
        }
        ctx.stroke();
        drawnMeshes++;
      }
    });
  }, [model, uvVersion]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <h3 style={{ fontSize: '11px', fontWeight: 'bold', color: '#ccc', textTransform: 'uppercase', letterSpacing: '1px', textAlign: 'center', margin: 0 }}>UV Map Layout</h3>
      <canvas 
        ref={canvasRef} 
        width={256} 
        height={256} 
        style={{ borderRadius: '8px', border: '1px solid #555', boxShadow: '0 4px 20px rgba(0,0,0,0.5)' }}
      />
    </div>
  );
};

import { DetectedColor } from '../App';

interface ModelViewerProps {
  url: string;
  filename: string;
  onColorsDetected: (colors: DetectedColor[]) => void;
  onError: (error: string) => void;
  selectedColor?: string | null;
}

// Hàm hỗ trợ format màu
const colorToHex = (color: THREE.Color) => '#' + color.getHexString();
const colorToRgb = (color: THREE.Color) => {
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  return `rgb(${r}, ${g}, ${b})`;
};

function ModelRenderer({ url, filename, onLoaded, selectedColor, detectedColorsRef, isFlattened, isDenoised, isExploded, isSubSegmented = false, isAssembled = false, moveToolEnabled, wireframe, cappingMethod, onModelUpdated, explodedParts, setExplodedParts }: { url: string; filename: string; onLoaded: (obj: THREE.Object3D) => void; selectedColor?: string | null; detectedColorsRef?: React.MutableRefObject<any[]>; isFlattened?: boolean; isDenoised?: boolean; isExploded?: boolean; isSubSegmented?: boolean; isAssembled?: boolean; moveToolEnabled?: boolean; wireframe?: boolean; cappingMethod: 'earcut' | 'fan'; onModelUpdated?: () => void; explodedParts: THREE.Object3D[]; setExplodedParts: (parts: THREE.Object3D[]) => void }) {
  const [model, setModel] = useState<THREE.Object3D | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [boundingBox, setBoundingBox] = useState<THREE.Box3 | null>(null);
  const [selectedPart, setSelectedPart] = useState<THREE.Object3D | null>(null);


  useEffect(() => {
    let loader: any;
    const ext = filename.toLowerCase().split('.').pop();
    
    if (ext === 'gltf' || ext === 'glb') {
      loader = new GLTFLoader();
    } else if (ext === 'obj') {
      loader = new OBJLoader();
    } else if (ext === 'ply') {
      loader = new PLYLoader();
    } else {
      setError(new Error(`Unsupported file type: ${ext}`));
      return;
    }

    loader.load(
      url,
      (result: any) => {
        let obj = result;
        if (ext === 'gltf' || ext === 'glb') {
          obj = result.scene;
        } else if (ext === 'ply') {
          // PLY returns a BufferGeometry, we need to wrap it in a Mesh
          const material = new THREE.MeshStandardMaterial({ 
            vertexColors: result.hasAttribute('color'),
            color: 0xffffff,
            roughness: 0.5
          });
          obj = new THREE.Mesh(result, material);
        }
        
        // Auto-center and scale
        const box = new THREE.Box3().setFromObject(obj);
        const center = box.getCenter(new THREE.Vector3());
        obj.position.x += (obj.position.x - center.x);
        obj.position.y += (obj.position.y - center.y);
        obj.position.z += (obj.position.z - center.z);
        
        setModel(obj);
        onLoaded(obj);
      },
      undefined,
      (err: Error) => {
        console.error("Error loading model:", err);
        setError(err);
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, filename]);

  // Helper: find closest detected color for a given r,g,b (0-1 range)
  const findClosestColor = useCallback((r: number, g: number, b: number) => {
    if (!detectedColorsRef?.current || detectedColorsRef.current.length === 0) return null;
    let minDist = Infinity;
    let closest: any = null;
    for (const fc of detectedColorsRef.current) {
      const dist = Math.sqrt(
        Math.pow(r - fc.colorObj.r, 2) +
        Math.pow(g - fc.colorObj.g, 2) +
        Math.pow(b - fc.colorObj.b, 2)
      );
      if (dist < minDist) {
        minDist = dist;
        closest = fc;
      }
    }
    return closest;
  }, [detectedColorsRef]);

  // Spatial Majority Filter: removes thin 'noise' lines (1-2px) at color boundaries
  const applySpatialMajority = useCallback((data: Uint8ClampedArray, width: number, height: number) => {
    const copy = new Uint8ClampedArray(data);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = (y * width + x) * 4;
        const counts = new Map<string, number>();
        // Sample 3x3 neighborhood
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ni = ((y + dy) * width + (x + dx)) * 4;
            const k = `${copy[ni]},${copy[ni+1]},${copy[ni+2]}`;
            counts.set(k, (counts.get(k) || 0) + 1);
          }
        }
        let bestK = "";
        let maxC = 0;
        counts.forEach((c, k) => { if (c > maxC) { maxC = c; bestK = k; } });
        // If the current pixel is a minority in its own 3x3 neighborhood, replace it with the majority
        if (maxC >= 5) {
          const [r, g, b] = bestK.split(',').map(Number);
          data[i] = r; data[i+1] = g; data[i+2] = b;
        }
      }
    }
  }, []);
  const applyModeFilter = useCallback((data: Uint8ClampedArray, width: number, height: number) => {
    if (!detectedColorsRef?.current || detectedColorsRef.current.length === 0) return;
    const colors = detectedColorsRef.current;
    const numColors = colors.length;
    const totalPixels = width * height;
    
    // Minimum area threshold: patches smaller than this % of total area are "noise"
    const minAreaRatio = 0.03; // 3%
    const minArea = Math.max(100, Math.floor(totalPixels * minAreaRatio));
    // Enclosed threshold: even larger patches get removed if fully enclosed by 1 color
    const enclosedMaxArea = Math.floor(totalPixels * 0.08); // up to 8%
    console.log(`[Denoise] texture ${width}x${height}, minArea=${minArea}, enclosedMax=${enclosedMaxArea}, colors=${numColors}`);
    
    // Step 1: Quantize every pixel to nearest detected color index
    const indexMap = new Uint16Array(totalPixels);
    for (let i = 0; i < totalPixels; i++) {
      const pi = i * 4;
      const r = data[pi] / 255;
      const g = data[pi+1] / 255;
      const b = data[pi+2] / 255;
      let minDist = Infinity;
      let bestIdx = 0;
      for (let ci = 0; ci < numColors; ci++) {
        const fc = colors[ci];
        const dist = (r - fc.colorObj.r) ** 2 + (g - fc.colorObj.g) ** 2 + (b - fc.colorObj.b) ** 2;
        if (dist < minDist) {
          minDist = dist;
          bestIdx = ci;
        }
      }
      indexMap[i] = bestIdx;
    }
    
    // Step 2: Find connected components via flood fill
    const componentId = new Int32Array(totalPixels).fill(-1);
    const components: { colorIdx: number; size: number; pixels: number[] }[] = [];
    let nextId = 0;
    
    const queue: number[] = [];
    for (let start = 0; start < totalPixels; start++) {
      if (componentId[start] !== -1) continue;
      
      const colorIdx = indexMap[start];
      const id = nextId++;
      const pixels: number[] = [];
      
      queue.length = 0;
      queue.push(start);
      componentId[start] = id;
      
      let head = 0;
      while (head < queue.length) {
        const pos = queue[head++];
        pixels.push(pos);
        const x = pos % width;
        const y = Math.floor(pos / width);
        
        // 4-connected neighbors
        const neighbors = [
          y > 0 ? pos - width : -1,
          y < height - 1 ? pos + width : -1,
          x > 0 ? pos - 1 : -1,
          x < width - 1 ? pos + 1 : -1,
        ];
        
        for (const n of neighbors) {
          if (n >= 0 && componentId[n] === -1 && indexMap[n] === colorIdx) {
            componentId[n] = id;
            queue.push(n);
          }
        }
      }
      
      components.push({ colorIdx, size: pixels.length, pixels });
    }
    
    console.log(`[Denoise] found ${components.length} components`);
    
    // Step 3: For small/enclosed components, find the dominant neighboring color and replace
    const result = new Uint16Array(indexMap);
    let removedCount = 0;
    
    for (const comp of components) {
      // Count neighboring colors (from adjacent pixels NOT in this component)
      const neighborCounts = new Uint32Array(numColors);
      let totalNeighborPixels = 0;
      for (const pos of comp.pixels) {
        const x = pos % width;
        const y = Math.floor(pos / width);
        const neighbors = [
          y > 0 ? pos - width : -1,
          y < height - 1 ? pos + width : -1,
          x > 0 ? pos - 1 : -1,
          x < width - 1 ? pos + 1 : -1,
        ];
        for (const n of neighbors) {
          if (n >= 0 && componentId[n] !== componentId[comp.pixels[0]]) {
            neighborCounts[indexMap[n]]++;
            totalNeighborPixels++;
          }
        }
      }
      
      // Find dominant neighbor color
      let maxCount = 0;
      let replaceIdx = comp.colorIdx;
      for (let ci = 0; ci < numColors; ci++) {
        if (neighborCounts[ci] > maxCount) {
          maxCount = neighborCounts[ci];
          replaceIdx = ci;
        }
      }
      
      // Check if component is "enclosed" (>90% of border touches ONE color)
      const isEnclosed = totalNeighborPixels > 0 && (maxCount / totalNeighborPixels) > 0.9;
      
      // Remove if: enclosed by single color only (area logic disabled)
      const shouldRemove = isEnclosed && comp.size < enclosedMaxArea;
      
      if (shouldRemove) {
        for (const pos of comp.pixels) {
          result[pos] = replaceIdx;
        }
        removedCount++;
      }
    }
    
    // Step 4: Write back
    for (let i = 0; i < totalPixels; i++) {
      const pi = i * 4;
      const fc = colors[result[i]];
      data[pi]   = Math.round(fc.colorObj.r * 255);
      data[pi+1] = Math.round(fc.colorObj.g * 255);
      data[pi+2] = Math.round(fc.colorObj.b * 255);
    }
    console.log(`[Denoise] done! Removed ${removedCount} of ${components.length} patches`);
  }, [detectedColorsRef]);

  useEffect(() => {
    if (!model) {
      setBoundingBox(null);
      return;
    }

    let highlightBox = new THREE.Box3();
    let hasHighlightedPoints = false;
    
    model.updateMatrixWorld(true);

    const processedMaterials = new Set<any>();

    model.traverse((child: any) => {
      if (child.isMesh) {
        // Handle Materials
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        
        materials.forEach((mat: any) => {
           if (!mat) return;
           
           // Save originals
           if (mat.userData.originalEmissive === undefined) {
             mat.userData.originalEmissive = mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000);
             mat.userData.originalOpacity = mat.opacity !== undefined ? mat.opacity : 1;
             mat.userData.originalTransparent = mat.transparent || false;
             if (mat.map) {
                 mat.userData.originalMap = mat.map;
             }
           }

           // Skip if this material was already processed by another mesh
           if (processedMaterials.has(mat)) return;
           processedMaterials.add(mat);

            // === ADVANCED ISLAND-BASED CLEANUP ===
            if ((isFlattened || isDenoised) && detectedColorsRef?.current && detectedColorsRef.current.length > 0) {
              if (mat.map && mat.userData.originalMap) {
                  const image = mat.userData.originalMap.image;
                  const canvas = document.createElement('canvas');
                  const ctx = canvas.getContext('2d');
                  const width = image.width || image.naturalWidth || 512;
                  const height = image.height || image.naturalHeight || 512;
                  canvas.width = width;
                  canvas.height = height;
                  
                  if (ctx) {
                    ctx.drawImage(image, 0, 0, width, height);
                    
                    // 1. Identify all meshes using this material to find all relevant UV islands
                    const meshes: THREE.Mesh[] = [];
                    model.traverse((c: any) => {
                      if (c.isMesh) {
                        const m = Array.isArray(c.material) ? c.material : [c.material];
                        if (m.includes(mat)) meshes.push(c);
                      }
                    });

                    // 2. Extract and Process UV Islands
                    const originalImageData = ctx.getImageData(0, 0, width, height);
                    const texData = originalImageData.data;
                    const texFlipY = mat.userData.originalMap.flipY;

                    meshes.forEach(mesh => {
                      const geo = mesh.geometry;
                      const uv = geo.attributes.uv;
                      const index = geo.index;
                      if (!uv) return;

                      const triangleCount = index ? index.count / 3 : uv.count / 3;
                      
                      // Build adjacency for island detection
                      const vertexToTris = new Map<string, number[]>();
                      const getVKey = (idx: number) => `${uv.getX(idx).toFixed(4)}|${uv.getY(idx).toFixed(4)}`;

                      for (let i = 0; i < triangleCount; i++) {
                        const i1 = index ? index.getX(i * 3) : i * 3;
                        const i2 = index ? index.getX(i * 3 + 1) : i * 3 + 1;
                        const i3 = index ? index.getX(i * 3 + 2) : i * 3 + 2;
                        [i1, i2, i3].forEach(idx => {
                          const k = getVKey(idx);
                          if (!vertexToTris.has(k)) vertexToTris.set(k, []);
                          vertexToTris.get(k)!.push(i);
                        });
                      }

                      const visited = new Set<number>();
                      for (let i = 0; i < triangleCount; i++) {
                        if (visited.has(i)) continue;
                        
                        // New Island found via BFS
                        const island: number[] = [];
                        const stack = [i];
                        visited.add(i);
                        while (stack.length > 0) {
                          const tri = stack.pop()!;
                          island.push(tri);
                          const i1 = index ? index.getX(tri * 3) : tri * 3;
                          const i2 = index ? index.getX(tri * 3 + 1) : tri * 3 + 1;
                          const i3 = index ? index.getX(tri * 3 + 2) : tri * 3 + 2;
                          [i1, i2, i3].forEach(idx => {
                            vertexToTris.get(getVKey(idx))?.forEach(n => {
                              if (!visited.has(n)) {
                                visited.add(n);
                                stack.push(n);
                              }
                            });
                          });
                        }

                        // Dominant color in this island (quantized to detected colors)
                        const colorCounts = new Map<string, number>();
                        island.forEach(tri => {
                          const i1 = index ? index.getX(tri * 3) : tri * 3;
                          const i2 = index ? index.getX(tri * 3 + 1) : tri * 3 + 1;
                          const i3 = index ? index.getX(tri * 3 + 2) : tri * 3 + 2;
                          const u = (uv.getX(i1) + uv.getX(i2) + uv.getX(i3)) / 3;
                          let v = (uv.getY(i1) + uv.getY(i2) + uv.getY(i3)) / 3;
                          if (texFlipY) v = 1 - v;
                          
                          const px = Math.min(width - 1, Math.max(0, Math.floor(u * width)));
                          const py = Math.min(height - 1, Math.max(0, Math.floor(v * height)));
                          const pi = (py * width + px) * 4;
                          
                          const closest = findClosestColor(texData[pi]/255, texData[pi+1]/255, texData[pi+2]/255);
                          if (closest) colorCounts.set(closest.hex, (colorCounts.get(closest.hex) || 0) + 1);
                        });

                        let dominantHex = ""; let maxC = -1;
                        colorCounts.forEach((c, h) => { if (c > maxC) { maxC = c; dominantHex = h; } });

                        if (dominantHex) {
                          ctx.fillStyle = dominantHex;
                          ctx.strokeStyle = dominantHex;
                          ctx.lineJoin = 'round';
                          ctx.lineCap = 'round';
                          ctx.lineWidth = 4; // Substantial bleed (dilation) to prevent sampling errors at seams
                          
                          island.forEach(tri => {
                            const i1 = index ? index.getX(tri * 3) : tri * 3;
                            const i2 = index ? index.getX(tri * 3 + 1) : tri * 3 + 1;
                            const i3 = index ? index.getX(tri * 3 + 2) : tri * 3 + 2;
                            let u1 = uv.getX(i1), v1 = uv.getY(i1);
                            let u2 = uv.getX(i2), v2 = uv.getY(i2);
                            let u3 = uv.getX(i3), v3 = uv.getY(i3);
                            if (texFlipY) { v1 = 1 - v1; v2 = 1 - v2; v3 = 1 - v3; }
                            
                            ctx.beginPath();
                            ctx.moveTo(u1 * width, v1 * height);
                            ctx.lineTo(u2 * width, v2 * height);
                            ctx.lineTo(u3 * width, v3 * height);
                            ctx.closePath();
                            
                            // Fill twice and stroke with a thick line to create a "safety margin" around each triangle
                            ctx.fill();
                            ctx.stroke(); 
                            ctx.fill(); 
                          });
                        }
                      }
                    });

                    const newMap = new THREE.CanvasTexture(canvas);
                    const orig = mat.userData.originalMap;
                    
                    // CRITICAL: Ensure color space matches to avoid "pale/washed out" colors
                    newMap.colorSpace = orig.colorSpace || THREE.SRGBColorSpace;
                    
                    // Copy all other important properties to maintain visual parity
                    newMap.flipY = orig.flipY;
                    newMap.wrapS = orig.wrapS;
                    newMap.wrapT = orig.wrapT;
                    newMap.magFilter = orig.magFilter;
                    newMap.minFilter = orig.minFilter;
                    newMap.anisotropy = orig.anisotropy || 1;
                    newMap.generateMipmaps = orig.generateMipmaps;
                    
                    if (mat.map !== orig && mat.map) mat.map.dispose();
                    mat.map = newMap;
                    mat.needsUpdate = true;
                  }
              } else if (mat.color && typeof mat.color.getHexString === 'function' && !mat.vertexColors) {
                 // Flatten/Denoise solid material color
                 const closest = findClosestColor(mat.color.r, mat.color.g, mat.color.b);
                 if (closest) {
                   mat.color.copy(closest.colorObj);
                   mat.needsUpdate = true;
                 }
             }
             // Restore opacity/emissive to normal
             if (mat.emissive) mat.emissive.copy(mat.userData.originalEmissive);
             mat.opacity = mat.userData.originalOpacity;
             mat.transparent = mat.userData.originalTransparent;
             mat.needsUpdate = true;
             return; // Skip highlight logic
           }

           // === HIGHLIGHT MODE ===
           let isTargetColor = false;
           if (mat.color && typeof mat.color.getHexString === 'function' && !mat.vertexColors && !mat.map) {
             if (selectedColor && detectedColorsRef?.current) {
               const closest = findClosestColor(mat.color.r, mat.color.g, mat.color.b);
               if (closest && closest.hex.toLowerCase() === selectedColor.toLowerCase()) {
                 isTargetColor = true;
                 const tempBox = new THREE.Box3().setFromObject(child);
                 highlightBox.union(tempBox);
                 hasHighlightedPoints = true;
               }
             }
           }

           if (selectedColor) {
             if (mat.map && mat.userData.originalMap) {
                 const image = mat.userData.originalMap.image;
                 const canvas = document.createElement('canvas');
                 const ctx = canvas.getContext('2d');
                 const width = image.width || image.naturalWidth || 512;
                 const height = image.height || image.naturalHeight || 512;
                 canvas.width = width;
                 canvas.height = height;
                 
                 if (ctx) {
                   ctx.drawImage(image, 0, 0, width, height);
                   const imageData = ctx.getImageData(0, 0, width, height);
                   const data = imageData.data;
                   const originalData = new Uint8ClampedArray(data);
                   const uvAttr = child.geometry.attributes.uv;
                   const posAttr = child.geometry.attributes.position;
                   
                   for (let i = 0; i < data.length; i += 4) {
                     const r = data[i] / 255;
                     const g = data[i+1] / 255;
                     const b = data[i+2] / 255;
                     const closest = findClosestColor(r, g, b);
                     
                     if (!closest || closest.hex.toLowerCase() !== selectedColor.toLowerCase()) {
                       data[i] = data[i] * 0.2;
                       data[i+1] = data[i+1] * 0.2;
                       data[i+2] = data[i+2] * 0.2;
                     }
                   }
                   ctx.putImageData(imageData, 0, 0);
                   
                   if (uvAttr && posAttr) {
                       for (let i = 0; i < posAttr.count; i++) {
                           let u = uvAttr.getX(i);
                           let v = uvAttr.getY(i);
                           u = u - Math.floor(u);
                           v = v - Math.floor(v);
                           if (mat.userData.originalMap.flipY) v = 1 - v;
                           const px = Math.floor(u * (width - 1));
                           const py = Math.floor(v * (height - 1));
                           const idx = (py * width + px) * 4;
                           const r = originalData[idx] / 255;
                           const g = originalData[idx+1] / 255;
                           const b = originalData[idx+2] / 255;
                           const closest = findClosestColor(r, g, b);
                           if (closest && closest.hex.toLowerCase() === selectedColor.toLowerCase()) {
                               const localPos = new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
                               localPos.applyMatrix4(child.matrixWorld);
                               highlightBox.expandByPoint(localPos);
                               hasHighlightedPoints = true;
                           }
                       }
                   }

                   const newMap = new THREE.CanvasTexture(canvas);
                   newMap.flipY = mat.userData.originalMap.flipY;
                   newMap.colorSpace = mat.userData.originalMap.colorSpace;
                   if (mat.map !== mat.userData.originalMap && mat.map) mat.map.dispose();
                   mat.map = newMap;
                   mat.needsUpdate = true;
                 }
             } else if (!mat.vertexColors) {
                 if (isTargetColor) {
                   if (mat.emissive) mat.emissive.copy(mat.color);
                   mat.opacity = 1;
                   mat.transparent = mat.userData.originalTransparent;
                 } else {
                   if (mat.emissive) mat.emissive.setHex(0x000000);
                   mat.opacity = 0.2;
                   mat.transparent = true;
                 }
                 mat.needsUpdate = true;
             }
           } else if (!isFlattened && !isDenoised) {
             // RESET to original
             if (mat.map && mat.userData.originalMap) {
                 if (mat.map !== mat.userData.originalMap && mat.map) mat.map.dispose();
                 mat.map = mat.userData.originalMap;
             }
             if (mat.emissive) mat.emissive.copy(mat.userData.originalEmissive);
             mat.opacity = mat.userData.originalOpacity;
             mat.transparent = mat.userData.originalTransparent;
             mat.needsUpdate = true;
           }
        });

        // Handle Vertex Colors
        const geometry = child.geometry;
        if (geometry && geometry.attributes && geometry.attributes.color) {
            if (!geometry.userData.originalColors) {
                geometry.userData.originalColors = new Float32Array(geometry.attributes.color.array);
            }
            
            const originalColors = geometry.userData.originalColors;
            const colors = geometry.attributes.color.array;
            const posAttr = geometry.attributes.position;
            
            if ((isFlattened || isDenoised) && detectedColorsRef?.current && detectedColorsRef.current.length > 0) {
                // Flatten/Denoise vertex colors
                for (let i = 0; i < colors.length; i += 3) {
                    const closest = findClosestColor(originalColors[i], originalColors[i+1], originalColors[i+2]);
                    if (closest) {
                        colors[i]   = closest.colorObj.r;
                        colors[i+1] = closest.colorObj.g;
                        colors[i+2] = closest.colorObj.b;
                    }
                }
            } else if (selectedColor && detectedColorsRef?.current) {
                for (let i = 0; i < colors.length; i += 3) {
                    const r = originalColors[i];
                    const g = originalColors[i+1];
                    const b = originalColors[i+2];
                    const closest = findClosestColor(r, g, b);
                    
                    if (closest && closest.hex.toLowerCase() === selectedColor.toLowerCase()) {
                        colors[i] = r;
                        colors[i+1] = g;
                        colors[i+2] = b;
                        if (posAttr) {
                            const vIdx = i / 3;
                            const localPos = new THREE.Vector3(posAttr.getX(vIdx), posAttr.getY(vIdx), posAttr.getZ(vIdx));
                            localPos.applyMatrix4(child.matrixWorld);
                            highlightBox.expandByPoint(localPos);
                            hasHighlightedPoints = true;
                        }
                    } else {
                        colors[i] = r * 0.2;
                        colors[i+1] = g * 0.2;
                        colors[i+2] = b * 0.2;
                    }
                }
            } else {
                for (let i = 0; i < colors.length; i++) {
                    colors[i] = originalColors[i];
                }
            }
            geometry.attributes.color.needsUpdate = true;
        }
      }
    });

    if (selectedColor && hasHighlightedPoints) {
       highlightBox.expandByScalar(0.02);
       setBoundingBox(highlightBox);
    } else {
       setBoundingBox(null);
    }
    
    // Notify parent that model visuals updated (for UV visualizer refresh)
    if (onModelUpdated) onModelUpdated();
  }, [model, selectedColor, isFlattened, isDenoised, wireframe, cappingMethod, findClosestColor, applySpatialMajority, applyModeFilter, onModelUpdated]);


  useEffect(() => {
    if (!moveToolEnabled || !isExploded) {
      setSelectedPart(null);
    }
  }, [moveToolEnabled, isExploded]);

  // Sync wireframe to all parts (original or exploded)
  useEffect(() => {
    const applyWireframe = (obj: THREE.Object3D) => {
      obj.traverse((child: any) => {
        if (child.isMesh && child.material) {
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          materials.forEach((m: any) => {
            m.wireframe = !!wireframe;
            m.needsUpdate = true;
          });
        }
      });
    };
    if (model) applyWireframe(model);
    explodedParts.forEach(applyWireframe);
  }, [model, explodedParts, wireframe]);

  // === ADAPTIVE KNIFE CUT: RECURSIVE FACE SPLITTING ===
  useEffect(() => {
    if (!model) return;
    
    // Cleanup previous exploded parts
    explodedParts.forEach(p => {
      p.traverse((c: any) => {
        if (c.isMesh) {
          c.geometry?.dispose();
          if (Array.isArray(c.material)) c.material.forEach((m: any) => m?.dispose());
          else c.material?.dispose();
        }
      });
    });
    
    if (!isExploded || !detectedColorsRef?.current || detectedColorsRef.current.length === 0) {
      setExplodedParts([]);
      model.traverse((child: any) => { if (child.isMesh) child.visible = true; });
      return;
    }
    
    const colors = detectedColorsRef.current;
    const modelBox = new THREE.Box3().setFromObject(model);
    const modelCenter = new THREE.Vector3();
    modelBox.getCenter(modelCenter);
    const modelSize = new THREE.Vector3();
    modelBox.getSize(modelSize);
    const explodeDistance = Math.max(modelSize.x, modelSize.y, modelSize.z) * 0.5;
    
    // === Read texture data ===
    let texData: Uint8ClampedArray | null = null;
    let texW = 0, texH = 0;
    let sharedTexture: any = null;
    let texFlipY = true; // default Three.js flipY
    
    // === HELPER: sample texture at UV → nearest color index ===
    const sampleColorIdx = (u: number, v: number): number => {
      if (!texData) return 0;
      let su = u % 1; if (su < 0) su += 1;
      let sv = v % 1; if (sv < 0) sv += 1;
      // Match flipY behavior: only flip when texture has flipY=true
      if (texFlipY) sv = 1 - sv;
      const px = Math.floor(su * (texW - 1));
      const py = Math.floor(sv * (texH - 1));
      const pi = (py * texW + px) * 4;
      const r = texData[pi] / 255, g = texData[pi + 1] / 255, b = texData[pi + 2] / 255;
      
      let minDist = Infinity, bestIdx = 0;
      for (let ci = 0; ci < colors.length; ci++) {
        const fc = colors[ci];
        const dist = (r - fc.colorObj.r) ** 2 + (g - fc.colorObj.g) ** 2 + (b - fc.colorObj.b) ** 2;
        if (dist < minDist) { minDist = dist; bestIdx = ci; }
      }
      return bestIdx;
    };
    
    // === Vertex type ===
    type V = { x: number; y: number; z: number; nx: number; ny: number; nz: number; u: number; v: number };
    
    const mid = (a: V, b: V): V => ({
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2,
      nx: (a.nx + b.nx) / 2, ny: (a.ny + b.ny) / 2, nz: (a.nz + b.nz) / 2,
      u: (a.u + b.u) / 2, v: (a.v + b.v) / 2,
    });
    
    const lerpV = (a: V, b: V, t: number): V => ({
      x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
      nx: a.nx + (b.nx - a.nx) * t, ny: a.ny + (b.ny - a.ny) * t, nz: a.nz + (b.nz - a.nz) * t,
      u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t,
    });
    
    // Binary search to find exact color transition point on an edge (12 iterations → 1/4096 precision)
    const findEdgeSplit = (va: V, vb: V, colorA: number): number => {
      let lo = 0, hi = 1;
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        const mu = va.u + (vb.u - va.u) * m;
        const mv = va.v + (vb.v - va.v) * m;
        if (sampleColorIdx(mu, mv) === colorA) lo = m;
        else hi = m;
      }
      return (lo + hi) / 2;
    };
    
    // Color buckets
    const buckets: { positions: number[]; normals: number[]; uvs: number[] }[] = colors.map(() => ({
      positions: [], normals: [], uvs: [],
    }));
    
    const pushToBucket = (colorIdx: number, a: V, b: V, c: V) => {
      const bk = buckets[colorIdx];
      bk.positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      bk.normals.push(a.nx, a.ny, a.nz, b.nx, b.ny, b.nz, c.nx, c.ny, c.nz);
      bk.uvs.push(a.u, a.v, b.u, b.v, c.u, c.v);
    };
    
    const MAX_DEPTH = 5;
    let totalOrigFaces = 0;
    let totalSubTris = 0;
    let splitFaces = 0;
    let precisionSplits = 0;
    
    // === PRECISION EDGE SPLIT at leaf level ===
    // Binary search each edge for exact transition → smooth boundary instead of staircase
    const precisionSplit = (a: V, b: V, c: V, cA: number, cB: number, cC: number) => {
      const abDiff = cA !== cB;
      const bcDiff = cB !== cC;
      const caDiff = cC !== cA;
      const numDiffs = (abDiff ? 1 : 0) + (bcDiff ? 1 : 0) + (caDiff ? 1 : 0);
      precisionSplits++;
      
      if (numDiffs === 0) {
        pushToBucket(cA, a, b, c);
        totalSubTris++;
        return;
      }
      
      if (numDiffs === 2) {
        // One vertex is "odd" — find it and split both edges touching it
        let odd: V, e1: V, e2: V, cOdd: number, cOther: number;
        if (cA !== cB && cA !== cC) {
          odd = a; e1 = b; e2 = c; cOdd = cA; cOther = cB;
        } else if (cB !== cA && cB !== cC) {
          odd = b; e1 = c; e2 = a; cOdd = cB; cOther = cC;
        } else {
          odd = c; e1 = a; e2 = b; cOdd = cC; cOther = cA;
        }
        const p1 = lerpV(odd, e1, findEdgeSplit(odd, e1, cOdd));
        const p2 = lerpV(odd, e2, findEdgeSplit(odd, e2, cOdd));
        pushToBucket(cOdd, odd, p1, p2);
        pushToBucket(cOther, p1, e1, e2);
        pushToBucket(cOther, p1, e2, p2);
        totalSubTris += 3;
        return;
      }
      
      if (numDiffs === 3) {
        // All 3 vertices are different colors → split all 3 edges
        const pAB = lerpV(a, b, findEdgeSplit(a, b, cA));
        const pBC = lerpV(b, c, findEdgeSplit(b, c, cB));
        const pCA = lerpV(c, a, findEdgeSplit(c, a, cC));
        pushToBucket(cA, a, pAB, pCA);
        pushToBucket(cB, pAB, b, pBC);
        pushToBucket(cC, pCA, pBC, c);
        const cenU = (a.u + b.u + c.u) / 3, cenV = (a.v + b.v + c.v) / 3;
        pushToBucket(sampleColorIdx(cenU, cenV), pAB, pBC, pCA);
        totalSubTris += 4;
        return;
      }
      
      // numDiffs === 1: one edge crosses boundary
      if (abDiff) {
        if (cA === cC) {
          const p = lerpV(a, b, findEdgeSplit(a, b, cA));
          pushToBucket(cA, a, p, c);
          pushToBucket(cB, p, b, c);
        } else {
          const p = lerpV(b, a, findEdgeSplit(b, a, cB));
          pushToBucket(cB, b, c, p);
          pushToBucket(cA, p, c, a);
        }
      } else if (bcDiff) {
        if (cB === cA) {
          const p = lerpV(b, c, findEdgeSplit(b, c, cB));
          pushToBucket(cB, a, b, p);
          pushToBucket(cC, a, p, c);
        } else {
          const p = lerpV(c, b, findEdgeSplit(c, b, cC));
          pushToBucket(cC, c, a, p);
          pushToBucket(cB, p, a, b);
        }
      } else {
        if (cC === cB) {
          const p = lerpV(c, a, findEdgeSplit(c, a, cC));
          pushToBucket(cC, b, c, p);
          pushToBucket(cA, p, a, b);
        } else {
          const p = lerpV(a, c, findEdgeSplit(a, c, cA));
          pushToBucket(cA, a, b, p);
          pushToBucket(cC, p, b, c);
        }
      }
      totalSubTris += 2;
    };
    
    // === RECURSIVE ADAPTIVE SUBDIVISION ===
    // Subdivides multi-color faces, then precision-splits at leaf level
    const processFace = (a: V, b: V, c: V, depth: number) => {
      const cA = sampleColorIdx(a.u, a.v);
      const cB = sampleColorIdx(b.u, b.v);
      const cC = sampleColorIdx(c.u, c.v);
      
      // Sample at edge midpoints
      const mABu = (a.u + b.u) / 2, mABv = (a.v + b.v) / 2;
      const mBCu = (b.u + c.u) / 2, mBCv = (b.v + c.v) / 2;
      const mCAu = (c.u + a.u) / 2, mCAv = (c.v + a.v) / 2;
      const cMAB = sampleColorIdx(mABu, mABv);
      const cMBC = sampleColorIdx(mBCu, mBCv);
      const cMCA = sampleColorIdx(mCAu, mCAv);
      
      // Sample at centroid
      const cenU = (a.u + b.u + c.u) / 3, cenV = (a.v + b.v + c.v) / 3;
      const cCenter = sampleColorIdx(cenU, cenV);
      
      // ALL 7 samples same color → uniform, no split needed
      const allSame = cA === cB && cB === cC && cC === cMAB && cMAB === cMBC && cMBC === cMCA && cMCA === cCenter;
      
      if (allSame) {
        pushToBucket(cCenter, a, b, c);
        totalSubTris++;
        return;
      }
      
      if (depth >= MAX_DEPTH) {
        // Max depth reached with mixed colors → precision edge split for smooth boundary
        precisionSplit(a, b, c, cA, cB, cC);
        return;
      }
      
      // Multi-color face → subdivide into 4 and recurse
      if (depth === 0) splitFaces++;
      const mAB = mid(a, b);
      const mBC = mid(b, c);
      const mCA = mid(c, a);
      processFace(a, mAB, mCA, depth + 1);
      processFace(mAB, b, mBC, depth + 1);
      processFace(mCA, mBC, c, depth + 1);
      processFace(mAB, mBC, mCA, depth + 1);
    };
    
    // === MAIN LOOP: traverse meshes ===
    model.traverse((child: any) => {
      if (!child.isMesh || !child.geometry) return;
      child.visible = false;
      
      const geo = child.geometry;
      const mat = Array.isArray(child.material) ? child.material[0] : child.material;
      if (!mat) return;
      
      const posAttr = geo.attributes.position;
      const normalAttr = geo.attributes.normal;
      const uvAttr = geo.attributes.uv;
      const indexAttr = geo.index;
      if (!posAttr) return;
      
      // Cache texture data once
      if (!texData) {
        const texMap = mat.map || mat.userData?.originalMap;
        if (texMap) {
          sharedTexture = texMap;
          texFlipY = texMap.flipY !== undefined ? texMap.flipY : true;
        }
        if (texMap && texMap.image && uvAttr) {
          try {
            const img = texMap.image;
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            if (ctx) {
              texW = img.width || img.naturalWidth || 256;
              texH = img.height || img.naturalHeight || 256;
              canvas.width = texW; canvas.height = texH;
              ctx.drawImage(img, 0, 0, texW, texH);
              texData = ctx.getImageData(0, 0, texW, texH).data;
              console.log(`[Knife] Texture: ${texW}×${texH}, flipY=${texFlipY}, source=${texMap === mat.map ? 'mat.map' : 'originalMap'}`);
            }
          } catch (e) { /* skip */ }
        }
      }
      
      const worldMatrix = child.matrixWorld;
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(worldMatrix);
      const faceCount = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;
      totalOrigFaces += faceCount;
      
      for (let fi = 0; fi < faceCount; fi++) {
        const verts: V[] = [];
        for (let vi = 0; vi < 3; vi++) {
          const srcIdx = indexAttr ? indexAttr.getX(fi * 3 + vi) : fi * 3 + vi;
          const pos = new THREE.Vector3(
            posAttr.getX(srcIdx), posAttr.getY(srcIdx), posAttr.getZ(srcIdx)
          ).applyMatrix4(worldMatrix);
          
          let nx = 0, ny = 1, nz = 0;
          if (normalAttr) {
            const n = new THREE.Vector3(
              normalAttr.getX(srcIdx), normalAttr.getY(srcIdx), normalAttr.getZ(srcIdx)
            ).applyMatrix3(normalMatrix).normalize();
            nx = n.x; ny = n.y; nz = n.z;
          }
          
          verts.push({
            x: pos.x, y: pos.y, z: pos.z,
            nx, ny, nz,
            u: uvAttr ? uvAttr.getX(srcIdx) : 0,
            v: uvAttr ? uvAttr.getY(srcIdx) : 0,
          });
        }
        
        processFace(verts[0], verts[1], verts[2], 0);
      }
    });
    
    console.log(`[Knife] ${totalOrigFaces} faces → ${splitFaces} needed cutting → ${totalSubTris} final tris (${precisionSplits} precision edge-splits)`);
    // === CREATE FILTERED TEXTURES per color (eliminates color bleeding at boundaries) ===
    const filteredTextures: THREE.CanvasTexture[] = [];
    if (texData && sharedTexture) {
      for (let ci = 0; ci < colors.length; ci++) {
        const canvas = document.createElement('canvas');
        canvas.width = texW; canvas.height = texH;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(sharedTexture.image, 0, 0, texW, texH);
        const imgData = ctx.getImageData(0, 0, texW, texH);
        const data = imgData.data;
        const target = colors[ci].colorObj;
        
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue; // skip transparent
          const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
          // Find closest detected color for this pixel
          let minDist = Infinity, bestIdx = 0;
          for (let j = 0; j < colors.length; j++) {
            const fc = colors[j];
            const dist = (r - fc.colorObj.r) ** 2 + (g - fc.colorObj.g) ** 2 + (b - fc.colorObj.b) ** 2;
            if (dist < minDist) { minDist = dist; bestIdx = j; }
          }
          // If pixel doesn't belong to this color → replace with target color
          if (bestIdx !== ci) {
            data[i]     = Math.round(target.r * 255);
            data[i + 1] = Math.round(target.g * 255);
            data[i + 2] = Math.round(target.b * 255);
          }
        }
        
        ctx.putImageData(imgData, 0, 0);
        const filtTex = new THREE.CanvasTexture(canvas);
        filtTex.flipY = sharedTexture.flipY !== undefined ? sharedTexture.flipY : true;
        filtTex.colorSpace = sharedTexture.colorSpace || 'srgb';
        filteredTextures.push(filtTex);
      }
      console.log(`[Knife] Created ${filteredTextures.length} filtered textures (no bleed)`);
    }
    
    // === BUILD PARTS: connected component separation per color ===
    // Same color but physically disconnected → separate parts
    const parts: THREE.Object3D[] = [];
    let totalPieces = 0;
    
    const quantize = (v: number) => Math.round(v * 1000000);
    const vtxKey = (x: number, y: number, z: number) => `${quantize(x)},${quantize(y)},${quantize(z)}`;
    
    buckets.forEach((bucket, colorIdx) => {
      if (bucket.positions.length === 0) return;
      const fc = colors[colorIdx];
      const triCount = bucket.positions.length / 9;
      
      // === Union-Find ===
      const ufParent = new Int32Array(triCount);
      const ufRank = new Uint8Array(triCount);
      for (let i = 0; i < triCount; i++) ufParent[i] = i;
      
      const ufFind = (x: number): number => {
        let curr = x;
        while (ufParent[curr] !== curr) {
          ufParent[curr] = ufParent[ufParent[curr]];
          curr = ufParent[curr];
        }
        return curr;
      };
      
      const ufUnion = (a: number, b: number) => {
        let ra = ufFind(a), rb = ufFind(b);
        if (ra === rb) return;
        if (ufRank[ra] < ufRank[rb]) [ra, rb] = [rb, ra];
        ufParent[rb] = ra;
        if (ufRank[ra] === ufRank[rb]) ufRank[ra]++;
      };
      
      // Build vtx→tri map: triangles sharing any vertex are considered connected
      const vtxToTris = new Map<string, number[]>();
      for (let ti = 0; ti < triCount; ti++) {
        const pi = ti * 9;
        for (let v = 0; v < 3; v++) {
          const vk = vtxKey(
            bucket.positions[pi + v * 3],
            bucket.positions[pi + v * 3 + 1],
            bucket.positions[pi + v * 3 + 2]
          );
          if (!vtxToTris.has(vk)) vtxToTris.set(vk, []);
          vtxToTris.get(vk)!.push(ti);
        }
      }
      
      // Union triangles that share a vertex
      vtxToTris.forEach(tris => {
        for (let i = 1; i < tris.length; i++) ufUnion(tris[0], tris[i]);
      });
      
      // Group triangles by component root
      const components = new Map<number, number[]>();
      for (let ti = 0; ti < triCount; ti++) {
        const root = ufFind(ti);
        if (!components.has(root)) components.set(root, []);
        components.get(root)!.push(ti);
      }
      
      console.log(`[Knife] Color ${colorIdx} (${fc.hex}): found ${components.size} separate pieces`);
      
      // Create one mesh per connected component
      components.forEach((triIndices, root) => {
        const pos: number[] = [];
        const nrm: number[] = [];
        const uv: number[] = [];
        
        for (const ti of triIndices) {
          const pi = ti * 9, ui = ti * 6;
          for (let j = 0; j < 9; j++) pos.push(bucket.positions[pi + j]);
          for (let j = 0; j < 9; j++) nrm.push(bucket.normals[pi + j]);
          for (let j = 0; j < 6; j++) uv.push(bucket.uvs[ui + j]);
        }

        // --- HOLE FILLING (Capping) ---
        const edgeDirCount = new Map<string, number>();
        const edgeDirToData = new Map<string, { a: number[], b: number[], au: number, av: number, bu: number, bv: number }>();

        for (const ti of triIndices) {
          const pi = ti * 9, ui = ti * 6;
          const v = [
            [bucket.positions[pi], bucket.positions[pi+1], bucket.positions[pi+2]],
            [bucket.positions[pi+3], bucket.positions[pi+4], bucket.positions[pi+5]],
            [bucket.positions[pi+6], bucket.positions[pi+7], bucket.positions[pi+8]]
          ];
          const uvs = [
            [bucket.uvs[ui], bucket.uvs[ui+1]],
            [bucket.uvs[ui+2], bucket.uvs[ui+3]],
            [bucket.uvs[ui+4], bucket.uvs[ui+5]]
          ];
          const k = v.map(p => vtxKey(p[0], p[1], p[2]));
          for (let j = 0; j < 3; j++) {
            const next = (j + 1) % 3;
            const ek = `${k[j]}|${k[next]}`;
            edgeDirCount.set(ek, (edgeDirCount.get(ek) || 0) + 1);
            edgeDirToData.set(ek, { a: v[j], b: v[next], au: uvs[j][0], av: uvs[j][1], bu: uvs[next][0], bv: uvs[next][1] });
          }
        }

        const bEdges: { a: number[], b: number[], au: number, av: number, bu: number, bv: number }[] = [];
        edgeDirCount.forEach((_, ek) => {
          const [k1, k2] = ek.split('|');
          if (!edgeDirCount.has(`${k2}|${k1}`)) bEdges.push(edgeDirToData.get(ek)!);
        });

        // 2. Identify and cap ALL boundary loops (Multi-loop support)
        const bVertexToEdges = new Map<string, number[]>();
        bEdges.forEach((e, idx) => {
          const kA = vtxKey(e.a[0], e.a[1], e.a[2]);
          const kB = vtxKey(e.b[0], e.b[1], e.b[2]);
          if (!bVertexToEdges.has(kA)) bVertexToEdges.set(kA, []);
          if (!bVertexToEdges.has(kB)) bVertexToEdges.set(kB, []);
          bVertexToEdges.get(kA)!.push(idx);
          bVertexToEdges.get(kB)!.push(idx);
        });

        const edgeUsed = new Set<number>();
        for (let i = 0; i < bEdges.length; i++) {
          if (edgeUsed.has(i)) continue;

          // Trace a single continuous loop
          const loop: typeof bEdges = [];
          let currIdx = i;
          const startV = vtxKey(bEdges[i].a[0], bEdges[i].a[1], bEdges[i].a[2]);
          
          while (currIdx !== -1) {
            const e = bEdges[currIdx];
            loop.push(e);
            edgeUsed.add(currIdx);
            
            const nextV = vtxKey(e.b[0], e.b[1], e.b[2]);
            if (nextV === startV) break; // Closed

            let nextIdx = -1;
            const neighbors = bVertexToEdges.get(nextV);
            if (neighbors) {
              for (const nIdx of neighbors) {
                if (!edgeUsed.has(nIdx) && vtxKey(bEdges[nIdx].a[0], bEdges[nIdx].a[1], bEdges[nIdx].a[2]) === nextV) {
                  nextIdx = nIdx;
                  break;
                }
              }
            }
            currIdx = nextIdx;
          }

            if (loop.length >= 3) {
              const lCentroid = new THREE.Vector3();
              const newellN = new THREE.Vector3(0, 0, 0);
              loop.forEach(e => {
                lCentroid.x += e.a[0]; lCentroid.y += e.a[1]; lCentroid.z += e.a[2];
                newellN.x += (e.a[1] - e.b[1]) * (e.a[2] + e.b[2]);
                newellN.y += (e.a[2] - e.b[2]) * (e.a[0] + e.b[0]);
                newellN.z += (e.a[0] - e.b[0]) * (e.a[1] + e.b[1]);
              });
              lCentroid.divideScalar(loop.length);
              newellN.normalize();

              if (cappingMethod === 'fan') {
                // Method: Center Point (Triangle Fan) - Double-sided for Unity
                const avgU = loop.reduce((sum, e) => sum + e.au, 0) / loop.length;
                const avgV = loop.reduce((sum, e) => sum + e.av, 0) / loop.length;
                
                loop.forEach(e => {
                  const vA = new THREE.Vector3(e.a[0], e.a[1], e.a[2]);
                  const vB = new THREE.Vector3(e.b[0], e.b[1], e.b[2]);
                  const vC = lCentroid;
                  
                  const edge1 = new THREE.Vector3().subVectors(vB, vA);
                  const edge2 = new THREE.Vector3().subVectors(vC, vA);
                  const cross = new THREE.Vector3().crossVectors(edge1, edge2);
                  
                  // Front face
                  if (cross.dot(newellN) < 0) {
                    pos.push(vC.x, vC.y, vC.z, vA.x, vA.y, vA.z, vB.x, vB.y, vB.z);
                    uv.push(avgU, avgV, e.au, e.av, e.bu, e.bv);
                  } else {
                    pos.push(vC.x, vC.y, vC.z, vB.x, vB.y, vB.z, vA.x, vA.y, vA.z);
                    uv.push(avgU, avgV, e.bu, e.bv, e.au, e.av);
                  }
                  nrm.push(newellN.x, newellN.y, newellN.z, newellN.x, newellN.y, newellN.z, newellN.x, newellN.y, newellN.z);
                  
                  // Back face (reversed winding + inverted normal)
                  if (cross.dot(newellN) < 0) {
                    pos.push(vC.x, vC.y, vC.z, vB.x, vB.y, vB.z, vA.x, vA.y, vA.z);
                    uv.push(avgU, avgV, e.bu, e.bv, e.au, e.av);
                  } else {
                    pos.push(vC.x, vC.y, vC.z, vA.x, vA.y, vA.z, vB.x, vB.y, vB.z);
                    uv.push(avgU, avgV, e.au, e.av, e.bu, e.bv);
                  }
                  nrm.push(-newellN.x, -newellN.y, -newellN.z, -newellN.x, -newellN.y, -newellN.z, -newellN.x, -newellN.y, -newellN.z);
                });
              } else {
                // Method: Optimized (Earcut) - Double-sided for Unity
                const tX = new THREE.Vector3();
                if (Math.abs(newellN.y) > 0.9) tX.set(1, 0, 0); else tX.set(0, 1, 0);
                tX.cross(newellN).normalize();
                const tY = new THREE.Vector3().crossVectors(newellN, tX).normalize();

                const points2D = loop.map(e => {
                  const p = new THREE.Vector3().fromArray(e.a).sub(lCentroid);
                  return new THREE.Vector2(p.dot(tX), p.dot(tY));
                });

                try {
                  const triangles = THREE.ShapeUtils.triangulateShape(points2D, []);
                  triangles.forEach(triIndices => {
                    // Front face
                    for (let k = 0; k < 3; k++) {
                      const e = loop[triIndices[k]];
                      pos.push(e.a[0], e.a[1], e.a[2]);
                      nrm.push(newellN.x, newellN.y, newellN.z);
                      uv.push(e.au, e.av);
                    }
                    // Back face (reversed winding + inverted normal)
                    for (let k = 2; k >= 0; k--) {
                      const e = loop[triIndices[k]];
                      pos.push(e.a[0], e.a[1], e.a[2]);
                      nrm.push(-newellN.x, -newellN.y, -newellN.z);
                      uv.push(e.au, e.av);
                    }
                  });
                } catch (e) {
                  // Fallback to fan — also double-sided
                  loop.forEach(e => {
                    // Front
                    pos.push(lCentroid.x, lCentroid.y, lCentroid.z, e.b[0], e.b[1], e.b[2], e.a[0], e.a[1], e.a[2]);
                    nrm.push(newellN.x, newellN.y, newellN.z, newellN.x, newellN.y, newellN.z, newellN.x, newellN.y, newellN.z);
                    uv.push(e.au, e.av, e.bu, e.bv, e.au, e.av);
                    // Back (reversed)
                    pos.push(lCentroid.x, lCentroid.y, lCentroid.z, e.a[0], e.a[1], e.a[2], e.b[0], e.b[1], e.b[2]);
                    nrm.push(-newellN.x, -newellN.y, -newellN.z, -newellN.x, -newellN.y, -newellN.z, -newellN.x, -newellN.y, -newellN.z);
                    uv.push(e.au, e.av, e.au, e.av, e.bu, e.bv);
                  });
                }
              }
            }
        }
        
        const newGeo = new THREE.BufferGeometry();
        newGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
        newGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nrm), 3));
        newGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
        
        const mergedGeo = BufferGeometryUtils.mergeVertices(newGeo, 0.0001);
        mergedGeo.computeVertexNormals();
        mergedGeo.computeBoundingSphere();
        
        // Centroid for explosion offset
        const posArr = mergedGeo.attributes.position.array as Float32Array;
        const centroid = new THREE.Vector3();
        for (let i = 0; i < posArr.length; i += 3) {
          centroid.x += posArr[i]; centroid.y += posArr[i + 1]; centroid.z += posArr[i + 2];
        }
        centroid.divideScalar(posArr.length / 3);
        
        const filtTex = filteredTextures[colorIdx] || null;
        const newMat = new THREE.MeshStandardMaterial({
          color: filtTex ? 0xffffff : fc.colorObj.clone(),
          map: filtTex ? filtTex.clone() : null,
          roughness: 0.4,
          metalness: 0,
          side: THREE.DoubleSide,
        });
        
        const partMesh = new THREE.Mesh(mergedGeo, newMat);
        partMesh.name = `Part_${colorIdx}_${root}`;
        
        // Offset: push away from model center
        const dir = centroid.clone().sub(modelCenter);
        if (dir.length() > 0.001) {
          dir.normalize();
          partMesh.userData.explosionDir = dir.clone();
          partMesh.userData.originalPosition = partMesh.position.clone();
          partMesh.position.copy(dir.multiplyScalar(explodeDistance));
        } else {
          partMesh.userData.explosionDir = new THREE.Vector3(0, 1, 0);
          partMesh.userData.originalPosition = partMesh.position.clone();
          partMesh.position.set(0, explodeDistance, 0);
        }
        
        parts.push(partMesh);
        totalPieces++;
      });
    });
    
    // Helper: Calculate Volume of a closed mesh
    const calculateVolume = (geo: THREE.BufferGeometry) => {
      let volume = 0;
      const pos = geo.attributes.position;
      const index = geo.index;
      if (!pos) return 0;
      const count = index ? index.count : pos.count;
      const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
      for (let i = 0; i < count; i += 3) {
        const i1 = index ? index.getX(i) : i;
        const i2 = index ? index.getX(i + 1) : i + 1;
        const i3 = index ? index.getX(i + 2) : i + 2;
        vA.fromBufferAttribute(pos, i1);
        vB.fromBufferAttribute(pos, i2);
        vC.fromBufferAttribute(pos, i3);
        volume += vA.dot(vB.cross(vC)) / 6.0;
      }
      return Math.abs(volume);
    };

    if (isSubSegmented) {
      console.log("[Knife] Performing secondary sub-segmentation...");
      const partsWithVol = parts.map(p => ({
        mesh: p as THREE.Mesh,
        vol: calculateVolume((p as THREE.Mesh).geometry)
      })).sort((a, b) => b.vol - a.vol);

      const subParts: THREE.Object3D[] = [];
      
      const applySubSplit = (mesh: THREE.Mesh, mode: '4-way' | '2-way') => {
        const geo = mesh.geometry;
        const posAttr = geo.attributes.position;
        const uvAttr = geo.attributes.uv;
        const indexAttr = geo.index;
        if (!posAttr) return;

        // 1. PCA to find the "Bone" (Major Axis)
        const vertices: THREE.Vector3[] = [];
        const centroid = new THREE.Vector3(0,0,0);
        for (let i = 0; i < posAttr.count; i++) {
          const v = new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
          vertices.push(v);
          centroid.add(v);
        }
        centroid.divideScalar(vertices.length);

        let cXX=0, cXY=0, cXZ=0, cYY=0, cYZ=0, cZZ=0;
        vertices.forEach(v => {
          const dx = v.x - centroid.x; const dy = v.y - centroid.y; const dz = v.z - centroid.z;
          cXX += dx*dx; cXY += dx*dy; cXZ += dx*dz; cYY += dy*dy; cYZ += dy*dz; cZZ += dz*dz;
        });

        let major = new THREE.Vector3(1,1,1).normalize();
        for(let i=0; i<10; i++) {
           const next = new THREE.Vector3(
             cXX*major.x + cXY*major.y + cXZ*major.z,
             cXY*major.x + cYY*major.y + cYZ*major.z,
             cXZ*major.x + cYZ*major.y + cZZ*major.z
           );
           if (next.length() === 0) break;
           major = next.normalize();
        }

        // Force a perfectly orthogonal second axis (Width)
        let second = new THREE.Vector3();
        if (Math.abs(major.y) > 0.9) second.set(1, 0, 0); else second.set(0, 1, 0);
        second.cross(major).normalize();

        const numQuads = mode === '4-way' ? 4 : 2;
        const subBuckets: { pos: number[], uv: number[] }[] = Array.from({length: numQuads}, () => ({ pos: [], uv: [] }));

        const splitTriangle = (v1: any, v2: any, v3: any, mode: '4-way' | '2-way') => {
          const process = (tri: any[], planeNormal: THREE.Vector3, planePoint: THREE.Vector3): any[][] => {
            const dists = tri.map(v => new THREE.Vector3(v.x,v.y,v.z).sub(planePoint).dot(planeNormal));
            const side = dists.map(d => d > 0);
            if (side[0] === side[1] && side[1] === side[2]) return [tri];

            const result: any[][] = [];
            const pS: any[] = [], pN: any[] = [];
            for (let i = 0; i < 3; i++) { 
              if (side[i]) { pS.push(tri[i]); } 
              else { pN.push(tri[i]); } 
            }

            const interpolate = (va: any, vb: any) => {
              const dA = dists[tri.indexOf(va)];
              const dB = dists[tri.indexOf(vb)];
              const f = -dA / (dB - dA);
              return {
                x: va.x + (vb.x - va.x) * f, y: va.y + (vb.y - va.y) * f, z: va.z + (vb.z - va.z) * f,
                u: va.u + (vb.u - va.u) * f, v: va.v + (vb.v - va.v) * f
              };
            };

            if (pS.length === 1) {
              const vS = pS[0], vN1 = pN[0], vN2 = pN[1];
              const i1 = interpolate(vN1, vS), i2 = interpolate(vN2, vS);
              result.push([vN1, i1, vN2], [i1, i2, vN2], [vS, i1, i2]);
            } else {
              const vN = pN[0], vS1 = pS[0], vS2 = pS[1];
              const i1 = interpolate(vN, vS1), i2 = interpolate(vN, vS2);
              result.push([vN, i1, i2], [i1, vS1, i2], [vS1, vS2, i2]);
            }
            return result;
          };

          let tris = [[v1, v2, v3]];
          
          // Primary Split: Perpendicular to Major Axis
          const tris1: any[][] = [];
          tris.forEach(t => process(t, major, centroid).forEach(nt => tris1.push(nt)));
          tris = tris1;
          
          // Secondary Split: Perpendicular to second axis (if 4-way)
          if (mode === '4-way') {
            const tris2: any[][] = [];
            tris.forEach(t => process(t, second, centroid).forEach(nt => tris2.push(nt)));
            tris = tris2;
          }

          tris.forEach(t => {
            const mid = new THREE.Vector3((t[0].x+t[1].x+t[2].x)/3, (t[0].y+t[1].y+t[2].y)/3, (t[0].z+t[1].z+t[2].z)/3);
            const dotMajor = mid.clone().sub(centroid).dot(major);
            const dotSecond = mid.clone().sub(centroid).dot(second);
            
            let target = 0;
            if (mode === '4-way') {
              if (dotMajor > 0) target = dotSecond > 0 ? 0 : 1;
              else target = dotSecond > 0 ? 2 : 3;
            } else {
              target = dotMajor > 0 ? 0 : 1;
            }
            const b = subBuckets[target];
            t.forEach(v => { b.pos.push(v.x, v.y, v.z); b.uv.push(v.u, v.v); });
          });
        };

        const fCount = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;
        for (let fi = 0; fi < fCount; fi++) {
          const i1 = indexAttr ? indexAttr.getX(fi * 3) : fi * 3;
          const i2 = indexAttr ? indexAttr.getX(fi * 3 + 1) : fi * 3 + 1;
          const i3 = indexAttr ? indexAttr.getX(fi * 3 + 2) : fi * 3 + 2;
          const v1 = { x: posAttr.getX(i1), y: posAttr.getY(i1), z: posAttr.getZ(i1), u: uvAttr ? uvAttr.getX(i1) : 0, v: uvAttr ? uvAttr.getY(i1) : 0 };
          const v2 = { x: posAttr.getX(i2), y: posAttr.getY(i2), z: posAttr.getZ(i2), u: uvAttr ? uvAttr.getX(i2) : 0, v: uvAttr ? uvAttr.getY(i2) : 0 };
          const v3 = { x: posAttr.getX(i3), y: posAttr.getY(i3), z: posAttr.getZ(i3), u: uvAttr ? uvAttr.getX(i3) : 0, v: uvAttr ? uvAttr.getY(i3) : 0 };
          splitTriangle(v1, v2, v3, mode);
        }

        // === CAP GENERATION: Scan bucket vertices on cut planes ===
        const capBucket = (bucketPos: number[], planeNormal: THREE.Vector3, planePoint: THREE.Vector3) => {
          const eps = 1e-3; // Increased epsilon for better vertex capture
          
          // Find all vertices in this bucket that lie ON the cut plane
          const onPlane: {x: number, y: number, z: number}[] = [];
          const vertCount = bucketPos.length / 3;
          for (let i = 0; i < vertCount; i++) {
            const px = bucketPos[i*3], py = bucketPos[i*3+1], pz = bucketPos[i*3+2];
            const dist = Math.abs((px - planePoint.x) * planeNormal.x + (py - planePoint.y) * planeNormal.y + (pz - planePoint.z) * planeNormal.z);
            if (dist < eps) {
              // De-duplicate
              let found = false;
              for (const op of onPlane) {
                if (Math.abs(op.x - px) < eps && Math.abs(op.y - py) < eps && Math.abs(op.z - pz) < eps) { found = true; break; }
              }
              if (!found) onPlane.push({x: px, y: py, z: pz});
            }
          }
          
          if (onPlane.length < 3) return;
          
          // Build 2D basis on the cut plane
          const capCenter = new THREE.Vector3(0,0,0);
          onPlane.forEach(p => capCenter.add(new THREE.Vector3(p.x, p.y, p.z)));
          capCenter.divideScalar(onPlane.length);
          
          let tangent = new THREE.Vector3();
          if (Math.abs(planeNormal.y) > 0.9) tangent.set(1,0,0); else tangent.set(0,1,0);
          tangent.cross(planeNormal).normalize();
          const bitangent = planeNormal.clone().cross(tangent).normalize();
          
          const projected = onPlane.map(p => {
            const rel = new THREE.Vector3(p.x - capCenter.x, p.y - capCenter.y, p.z - capCenter.z);
            return { u2d: rel.dot(tangent), v2d: rel.dot(bitangent), orig: p };
          });
          
          projected.sort((a, b) => Math.atan2(a.v2d, a.u2d) - Math.atan2(b.v2d, b.u2d));
          const hull = convexHull2D(projected.map(p => [p.u2d, p.v2d] as [number, number]));
          const hullPoints = hull.map(idx => projected[idx]);
          
          if (hullPoints.length < 3) return;
          
          // Fan triangulate DOUBLE-SIDED for Unity compatibility
          // Emit both CW and CCW triangles so caps are visible regardless of material culling
          const capPos: number[] = [];
          for (let i = 0; i < hullPoints.length; i++) {
            const pA = hullPoints[i].orig;
            const pB = hullPoints[(i + 1) % hullPoints.length].orig;
            // Front face (CW)
            capPos.push(capCenter.x, capCenter.y, capCenter.z);
            capPos.push(pA.x, pA.y, pA.z);
            capPos.push(pB.x, pB.y, pB.z);
            // Back face (CCW) — reversed winding
            capPos.push(capCenter.x, capCenter.y, capCenter.z);
            capPos.push(pB.x, pB.y, pB.z);
            capPos.push(pA.x, pA.y, pA.z);
          }
          
          bucketPos.push(...capPos);
        };
        
        // Simple 2D convex hull (Andrew's monotone chain)
        const convexHull2D = (points: [number, number][]): number[] => {
          const n = points.length;
          if (n < 3) return points.map((_, i) => i);
          
          const indexed = points.map((p, i) => ({x: p[0], y: p[1], idx: i}));
          indexed.sort((a, b) => a.x - b.x || a.y - b.y);
          
          const cross = (O: typeof indexed[0], A: typeof indexed[0], B: typeof indexed[0]) =>
            (A.x - O.x) * (B.y - O.y) - (A.y - O.y) * (B.x - O.x);
          
          const lower: typeof indexed = [];
          for (const p of indexed) {
            while (lower.length >= 2 && cross(lower[lower.length-2], lower[lower.length-1], p) <= 0) lower.pop();
            lower.push(p);
          }
          const upper: typeof indexed = [];
          for (let i = indexed.length - 1; i >= 0; i--) {
            const p = indexed[i];
            while (upper.length >= 2 && cross(upper[upper.length-2], upper[upper.length-1], p) <= 0) upper.pop();
            upper.push(p);
          }
          
          lower.pop(); upper.pop();
          return [...lower, ...upper].map(p => p.idx);
        };

        subBuckets.forEach((b, idx) => {
          if (b.pos.length === 0) return;
          
          // Cap each cut plane that this bucket touches
          if (mode === '4-way') {
            const majorDir = idx < 2 ? major.clone() : major.clone().negate();
            const secondDir = idx % 2 === 0 ? second.clone() : second.clone().negate();
            capBucket(b.pos, majorDir, centroid);
            capBucket(b.pos, secondDir, centroid);
          } else {
            const majorDir = idx === 0 ? major.clone() : major.clone().negate();
            capBucket(b.pos, majorDir, centroid);
          }
          
          // Pad UV for cap vertices
          while (b.uv.length < b.pos.length / 3 * 2) b.uv.push(0.5, 0.5);
          
          // === MAKE ENTIRE SUB-SEGMENT DOUBLE-SIDED ===
          // Duplicate ALL triangles (body + caps) with reversed winding
          // This guarantees visibility in Unity regardless of material culling settings
          const origTriCount = b.pos.length / 9; // each triangle = 9 floats (3 verts * 3 coords)
          const dblPos: number[] = [...b.pos];
          const dblUv: number[] = [...b.uv];
          
          for (let ti = 0; ti < origTriCount; ti++) {
            const base = ti * 9;
            // Original: v0, v1, v2 → Reversed: v0, v2, v1
            dblPos.push(
              b.pos[base], b.pos[base+1], b.pos[base+2],     // v0
              b.pos[base+6], b.pos[base+7], b.pos[base+8],   // v2
              b.pos[base+3], b.pos[base+4], b.pos[base+5]    // v1
            );
            const uvBase = ti * 6;
            dblUv.push(
              b.uv[uvBase], b.uv[uvBase+1],         // uv0
              b.uv[uvBase+4], b.uv[uvBase+5],       // uv2
              b.uv[uvBase+2], b.uv[uvBase+3]         // uv1
            );
          }
          
          const sGeo = new THREE.BufferGeometry();
          sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dblPos), 3));
          if (dblUv.length > 0) sGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(dblUv), 2));
          sGeo.computeVertexNormals();
          
          const sMesh = new THREE.Mesh(sGeo, (mesh.material as THREE.Material).clone());
          sMesh.position.copy(mesh.position);
          
          // SCALE DOWN SLIGHTLY: To avoid overlap and create a clean gap
          // We scale relative to the sub-part's own center
          sGeo.computeBoundingBox();
          const subCenter = new THREE.Vector3();
          sGeo.boundingBox!.getCenter(subCenter);
          
          // Apply scale 0.97 to geometry relative to its local center
          const scaleFactor = 0.7;
          const posArrSub = sGeo.attributes.position;
          for (let i = 0; i < posArrSub.count; i++) {
            let px = posArrSub.getX(i), py = posArrSub.getY(i), pz = posArrSub.getZ(i);
            // Move to origin relative to subCenter
            px -= subCenter.x; py -= subCenter.y; pz -= subCenter.z;
            // Scale
            px *= scaleFactor; py *= scaleFactor; pz *= scaleFactor;
            // Move back
            px += subCenter.x; py += subCenter.y; pz += subCenter.z;
            posArrSub.setXYZ(i, px, py, pz);
          }
          posArrSub.needsUpdate = true;
          
          const subExplodeDist = 1.0; 
          const subOffset = new THREE.Vector3();
          if (mode === '4-way') {
            const dirMajor = major.clone().multiplyScalar(subExplodeDist * (idx < 2 ? 1 : -1));
            const dirSecond = second.clone().multiplyScalar(subExplodeDist * (idx % 2 === 0 ? 1 : -1));
            subOffset.add(dirMajor).add(dirSecond);
          } else {
            subOffset.add(major.clone().multiplyScalar(subExplodeDist * (idx === 0 ? 1 : -1)));
          }
          
          // Initial position is parent position + subOffset
          sMesh.position.add(subOffset);
          
          // For assembly logic: originalPosition is parent's position
          // explosionDir is the combined vector to push it out
          sMesh.userData.originalPosition = mesh.position.clone();
          sMesh.userData.explosionDir = subOffset.clone().normalize();
          // We add a default explosion distance for subparts so they push out further than parent
          sMesh.userData.subBaseOffset = subOffset.clone(); 
          
          sMesh.name = `${mesh.name}_Sub_${idx}`;
          subParts.push(sMesh);
        });
      };

      if (partsWithVol.length >= 1) applySubSplit(partsWithVol[0].mesh, '4-way');
      if (partsWithVol.length >= 2) applySubSplit(partsWithVol[1].mesh, '2-way');
      
      subParts.forEach(sp => parts.push(sp));
    }

    if (isExploded) {
      console.log("[Explode] Re-calculating part positions...");
      const finalDistance = isAssembled ? 0 : explodeDistance;
      
      parts.forEach((part) => {
        if (!part.userData.originalPosition) {
           part.userData.originalPosition = part.position.clone();
        }
        
        if (part.userData.explosionDir) {
          const dir = part.userData.explosionDir as THREE.Vector3;
          const subBase = (part.userData.subBaseOffset as THREE.Vector3) || new THREE.Vector3(0,0,0);
          
          // Total offset = base sub-segment offset (if any) + global explosion
          // Both are zeroed if isAssembled is true
          const multiplier = isAssembled ? 0 : 1;
          
          part.position.copy(part.userData.originalPosition)
            .add(subBase.clone().multiplyScalar(multiplier))
            .add(dir.clone().multiplyScalar(finalDistance));
        }
      });
    }

    setExplodedParts(parts);
    console.log(`[Knife] Total separated pieces: ${parts.length}`);
    
    return () => {
      parts.forEach(p => {
        p.traverse((c: any) => {
          if (c.isMesh) {
            c.geometry?.dispose();
            if (Array.isArray(c.material)) c.material.forEach((m: any) => m?.dispose());
            else c.material?.dispose();
          }
        });
      });
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, isExploded, isSubSegmented, isAssembled]);






  if (error) throw error;
  if (!model) return null;

  return (
    <group>
      <primitive object={model} />
      {isExploded && explodedParts.map((part, i) => (
        <primitive 
          key={`exploded-${i}`} 
          object={part} 
          onClick={(e: any) => {
            if (moveToolEnabled) {
              e.stopPropagation();
              setSelectedPart(part);
            }
          }}
        />
      ))}
      
      {moveToolEnabled && selectedPart && (
        <TransformControls object={selectedPart} mode="translate" />
      )}
      {boundingBox && (() => {
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        boundingBox.getCenter(center);
        boundingBox.getSize(size);
        // Ngăn chặn box quá nhỏ không thấy được
        if (size.x < 0.01) size.x = 0.01;
        if (size.y < 0.01) size.y = 0.01;
        if (size.z < 0.01) size.z = 0.01;
        return (
          <mesh position={center}>
            <boxGeometry args={[size.x, size.y, size.z]} />
            <meshBasicMaterial color="#ffff00" wireframe wireframeLinewidth={2} />
          </mesh>
        );
      })()}
    </group>
  );
}

const ModelViewer: React.FC<ModelViewerProps> = ({ url, filename, onColorsDetected, onError, selectedColor }) => {
  const detectedColorsRef = React.useRef<any[]>([]);
  const [loadedModel, setLoadedModel] = useState<THREE.Object3D | null>(null);
  const [explodedParts, setExplodedParts] = useState<THREE.Object3D[]>([]);
  const [isFlattened, setIsFlattened] = useState(false);
  const [isExploded, setIsExploded] = useState(false);
  const [isAssembled, setIsAssembled] = useState(false);
  const [isDenoised, setIsDenoised] = useState(false);
  const [isSubSegmented, setIsSubSegmented] = useState(false);
  const [moveToolEnabled, setMoveToolEnabled] = useState(false);
  const [lightsOff, setLightsOff] = useState(false);
  const [colorThreshold, setColorThreshold] = useState(90);
  const [cappingMethod, setCappingMethod] = useState<'earcut' | 'fan'>('earcut');
  const [uvVersion, setUvVersion] = useState(0);
  const [wireframe, setWireframe] = useState(false);
  const cachedModelRef = React.useRef<THREE.Object3D | null>(null);
  
  const handleSubSegment = () => {
    setIsSubSegmented(prev => !prev);
  };

  const handleModelUpdated = useCallback(() => {
    setUvVersion(v => v + 1);
    // Colors are NO LONGER auto-refreshed here. User must click "Detect Colors" button.
  }, []);
  
  const handleExportGLB = useCallback(() => {
    if (!explodedParts || explodedParts.length === 0) {
      alert("Please explode the model first to export separate parts!");
      return;
    }

    const exporter = new GLTFExporter();
    const exportGroup = new THREE.Group();
    
    // Clone parts to avoid modifying the scene
    explodedParts.forEach(part => {
      const clone = part.clone();
      exportGroup.add(clone);
    });

    exporter.parse(
      exportGroup,
      (result) => {
        const output = result instanceof ArrayBuffer ? result : JSON.stringify(result);
        const blob = new Blob([output], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${filename.split('.')[0]}_processed.glb`;
        link.click();
        URL.revokeObjectURL(url);
      },
      (error) => {
        console.error("Export error:", error);
        alert("Failed to export GLB. Check console for details.");
      },
      { binary: true }
    );
  }, [explodedParts, filename]);
  const handleExportGLBAssembled = useCallback(() => {
  if (!explodedParts || explodedParts.length === 0) {
    alert("Please explode the model first!");
    return;
  }

  const exporter = new GLTFExporter();
  const exportGroup = new THREE.Group();

  explodedParts.forEach(part => {
    const clone = part.clone(true); // deep clone geometry + material

    // Reset position về gốc — giữ nguyên local geometry
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.scale.set(1, 1, 1);

    // Đặt tên theo màu để Unity phân biệt mesh
    // Ví dụ: "Part_0_0" → giữ nguyên name từ partMesh.name
    exportGroup.add(clone);
  });

  exporter.parse(
    exportGroup,
    (result) => {
      const output = result instanceof ArrayBuffer
        ? result
        : JSON.stringify(result);
      const blob = new Blob([output], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${filename.split('.')[0]}_assembled.glb`;
      link.click();
      URL.revokeObjectURL(url);
    },
    (error) => {
      console.error("Export assembled error:", error);
      alert("Failed to export assembled GLB.");
    },
    { binary: true }
  );
}, [explodedParts, filename]);

  const extractColors = useCallback((object: THREE.Object3D, threshold: number = 90) => {
    setLoadedModel(object);
    cachedModelRef.current = object;
    const histogram = new Map<string, { r: number, g: number, b: number, count: number }>();
    
    const addPixel = (r: number, g: number, b: number, weight: number = 1) => {
      const step = 16;
      const qR = Math.min(255, Math.max(0, Math.round(r / step) * step));
      const qG = Math.min(255, Math.max(0, Math.round(g / step) * step));
      const qB = Math.min(255, Math.max(0, Math.round(b / step) * step));
      const key = `${qR},${qG},${qB}`;
      
      if (histogram.has(key)) {
        histogram.get(key)!.count += weight;
      } else {
        histogram.set(key, { r: qR, g: qG, b: qB, count: weight });
      }
    };

    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        // Kiểm tra Material Colors và Texture
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach(mat => {
          if (!mat) return;
          
          if (mat.map && mat.map.image) {
            try {
              const image = mat.map.image;
              const canvas = document.createElement('canvas');
              const ctx = canvas.getContext('2d');
              
              const MAX_SIZE = 256; 
              let width = image.width || image.naturalWidth || MAX_SIZE;
              let height = image.height || image.naturalHeight || MAX_SIZE;
              
              if (width > MAX_SIZE || height > MAX_SIZE) {
                const ratio = Math.min(MAX_SIZE / width, MAX_SIZE / height);
                width = Math.round(width * ratio);
                height = Math.round(height * ratio);
              }
              
              canvas.width = width;
              canvas.height = height;
              
              if (ctx) {
                ctx.drawImage(image, 0, 0, width, height);
                const imageData = ctx.getImageData(0, 0, width, height).data;
                
                for (let i = 0; i < imageData.length; i += 4) {
                  if (imageData[i+3] < 128) continue;
                  addPixel(imageData[i], imageData[i+1], imageData[i+2], 1);
                }
              }
            } catch (err) {
              console.warn("Could not extract colors from texture", err);
            }
          } else if (mat.color && typeof mat.color.getHexString === 'function') {
            if (mat.vertexColors && mat.color.getHex() === 0xffffff) {
              // Ignore base white color if vertex colors are used
            } else {
              // Trọng số lớn hơn cho material color vì nó áp dụng cho toàn bộ mesh
              addPixel(mat.color.r * 255, mat.color.g * 255, mat.color.b * 255, 5000); 
            }
          }
        });

        // Kiểm tra Vertex Colors
        const geometry = child.geometry;
        if (geometry && geometry.attributes && geometry.attributes.color) {
          const colors = geometry.attributes.color;
          for (let i = 0; i < colors.count; i++) {
            addPixel(colors.getX(i) * 255, colors.getY(i) * 255, colors.getZ(i) * 255, 1);
          }
        }
      }
    });

    const sortedBins = Array.from(histogram.values()).sort((a, b) => b.count - a.count);
    const finalColors: { hex: string; rgb: string; count: number; colorObj: THREE.Color }[] = [];
    // threshold is passed as parameter now

    for (const bin of sortedBins) {
       let merged = false;
       for (const fc of finalColors) {
          const dist = Math.sqrt(
             Math.pow(fc.colorObj.r * 255 - bin.r, 2) +
             Math.pow(fc.colorObj.g * 255 - bin.g, 2) +
             Math.pow(fc.colorObj.b * 255 - bin.b, 2)
          );
          if (dist < threshold) {
             fc.count += bin.count;
             merged = true;
             break;
          }
       }
       
       if (!merged) {
          const c = new THREE.Color(bin.r/255, bin.g/255, bin.b/255);
          finalColors.push({
             hex: colorToHex(c),
             rgb: colorToRgb(c),
             count: bin.count,
             colorObj: c
          });
       }
    }

    let totalPixels = 0;
    for (const fc of finalColors) totalPixels += fc.count;

    // Lọc bỏ những màu nhiễu chiếm dưới 1.5% diện tích
    let result = finalColors
        .filter(fc => fc.count > totalPixels * 0.015)
        .sort((a, b) => b.count - a.count);
        
    // Nếu bị lọc hết (hiếm gặp), fallback lấy màu lớn nhất
    if (result.length === 0 && finalColors.length > 0) {
        result.push(finalColors.sort((a, b) => b.count - a.count)[0]);
    }

    detectedColorsRef.current = result;
    onColorsDetected(result);
  }, [onColorsDetected]);

  // Manual re-detect function (called by button)
  const handleManualDetect = useCallback(() => {
    if (cachedModelRef.current) {
      extractColors(cachedModelRef.current, colorThreshold);
    }
  }, [colorThreshold, extractColors]);

  const handleErrorBoundary = (error: Error) => {
    onError(`Failed to load 3D model: ${error.message}`);
    return null;
  };

  return (
    <div className="viewer-canvas" style={{ position: 'relative', height: '100%', width: '100%' }}>
      {moveToolEnabled && (
        <div style={{
          position: 'absolute',
          top: '24px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(234, 179, 8, 0.9)',
          color: '#000',
          padding: '8px 20px',
          borderRadius: '20px',
          fontWeight: 'bold',
          fontSize: '12px',
          zIndex: 100,
          boxShadow: '0 4px 15px rgba(0,0,0,0.3)',
          pointerEvents: 'none',
          animation: 'fadeInDown 0.5s ease'
        }}>
          📍 Click a part to move it
        </div>
      )}
      <Canvas 
        camera={{ position: [0, 0, 5], fov: 50 }} 
        dpr={[1, 2]}
        onPointerMissed={() => {
          // This will be handled inside ModelRenderer if we pass a way to clear selection
        }}
      >
        <Suspense fallback={null}>
          {lightsOff ? (
            <ambientLight intensity={3} />
          ) : (
            <>
              <Environment preset="city" />
              <ambientLight intensity={0.7} />
              <directionalLight position={[10, 10, 10]} intensity={1} />
              <directionalLight position={[-10, -10, -10]} intensity={0.3} />
            </>
          )}
          
          <ErrorBoundary fallback={(err) => { handleErrorBoundary(err); return null; }}>
             <ModelRenderer 
               key={url}
               url={url} 
               filename={filename} 
               onLoaded={extractColors} 
               selectedColor={selectedColor} 
               detectedColorsRef={detectedColorsRef} 
               isFlattened={isFlattened} 
               isDenoised={isDenoised} 
               isExploded={isExploded}
               isSubSegmented={isSubSegmented} 
               isAssembled={isAssembled}
               moveToolEnabled={moveToolEnabled}
               wireframe={wireframe}
               cappingMethod={cappingMethod}
               onModelUpdated={handleModelUpdated} 
               explodedParts={explodedParts}
               setExplodedParts={setExplodedParts}
             />
          </ErrorBoundary>
          
          <OrbitControls makeDefault autoRotate={false} enableDamping />
        </Suspense>
      </Canvas>
      {loadedModel && (
         <div style={{
           position: 'absolute',
           top: '24px',
           right: '24px',
           padding: '16px',
           background: 'rgba(15, 23, 42, 0.8)',
           borderRadius: '12px',
           border: '1px solid #444',
           backdropFilter: 'blur(12px)',
           zIndex: 10,
           transition: 'opacity 0.3s ease',
           display: 'flex',
           flexDirection: 'column',
           gap: '12px',
            maxHeight: 'calc(100% - 48px)',
            overflowY: 'auto',
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#3b82f6', marginBottom: '4px' }}>🛠️ Tools & Analysis</div>
            <UVMapVisualizer model={loadedModel} uvVersion={uvVersion} />
            
            {isExploded && (
              <button
                onClick={handleSubSegment}
                style={{
                  padding: '10px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  fontSize: '12px',
                  letterSpacing: '0.5px',
                  transition: 'all 0.2s ease',
                  background: isSubSegmented 
                    ? 'linear-gradient(135deg, #f43f5e, #e11d48)' 
                    : 'linear-gradient(135deg, #f59e0b, #d97706)',
                  color: '#fff',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                }}
              >
                {isSubSegmented ? '↩ Undo Sub-segment' : '📏 Sub-segment Parts'}
              </button>
            )}
            <button
              onClick={() => setIsFlattened(prev => !prev)}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '12px',
                letterSpacing: '0.5px',
                transition: 'all 0.2s ease',
                background: isFlattened 
                  ? 'linear-gradient(135deg, #f97316, #ef4444)' 
                  : 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                color: '#fff',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              }}
            >
              {isFlattened ? '↩ Restore Original' : '🎨 Flatten Colors'}
            </button>
            <button
              onClick={() => setIsDenoised(prev => !prev)}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '12px',
                letterSpacing: '0.5px',
                transition: 'all 0.2s ease',
                background: isDenoised 
                  ? 'linear-gradient(135deg, #10b981, #059669)' 
                  : 'linear-gradient(135deg, #0ea5e9, #6366f1)',
                color: '#fff',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              }}
            >
              {isDenoised ? '↩ Undo Denoise' : '🧹 Clean Noise'}
            </button>
            <div style={{ 
              display: 'flex', 
              gap: '2px', 
              background: 'rgba(15, 23, 42, 0.6)', 
              padding: '4px', 
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.1)'
            }}>
              <button
                onClick={() => setCappingMethod('earcut')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 'bold',
                  background: cappingMethod === 'earcut' ? '#0ea5e9' : 'transparent',
                  color: cappingMethod === 'earcut' ? '#fff' : '#94a3b8',
                  transition: 'all 0.2s'
                }}
              >
                💎 Optimized
              </button>
              <button
                onClick={() => setCappingMethod('fan')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 'bold',
                  background: cappingMethod === 'fan' ? '#0ea5e9' : 'transparent',
                  color: cappingMethod === 'fan' ? '#fff' : '#94a3b8',
                  transition: 'all 0.2s'
                }}
              >
                🎯 Center Point
              </button>
            </div>
            <button
              onClick={() => setLightsOff(prev => !prev)}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '12px',
                letterSpacing: '0.5px',
                transition: 'all 0.2s ease',
                background: lightsOff 
                  ? 'linear-gradient(135deg, #facc15, #f59e0b)' 
                  : 'linear-gradient(135deg, #334155, #475569)',
                color: '#fff',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              }}
            >
              {lightsOff ? '☀️ Lights On' : '🌑 Lights Off'}
            </button>
            <button
              onClick={() => {
                const next = !wireframe;
                setWireframe(next);
                if (loadedModel) {
                  loadedModel.traverse((child: any) => {
                    if (child.isMesh) {
                      const mats = Array.isArray(child.material) ? child.material : [child.material];
                      mats.forEach((m: any) => { if (m) m.wireframe = next; });
                    }
                  });
                }
              }}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '12px',
                letterSpacing: '0.5px',
                transition: 'all 0.2s ease',
                background: wireframe
                  ? 'linear-gradient(135deg, #10b981, #059669)'
                  : 'linear-gradient(135deg, #334155, #475569)',
                color: '#fff',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              }}
            >
              {wireframe ? '🔲 Solid' : '🔳 Wireframe'}
            </button>
            <button
              onClick={() => setMoveToolEnabled(prev => !prev)}
              disabled={!isExploded}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                border: 'none',
                cursor: isExploded ? 'pointer' : 'not-allowed',
                fontWeight: 'bold',
                fontSize: '12px',
                letterSpacing: '0.5px',
                transition: 'all 0.2s ease',
                opacity: isExploded ? 1 : 0.5,
                background: moveToolEnabled 
                  ? 'linear-gradient(135deg, #facc15, #eab308)' 
                  : 'linear-gradient(135deg, #94a3b8, #64748b)',
                color: '#fff',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              }}
            >
              {moveToolEnabled ? '📍 Move Tool: ON' : '🖱️ Move Tool: OFF'}
            </button>
            <button
              onClick={() => {
                setIsExploded(prev => {
                  const next = !prev;
                  if (next) setLightsOff(true); // Auto lights off when exploding
                  if (!next) setIsAssembled(false); // Reset assembly when collapsing
                  return next;
                });
              }}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '12px',
                letterSpacing: '0.5px',
                transition: 'all 0.2s ease',
                background: isExploded 
                  ? 'linear-gradient(135deg, #e11d48, #be123c)' 
                  : 'linear-gradient(135deg, #14b8a6, #0d9488)',
                color: '#fff',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              }}
            >
              {isExploded ? '↩ Reassemble' : '💥 Explode by Color'}
            </button>
            {isExploded && (
              <button
                onClick={() => setIsAssembled(prev => !prev)}
                style={{
                  padding: '10px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  fontSize: '12px',
                  letterSpacing: '0.5px',
                  transition: 'all 0.2s ease',
                  background: isAssembled 
                    ? 'linear-gradient(135deg, #4f46e5, #3730a3)' 
                    : 'linear-gradient(135deg, #0ea5e9, #2563eb)',
                  color: '#fff',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                }}
              >
                {isAssembled ? '👐 Explode Out' : '🔍 Assemble Inside'}
              </button>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11px', color: '#ccc', fontWeight: 'bold', letterSpacing: '0.5px' }}>
                🏚️ Color Merge: {colorThreshold}
              </label>
              <input
                type="range"
                min="30"
                max="180"
                value={colorThreshold}
                onChange={(e) => setColorThreshold(Number(e.target.value))}
                style={{
                  width: '100%',
                  accentColor: '#6366f1',
                  cursor: 'pointer',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: '#888' }}>
                <span>More colors</span>
                <span>Fewer colors</span>
              </div>
            </div>
            <button
              onClick={handleManualDetect}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '12px',
                letterSpacing: '0.5px',
                transition: 'all 0.2s ease',
                background: 'linear-gradient(135deg, #06b6d4, #3b82f6)',
                color: '#fff',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              }}
            >
              🔍 Detect Colors
            </button>
            {isExploded && (
              <button
                onClick={handleExportGLB}
                style={{
                  padding: '10px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  fontSize: '12px',
                  letterSpacing: '0.5px',
                  transition: 'all 0.2s ease',
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#fff',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                }}
              >
                📥 Export GLB
              </button>
            )}
            {isExploded && (
  <>
    <button
      onClick={handleExportGLB}
      style={{
        padding: '10px 16px',
        borderRadius: '8px',
        border: 'none',
        cursor: 'pointer',
        fontWeight: 'bold',
        fontSize: '12px',
        letterSpacing: '0.5px',
        transition: 'all 0.2s ease',
        background: 'linear-gradient(135deg, #10b981, #059669)',
        color: '#fff',
        boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
      }}
    >
      📥 Export GLB (Exploded)
    </button>

    {/* NÚT MỚI */}
    <button
      onClick={handleExportGLBAssembled}
      style={{
        padding: '10px 16px',
        borderRadius: '8px',
        border: 'none',
        cursor: 'pointer',
        fontWeight: 'bold',
        fontSize: '12px',
        letterSpacing: '0.5px',
        transition: 'all 0.2s ease',
        background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)',
        color: '#fff',
        boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
      }}
    >
      🧩 Export GLB (Assembled)
    </button>
  </>
)}
         </div>
      )}
    </div>
  );
};

// Simple error boundary component for React Three Fiber
class ErrorBoundary extends React.Component<{ fallback: (error: Error) => React.ReactNode, children: React.ReactNode }, { hasError: boolean, error: Error | null }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: any) {
    console.error("Model loading error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError && this.state.error) {
      return this.props.fallback(this.state.error);
    }
    return this.props.children;
  }
}

export default ModelViewer;
