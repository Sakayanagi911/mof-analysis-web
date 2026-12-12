"use client";

import React, { useEffect, useRef } from 'react';
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Layers, Info, Zap, AlertTriangle } from 'lucide-react';

interface StructureData {
  atoms: Array<{symbol: string, x: number, y: number, z: number}>;
  bonds: Array<[number, number]>;
  num_atoms: number;
  delta_r?: number[];  // Atom-wise displacement for color mapping
  delta_r_min?: number;
  delta_r_max?: number;
}

interface LinkerStructureViewerProps {
  freeStructure: StructureData | null;
  embeddedStructure: StructureData | null;
  uploadMode: string;
  loading?: boolean;
}

declare global {
  interface Window {
    $3Dmol: any;
  }
}

const LinkerStructureViewer: React.FC<LinkerStructureViewerProps> = ({
  freeStructure,
  embeddedStructure,
  uploadMode,
  loading = false
}) => {
  const freeViewerRef = useRef<HTMLDivElement>(null);  // For side-by-side view
  const overlayViewerRef = useRef<HTMLDivElement>(null);  // For overlay view
  const embeddedViewerRef = useRef<HTMLDivElement>(null);  // For single embedded view
  const [viewMode, setViewMode] = React.useState<'sidebyside' | 'overlay'>('sidebyside');

  // Helper function: Map delta_r value to viridis color (matches notebook)
  const deltaRToColor = (value: number, min: number, max: number): string => {
    // Normalize to 0-1
    const t = (value - min) / (max - min);
    
    // Viridis colormap approximation (RGB values at key points)
    const viridis = [
      [68, 1, 84],      // Purple (t=0)
      [59, 82, 139],    // Blue (t=0.25)
      [33, 145, 140],   // Cyan (t=0.5)
      [94, 201, 98],    // Green (t=0.75)
      [253, 231, 37]    // Yellow (t=1)
    ];
    
    // Linear interpolation
    const segments = viridis.length - 1;
    const segment = Math.min(Math.floor(t * segments), segments - 1);
    const localT = (t * segments) - segment;
    
    const c1 = viridis[segment];
    const c2 = viridis[segment + 1];
    
    const r = Math.round(c1[0] + (c2[0] - c1[0]) * localT);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * localT);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * localT);
    
    return `rgb(${r},${g},${b})`;
  };

  // Convert structure data to XYZ format
  const structureToXYZ = (structure: StructureData, title: string, offsetY: number = 0): string => {
    let xyz = `${structure.atoms.length}\n`;
    xyz += `${title}\n`;
    for (const atom of structure.atoms) {
      xyz += `${atom.symbol} ${atom.x.toFixed(6)} ${(atom.y + offsetY).toFixed(6)} ${atom.z.toFixed(6)}\n`;
    }
    return xyz;
  };

  // Initialize 3Dmol viewer for side-by-side view (visual offset Y+4.9)
  useEffect(() => {
    if (viewMode !== 'sidebyside') return;
    
    if (typeof window === 'undefined' || !window.$3Dmol) {
      console.warn('3Dmol.js not loaded yet');
      return;
    }

    if (freeStructure && embeddedStructure && freeViewerRef.current && uploadMode === 'two_xyz') {
      const viewer = window.$3Dmol.createViewer(freeViewerRef.current, {
        backgroundColor: 'white',
        antialias: true
      });

      const freeAtoms = freeStructure.atoms;
      const embeddedAtoms = embeddedStructure.atoms;
      
      // Calculate centers
      const freeCenterX = freeAtoms.reduce((sum: number, a: any) => sum + a.x, 0) / freeAtoms.length;
      const freeCenterY = freeAtoms.reduce((sum: number, a: any) => sum + a.y, 0) / freeAtoms.length;
      const freeCenterZ = freeAtoms.reduce((sum: number, a: any) => sum + a.z, 0) / freeAtoms.length;
      
      const embCenterX = embeddedAtoms.reduce((sum: number, a: any) => sum + a.x, 0) / embeddedAtoms.length;
      const embCenterY = embeddedAtoms.reduce((sum: number, a: any) => sum + a.y, 0) / embeddedAtoms.length;
      const embCenterZ = embeddedAtoms.reduce((sum: number, a: any) => sum + a.z, 0) / embeddedAtoms.length;
      
      const VISUAL_SHIFT_Y = 4.9;

      // Add free linker (centered, gray)
      let xyzFree = `${freeAtoms.length}\nfree_centered\n`;
      for (const atom of freeAtoms) {
        xyzFree += `${atom.symbol} ${(atom.x - freeCenterX).toFixed(6)} ${(atom.y - freeCenterY).toFixed(6)} ${(atom.z - freeCenterZ).toFixed(6)}\n`;
      }
      
      viewer.addModel(xyzFree, 'xyz');
      viewer.setStyle({ model: 0 }, { stick: { radius: 0.13, color: 'lightgray' }, sphere: { radius: 0.25, color: 'lightgray' } });

      // Add embedded linker (centered + visual offset, colored by Δr)
      let xyzEmbedded = `${embeddedAtoms.length}\nembedded_centered_visual\n`;
      for (const atom of embeddedAtoms) {
        xyzEmbedded += `${atom.symbol} ${(atom.x - embCenterX).toFixed(6)} ${((atom.y - embCenterY) + VISUAL_SHIFT_Y).toFixed(6)} ${(atom.z - embCenterZ).toFixed(6)}\n`;
      }
      
      viewer.addModel(xyzEmbedded, 'xyz');
      
      // Color by delta_r
      if (embeddedStructure.delta_r && embeddedStructure.delta_r_min !== undefined && embeddedStructure.delta_r_max !== undefined) {
        const deltaR = embeddedStructure.delta_r;
        const minDelta = embeddedStructure.delta_r_min;
        const maxDelta = embeddedStructure.delta_r_max;
        
        for (let i = 0; i < deltaR.length; i++) {
          const color = deltaRToColor(deltaR[i], minDelta, maxDelta);
          viewer.setStyle({ model: 1, index: i }, { stick: { radius: 0.18, color }, sphere: { radius: 0.32, color } });
        }
      } else {
        viewer.setStyle({ model: 1 }, { stick: { radius: 0.18, colorscheme: 'Jmol' }, sphere: { radius: 0.32, colorscheme: 'Jmol' } });
      }
      
      viewer.zoomTo();
      viewer.render();
      viewer.zoom(1.0);
    }
  }, [freeStructure, embeddedStructure, uploadMode, viewMode]);

  // Initialize 3Dmol viewer for overlay view (both at same center)
  useEffect(() => {
    if (viewMode !== 'overlay') return;
    
    if (typeof window === 'undefined' || !window.$3Dmol) {
      console.warn('3Dmol.js not loaded yet');
      return;
    }

    if (freeStructure && embeddedStructure && overlayViewerRef.current && uploadMode === 'two_xyz') {
      const viewer = window.$3Dmol.createViewer(overlayViewerRef.current, {
        backgroundColor: 'white',
        antialias: true
      });

      const freeAtoms = freeStructure.atoms;
      const embeddedAtoms = embeddedStructure.atoms;
      
      // Calculate centers
      const freeCenterX = freeAtoms.reduce((sum: number, a: any) => sum + a.x, 0) / freeAtoms.length;
      const freeCenterY = freeAtoms.reduce((sum: number, a: any) => sum + a.y, 0) / freeAtoms.length;
      const freeCenterZ = freeAtoms.reduce((sum: number, a: any) => sum + a.z, 0) / freeAtoms.length;
      
      const embCenterX = embeddedAtoms.reduce((sum: number, a: any) => sum + a.x, 0) / embeddedAtoms.length;
      const embCenterY = embeddedAtoms.reduce((sum: number, a: any) => sum + a.y, 0) / embeddedAtoms.length;
      const embCenterZ = embeddedAtoms.reduce((sum: number, a: any) => sum + a.z, 0) / embeddedAtoms.length;

      // Add free linker (centered, gray, thinner)
      let xyzFree = `${freeAtoms.length}\nfree_centered\n`;
      for (const atom of freeAtoms) {
        xyzFree += `${atom.symbol} ${(atom.x - freeCenterX).toFixed(6)} ${(atom.y - freeCenterY).toFixed(6)} ${(atom.z - freeCenterZ).toFixed(6)}\n`;
      }
      
      viewer.addModel(xyzFree, 'xyz');
      viewer.setStyle({ model: 0 }, { stick: { radius: 0.13, color: 'lightgray' }, sphere: { radius: 0.25, color: 'lightgray' } });

      // Add embedded linker (centered, colored by Δr, thicker)
      let xyzEmbedded = `${embeddedAtoms.length}\nembedded_centered\n`;
      for (const atom of embeddedAtoms) {
        xyzEmbedded += `${atom.symbol} ${(atom.x - embCenterX).toFixed(6)} ${(atom.y - embCenterY).toFixed(6)} ${(atom.z - embCenterZ).toFixed(6)}\n`;
      }
      
      viewer.addModel(xyzEmbedded, 'xyz');
      
      // Color by delta_r
      if (embeddedStructure.delta_r && embeddedStructure.delta_r_min !== undefined && embeddedStructure.delta_r_max !== undefined) {
        const deltaR = embeddedStructure.delta_r;
        const minDelta = embeddedStructure.delta_r_min;
        const maxDelta = embeddedStructure.delta_r_max;
        
        for (let i = 0; i < deltaR.length; i++) {
          const color = deltaRToColor(deltaR[i], minDelta, maxDelta);
          viewer.setStyle({ model: 1, index: i }, { stick: { radius: 0.18, color }, sphere: { radius: 0.35, color } });
        }
      } else {
        viewer.setStyle({ model: 1 }, { stick: { radius: 0.18, colorscheme: 'Jmol' }, sphere: { radius: 0.35, colorscheme: 'Jmol' } });
      }
      
      viewer.zoomTo();
      viewer.render();
      viewer.zoom(1.0);
    }
  }, [freeStructure, embeddedStructure, uploadMode, viewMode]);

  // Render single embedded structure (Mode 2 / Mode 3)
  useEffect(() => {
    if ((uploadMode === 'two_xyz' && freeStructure) || !embeddedStructure) return;
    if (typeof window === 'undefined' || !window.$3Dmol) return;
    if (!embeddedViewerRef.current) return;

    const atoms = embeddedStructure.atoms;
    if (!atoms || atoms.length === 0) return;

    const viewer = window.$3Dmol.createViewer(embeddedViewerRef.current, {
      backgroundColor: 'white',
      antialias: true
    });

    const cx = atoms.reduce((sum: number, a: any) => sum + a.x, 0) / atoms.length;
    const cy = atoms.reduce((sum: number, a: any) => sum + a.y, 0) / atoms.length;
    const cz = atoms.reduce((sum: number, a: any) => sum + a.z, 0) / atoms.length;

    let xyz = `${atoms.length}\nembedded_centered\n`;
    for (const atom of atoms) {
      xyz += `${atom.symbol} ${(atom.x - cx).toFixed(6)} ${(atom.y - cy).toFixed(6)} ${(atom.z - cz).toFixed(6)}\n`;
    }

    viewer.addModel(xyz, 'xyz');

    if (embeddedStructure.delta_r && embeddedStructure.delta_r_min !== undefined && embeddedStructure.delta_r_max !== undefined) {
      for (let i = 0; i < embeddedStructure.delta_r.length; i++) {
        const color = deltaRToColor(embeddedStructure.delta_r[i], embeddedStructure.delta_r_min, embeddedStructure.delta_r_max);
        viewer.setStyle({ model: 0, index: i }, { stick: { radius: 0.18, color }, sphere: { radius: 0.35, color } });
      }
    } else {
      viewer.setStyle({ model: 0 }, { stick: { radius: 0.18, colorscheme: 'Jmol' }, sphere: { radius: 0.35, colorscheme: 'Jmol' } });
    }

    viewer.zoomTo();
    viewer.render();
    viewer.zoom(1.0);
  }, [freeStructure, embeddedStructure, uploadMode]);

  // Loading state
  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-10">
        <div className="flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
          <p className="text-sm font-medium text-slate-600">Analyzing molecular structures...</p>
        </div>
      </div>
    );
  }

  // No structures uploaded
  if (!freeStructure && !embeddedStructure) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-10">
        <div className="text-center space-y-2.5">
          <div className="mx-auto w-12 h-12 bg-white border border-slate-200/80 rounded-xl flex items-center justify-center shadow-xs">
            <Layers className="w-5 h-5 text-slate-400" />
          </div>
          <h3 className="font-heading text-base font-bold text-slate-800">No Structure Data</h3>
          <p className="text-xs text-slate-500">
            Upload <strong className="font-semibold text-slate-700">free + embedded XYZ files</strong> to view 3D structures
          </p>
        </div>
      </div>
    );
  }

  // Two XYZ mode (BEST) - Show visualization with toggle buttons
  if (uploadMode === 'two_xyz' && freeStructure && embeddedStructure) {
    const deltaMin = embeddedStructure.delta_r_min || 0;
    const deltaMax = embeddedStructure.delta_r_max || 1;
    const legendLevels = [0, 0.25, 0.5, 0.75, 1].map(t => deltaMin + t * (deltaMax - deltaMin));
    const legendColors = legendLevels.map(val => deltaRToColor(val, deltaMin, deltaMax));

    return (
      <div className="space-y-5">
        {/* Header with Segmented Toggle */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600">
              <Layers className="w-3.5 h-3.5" />
            </div>
            <div>
              <h4 className="font-heading text-sm font-bold text-slate-900 tracking-tight">
                Distortion Visualization
              </h4>
              <p className="text-[11px] text-slate-500">
                Free vs. embedded linker displacement map
              </p>
            </div>
          </div>

          {/* Segmented Control */}
          <div className="inline-flex items-center gap-1 bg-slate-100/90 border border-slate-200/80 p-1 rounded-xl">
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setViewMode('sidebyside');
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all duration-200 flex items-center gap-1.5 cursor-pointer no-scroll-jump ${
                viewMode === 'sidebyside'
                  ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              </svg>
              Side-by-Side
            </button>
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setViewMode('overlay');
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all duration-200 flex items-center gap-1.5 cursor-pointer no-scroll-jump ${
                viewMode === 'overlay'
                  ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
              </svg>
              Overlay
            </button>
          </div>
        </div>

        {/* Visualization Container */}
        <Card className="overflow-hidden rounded-xl border border-slate-200/90 shadow-xs py-0 gap-0 ring-0">
          <div className="px-4 py-3 border-b border-slate-200/80 bg-slate-50/80">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="font-heading text-xs font-bold text-slate-800">
                  {viewMode === 'sidebyside' ? 'Side-by-Side View' : 'Overlay View'}
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {viewMode === 'sidebyside'
                    ? 'Free linker visually shifted (offset Y = +4.9 Å) · Calculations use same center'
                    : 'Both structures at same center · Highlights geometric distortion'}
                </p>
              </div>
              <Badge variant="outline" className="text-[11px] font-mono bg-white border-slate-200 text-slate-700 rounded-md px-2 py-0.5">
                {embeddedStructure.num_atoms} atoms
              </Badge>
            </div>
          </div>

          {/* 3D Viewer with Legend Overlay */}
          <div className="relative bg-white">
            {/* Side-by-side viewer */}
            {viewMode === 'sidebyside' && (
              <div 
                ref={freeViewerRef} 
                className="w-full h-[560px] bg-white"
                style={{ position: 'relative' }}
              />
            )}
            
            {/* Overlay viewer */}
            {viewMode === 'overlay' && (
              <div 
                ref={overlayViewerRef} 
                className="w-full h-[560px] bg-white"
                style={{ position: 'relative' }}
              />
            )}
            
            {/* Legend Overlay - Bottom Left */}
            <div className="absolute bottom-4 left-4 bg-white/95 backdrop-blur-md rounded-xl shadow-lg shadow-slate-900/8 p-3.5 border border-slate-200/90 max-w-[250px]">
              <h5 className="text-[11px] font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-600" />
                Atom-wise Displacement (Δr)
              </h5>
              
              {/* Viridis Gradient Bar */}
              <div className="mb-2.5">
                <div className="h-3 rounded-md ring-1 ring-inset ring-black/10" style={{
                  background: `linear-gradient(to right, ${legendColors.join(', ')})`
                }} />
                <div className="flex justify-between mt-1 text-[10px] text-slate-600 font-mono tabular-nums">
                  <span>{deltaMin.toFixed(3)} Å</span>
                  <span>{deltaMax.toFixed(3)} Å</span>
                </div>
              </div>
              
              {/* Structure Legend */}
              <div className="space-y-1.5 pt-2.5 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-slate-300 border border-slate-400 shrink-0" />
                  <span className="text-[11px] text-slate-600 font-medium">Free Linker (optimized)</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{
                    background: `linear-gradient(to right, ${legendColors[0]}, ${legendColors[legendColors.length-1]})`
                  }} />
                  <span className="text-[11px] text-slate-600 font-medium">Embedded (colored by Δr)</span>
                </div>
              </div>
            </div>
          </div>
          
          {/* Info Footer */}
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <p className="text-[11px] font-medium text-slate-600">
              {viewMode === 'sidebyside'
                ? 'Visual offset only for clarity · All calculations (RMSD, ΔE, bond/angle) use same center'
                : 'Deviations show how MOF framework strains bond lengths and angles (RMSD, ΔLength, ΔAngle)'}
            </p>
          </div>
        </Card>

        {/* Energy Info Card */}
        <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200/80 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-100/80 text-emerald-700 flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-mono font-bold text-emerald-950">
              ΔE_conformational = E(embedded) - E(free)
            </p>
            <p className="text-xs text-emerald-800/80 mt-0.5 leading-relaxed">
              Energy penalty for linker to fit into MOF framework. Lower values indicate easier synthesis.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Single structure mode (embedded only)
  if (embeddedStructure) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="font-heading text-sm font-bold text-slate-900">Linker Structure</h3>
          <Badge className="bg-amber-50 text-amber-800 border border-amber-200/80 text-xs font-semibold shadow-none">
            {uploadMode === 'single_xyz' ? 'Mode 2: Single XYZ' : 'Mode 3: CIF Extract'}
          </Badge>
        </div>

        <Card className="overflow-hidden rounded-xl border border-slate-200/90 shadow-xs py-0 gap-0 ring-0">
          <div className="bg-slate-50/80 px-4 py-3 border-b border-slate-200/80">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-heading text-xs font-bold text-slate-800">Embedded Linker</h4>
                <p className="text-[11px] text-slate-500">Extracted from MOF</p>
              </div>
              <Badge variant="outline" className="text-[11px] font-mono bg-white border-slate-200 text-slate-700 rounded-md">
                {embeddedStructure.num_atoms} atoms
              </Badge>
            </div>
          </div>
          <div 
            ref={embeddedViewerRef} 
            className="w-full h-[500px] bg-white"
            style={{ position: 'relative' }}
          />
          <div className="px-4 py-2.5 bg-amber-50/70 border-t border-amber-200/60 flex items-center justify-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <p className="text-xs text-amber-800 font-medium">
              {uploadMode === 'single_xyz'
                ? 'Auto-optimized to get free linker (less accurate)'
                : 'Auto-extracted from CIF (may have errors)'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  return null;
};

export default LinkerStructureViewer;
