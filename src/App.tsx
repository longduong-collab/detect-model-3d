import React, { useState, useCallback, useRef } from 'react';
import { UploadCloud, Hexagon } from 'lucide-react';
import ModelViewer from './components/ModelViewer';
import ColorPalette from './components/ColorPalette';

export type DetectedColor = {
  hex: string;
  rgb: string;
  count: number;
};

function App() {
  // AUTO LOAD FOR TESTING
  React.useEffect(() => {
    fetch("/dolphin.glb")
      .then(r => r.blob())
      .then(blob => {
        const file = new File([blob], "dolphin.glb");
        const fileInput = document.querySelector("input[type=file]");
        if (fileInput) {
          const dataTransfer = new DataTransfer();
          dataTransfer.items.add(file);
          const htmlFileInput = fileInput as HTMLInputElement;
          htmlFileInput.files = dataTransfer.files;
          const event = new Event("change", { bubbles: true });
          fileInput.dispatchEvent(event);
        }
      });
  }, []);





  const [modelUrl, setModelUrl] = useState<string | null>(null);
  const [modelName, setModelName] = useState<string>('');
  const [colors, setColors] = useState<DetectedColor[]>([]);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((file: File) => {
    setError(null);
    if (!file) return;

    const validExtensions = ['.glb', '.gltf', '.obj', '.ply'];
    const isValid = validExtensions.some(ext => file.name.toLowerCase().endsWith(ext));
    
    if (!isValid) {
      setError(`File type not supported. Please upload ${validExtensions.join(', ')}`);
      return;
    }

    setIsLoading(true);
    setColors([]); // Reset colors
    setSelectedColor(null); // Reset selected color
    const url = URL.createObjectURL(file);
    setModelUrl(url);
    setModelName(file.name);
  }, []);



  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  }, [handleFile]);

  const onFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFile(e.target.files[0]);
    }
  }, [handleFile]);

  const handleColorsDetected = useCallback((detectedColors: DetectedColor[]) => {
    setColors(detectedColors);
    setIsLoading(false);
  }, []);

  const handleError = useCallback((err: string) => {
    setError(err);
    setIsLoading(false);
    setModelUrl(null);
  }, []);

  return (
    <div className="app-container">
      <header className="header">
        <Hexagon className="text-accent" size={28} style={{ color: 'var(--accent)' }} />
        <h1>3D Color Detector</h1>
      </header>

      <main className="main-content">
        {!modelUrl ? (
          <div 
            className={`dropzone ${isDragging ? 'active' : ''}`}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="dropzone-content">
              <UploadCloud className="dropzone-icon" />
              <h2 className="dropzone-title">Upload 3D Model</h2>
              <p className="dropzone-desc">Drag & drop your file here or click to browse.<br/>Supported: GLTF, GLB, OBJ, PLY</p>
              <button className="btn-primary">Select File</button>
              <input 
                type="file" 
                className="hidden" 
                style={{ display: 'none' }}
                ref={fileInputRef}
                onChange={onFileChange}
                accept=".glb,.gltf,.obj,.ply"
              />
            </div>
            {error && (
              <div className="error-message" style={{ marginTop: '2rem' }}>
                {error}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="viewer-area">
              {isLoading && (
                <div className="loading-overlay">
                  <div className="spinner"></div>
                  <p>Analyzing model...</p>
                </div>
              )}
              <ModelViewer 
                url={modelUrl} 
                filename={modelName}
                onColorsDetected={handleColorsDetected}
                onError={handleError}
                selectedColor={selectedColor}
              />
            </div>
            <div className="sidebar">
              <div className="sidebar-header">
                <h2>Detected Colors</h2>
                <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>{modelName}</p>
              </div>
              <div className="sidebar-content custom-scrollbar">
                {error ? (
                  <div className="error-message">{error}</div>
                ) : (
                  <ColorPalette 
                    colors={colors} 
                    selectedColor={selectedColor}
                    onSelectColor={setSelectedColor}
                  />
                )}
                <div style={{ marginTop: '2rem' }}>
                  <button 
                    className="btn-primary" 
                    style={{ width: '100%', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                    onClick={() => {
                      setModelUrl(null);
                      setColors([]);
                      setSelectedColor(null);
                    }}
                  >
                    Upload Another
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export default App;
