"use client";

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, ZoomIn, ZoomOut, RotateCw, Maximize2 } from 'lucide-react';

interface MOF3DViewerProps {
  cifContent: string;
  style?: React.CSSProperties;
}

export default function MOF3DViewer({ cifContent, style }: MOF3DViewerProps) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const viewerInstance = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!viewerRef.current || !cifContent) return;

    let isMounted = true;

    const initViewer = async () => {
      try {
        setLoading(true);
        setError(null);

        // Dynamically import 3Dmol
        const $3Dmol = (await import('3dmol')).default;

        if (!isMounted) return;

        // Create viewer
        const config = {
          backgroundColor: 'white',
        };
        
        const viewer = $3Dmol.createViewer(viewerRef.current!, config);
        viewerInstance.current = viewer;

        // Load CIF structure
        viewer.addModel(cifContent, 'cif');
        
        // Set style: ball and stick representation
        viewer.setStyle({}, {
          stick: { radius: 0.15, color: 'spectrum' },
          sphere: { scale: 0.25, colorscheme: 'Jmol' }
        });

        // Add unit cell box
        viewer.addUnitCell();

        // Center and zoom
        viewer.zoomTo();
        viewer.zoom(0.8);
        
        // Render
        viewer.render();

        setLoading(false);
      } catch (err) {
        console.error('3Dmol viewer error:', err);
        if (isMounted) {
          setError('Failed to load 3D structure');
          setLoading(false);
        }
      }
    };

    initViewer();

    return () => {
      isMounted = false;
      if (viewerInstance.current) {
        // Cleanup if needed
      }
    };
  }, [cifContent]);

  const handleZoomIn = () => {
    if (viewerInstance.current) {
      viewerInstance.current.zoom(1.2);
      viewerInstance.current.render();
    }
  };

  const handleZoomOut = () => {
    if (viewerInstance.current) {
      viewerInstance.current.zoom(0.8);
      viewerInstance.current.render();
    }
  };

  const handleReset = () => {
    if (viewerInstance.current) {
      viewerInstance.current.zoomTo();
      viewerInstance.current.zoom(0.8);
      viewerInstance.current.render();
    }
  };

  const handleFullscreen = () => {
    if (viewerRef.current) {
      if (viewerRef.current.requestFullscreen) {
        viewerRef.current.requestFullscreen();
      }
    }
  };

  return (
    <div className="relative w-full h-full" style={style}>
      {/* 3Dmol Viewer Container */}
      <div 
        ref={viewerRef} 
        className="w-full h-full rounded-xl overflow-hidden bg-white"
        style={{ minHeight: '400px' }}
      />

      {/* Loading Overlay */}
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/85 backdrop-blur-sm rounded-xl">
          <div className="text-center space-y-2.5">
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
            <p className="text-xs font-semibold text-slate-600">Loading 3D Structure...</p>
          </div>
        </div>
      )}

      {/* Error Overlay */}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-rose-50/90 backdrop-blur-sm rounded-xl">
          <div className="text-center space-y-1.5 p-6">
            <p className="text-sm font-semibold text-rose-700">{error}</p>
            <p className="text-xs text-rose-600/80">Please check your CIF file format</p>
          </div>
        </div>
      )}

      {/* Control Toolbar */}
      {!loading && !error && (
        <div className="absolute bottom-4 right-4 flex items-center gap-1 p-1 bg-white/95 backdrop-blur-md rounded-xl border border-slate-200/90 shadow-md shadow-slate-900/8">
          <button
            onClick={handleZoomIn}
            className="p-2 hover:bg-blue-50 text-slate-600 hover:text-blue-700 rounded-lg transition-colors cursor-pointer"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            onClick={handleZoomOut}
            className="p-2 hover:bg-blue-50 text-slate-600 hover:text-blue-700 rounded-lg transition-colors cursor-pointer"
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-slate-200 mx-0.5" />
          <button
            onClick={handleReset}
            className="p-2 hover:bg-blue-50 text-slate-600 hover:text-blue-700 rounded-lg transition-colors cursor-pointer"
            title="Reset View"
            aria-label="Reset View"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            onClick={handleFullscreen}
            className="p-2 hover:bg-blue-50 text-slate-600 hover:text-blue-700 rounded-lg transition-colors cursor-pointer"
            title="Fullscreen"
            aria-label="Fullscreen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Interaction Hint */}
      {!loading && !error && (
        <div className="absolute top-4 left-4 bg-slate-900/80 backdrop-blur-md px-3 py-1.5 rounded-full shadow-sm">
          <p className="text-[11px] font-medium text-white/95 tracking-wide">
            Drag to rotate · Scroll to zoom
          </p>
        </div>
      )}
    </div>
  );
}
