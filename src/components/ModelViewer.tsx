import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Environment, TransformControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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

function ModelRenderer({ url, filename, onLoaded, selectedColor, detectedColorsRef, isFlattened, isDenoised, isExploded, onModelUpdated }: { url: string; filename: string; onLoaded: (obj: THREE.Object3D) => void; selectedColor?: string | null; detectedColorsRef?: React.MutableRefObject<any[]>; isFlattened?: boolean; isDenoised?: boolean; isExploded?: boolean; onModelUpdated?: () => void }) {
  const [model, setModel] = useState<THREE.Object3D | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [boundingBox, setBoundingBox] = useState<THREE.Box3 | null>(null);
  const [explodedParts, setExplodedParts] = useState<THREE.Object3D[]>([]);
  const [selectedPartIndex, setSelectedPartIndex] = useState<number | null>(null);
  const { scene } = useThree();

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

  // Connected Component Analysis: remove small isolated color patches while preserving sharp edges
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

           // === FLATTEN / DENOISE MODE ===
           if ((isFlattened || isDenoised) && detectedColorsRef?.current && detectedColorsRef.current.length > 0) {
             // Flatten/Denoise texture maps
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
                   
                   if (isDenoised) {
                     // Mode filter: quantize + spatial cleanup
                     applyModeFilter(data, width, height);
                   } else {
                     // Simple flatten
                     for (let i = 0; i < data.length; i += 4) {
                       const r = data[i] / 255;
                       const g = data[i+1] / 255;
                       const b = data[i+2] / 255;
                       const closest = findClosestColor(r, g, b);
                       if (closest) {
                         data[i]   = Math.round(closest.colorObj.r * 255);
                         data[i+1] = Math.round(closest.colorObj.g * 255);
                         data[i+2] = Math.round(closest.colorObj.b * 255);
                       }
                     }
                   }
                   ctx.putImageData(imageData, 0, 0);
                   
                   const newMap = new THREE.CanvasTexture(canvas);
                   newMap.flipY = mat.userData.originalMap.flipY;
                   newMap.colorSpace = mat.userData.originalMap.colorSpace;
                   if (mat.map !== mat.userData.originalMap && mat.map) mat.map.dispose();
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
  }, [model, selectedColor, isFlattened, isDenoised, findClosestColor, applyModeFilter, onModelUpdated]);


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
    
    const MAX_DEPTH = 6; // max 4^6 = 4096 sub-triangles per face
    let totalOrigFaces = 0;
    let totalSubTris = 0;
    let splitFaces = 0;
    
    // === RECURSIVE ADAPTIVE SUBDIVISION ===
    // Only subdivides faces that contain multiple colors
    const processFace = (a: V, b: V, c: V, depth: number) => {
      // Sample at vertices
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
      
      // Check if ALL 7 samples are the same color
      const allSame = cA === cB && cB === cC && cC === cMAB && cMAB === cMBC && cMBC === cMCA && cMCA === cCenter;
      
      if (allSame || depth >= MAX_DEPTH) {
        // Uniform face (or max depth) → assign to the centroid's color
        pushToBucket(cCenter, a, b, c);
        totalSubTris++;
        return;
      }
      
      // Multi-color face → subdivide into 4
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
    
    console.log(`[Knife] ${totalOrigFaces} faces → ${splitFaces} needed cutting → ${totalSubTris} final triangles`);
    
    // === COLLECT ORIGINAL MESH BOUNDARY VERTICES ===
    const qv2 = (v: number) => Math.round(v * 100);
    const vtxKey2 = (x: number, y: number, z: number) => `${qv2(x)},${qv2(y)},${qv2(z)}`;
    const originalBoundaryEdges: {p1: THREE.Vector3, p2: THREE.Vector3, l2: number}[] = [];
    
    model.traverse((child: any) => {
      if (!child.isMesh || !child.geometry) return;
      const posAttr = child.geometry.attributes.position;
      const indexAttr = child.geometry.index;
      if (!posAttr) return;
      const wm = child.matrixWorld;
      const edgeFaceCount = new Map<string, number>();
      const edgeVertPositions = new Map<string, [THREE.Vector3, THREE.Vector3]>();
      const fc2 = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;
      
      for (let fi = 0; fi < fc2; fi++) {
        const vs: THREE.Vector3[] = [];
        for (let vi = 0; vi < 3; vi++) {
          const id = indexAttr ? indexAttr.getX(fi * 3 + vi) : fi * 3 + vi;
          vs.push(new THREE.Vector3(posAttr.getX(id), posAttr.getY(id), posAttr.getZ(id)).applyMatrix4(wm));
        }
        for (let j = 0; j < 3; j++) {
          const a = vs[j], b = vs[(j + 1) % 3];
          const ka = vtxKey2(a.x, a.y, a.z), kb = vtxKey2(b.x, b.y, b.z);
          const ek = ka < kb ? ka + '|' + kb : kb + '|' + ka;
          edgeFaceCount.set(ek, (edgeFaceCount.get(ek) || 0) + 1);
          if (!edgeVertPositions.has(ek)) edgeVertPositions.set(ek, [a.clone(), b.clone()]);
        }
      }
      
      edgeFaceCount.forEach((count, ek) => {
        if (count === 1) {
          const [a, b] = edgeVertPositions.get(ek)!;
          originalBoundaryEdges.push({p1: a, p2: b, l2: a.distanceToSquared(b)});
        }
      });
    });
    
    // === ROBUST CAPPING LOGIC ===
    const parts: THREE.Object3D[] = [];
    
    const distToSegmentSq = (px: number, py: number, pz: number, 
                             vx: number, vy: number, vz: number, 
                             wx: number, wy: number, wz: number): {d2: number, t: number} => {
      const l2 = (wx-vx)**2 + (wy-vy)**2 + (wz-vz)**2;
      if (l2 === 0) return {d2: (px-vx)**2 + (py-vy)**2 + (pz-vz)**2, t: 0};
      let t = ((px-vx)*(wx-vx) + (py-vy)*(wy-vy) + (pz-vz)*(wz-vz)) / l2;
      if (t < 0) t = 0; if (t > 1) t = 1;
      const projX = vx + t*(wx-vx), projY = vy + t*(wy-vy), projZ = vz + t*(wz-vz);
      return {d2: (px-projX)**2 + (py-projY)**2 + (pz-projZ)**2, t};
    };
    
    // 1. Build spatial hash for original boundary edges for fast lookup
    const boundarySpatialHash = new Map<string, number[]>();
    const bCellSize = 0.1; // adjust based on model scale if needed
    const getBCell = (v: THREE.Vector3) => `${Math.round(v.x/bCellSize)},${Math.round(v.y/bCellSize)},${Math.round(v.z/bCellSize)}`;
    
    originalBoundaryEdges.forEach((edge, i) => {
      const h1 = getBCell(edge.p1);
      const h2 = getBCell(edge.p2);
      if (!boundarySpatialHash.has(h1)) boundarySpatialHash.set(h1, []);
      boundarySpatialHash.get(h1)!.push(i);
      if (h1 !== h2) {
        if (!boundarySpatialHash.has(h2)) boundarySpatialHash.set(h2, []);
        boundarySpatialHash.get(h2)!.push(i);
      }
    });

    buckets.forEach((bucket, colorIdx) => {
      if (bucket.positions.length === 0) return;
      const fc = colors[colorIdx];
      
      const bucketGeo = new THREE.BufferGeometry();
      bucketGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bucket.positions), 3));
      if (bucket.normals.length > 0) bucketGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bucket.normals), 3));
      if (bucket.uvs.length > 0) bucketGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bucket.uvs), 2));
      
      const mergedGeo = BufferGeometryUtils.mergeVertices(bucketGeo, 0.0001);
      if (!mergedGeo.index) return;
      
      // === ISLAND DETECTION (Connected Components) ===
      const posAttr = mergedGeo.attributes.position;
      const indices = mergedGeo.index.array;
      const faceCount = indices.length / 3;
      
      // Quantized vertex matching for robust connectivity
      const q = (v: number) => Math.round(v * 1000);
      const getVKey = (idx: number) => `${q(posAttr.getX(idx))},${q(posAttr.getY(idx))},${q(posAttr.getZ(idx))}`;
      
      const vKeyToFaces = new Map<string, number[]>();
      for (let fi = 0; fi < faceCount; fi++) {
        for (let vi = 0; vi < 3; vi++) {
          const key = getVKey(indices[fi * 3 + vi]);
          if (!vKeyToFaces.has(key)) vKeyToFaces.set(key, []);
          vKeyToFaces.get(key)!.push(fi);
        }
      }
      
      const faceVisited = new Uint8Array(faceCount);
      const islands: number[][] = []; 
      
      for (let fi = 0; fi < faceCount; fi++) {
        if (faceVisited[fi]) continue;
        
        const island: number[] = [];
        const queue = [fi];
        faceVisited[fi] = 1;
        
        while (queue.length > 0) {
          const currFi = queue.shift()!;
          island.push(currFi);
          
          for (let vi = 0; vi < 3; vi++) {
            const key = getVKey(indices[currFi * 3 + vi]);
            const neighbors = vKeyToFaces.get(key) || [];
            for (const nFi of neighbors) {
              if (!faceVisited[nFi]) {
                faceVisited[nFi] = 1;
                queue.push(nFi);
              }
            }
          }
        }
        islands.push(island);
      }
      
      console.log(`[Islands] Color ${colorIdx} has ${islands.length} separate parts`);

      // Process each island as a separate part
      islands.forEach((faceIndices) => {
        // Create geometry for this island
        const islandPos: number[] = [];
        const islandNrm: number[] = [];
        const islandUv: number[] = [];
        
        const posAttrRaw = mergedGeo.attributes.position;
        const nrmAttrRaw = mergedGeo.attributes.normal;
        const uvAttrRaw = mergedGeo.attributes.uv;
        
        faceIndices.forEach(fi => {
          for (let vi = 0; vi < 3; vi++) {
            const vIdx = indices[fi * 3 + vi];
            islandPos.push(posAttrRaw.getX(vIdx), posAttrRaw.getY(vIdx), posAttrRaw.getZ(vIdx));
            if (nrmAttrRaw) islandNrm.push(nrmAttrRaw.getX(vIdx), nrmAttrRaw.getY(vIdx), nrmAttrRaw.getZ(vIdx));
            if (uvAttrRaw) islandUv.push(uvAttrRaw.getX(vIdx), uvAttrRaw.getY(vIdx));
          }
        });
        
        let finalGeo = new THREE.BufferGeometry();
        finalGeo.setAttribute('position', new THREE.Float32BufferAttribute(islandPos, 3));
        if (islandNrm.length > 0) finalGeo.setAttribute('normal', new THREE.Float32BufferAttribute(islandNrm, 3));
        if (islandUv.length > 0) finalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(islandUv, 2));
        
        finalGeo = BufferGeometryUtils.mergeVertices(finalGeo, 0.0001);
        finalGeo.computeVertexNormals();
        
        if (finalGeo.index) {
          const posAttr = finalGeo.attributes.position;
          const idx = finalGeo.index;
          const edgeCount = new Map<string, number>();
          for (let i = 0; i < idx.count; i += 3) {
            const v = [idx.getX(i), idx.getX(i+1), idx.getX(i+2)];
            for (let j = 0; j < 3; j++) {
              const a = v[j], b = v[(j+1)%3];
              const k = Math.min(a,b) + "," + Math.max(a,b);
              edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
            }
          }
          
          const centroid = new THREE.Vector3();
          for (let i = 0; i < posAttr.count; i++) {
            centroid.x += posAttr.getX(i); centroid.y += posAttr.getY(i); centroid.z += posAttr.getZ(i);
          }
          centroid.divideScalar(posAttr.count);
          
          const capPos: number[] = [], capNrm: number[] = [];
          edgeCount.forEach((count, key) => {
            if (count !== 1) return;
            const [a, b] = key.split(',').map(Number);
            const p1 = new THREE.Vector3(posAttr.getX(a), posAttr.getY(a), posAttr.getZ(a));
            const p2 = new THREE.Vector3(posAttr.getX(b), posAttr.getY(b), posAttr.getZ(b));
            const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
            
            let onOriginal = false;
            const h = getBCell(mid);
            const nearby = boundarySpatialHash.get(h) || [];
            for (const eIdx of nearby) {
              const orig = originalBoundaryEdges[eIdx];
              const d2 = distToSegmentSq(mid.x, mid.y, mid.z, orig.p1.x, orig.p1.y, orig.p1.z, orig.p2.x, orig.p2.y, orig.p2.z).d2;
              if (d2 < 1e-6) { onOriginal = true; break; }
            }
            
            if (!onOriginal) {
              const v1 = p1, v2 = p2, v3 = centroid;
              capPos.push(v1.x, v1.y, v1.z, v2.x, v2.y, v2.z, v3.x, v3.y, v3.z);
              const edgeDir = new THREE.Vector3().subVectors(v2, v1);
              const toCentroid = new THREE.Vector3().subVectors(v3, v1);
              const n = new THREE.Vector3().crossVectors(edgeDir, toCentroid).normalize();
              capNrm.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
            }
          });
          
          if (capPos.length > 0) {
            const capGeo = new THREE.BufferGeometry();
            capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
            capGeo.setAttribute('normal', new THREE.Float32BufferAttribute(capNrm, 3));
            const capUv = new Float32Array((capPos.length/3)*2).fill(0.5);
            capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(capUv, 2));
            const combined = BufferGeometryUtils.mergeGeometries([finalGeo.toNonIndexed(), capGeo]);
            if (combined) finalGeo = combined;
          }
        }
        
        finalGeo.computeBoundingSphere();
        const pieceCentroid = new THREE.Vector3();
        const posArr = finalGeo.attributes.position.array;
        for(let i=0; i<posArr.length; i+=3) {
          pieceCentroid.x += posArr[i]; pieceCentroid.y += posArr[i+1]; pieceCentroid.z += posArr[i+2];
        }
        pieceCentroid.divideScalar(posArr.length/3);
        
        const newMat = new THREE.MeshStandardMaterial({
          color: sharedTexture ? 0xffffff : fc.colorObj.clone(),
          map: sharedTexture ? sharedTexture.clone() : null,
          roughness: 0.4, metalness: 0, side: THREE.DoubleSide,
        });
        
        const partMesh = new THREE.Mesh(finalGeo, newMat);
        const dir = pieceCentroid.clone().sub(modelCenter);
        if(dir.length() > 0.001) partMesh.position.copy(dir.normalize().multiplyScalar(explodeDistance));
        else partMesh.position.set(0, explodeDistance, 0);
        parts.push(partMesh);
      });
    });
    
    setExplodedParts(parts);
    setSelectedPartIndex(null);
    console.log(`[Knife] Created ${parts.length} color groups`);
    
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
  }, [model, isExploded, detectedColorsRef]);






  if (error) throw error;
  if (!model) return null;

  return (
    <>
      <primitive object={model} visible={!isExploded} />
      {isExploded && explodedParts.map((part, i) => (
        <primitive 
          key={`exploded-${i}`} 
          object={part} 
          onClick={(e: any) => {
            e.stopPropagation();
            setSelectedPartIndex(i);
          }}
        />
      ))}
      {isExploded && selectedPartIndex !== null && explodedParts[selectedPartIndex] && (
        <TransformControls 
          object={explodedParts[selectedPartIndex]} 
          mode="translate" 
          onMouseDown={() => {
            scene.traverse((child: any) => {
              if ((child as any).isOrbitControls) (child as any).enabled = false;
            });
          }}
          onMouseUp={() => {
            scene.traverse((child: any) => {
              if ((child as any).isOrbitControls) (child as any).enabled = true;
            });
          }}
        />
      )}
      {boundingBox && !isExploded && (() => {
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
    </>
  );
}

const ModelViewer: React.FC<ModelViewerProps> = ({ url, filename, onColorsDetected, onError, selectedColor }) => {
  const detectedColorsRef = React.useRef<any[]>([]);
  const [loadedModel, setLoadedModel] = useState<THREE.Object3D | null>(null);
  const [isFlattened, setIsFlattened] = useState(false);
  const [isDenoised, setIsDenoised] = useState(false);
  const [isExploded, setIsExploded] = useState(false);
  const [lightsOff, setLightsOff] = useState(false);
  const [colorThreshold, setColorThreshold] = useState(90);
  const [uvVersion, setUvVersion] = useState(0);
  const [wireframe, setWireframe] = useState(false);
  const cachedModelRef = React.useRef<THREE.Object3D | null>(null);
  
  const handleModelUpdated = useCallback(() => {
    setUvVersion(v => v + 1);
    // Colors are NO LONGER auto-refreshed here. User must click "Detect Colors" button.
  }, []);
  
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
      <Canvas camera={{ position: [0, 0, 5], fov: 50 }} dpr={[1, 2]}>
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
             <ModelRenderer url={url} filename={filename} onLoaded={extractColors} selectedColor={selectedColor} detectedColorsRef={detectedColorsRef} isFlattened={isFlattened} isDenoised={isDenoised} isExploded={isExploded} onModelUpdated={handleModelUpdated} />
          </ErrorBoundary>
          
          <OrbitControls makeDefault autoRotate autoRotateSpeed={1} enableDamping />
        </Suspense>
      </Canvas>
      {loadedModel && (
         <div style={{
           position: 'absolute',
           bottom: '24px',
           left: '24px',
           padding: '16px',
           background: 'rgba(0, 0, 0, 0.75)',
           borderRadius: '12px',
           border: '1px solid #444',
           backdropFilter: 'blur(12px)',
           zIndex: 10,
           transition: 'opacity 0.3s ease',
           display: 'flex',
           flexDirection: 'column',
           gap: '12px',
         }}>
            <UVMapVisualizer model={loadedModel} uvVersion={uvVersion} />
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
              onClick={() => {
                setIsExploded(prev => {
                  const next = !prev;
                  if (next) setLightsOff(true); // Auto lights off when exploding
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
