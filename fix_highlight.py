import re

with open('src/components/ModelViewer.tsx', 'r') as f:
    content = f.read()

# Replace sharp threshold for textures with smoothstep
target1 = """                     if (dist > threshold) {
                       data[i] = data[i] * 0.2;
                       data[i+1] = data[i+1] * 0.2;
                       data[i+2] = data[i+2] * 0.2;
                     }"""

replacement1 = """                     if (dist > 0.15) {
                         let factor = 1.0;
                         if (dist > 0.45) factor = 0.2;
                         else {
                             const t = (dist - 0.15) / 0.3;
                             factor = 1.0 - t * t * (3 - 2 * t) * 0.8;
                         }
                         data[i] = data[i] * factor;
                         data[i+1] = data[i+1] * factor;
                         data[i+2] = data[i+2] * factor;
                     }"""

content = content.replace(target1, replacement1)

# Fix strict threshold for bounding box in texture
target2 = """                           if (dist < threshold) {
                               const localPos = new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));"""

replacement2 = """                           if (dist < 0.25) {
                               const localPos = new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));"""

content = content.replace(target2, replacement2)

# Fix smoothstep for vertex colors and strict bounding box
target3 = """                    if (dist < threshold) {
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
                    }"""

replacement3 = """                    if (dist > 0.15) {
                        let factor = 1.0;
                        if (dist > 0.45) factor = 0.2;
                        else {
                            const t = (dist - 0.15) / 0.3;
                            factor = 1.0 - t * t * (3 - 2 * t) * 0.8;
                        }
                        colors[i] = r * factor;
                        colors[i+1] = g * factor;
                        colors[i+2] = b * factor;
                    } else {
                        colors[i] = r;
                        colors[i+1] = g;
                        colors[i+2] = b;
                    }
                    
                    if (dist < 0.25) {
                        if (posAttr) {
                            const vIdx = i / 3;
                            const localPos = new THREE.Vector3(posAttr.getX(vIdx), posAttr.getY(vIdx), posAttr.getZ(vIdx));
                            localPos.applyMatrix4(child.matrixWorld);
                            highlightBox.expandByPoint(localPos);
                            hasHighlightedPoints = true;
                        }
                    }"""

content = content.replace(target3, replacement3)

with open('src/components/ModelViewer.tsx', 'w') as f:
    f.write(content)

