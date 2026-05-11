import React from 'react';
import { DetectedColor } from '../App';

interface ColorPaletteProps {
  colors: DetectedColor[];
  selectedColor: string | null;
  onSelectColor: (color: string | null) => void;
}

const ColorPalette: React.FC<ColorPaletteProps> = ({ colors, selectedColor, onSelectColor }) => {
  if (colors.length === 0) {
    return (
      <div className="color-list">
        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem 0' }}>
          No colors detected yet.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="color-list">
        {colors.map((color, index) => (
          <div 
            key={`${color.hex}-${index}`} 
            className="color-item"
            style={{ 
              cursor: 'pointer', 
              border: selectedColor === color.hex ? `2px solid ${color.hex}` : '1px solid transparent',
              backgroundColor: selectedColor === color.hex ? 'rgba(255, 255, 255, 0.1)' : 'var(--bg-secondary)',
              transform: selectedColor === color.hex ? 'scale(1.02)' : 'scale(1)',
              transition: 'all 0.2s ease-in-out'
            }}
            onClick={() => onSelectColor(selectedColor === color.hex ? null : color.hex)}
          >
            <div 
              className="color-swatch" 
              style={{ backgroundColor: color.hex }}
            />
            <div className="color-info">
              <span className="color-hex">{color.hex.toUpperCase()}</span>
              <span className="color-rgb">{color.rgb}</span>
            </div>
            {color.count > 1 && (
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                ×{color.count}
              </div>
            )}
          </div>
        ))}
      </div>
      
      <div className="stats">
        <span>Total Unique Colors</span>
        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{colors.length}</span>
      </div>
    </div>
  );
};

export default ColorPalette;
