import re

with open('src/components/ModelViewer.tsx', 'r') as f:
    content = f.read()

target = """                   const uvAttr = child.geometry.attributes.uv;
                   const posAttr = child.geometry.attributes.position;
                   
                   for (let i = 0; i < data.length; i += 4) {
                     const r = data[i]/255;
                     const g = data[i+1]/255;
                     const b = data[i+2]/255;
                     
                     const dist = Math.sqrt(
                        Math.pow(r - targetColor.r, 2) +
                        Math.pow(g - targetColor.g, 2) +
                        Math.pow(b - targetColor.b, 2)
                     );
                     
                     if (dist > 0.15) {
                         let factor = 1.0;
                         if (dist > 0.45) factor = 0.2;
                         else {
                             const t = (dist - 0.15) / 0.3;
                             factor = 1.0 - t * t * (3 - 2 * t) * 0.8;
                         }
                         data[i] = data[i] * factor;
                         data[i+1] = data[i+1] * factor;
                         data[i+2] = data[i+2] * factor;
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
                           
                           const r = originalData[idx]/255;
                           const g = originalData[idx+1]/255;
                           const b = originalData[idx+2]/255;
                           
                           const dist = Math.sqrt(
                              Math.pow(r - targetColor.r, 2) +
                              Math.pow(g - targetColor.g, 2) +
                              Math.pow(b - targetColor.b, 2)
                           );
                           if (dist < 0.25) {
                               const localPos = new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
                               localPos.applyMatrix4(child.matrixWorld);
                               highlightBox.expandByPoint(localPos);
                               hasHighlightedPoints = true;
                           }
                       }
                   }"""

replacement = """                   const uvAttr = child.geometry.attributes.uv;
                   const posAttr = child.geometry.attributes.position;
                   const innerThreshold = 0.15;
                   const outerThreshold = 0.45;
                   
                   // Connected Component Labeling for Textures
                   const matchMap = new Uint8Array(width * height);
                   for (let y = 0; y < height; y++) {
                       for (let x = 0; x < width; x++) {
                           const idx = (y * width + x) * 4;
                           const r = originalData[idx]/255;
                           const g = originalData[idx+1]/255;
                           const b = originalData[idx+2]/255;
                           const dist = Math.sqrt(
                               Math.pow(r - targetColor.r, 2) +
                               Math.pow(g - targetColor.g, 2) +
                               Math.pow(b - targetColor.b, 2)
                           );
                           if (dist <= outerThreshold) {
                               matchMap[y * width + x] = 1;
                           }
                       }
                   }
                   
                   const labels = new Int32Array(width * height);
                   let currentLabel = 1;
                   let maxComponentSize = 0;
                   let maxComponentLabel = 0;
                   const queue = new Int32Array(width * height);
                   
                   for (let i = 0; i < width * height; i++) {
                       if (matchMap[i] === 1 && labels[i] === 0) {
                           let size = 0;
                           let head = 0;
                           let tail = 0;
                           queue[tail++] = i;
                           labels[i] = currentLabel;
                           
                           while (head < tail) {
                               const curr = queue[head++];
                               size++;
                               const cx = curr % width;
                               const cy = Math.floor(curr / width);
                               
                               if (cx > 0) { const n = curr - 1; if (matchMap[n] === 1 && labels[n] === 0) { labels[n] = currentLabel; queue[tail++] = n; } }
                               if (cx < width - 1) { const n = curr + 1; if (matchMap[n] === 1 && labels[n] === 0) { labels[n] = currentLabel; queue[tail++] = n; } }
                               if (cy > 0) { const n = curr - width; if (matchMap[n] === 1 && labels[n] === 0) { labels[n] = currentLabel; queue[tail++] = n; } }
                               if (cy < height - 1) { const n = curr + width; if (matchMap[n] === 1 && labels[n] === 0) { labels[n] = currentLabel; queue[tail++] = n; } }
                           }
                           
                           if (size > maxComponentSize) {
                               maxComponentSize = size;
                               maxComponentLabel = currentLabel;
                           }
                           currentLabel++;
                       }
                   }
                   
                   // Apply dimming based on maxComponentLabel
                   for (let y = 0; y < height; y++) {
                       for (let x = 0; x < width; x++) {
                           const pixelIdx = y * width + x;
                           const i = pixelIdx * 4;
                           let factor = 0.2; // default dim
                           
                           if (labels[pixelIdx] === maxComponentLabel && maxComponentLabel > 0) {
                               const r = originalData[i]/255;
                               const g = originalData[i+1]/255;
                               const b = originalData[i+2]/255;
                               const dist = Math.sqrt(
                                  Math.pow(r - targetColor.r, 2) +
                                  Math.pow(g - targetColor.g, 2) +
                                  Math.pow(b - targetColor.b, 2)
                               );
                               if (dist <= innerThreshold) factor = 1.0;
                               else {
                                   const t = (dist - innerThreshold) / (outerThreshold - innerThreshold);
                                   factor = 1.0 - t * t * (3 - 2 * t) * 0.8;
                               }
                           }
                           data[i] = originalData[i] * factor;
                           data[i+1] = originalData[i+1] * factor;
                           data[i+2] = originalData[i+2] * factor;
                       }
                   }
                   ctx.putImageData(imageData, 0, 0);
                   
                   if (uvAttr && posAttr && maxComponentLabel > 0) {
                       for (let i = 0; i < posAttr.count; i++) {
                           let u = uvAttr.getX(i);
                           let v = uvAttr.getY(i);
                           u = u - Math.floor(u);
                           v = v - Math.floor(v);
                           if (mat.userData.originalMap.flipY) v = 1 - v;
                           
                           const px = Math.floor(u * (width - 1));
                           const py = Math.floor(v * (height - 1));
                           const pixelIdx = py * width + px;
                           
                           if (labels[pixelIdx] === maxComponentLabel) {
                               const r = originalData[pixelIdx*4]/255;
                               const g = originalData[pixelIdx*4+1]/255;
                               const b = originalData[pixelIdx*4+2]/255;
                               const dist = Math.sqrt(
                                  Math.pow(r - targetColor.r, 2) +
                                  Math.pow(g - targetColor.g, 2) +
                                  Math.pow(b - targetColor.b, 2)
                               );
                               if (dist < 0.25) {
                                   const localPos = new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
                                   localPos.applyMatrix4(child.matrixWorld);
                                   highlightBox.expandByPoint(localPos);
                                   hasHighlightedPoints = true;
                               }
                           }
                       }
                   }"""

if target in content:
    content = content.replace(target, replacement)
    with open('src/components/ModelViewer.tsx', 'w') as f:
        f.write(content)
    print("Success")
else:
    print("Target not found. Length of content:", len(content))

