"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { 
  Upload, Activity, Database, Loader2, 
  CheckCircle2, XCircle, FlaskConical, Layers, 
  Box, Thermometer, Clock, Beaker, Zap, AlertTriangle, ChevronDown, Search, Scale, DollarSign, Weight, X, Info
} from 'lucide-react';

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import MOF3DViewer from "@/components/MOF3DViewer";
import LinkerStructureViewer from "@/components/LinkerStructureViewer";  // NEW: Import Linker Viewer

// Backend base URL; NEXT_PUBLIC_API_URL is set per-environment in Vercel.
const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:8000";

export default function MOFScreening() {
  const [showAbout, setShowAbout] = useState(false);
  const scrollRef = useRef<number>(0);  // Track scroll position
  const [dragOver, setDragOver] = useState({ free: false, embedded: false });

  // Drag and drop handlers
  const handleDragOver = useCallback((e: React.DragEvent, type: 'free' | 'embedded') => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(prev => ({ ...prev, [type]: true }));
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent, type: 'free' | 'embedded') => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(prev => ({ ...prev, [type]: false }));
  }, []);

  const handleDrop = useCallback((e: React.DragEvent, type: 'free' | 'embedded') => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(prev => ({ ...prev, [type]: false }));
    
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      const file = files[0];
      if (file.name.endsWith('.xyz')) {
        if (type === 'free') {
          setFreeLinkerFile(file);
        } else {
          setEmbeddedLinkerFile(file);
        }
      } else {
        alert('Please upload only .xyz files');
      }
    }
  }, []);

  // Mouse position tracking for smooth scroll
  const handleMouseMove = useCallback((e: MouseEvent) => {
    scrollRef.current = window.scrollY;
  }, []);

  // Scroll preservation during state changes
  const preserveScroll = useCallback(() => {
    const currentScroll = scrollRef.current;
    requestAnimationFrame(() => {
      window.scrollTo({ top: currentScroll, behavior: 'instant' });
    });
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [handleMouseMove]);

  // Preserve scroll during dropdown operations
  const handleDropdownFocus = useCallback((setter: () => void) => {
    return (e: React.FocusEvent) => {
      e.preventDefault();
      const currentScroll = window.scrollY;
      setter();
      requestAnimationFrame(() => {
        window.scrollTo({ top: currentScroll, behavior: 'instant' });
      });
    };
  }, []);

  const handleDropdownBlur = useCallback((setter: () => void) => {
    return (e: React.FocusEvent) => {
      e.preventDefault();
      const currentScroll = window.scrollY;
      setTimeout(() => {
        setter();
        requestAnimationFrame(() => {
          window.scrollTo({ top: currentScroll, behavior: 'instant' });
        });
      }, 200);
    };
  }, []);

  const [file, setFile] = useState<File | null>(null);  // CIF for 3D visualization
  const [freeLinkerFile, setFreeLinkerFile] = useState<File | null>(null);  // NEW: Free linker XYZ
  const [embeddedLinkerFile, setEmbeddedLinkerFile] = useState<File | null>(null);  // NEW: Embedded linker XYZ
  const [price_db, setPriceDb] = useState<any>({ 
    metals: {}, 
    solvents: {}, 
    additives: {}, 
    modulators: {} 
  });

  const [showMetalList, setShowMetalList] = useState(false);
  const [showSmilesDropdown, setShowSmilesDropdown] = useState(false);
  const [showSolventList, setShowSolventList] = useState(false);
  const [showAdditiveList, setShowAdditiveList] = useState(false);
  const [showModulatorList, setShowModulatorList] = useState(false);
  
  // Search terms untuk setiap dropdown - default FATQID values
  const [solventSearch, setSolventSearch] = useState("DMF");
  const [additiveSearch, setAdditiveSearch] = useState("");
  const [modulatorSearch, setModulatorSearch] = useState("HNO3");
  const [metalSearch, setMetalSearch] = useState("CuSO₄·5H₂O");
  
  const [formData, setFormData] = useState({
    // Geometric Factors - updated default values for testing
    pv: "1.32", gsa: "3553", vsa: "2156", lcd: "11.53", pld: "8.55", vf: "0.8", density: "0.61",
    
    // FATQID (Use Case 1) - Default values (kecuali SMILES tetap kosong)
    solvent_name: "DMF",   
    solvent_volume: "2", 
    additive_name: "",  
    additive_volume: "", 
    modulator_name: "HNO3", 
    modulator_volume: "0.05", 
    modulator_concentration: "4.44",  // FATQID concentration
    metal_name: "CuSO₄·5H₂O",     
    metal_mass: "8", 
    smiles: "",         // Tetap kosong seperti sebelumnya
    linker_name: "",    // Auto-filled dari SMILES lookup
    linker_mass: "5", 
    product_mass: "9.12",   // FATQID product mass
    reaction_time: "24", 
    temperature: "85"   // FATQID temperature
  });

  const [smilesMapping, setSmilesMapping] = useState<any>({});
  // REMOVED: concentrationMapping - tidak ada auto-fill

  useEffect(() => {
    fetch(`${API_BASE}/get-prices`)
      .then(res => res.json())
      .then(data => { if (data && !data.error) setPriceDb(data); })
      .catch(err => console.error("Database offline"));
    
    // Load SMILES mapping
    fetch(`${API_BASE}/get-smiles-mapping`)
      .then(res => res.json())
      .then(data => { 
        if (data && !data.error) {
          setSmilesMapping(data.mapping || {});
        }
      })
      .catch(err => console.error("SMILES mapping offline"));
    
    // REMOVED: Load concentration mapping - user input manual
  }, []);

  // Auto-fill Linker Name dari SMILES - gunakan Name1 sebagai prioritas
  useEffect(() => {
    if (formData.smiles && smilesMapping[formData.smiles]) {
      const linkerData = smilesMapping[formData.smiles];
      
      // Handle name1 as string (which may contain [ ] brackets)
      let displayName = "";
      if (linkerData.name1) {
        displayName = linkerData.name1;
      } else if (linkerData.linker_name) {
        displayName = linkerData.linker_name;
      } else {
        displayName = "";
      }
      
      setFormData(prev => ({
        ...prev,
        linker_name: displayName
      }));
    }
  }, [formData.smiles, smilesMapping]);

  // Separate calculation functions for different sections
  const calculateHydrogenMetrics = useCallback(() => {
    // Jika ada geometric factor yang 0 atau kosong, return 0 untuk semua
    const f_pv = parseFloat(formData.pv) || 0;
    const f_gsa = parseFloat(formData.gsa) || 0;
    const f_vsa = parseFloat(formData.vsa) || 0;
    const f_lcd = parseFloat(formData.lcd) || 0;
    const f_pld = parseFloat(formData.pld) || 0;
    const f_density = parseFloat(formData.density) || 0;
    const f_vf = parseFloat(formData.vf) || 0;
    const valid_vf = f_vf > 1.0 ? f_vf / 100.0 : f_vf;

    // Calculate WUG using the correct polynomial equation (4-1)
    const p = f_density;
    const GSA = f_gsa;
    const VSA = f_vsa;
    const VF = valid_vf;
    const PV = f_pv;
    const LCD = f_lcd;
    const PLD = f_pld;

    const wug = (
      -4.47194 + (1.77349 * p) + (0.000511149 * GSA) + (0.00163429 * VSA) + 
      (3.92696 * VF) + (5.59522 * PV) - (0.0764434 * LCD) + (0.262302 * PLD) - 
      (0.163317 * (p**2)) - (0.00133171 * p * GSA) + (7.69048e-5 * p * VSA) - 
      (2.66592 * p * VF) + (2.45092 * p * PV) + (0.089082 * p * LCD) - 
      (0.0975448 * p * PLD) - (4.1166e-8 * (GSA**2)) - (1.15768e-7 * GSA * VSA) + 
      (0.00280453 * GSA * VF) - (2.35326e-5 * GSA * PV) + (8.39123e-6 * GSA * LCD) - 
      (3.89128e-6 * GSA * PLD) + (2.21456e-7 * (VSA**2)) - (0.00231186 * VSA * VF) - 
      (0.00180075 * VSA * PV) + (4.34998e-6 * VSA * LCD) + (1.65433e-5 * VSA * PLD) + 
      (4.52648 * (VF**2)) - (3.82519 * VF * PV) - (0.0639716 * VF * LCD) - 
      (0.283064 * VF * PLD) - (0.0213098 * (PV**2)) + (0.000824477 * PV * LCD) + 
      (0.00253194 * PV * PLD) + (0.000521033 * (LCD**2)) + (0.000700743 * LCD * PLD) - 
      (0.000244913 * (PLD**2))
    );

    // Calculate WUV using the correct polynomial equation (4-2)
    const wuv = (
      -49.6238 + (17.4843 * p) - (0.000310481 * GSA) + (0.0214365 * VSA) + 
      (32.4082 * VF) + (14.1933 * PV) + (0.0660557 * LCD) + (1.66494 * PLD) - 
      (1.79789 * (p**2)) - (0.00754047 * p * GSA) - (0.0012505 * p * VSA) - 
      (22.99 * p * VF) + (69.0864 * p * PV) + (0.861169 * p * LCD) - 
      (0.523851 * p * PLD) + (1.51676e-7 * (GSA**2)) + (3.18358e-7 * GSA * VSA) + 
      (0.0145422 * GSA * VF) - (5.75705e-5 * GSA * PV) + (0.000157672 * GSA * LCD) - 
      (2.93554e-5 * GSA * PLD) + (7.11672e-7 * (VSA**2)) - (0.0162344 * VSA * VF) - 
      (0.0208807 * VSA * PV) + (3.334e-5 * VSA * LCD) + (0.000196064 * VSA * PLD) + 
      (44.1803 * (VF**2)) - (14.2407 * VF * PV) - (1.95209 * VF * LCD) - 
      (2.23509 * VF * PLD) - (0.0384937 * (PV**2)) - (0.00185746 * PV * LCD) + 
      (0.0410538 * PV * PLD) + (0.00735029 * (LCD**2)) + (0.00119741 * LCD * PLD) + 
      (0.00386859 * (PLD**2))
    );

    return {
      gravimetric_h2: Math.max(0, wug),
      volumetric_h2: Math.max(0, wuv),
      doe_feasible: wug >= 5.5 && wuv >= 40.0
    };
  }, [formData.pv, formData.gsa, formData.vsa, formData.lcd, formData.pld, formData.density, formData.vf]);

  const calculateCostAndEnergy = useCallback(async () => {
    // Only calculate if synthesis conditions are filled
    if (!formData.metal_name || !formData.smiles) {
      return {
        mof_cost: 0, storage_cost: 0, q_energy: 0, q_loss: 0, e_stirr: 0, e_tot: 0, econ_feasible: false,
        cp_linker: 0, linker_mw: 0, e_sensible_solvent: 0, e_sensible_additive: 0,
        e_sensible_modulator: 0, e_sensible_metal: 0, e_sensible_linker: 0, e_sensible_total: 0
      };
    }

    const data = new FormData();
    
    // Add synthesis condition fields
    const synthesisFields = {
      'metal_name': formData.metal_name,
      'metal_mass': formData.metal_mass || "0",
      'smiles': formData.smiles,
      'linker_mass': formData.linker_mass || "0",
      'solvent_name': formData.solvent_name || "-",
      'solvent_volume': formData.solvent_volume || "0",
      'additive_name': formData.additive_name || "-",
      'additive_volume': formData.additive_volume || "0",
      'modulator_name': formData.modulator_name || "-",
      'modulator_volume': formData.modulator_volume || "0",
      'modulator_concentration': formData.modulator_concentration || "100.0",  // NEW: Send concentration
      'product_mass': formData.product_mass || "0",
      'reaction_time': formData.reaction_time || "24",
      'temperature': formData.temperature || "120",
      // Add geometric factors for calculation
      'pv': formData.pv, 'gsa': formData.gsa, 'vsa': formData.vsa,
      'lcd': formData.lcd, 'pld': formData.pld, 'vf': formData.vf, 'density': formData.density
    };

    Object.entries(synthesisFields).forEach(([key, value]) => {
      data.append(key, String(value));
    });

    try {
      const res = await fetch(`${API_BASE}/analyze`, { method: "POST", body: data });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      
      const result = await res.json();
      if (result.status === "success") {
        return {
          mof_cost: result.results.mof_cost || 0,
          storage_cost: result.results.storage_cost || 0,
          q_energy: result.results.q_energy || 0,
          q_loss: result.results.q_loss || 0,
          e_stirr: result.results.e_stirr || 0,
          e_tot: result.results.e_tot || 0,
          econ_feasible: result.results.econ_feasible || false,
          // Energy details for table
          cp_linker: result.results.cp_linker || 0,
          linker_mw: result.results.linker_mw || 0,
          e_sensible_solvent: result.results.e_sensible_solvent || 0,
          e_sensible_additive: result.results.e_sensible_additive || 0,
          e_sensible_modulator: result.results.e_sensible_modulator || 0,
          e_sensible_metal: result.results.e_sensible_metal || 0,
          e_sensible_linker: result.results.e_sensible_linker || 0,
          e_sensible_total: result.results.e_sensible_total || 0
        };
      }
    } catch (err) {
      console.error("Cost/Energy calculation failed:", err);
    }

    return {
      mof_cost: 0, storage_cost: 0, q_energy: 0, q_loss: 0, e_stirr: 0, e_tot: 0, econ_feasible: false,
      cp_linker: 0, linker_mw: 0, e_sensible_solvent: 0, e_sensible_additive: 0, 
      e_sensible_modulator: 0, e_sensible_metal: 0, e_sensible_linker: 0, e_sensible_total: 0
    };
  }, [
    formData.metal_name, formData.smiles, formData.metal_mass, formData.linker_mass,
    formData.solvent_name, formData.solvent_volume, formData.additive_name, formData.additive_volume,
    formData.modulator_name, formData.modulator_volume, formData.modulator_concentration, formData.product_mass,  // Added concentration
    formData.reaction_time, formData.temperature,
    formData.pv, formData.gsa, formData.vsa, formData.lcd, formData.pld, formData.vf, formData.density
  ]);

  const calculateStructureAnalysis = useCallback(async () => {
    // THREE MODES:
    // Mode 1 (BEST): freeLinkerFile + embeddedLinkerFile → Two XYZ analysis
    // Mode 2: embeddedLinkerFile only → Auto-optimize 
    // Mode 3: file (CIF) only → Auto-extract + optimize (less accurate)
    
    // Check if we have two XYZ files (Mode 1 - BEST)
    if (freeLinkerFile && embeddedLinkerFile) {
      const data = new FormData();
      data.append('file_free', freeLinkerFile);
      data.append('file_embedded', embeddedLinkerFile);
      
      // Add minimal required fields
      data.append('metal_name', formData.metal_name || "Cu");
      data.append('smiles', formData.smiles || "O=C(O)c1ccc(cc1)C(=O)O");
      data.append('pv', formData.pv); data.append('gsa', formData.gsa); data.append('vsa', formData.vsa);
      data.append('lcd', formData.lcd); data.append('pld', formData.pld); data.append('vf', formData.vf); 
      data.append('density', formData.density);
      
      // Add default values for other required fields
      ['metal_mass', 'linker_mass', 'product_mass', 'reaction_time', 'temperature'].forEach(field => {
        data.append(field, "0");
      });
      ['solvent_name', 'additive_name', 'modulator_name'].forEach(field => {
        data.append(field, "-");
      });
      ['solvent_volume', 'additive_volume', 'modulator_volume'].forEach(field => {
        data.append(field, "0");
      });

      try {
        const res = await fetch(`${API_BASE}/analyze`, { method: "POST", body: data });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        
        const result = await res.json();
        if (result.status === "success") {
          console.log('✅ Two XYZ API response:', result.results);
          console.log('📊 free_structure:', result.results.free_structure);
          console.log('📊 embedded_structure:', result.results.embedded_structure);
          
          return {
            conformational_energy_kcal: result.results.conformational_energy_kcal || 0.0,
            rmsd_final_angstrom: result.results.rmsd_final_angstrom || 0.0,
            me_delta_length_angstrom: result.results.me_delta_length_angstrom || 0.0,
            me_delta_angle_deg: result.results.me_delta_angle_deg || 0.0,
            structure_status: result.results.structure_status || "Two XYZ files analyzed",
            structure_feasible: result.results.structure_feasible,
            xtb_available: result.results.xtb_available || true,
            stability_score: result.results.stability_score || "Unknown",
            stability_level: result.results.stability_level || 0,
            upload_mode: result.results.upload_mode || "two_xyz",
            free_structure: result.results.free_structure,
            embedded_structure: result.results.embedded_structure
          };
        }
      } catch (err) {
        console.error("Two XYZ analysis failed:", err);
      }
    }
    
    // Mode 2: Single embedded XYZ (auto-optimize)
    if (embeddedLinkerFile) {
      const data = new FormData();
      data.append('file_embedded', embeddedLinkerFile);
      
      // Add minimal required fields
      data.append('metal_name', formData.metal_name || "Cu");
      data.append('smiles', formData.smiles || "O=C(O)c1ccc(cc1)C(=O)O");
      data.append('pv', formData.pv); data.append('gsa', formData.gsa); data.append('vsa', formData.vsa);
      data.append('lcd', formData.lcd); data.append('pld', formData.pld); data.append('vf', formData.vf); 
      data.append('density', formData.density);
      
      // Add default values
      ['metal_mass', 'linker_mass', 'product_mass', 'reaction_time', 'temperature'].forEach(field => {
        data.append(field, "0");
      });
      ['solvent_name', 'additive_name', 'modulator_name'].forEach(field => {
        data.append(field, "-");
      });
      ['solvent_volume', 'additive_volume', 'modulator_volume'].forEach(field => {
        data.append(field, "0");
      });

      try {
        const res = await fetch(`${API_BASE}/analyze`, { method: "POST", body: data });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        
        const result = await res.json();
        if (result.status === "success") {
          return {
            conformational_energy_kcal: result.results.conformational_energy_kcal || 0.0,
            rmsd_final_angstrom: result.results.rmsd_final_angstrom || 0.0,
            me_delta_length_angstrom: result.results.me_delta_length_angstrom || 0.0,
            me_delta_angle_deg: result.results.me_delta_angle_deg || 0.0,
            structure_status: result.results.structure_status || "Single XYZ analyzed",
            structure_feasible: result.results.structure_feasible,
            xtb_available: result.results.xtb_available || true,
            stability_score: result.results.stability_score || "Unknown",
            stability_level: result.results.stability_level || 0,
            upload_mode: result.results.upload_mode || "single_xyz",
            free_structure: result.results.free_structure,
            embedded_structure: result.results.embedded_structure
          };
        }
      } catch (err) {
        console.error("Single XYZ analysis failed:", err);
      }
    }
    
    // Mode 3: CIF file (auto-extract, less accurate)
    if (file && file.name.endsWith('.cif')) {
      const data = new FormData();
      data.append('file', file);
      
      // Add minimal required fields
      data.append('metal_name', formData.metal_name || "Cu");
      data.append('smiles', formData.smiles || "O=C(O)c1ccc(cc1)C(=O)O");
      data.append('pv', formData.pv); data.append('gsa', formData.gsa); data.append('vsa', formData.vsa);
      data.append('lcd', formData.lcd); data.append('pld', formData.pld); data.append('vf', formData.vf); 
      data.append('density', formData.density);
      
      // Add default values
      ['metal_mass', 'linker_mass', 'product_mass', 'reaction_time', 'temperature'].forEach(field => {
        data.append(field, "0");
      });
      ['solvent_name', 'additive_name', 'modulator_name'].forEach(field => {
        data.append(field, "-");
      });
      ['solvent_volume', 'additive_volume', 'modulator_volume'].forEach(field => {
        data.append(field, "0");
      });

      try {
        const res = await fetch(`${API_BASE}/analyze`, { method: "POST", body: data });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        
        const result = await res.json();
        if (result.status === "success") {
          return {
            conformational_energy_kcal: result.results.conformational_energy_kcal || 0.0,
            rmsd_final_angstrom: result.results.rmsd_final_angstrom || 0.0,
            me_delta_length_angstrom: result.results.me_delta_length_angstrom || 0.0,
            me_delta_angle_deg: result.results.me_delta_angle_deg || 0.0,
            structure_status: result.results.structure_status || "CIF analyzed",
            structure_feasible: result.results.structure_feasible,
            xtb_available: result.results.xtb_available || true,
            stability_score: result.results.stability_score || "Unknown",
            stability_level: result.results.stability_level || 0,
            upload_mode: result.results.upload_mode || "cif",
            free_structure: result.results.free_structure,
            embedded_structure: result.results.embedded_structure
          };
        }
      } catch (err) {
        console.error("CIF analysis failed:", err);
      }
    }
    
    // No files uploaded
    return {
      conformational_energy_kcal: 0.0,
      rmsd_final_angstrom: 0.0,
      me_delta_length_angstrom: 0.0,
      me_delta_angle_deg: 0.0,
      structure_status: "No structure file uploaded",
      structure_feasible: null,
      xtb_available: true,
      stability_score: "Unknown",
      stability_level: 0,
      upload_mode: "none",
      free_structure: null,
      embedded_structure: null
    };
  }, [freeLinkerFile, embeddedLinkerFile, file, formData.metal_name, formData.smiles, formData.pv, formData.gsa, formData.vsa, formData.lcd, formData.pld, formData.vf, formData.density]);

  // State for different calculation results
  const [hydrogenMetrics, setHydrogenMetrics] = useState({
    gravimetric_h2: 0, volumetric_h2: 0, doe_feasible: false
  });
  
  const [costEnergyResults, setCostEnergyResults] = useState({
    mof_cost: 0, storage_cost: 0, q_energy: 0, q_loss: 0, e_stirr: 0, e_tot: 0, econ_feasible: false,
    cp_linker: 0, linker_mw: 0, e_sensible_solvent: 0, e_sensible_additive: 0, 
    e_sensible_modulator: 0, e_sensible_metal: 0, e_sensible_linker: 0, e_sensible_total: 0
  });
  
  const [structureResults, setStructureResults] = useState({
    conformational_energy_kcal: 0.0, rmsd_final_angstrom: 0.0, 
    me_delta_length_angstrom: 0.0, me_delta_angle_deg: 0.0,
    structure_status: "No structure files uploaded", structure_feasible: null, xtb_available: true,
    stability_score: "Unknown", stability_level: 0, upload_mode: "none",
    free_structure: null as any, embedded_structure: null as any
  });
  
  const [structure3D, setStructure3D] = useState<any>(null);  // NEW: For 3D visualization
  const [loading3D, setLoading3D] = useState(false);  // NEW: Loading state for 3D

  const [loadingStates, setLoadingStates] = useState({
    hydrogen: false, costEnergy: false, structure: false
  });
  
  // NEW: Fetch 3D visualization when CIF file is uploaded
  useEffect(() => {
    console.log("📂 File changed:", file?.name, "Type:", file?.type);
    
    if (file && file.name.endsWith('.cif')) {
      console.log("✅ CIF file detected, fetching 3D data...");
      setLoading3D(true);
      const data = new FormData();
      data.append('file', file);
      
      fetch(`${API_BASE}/api/structure/3d-view`, {
        method: "POST",
        body: data
      })
        .then(res => {
          console.log("📡 Response status:", res.status);
          return res.json();
        })
        .then(result => {
          console.log("📦 3D data received:", result);
          if (result.status === "success") {
            setStructure3D(result);
            console.log("✅ 3D structure set successfully");
          } else {
            console.error("❌ API returned error:", result);
          }
        })
        .catch(err => {
          console.error("❌ 3D visualization failed:", err);
        })
        .finally(() => {
          setLoading3D(false);
          console.log("🏁 3D loading finished");
        });
    } else {
      console.log("ℹ️ No CIF file, clearing 3D structure");
      setStructure3D(null);
    }
  }, [file]);

  // Real-time calculation effects for different sections
  
  // 1. Hydrogen Metrics - instant calculation (no API call needed)
  useEffect(() => {
    const metrics = calculateHydrogenMetrics();
    setHydrogenMetrics(metrics);
  }, [calculateHydrogenMetrics]);

  // 2. Cost & Energy - API call with debounce for synthesis conditions
  useEffect(() => {
    if (formData.metal_name && formData.smiles) {
      setLoadingStates(prev => ({ ...prev, costEnergy: true }));
      const timer = setTimeout(async () => {
        const results = await calculateCostAndEnergy();
        console.log("💰 Cost Analysis Results:", results);
        setCostEnergyResults(results);
        setLoadingStates(prev => ({ ...prev, costEnergy: false }));
      }, 500); // 500ms debounce for cost/energy
      return () => clearTimeout(timer);
    } else {
      // Reset when required fields are empty
      console.log("❌ Cost Analysis Reset - missing metal_name or smiles:", { metal_name: formData.metal_name, smiles: formData.smiles });
      setCostEnergyResults({
        mof_cost: 0, storage_cost: 0, q_energy: 0, q_loss: 0, e_stirr: 0, e_tot: 0, econ_feasible: false,
        cp_linker: 0, linker_mw: 0, e_sensible_solvent: 0, e_sensible_additive: 0, 
        e_sensible_modulator: 0, e_sensible_metal: 0, e_sensible_linker: 0, e_sensible_total: 0
      });
    }
  }, [calculateCostAndEnergy]);

  // 3. Structure Analysis - API call when files change
  useEffect(() => {
    if (freeLinkerFile || embeddedLinkerFile || (file && file.name.endsWith('.cif'))) {
      setLoadingStates(prev => ({ ...prev, structure: true }));
      const timer = setTimeout(async () => {
        const results = await calculateStructureAnalysis();
        setStructureResults(results);
        setLoadingStates(prev => ({ ...prev, structure: false }));
      }, 300); // 300ms debounce for structure
      return () => clearTimeout(timer);
    } else {
      // Reset when no file
      setStructureResults({
        conformational_energy_kcal: 0.0, rmsd_final_angstrom: 0.0, 
        me_delta_length_angstrom: 0.0, me_delta_angle_deg: 0.0,
        structure_status: "No structure files uploaded", structure_feasible: null, xtb_available: true,
        stability_score: "Unknown", stability_level: 0, upload_mode: "none",
        free_structure: null, embedded_structure: null
      });
    }
  }, [calculateStructureAnalysis]);

  // Kalkulasi Live Cost Berdasarkan Database & Input
  const dynamicCosts = useMemo(() => {
    return {
      mof_cost: costEnergyResults.mof_cost.toFixed(3),
      storage_cost: costEnergyResults.storage_cost.toFixed(3)
    };
  }, [costEnergyResults.mof_cost, costEnergyResults.storage_cost]);

  // Overall feasibility calculation
  const overallFeasibility = useMemo(() => {
    const MAX_MOF_COST = 30.0;
    const MAX_STORAGE_COST = 300.0;
    const MAX_REACTION_TIME = 48.0;
    const MAX_TEMPERATURE = 180.0;

    const timeOk = parseFloat(formData.reaction_time) <= MAX_REACTION_TIME;
    const tempOk = parseFloat(formData.temperature) <= MAX_TEMPERATURE;
    
    // Updated cost feasibility: handle case when SMILES is empty (cost analysis doesn't run)
    const costOk = !formData.smiles ? true : // If no SMILES, skip cost check (treat as OK)
                   ((costEnergyResults.mof_cost === 0 || (costEnergyResults.mof_cost > 0 && costEnergyResults.mof_cost <= MAX_MOF_COST)) && 
                   (costEnergyResults.storage_cost === 0 || (costEnergyResults.storage_cost > 0 && costEnergyResults.storage_cost <= MAX_STORAGE_COST)));
    
    // Simplified structure feasibility - treat no file upload as OK, only fail if energy > 250
    const structureOk = !freeLinkerFile && !embeddedLinkerFile && !file ? true : // No files uploaded = OK
                       (structureResults.conformational_energy_kcal <= 250 || 
                        structureResults.conformational_energy_kcal === 0);

    // Debug: Log all feasibility components for troubleshooting
    console.log("🔍 DEBUG Feasibility Components:", {
      hydrogenMetrics_doe_feasible: hydrogenMetrics.doe_feasible,
      costOk: costOk,
      timeOk: timeOk, 
      tempOk: tempOk,
      structureOk: structureOk,
      conformational_energy: structureResults.conformational_energy_kcal,
      structure_feasible_property: structureResults.structure_feasible,
      mof_cost: costEnergyResults.mof_cost,
      storage_cost: costEnergyResults.storage_cost,
      reaction_time: formData.reaction_time,
      temperature: formData.temperature,
      final_is_overall_feasible: hydrogenMetrics.doe_feasible && costOk && timeOk && tempOk && structureOk
    });

    return {
      is_overall_feasible: hydrogenMetrics.doe_feasible && costOk && timeOk && tempOk && structureOk,
      doe_feasible: hydrogenMetrics.doe_feasible,
      econ_feasible: costOk,
      time_ok: timeOk,
      temp_ok: tempOk,
      structure_feasible: structureResults.structure_feasible
    };
  }, [hydrogenMetrics.doe_feasible, costEnergyResults.mof_cost, costEnergyResults.storage_cost, 
      formData.reaction_time, formData.temperature, formData.smiles, 
      structureResults.structure_feasible, structureResults.conformational_energy_kcal,
      freeLinkerFile, embeddedLinkerFile, file]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9FC] bg-[radial-gradient(ellipse_80%_35%_at_50%_-12%,rgba(37,99,235,0.07),transparent)] text-slate-900 font-sans antialiased selection:bg-blue-100 selection:text-blue-900">
      {/* Top Navigation Bar */}
      <nav className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex justify-between items-center gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200/80 p-1.5 shadow-xs flex items-center justify-center shrink-0">
              <img 
                src="/triaxismof.svg" 
                alt="TRIAXIS-MOF Logo" 
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="font-heading text-[17px] font-bold tracking-tight text-slate-900 leading-none">
                  TRIAXIS-MOF
                </span>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200/70 text-[10px] font-semibold tracking-wide">
                  H₂ Screener
                </span>
              </div>
              <span className="text-[11px] font-medium text-slate-500 tracking-wide mt-0.5">
                Insightful Metal–Organic Framework Analytics
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-600">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
              <span>Triple-Modality Pipeline</span>
            </div>
            <button 
              onClick={(e) => {
                e.preventDefault();
                setShowAbout(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 text-sm font-semibold rounded-xl border border-slate-200/90 hover:border-slate-300 shadow-xs transition-all cursor-pointer no-scroll-jump"
              style={{ scrollMargin: 0 }}
            >
              <Info className="w-4 h-4 text-blue-600" />
              <span>About</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Main Analytical Workbench */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 grid grid-cols-1 lg:grid-cols-[430px_minmax(0,1fr)] xl:grid-cols-[460px_minmax(0,1fr)] gap-6 xl:gap-8 items-start">
        
        {/* LEFT COLUMN: CONFIGURATION PANEL */}
        <section className="space-y-5 animate-in fade-in slide-in-from-left-4 duration-500">
          {/* Panel Header */}
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="font-heading text-lg font-bold tracking-tight text-slate-900">
                Configuration
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Adjust descriptors, reagents, and linker files
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200/80 text-[11px] font-medium text-slate-600 shadow-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Live Sync
            </span>
          </div>

          {/* CARD 01: GEOMETRIC FACTORS */}
          <div className="surface-card rounded-2xl p-5 space-y-4">
            <SectionHeader 
              step="01" 
              icon={<Layers className="w-4 h-4" />} 
              text="Geometric Factors" 
              subtitle="Pore geometry & surface descriptors"
            />
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <InputGroup icon={<Activity className="w-3.5 h-3.5"/>} label="ASA Gravimetric" unit="m²/g" val={formData.gsa} k="gsa" s={setFormData} d={formData} />
                <InputGroup icon={<Layers className="w-3.5 h-3.5"/>} label="ASA Volumetric" unit="m²/cm³" val={formData.vsa} k="vsa" s={setFormData} d={formData} />
              </div>
              <div className="grid grid-cols-2 gap-3.5">
                <InputGroup label="Pore Volume" unit="cm³/g" val={formData.pv} k="pv" s={setFormData} d={formData} />
                <InputGroup label="Density" unit="g/cm³" val={formData.density} k="density" s={setFormData} d={formData} />
              </div>
              <div className="grid grid-cols-2 gap-3.5">
                <InputGroup label="LCD" unit="Å" val={formData.lcd} k="lcd" s={setFormData} d={formData} />
                <InputGroup label="PLD" unit="Å" val={formData.pld} k="pld" s={setFormData} d={formData} />
              </div>
              <InputGroup icon={<Box className="w-3.5 h-3.5"/>} label="Void Fraction" unit="φ" val={formData.vf} k="vf" s={setFormData} d={formData} />
            </div>
          </div>

          {/* CARD 02: SYNTHESIS CONDITIONS */}
          <div className="surface-card rounded-2xl p-5 space-y-5">
            <SectionHeader 
              step="02" 
              icon={<Beaker className="w-4 h-4" />} 
              text="Synthesis Conditions" 
              subtitle="Precursors, linker SMILES & thermal setup"
            />
            <div className="space-y-4">
              
              {/* 1. Solvent */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_124px] gap-3 items-end">
                <div className="space-y-1.5 relative">
                  <Label className="text-xs font-medium text-slate-600 ml-0.5">1. Solvent Name</Label>
                  <div className="relative flex items-center group rounded-xl border border-slate-200/90 bg-white focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10 hover:border-slate-300 shadow-xs transition-all h-10 px-3 gap-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 group-focus-within:text-blue-600 transition-colors shrink-0 pointer-events-none" />
                    <Input 
                      placeholder="Search solvent..." 
                      value={solventSearch} 
                      onFocus={handleDropdownFocus(() => {
                        setShowSolventList(true);
                        setShowAdditiveList(false);
                        setShowModulatorList(false);
                        setShowMetalList(false);
                        setShowSmilesDropdown(false);
                      })}
                      onBlur={handleDropdownBlur(() => setShowSolventList(false))} 
                      onChange={(e) => {
                        setSolventSearch(e.target.value);
                        setFormData({...formData, solvent_name: e.target.value});
                      }} 
                      className="h-full flex-1 min-w-0 border-0 bg-transparent p-0 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus-visible:ring-0 focus-visible:border-0 shadow-none no-scroll-jump" 
                    />
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100/90 shrink-0 pointer-events-none">Solv</span>
                  </div>
                  {showSolventList && price_db.solvents && (
                    <div className="absolute z-50 w-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/10 max-h-52 overflow-y-auto py-1">
                      {Object.keys(price_db.solvents).filter(s => s.toLowerCase().includes(solventSearch.toLowerCase())).map(s => (
                        <div key={s} className="px-3.5 py-2 text-sm text-slate-700 hover:bg-blue-50/70 hover:text-blue-700 cursor-pointer font-medium transition-colors" onMouseDown={() => {
                          setFormData({...formData, solvent_name: s});
                          setSolventSearch(s);
                        }}>{s}</div>
                      ))}
                    </div>
                  )}
                </div>
                <InputGroup label="Volume" unit="mL" val={formData.solvent_volume} k="solvent_volume" s={setFormData} d={formData} placeholder="0" />
              </div>

              {/* 2. Additive */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_124px] gap-3 items-end">
                <div className="space-y-1.5 relative">
                  <Label className="text-xs font-medium text-slate-600 ml-0.5">2. Additive Name</Label>
                  <div className="relative flex items-center group rounded-xl border border-slate-200/90 bg-white focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10 hover:border-slate-300 shadow-xs transition-all h-10 px-3 gap-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 group-focus-within:text-blue-600 transition-colors shrink-0 pointer-events-none" />
                    <Input 
                      placeholder="Search additive..." 
                      value={additiveSearch} 
                      onFocus={handleDropdownFocus(() => {
                        setShowAdditiveList(true);
                        setShowSolventList(false);
                        setShowModulatorList(false);
                        setShowMetalList(false);
                        setShowSmilesDropdown(false);
                      })}
                      onBlur={handleDropdownBlur(() => setShowAdditiveList(false))} 
                      onChange={(e) => {
                        setAdditiveSearch(e.target.value);
                        setFormData({...formData, additive_name: e.target.value});
                      }} 
                      className="h-full flex-1 min-w-0 border-0 bg-transparent p-0 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus-visible:ring-0 focus-visible:border-0 shadow-none no-scroll-jump" 
                    />
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100/90 shrink-0 pointer-events-none">Addit</span>
                  </div>
                  {showAdditiveList && price_db.additives && (
                    <div className="absolute z-50 w-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/10 max-h-52 overflow-y-auto py-1">
                      {Object.keys(price_db.additives).filter(a => a.toLowerCase().includes(additiveSearch.toLowerCase())).map(a => (
                        <div key={a} className="px-3.5 py-2 text-sm text-slate-700 hover:bg-blue-50/70 hover:text-blue-700 cursor-pointer font-medium transition-colors" onMouseDown={() => {
                          setFormData({...formData, additive_name: a});
                          setAdditiveSearch(a);
                        }}>{a}</div>
                      ))}
                    </div>
                  )}
                </div>
                <InputGroup label="Volume" unit="mL" val={formData.additive_volume} k="additive_volume" s={setFormData} d={formData} placeholder="0" />
              </div>

              {/* 3. Modulator */}
              <div className="space-y-3 pt-1">
                <div className="space-y-1.5 relative">
                  <Label className="text-xs font-medium text-slate-600 ml-0.5">3. Modulator Name</Label>
                  <div className="relative flex items-center group rounded-xl border border-slate-200/90 bg-white focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10 hover:border-slate-300 shadow-xs transition-all h-10 px-3 gap-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 group-focus-within:text-blue-600 transition-colors shrink-0 pointer-events-none" />
                    <Input 
                      placeholder="Search modulator..." 
                      value={modulatorSearch} 
                      onFocus={handleDropdownFocus(() => {
                        setShowModulatorList(true);
                        setShowSolventList(false);
                        setShowAdditiveList(false);
                        setShowMetalList(false);
                        setShowSmilesDropdown(false);
                      })}
                      onBlur={handleDropdownBlur(() => setShowModulatorList(false))} 
                      onChange={(e) => {
                        setModulatorSearch(e.target.value);
                        setFormData({...formData, modulator_name: e.target.value});
                      }} 
                      className="h-full flex-1 min-w-0 border-0 bg-transparent p-0 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus-visible:ring-0 focus-visible:border-0 shadow-none no-scroll-jump" 
                    />
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100/90 shrink-0 pointer-events-none">Mod</span>
                  </div>
                  {showModulatorList && price_db.modulators && (
                    <div className="absolute z-50 w-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/10 max-h-52 overflow-y-auto py-1">
                      {Object.keys(price_db.modulators).filter(m => m.toLowerCase().includes(modulatorSearch.toLowerCase())).map(m => (
                        <div key={m} className="px-3.5 py-2 text-sm text-slate-700 hover:bg-blue-50/70 hover:text-blue-700 cursor-pointer font-medium transition-colors" onMouseDown={() => {
                          setFormData({...formData, modulator_name: m});
                          setModulatorSearch(m);
                        }}>{m}</div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <InputGroup label="Volume" unit="mL" val={formData.modulator_volume} k="modulator_volume" s={setFormData} d={formData} placeholder="0" />
                  <InputGroup label="Concentration" unit="%" val={formData.modulator_concentration} k="modulator_concentration" s={setFormData} d={formData} placeholder="100.0" />
                </div>
              </div>

              {/* 4. Metal */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_124px] gap-3 items-end pt-1">
                <div className="space-y-1.5 relative">
                  <Label className="text-xs font-medium text-slate-600 ml-0.5">4. Metal Name</Label>
                  <div className="relative flex items-center group rounded-xl border border-slate-200/90 bg-white focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10 hover:border-slate-300 shadow-xs transition-all h-10 px-3 gap-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 group-focus-within:text-blue-600 transition-colors shrink-0 pointer-events-none" />
                    <Input 
                      placeholder="Search metal salt..." 
                      value={metalSearch} 
                      onFocus={handleDropdownFocus(() => {
                        setShowMetalList(true);
                        setShowSolventList(false);
                        setShowAdditiveList(false);
                        setShowModulatorList(false);
                        setShowSmilesDropdown(false);
                      })}
                      onBlur={handleDropdownBlur(() => setShowMetalList(false))} 
                      onChange={(e) => {
                        setMetalSearch(e.target.value);
                        setFormData({...formData, metal_name: e.target.value});
                      }} 
                      className="h-full flex-1 min-w-0 border-0 bg-transparent p-0 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus-visible:ring-0 focus-visible:border-0 shadow-none no-scroll-jump" 
                    />
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100/90 shrink-0 pointer-events-none">Metal</span>
                  </div>
                  {showMetalList && price_db.metals && (
                    <div className="absolute z-50 w-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/10 max-h-52 overflow-y-auto py-1">
                      {Object.keys(price_db.metals).filter(m => m.toLowerCase().includes(metalSearch.toLowerCase())).map(m => (
                        <div key={m} className="px-3.5 py-2 text-sm text-slate-700 hover:bg-blue-50/70 hover:text-blue-700 cursor-pointer font-medium transition-colors" onMouseDown={() => {
                          setFormData({...formData, metal_name: m});
                          setMetalSearch(m);
                        }}>{m}</div>
                      ))}
                    </div>
                  )}
                </div>
                <InputGroup label="Mass" unit="mg" val={formData.metal_mass} k="metal_mass" s={setFormData} d={formData} placeholder="0" />
              </div>

              {/* 5. SMILES & Auto-filled Linker Name */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="space-y-1.5 relative">
                  <Label className="text-xs font-medium text-slate-600 ml-0.5">5. Linker SMILES</Label>
                  <div className="relative flex items-center group rounded-xl border border-slate-200/90 bg-white focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10 hover:border-slate-300 shadow-xs transition-all h-10 px-3 gap-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 group-focus-within:text-blue-600 transition-colors shrink-0 pointer-events-none" />
                    <Input 
                      placeholder="Search or select SMILES..." 
                      value={formData.smiles} 
                      onFocus={handleDropdownFocus(() => {
                        setShowSmilesDropdown(true);
                        setShowSolventList(false);
                        setShowAdditiveList(false);
                        setShowModulatorList(false);
                        setShowMetalList(false);
                      })}
                      onBlur={handleDropdownBlur(() => setShowSmilesDropdown(false))}
                      onChange={(e) => setFormData({...formData, smiles: e.target.value})} 
                      className="h-full flex-1 min-w-0 border-0 bg-transparent p-0 font-mono text-[12.5px] text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus-visible:ring-0 focus-visible:border-0 shadow-none no-scroll-jump" 
                    />
                  </div>
                  
                  {/* Dropdown SMILES List */}
                  {showSmilesDropdown && smilesMapping && Object.keys(smilesMapping).length > 0 && (
                    <div className="absolute z-50 w-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/12 max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {Object.entries(smilesMapping)
                        .filter(([smiles, data]: [string, any]) => {
                          const searchTerm = formData.smiles.toLowerCase();
                          if (!searchTerm) return true;
                          return smiles.toLowerCase().includes(searchTerm) || 
                                 data.linker_name?.toLowerCase().includes(searchTerm) ||
                                 data.name1?.toLowerCase().includes(searchTerm) ||
                                 data.cas1?.toLowerCase().includes(searchTerm);
                        })
                        .map(([smiles, data]: [string, any]) => (
                          <div 
                            key={smiles} 
                            className="px-4 py-3 hover:bg-blue-50/60 cursor-pointer transition-colors group"
                            onMouseDown={() => setFormData({...formData, smiles: smiles})}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <div 
                                  className="text-[13px] font-semibold font-mono text-slate-900 mb-1 overflow-hidden relative"
                                  onMouseEnter={(e) => {
                                    const textEl = e.currentTarget.querySelector<HTMLElement>('.marquee-text');
                                    if (!textEl) return;
                                    if (!textEl) return;
                                    const containerWidth = e.currentTarget.clientWidth;
                                    const textWidth = textEl.scrollWidth;
                                    
                                    if (textWidth > containerWidth) {
                                      const scrollDistance = textWidth - containerWidth + 20;
                                      textEl.style.transform = `translateX(-${scrollDistance}px)`;
                                      textEl.style.transition = `transform ${Math.max(3, scrollDistance / 30)}s linear`;
                                    }
                                  }}
                                  onMouseLeave={(e) => {
                                    const textEl = e.currentTarget.querySelector<HTMLElement>('.marquee-text');
                                    if (!textEl) return;
                                    if (!textEl) return;
                                    textEl.style.transform = 'translateX(0)';
                                    textEl.style.transition = 'transform 0.5s ease-out';
                                  }}
                                >
                                  <div className="marquee-text whitespace-nowrap">
                                    {smiles}
                                  </div>
                                </div>
                                <div 
                                  className="text-xs font-medium text-blue-600 mb-1 overflow-hidden relative"
                                  onMouseEnter={(e) => {
                                    const textEl = e.currentTarget.querySelector<HTMLElement>('.marquee-text');
                                    if (!textEl) return;
                                    if (!textEl) return;
                                    const containerWidth = e.currentTarget.clientWidth;
                                    const textWidth = textEl.scrollWidth;
                                    
                                    if (textWidth > containerWidth) {
                                      const scrollDistance = textWidth - containerWidth + 20;
                                      textEl.style.transform = `translateX(-${scrollDistance}px)`;
                                      textEl.style.transition = `transform ${Math.max(3, scrollDistance / 30)}s linear`;
                                    }
                                  }}
                                  onMouseLeave={(e) => {
                                    const textEl = e.currentTarget.querySelector<HTMLElement>('.marquee-text');
                                    if (!textEl) return;
                                    if (!textEl) return;
                                    textEl.style.transform = 'translateX(0)';
                                    textEl.style.transition = 'transform 0.5s ease-out';
                                  }}
                                >
                                  <div className="marquee-text whitespace-nowrap">
                                    {data.name1 || "Unknown Name"}
                                  </div>
                                </div>
                                <div className="text-[11px] font-mono text-slate-500">
                                  CAS: {data.cas1 || "N/A"}
                                </div>
                              </div>
                              {data.price_eur_per_g !== null && data.price_eur_per_g !== undefined && (
                                <div className="text-[11px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-md whitespace-nowrap">
                                  ${(data.price_eur_per_g * 1.15).toFixed(2)}/g
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      {Object.entries(smilesMapping).filter(([smiles, data]: [string, any]) => {
                        const searchTerm = formData.smiles.toLowerCase();
                        if (!searchTerm) return false;
                        return smiles.toLowerCase().includes(searchTerm) || 
                               data.linker_name?.toLowerCase().includes(searchTerm) ||
                               data.name1?.toLowerCase().includes(searchTerm) ||
                               data.cas1?.toLowerCase().includes(searchTerm);
                      }).length === 0 && formData.smiles && (
                        <div className="px-4 py-5 text-sm text-slate-400 text-center">
                          No matching SMILES found
                        </div>
                      )}
                      {!formData.smiles && (
                        <div className="px-4 py-2.5 text-[11px] font-medium text-slate-500 text-center bg-slate-50/80">
                          Showing all {Object.keys(smilesMapping).length} SMILES entries
                        </div>
                      )}
                    </div>
                  )}
                </div>
                
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_124px] gap-3 items-end">
                  <div className="space-y-1.5 min-w-0">
                    <Label className="text-xs font-medium text-slate-500 ml-0.5">Linker Name (Auto-filled)</Label>
                    <div 
                      className="h-10 rounded-xl border border-slate-200/80 bg-slate-50/90 text-slate-600 font-medium text-[13px] cursor-default flex items-center px-3 overflow-hidden relative"
                      onMouseEnter={(e) => {
                        const textEl = e.currentTarget.querySelector<HTMLElement>('.marquee-text');
                        if (!textEl) return;
                        const containerWidth = e.currentTarget.clientWidth - 24;
                        const textWidth = textEl.scrollWidth;
                        
                        if (textWidth > containerWidth) {
                          const scrollDistance = textWidth - containerWidth + 20;
                          textEl.style.transform = `translateX(-${scrollDistance}px)`;
                          textEl.style.transition = `transform ${Math.max(3, scrollDistance / 30)}s linear`;
                        }
                      }}
                      onMouseLeave={(e) => {
                        const textEl = e.currentTarget.querySelector<HTMLElement>('.marquee-text');
                        if (!textEl) return;
                        textEl.style.transform = 'translateX(0)';
                        textEl.style.transition = 'transform 0.5s ease-out';
                      }}
                    >
                      <div className="marquee-text whitespace-nowrap">
                        {formData.linker_name || "Auto-filled from SMILES..."}
                      </div>
                    </div>
                  </div>
                  <InputGroup label="Mass" unit="mg" val={formData.linker_mass} k="linker_mass" s={setFormData} d={formData} placeholder="0" />
                </div>
              </div>

              {/* 6, 9, 10: Reaction Output & Conditions */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <InputGroup icon={<Scale className="w-3.5 h-3.5"/>} label="6. Product Mass" unit="mg" val={formData.product_mass} k="product_mass" s={setFormData} d={formData} placeholder="0" />
                <div className="grid grid-cols-2 gap-3">
                  <InputGroup icon={<Clock className="w-3.5 h-3.5"/>} label="9. Time" unit="h" val={formData.reaction_time} k="reaction_time" s={setFormData} d={formData} placeholder="0" />
                  <InputGroup icon={<Thermometer className="w-3.5 h-3.5"/>} label="10. Temp" unit="°C" val={formData.temperature} k="temperature" s={setFormData} d={formData} placeholder="0" />
                </div>
              </div>
            </div>
          </div>

          {/* CARD 03: STRUCTURE FILES */}
          <div className="surface-card rounded-2xl p-5 space-y-4">
            <SectionHeader 
              step="03" 
              icon={<FlaskConical className="w-4 h-4" />} 
              text="Structure Files" 
              subtitle="Upload .xyz coordinates for xTB analysis"
            />
            
            <div className="space-y-3.5">
              {/* Free Linker XYZ Upload */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Free Linker (XYZ)
                  </Label>
                  {freeLinkerFile && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200/70 px-2 py-0.5 rounded-full">
                      <CheckCircle2 className="w-3 h-3" /> Loaded
                    </span>
                  )}
                </div>
                <div 
                  className={`group relative overflow-hidden border-[1.5px] border-dashed rounded-xl p-4 cursor-pointer transition-all duration-200 ${
                    freeLinkerFile 
                      ? 'border-blue-400 bg-blue-50/50' 
                      : dragOver.free 
                      ? 'border-blue-500 bg-blue-50 ring-4 ring-blue-500/10' 
                      : 'border-slate-300/90 bg-slate-50/50 hover:border-blue-400 hover:bg-blue-50/30'
                  }`}
                  onDragOver={(e) => handleDragOver(e, 'free')}
                  onDragLeave={(e) => handleDragLeave(e, 'free')}
                  onDrop={(e) => handleDrop(e, 'free')}
                >
                  <div className="flex items-center gap-3.5 pointer-events-none relative z-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      freeLinkerFile ? 'bg-blue-600 text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-500 group-hover:text-blue-600 group-hover:border-blue-200'
                    }`}>
                      <Upload className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-800 truncate">
                        {freeLinkerFile ? freeLinkerFile.name : "Upload free linker .xyz"}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Optimized free linker · Click or drag file
                      </p>
                    </div>
                  </div>
                  <input 
                    id="free-xyz-upload" 
                    type="file" 
                    className="absolute inset-0 opacity-0 cursor-pointer z-10" 
                    accept=".xyz" 
                    onChange={(e) => {
                      console.log('Free linker file selected:', e.target.files?.[0]);
                      setFreeLinkerFile(e.target.files?.[0] || null);
                    }} 
                  />
                </div>
              </div>
              
              {/* Embedded Linker XYZ Upload */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Embedded Linker (XYZ)
                  </Label>
                  {embeddedLinkerFile && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full">
                      <CheckCircle2 className="w-3 h-3" /> Loaded
                    </span>
                  )}
                </div>
                <div 
                  className={`group relative overflow-hidden border-[1.5px] border-dashed rounded-xl p-4 cursor-pointer transition-all duration-200 ${
                    embeddedLinkerFile 
                      ? 'border-emerald-400 bg-emerald-50/50' 
                      : dragOver.embedded 
                      ? 'border-emerald-500 bg-emerald-50 ring-4 ring-emerald-500/10' 
                      : 'border-slate-300/90 bg-slate-50/50 hover:border-emerald-400 hover:bg-emerald-50/30'
                  }`}
                  onDragOver={(e) => handleDragOver(e, 'embedded')}
                  onDragLeave={(e) => handleDragLeave(e, 'embedded')}
                  onDrop={(e) => handleDrop(e, 'embedded')}
                >
                  <div className="flex items-center gap-3.5 pointer-events-none relative z-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      embeddedLinkerFile ? 'bg-emerald-600 text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-500 group-hover:text-emerald-600 group-hover:border-emerald-200'
                    }`}>
                      <Upload className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-800 truncate">
                        {embeddedLinkerFile ? embeddedLinkerFile.name : "Upload embedded linker .xyz"}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Extracted from MOF · For conformational ΔE
                      </p>
                    </div>
                  </div>
                  <input 
                    id="embedded-xyz-upload" 
                    type="file" 
                    className="absolute inset-0 opacity-0 cursor-pointer z-10" 
                    accept=".xyz" 
                    onChange={(e) => {
                      console.log('Embedded linker file selected:', e.target.files?.[0]);
                      setEmbeddedLinkerFile(e.target.files?.[0] || null);
                    }} 
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: ANALYTICAL RESULTS DASHBOARD */}
        <section className="space-y-6 min-w-0 animate-in fade-in slide-in-from-bottom-3 duration-500">
          
          {/* HERO SCREENING VERDICT CARD */}
          <header className="surface-card rounded-2xl overflow-hidden relative">
            {/* Top Status Accent / Loading Bar */}
            {(loadingStates.costEnergy || loadingStates.structure) ? (
              <div className="h-1 w-full bg-gradient-to-r from-blue-500 via-sky-400 to-blue-600 animate-shimmer-bar" />
            ) : (
              <div className={`h-1 w-full transition-colors duration-500 ${
                (structureResults.conformational_energy_kcal <= 250 && structureResults.conformational_energy_kcal > 0)
                  ? 'bg-emerald-500'
                  : 'bg-rose-500'
              }`} />
            )}

            <div className="p-6 sm:p-7 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-5">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-blue-50 border border-blue-200/70 flex items-center justify-center">
                    <Activity className="w-3.5 h-3.5 text-blue-600" />
                  </div>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                    Screening Result
                  </span>
                </div>

                <h1 className={`font-heading text-3xl sm:text-4xl font-extrabold tracking-tight transition-colors duration-300 ${
                  loadingStates.costEnergy || loadingStates.structure
                    ? 'text-blue-600'
                    : (structureResults.conformational_energy_kcal <= 250 && structureResults.conformational_energy_kcal > 0)
                      ? 'text-emerald-600'
                      : 'text-rose-600'
                }`}>
                  {loadingStates.costEnergy || loadingStates.structure ? (
                    <span className="inline-flex items-center gap-2.5">
                      <Loader2 className="w-7 h-7 animate-spin" />
                      Analyzing...
                    </span>
                  ) : (structureResults.conformational_energy_kcal <= 250 && structureResults.conformational_energy_kcal > 0) ? "Feasible" : "Rejected"}
                </h1>

                <p className={`text-sm font-medium flex items-center gap-1.5 ${
                  loadingStates.costEnergy || loadingStates.structure
                    ? 'text-slate-600'
                    : (structureResults.conformational_energy_kcal <= 250 && structureResults.conformational_energy_kcal > 0)
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                }`}>
                  {loadingStates.costEnergy || loadingStates.structure ? (
                    <span>Running computational screening pipeline...</span>
                  ) : (structureResults.conformational_energy_kcal <= 250 && structureResults.conformational_energy_kcal > 0) ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Structure meets stability criteria</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>Structure stability criteria not met</span>
                    </>
                  )}
                </p>
              </div>

              {/* Right Status Indicators */}
              <div className="flex flex-wrap sm:flex-col items-start sm:items-end gap-2 shrink-0">
                <div className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 border text-xs font-semibold tracking-wide ${
                  (structureResults.conformational_energy_kcal <= 250 && structureResults.conformational_energy_kcal > 0)
                    ? 'bg-emerald-50 border-emerald-200/80 text-emerald-700'
                    : 'bg-rose-50 border-rose-200/80 text-rose-700'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${
                    (structureResults.conformational_energy_kcal <= 250 && structureResults.conformational_energy_kcal > 0)
                      ? 'bg-emerald-500'
                      : 'bg-rose-500'
                  }`} />
                  <span className="font-mono">
                    {(structureResults.conformational_energy_kcal <= 250 && structureResults.conformational_energy_kcal > 0)
                      ? 'PASS' : 'FAIL'}
                  </span>
                </div>

                {structureResults.structure_status && (
                  <Badge className={`px-3 py-1 text-xs font-medium rounded-lg border shadow-none ${
                    structureResults.conformational_energy_kcal <= 50
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                      : structureResults.conformational_energy_kcal <= 85
                      ? 'bg-blue-50 text-blue-700 border-blue-200/80'
                      : structureResults.conformational_energy_kcal <= 250
                      ? 'bg-amber-50 text-amber-700 border-amber-200/80'
                      : 'bg-rose-50 text-rose-700 border-rose-200/80'
                  }`}>
                    {loadingStates.structure ? (
                      <div className="flex items-center gap-1.5">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Analyzing...</span>
                      </div>
                    ) : structureResults.structure_status}
                  </Badge>
                )}
              </div>
            </div>
          </header>

          {/* SECTION 1: HYDROGEN METRICS */}
          <div className="surface-card rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-4 pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600">
                  <Activity className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="font-heading text-sm font-bold text-slate-900 tracking-tight">
                    Hydrogen Metrics
                  </h3>
                  <p className="text-[11px] text-slate-500">Real-time DOE working capacity estimation</p>
                </div>
              </div>
              <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                hydrogenMetrics.doe_feasible
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200/80'
                  : 'text-rose-700 bg-rose-50 border-rose-200/80'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${hydrogenMetrics.doe_feasible ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                {hydrogenMetrics.doe_feasible ? 'FEASIBLE' : 'NOT FEASIBLE'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ResultBox label="Working Uptake Gravimetric" val={hydrogenMetrics.gravimetric_h2.toFixed(3)} unit="wt%" target="5.5" targetSign="≥" ok={hydrogenMetrics.gravimetric_h2 >= 5.5} />
              <ResultBox label="Working Uptake Volumetric" val={hydrogenMetrics.volumetric_h2.toFixed(3)} unit="g/L" target="40" targetSign="≥" ok={hydrogenMetrics.volumetric_h2 >= 40} />
            </div>
          </div>

          {/* SECTION 2: ECONOMIC ANALYSIS */}
          <div className="surface-card rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-4 pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-emerald-600">
                  <DollarSign className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="font-heading text-sm font-bold text-slate-900 tracking-tight">
                    Economic Analysis
                  </h3>
                  <p className="text-[11px] text-slate-500">Material synthesis & hydrogen storage cost breakdown</p>
                </div>
              </div>
              {loadingStates.costEnergy ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-blue-700 font-semibold bg-blue-50 border border-blue-200/80 px-2.5 py-1 rounded-full">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  CALCULATING
                </span>
              ) : (
                <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                  ((Number(dynamicCosts.mof_cost) >= 0 && Number(dynamicCosts.mof_cost) <= 30) && 
                   (Number(dynamicCosts.storage_cost) >= 0 && Number(dynamicCosts.storage_cost) <= 300))
                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200/80'
                    : 'text-rose-700 bg-rose-50 border-rose-200/80'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${
                    ((Number(dynamicCosts.mof_cost) >= 0 && Number(dynamicCosts.mof_cost) <= 30) && 
                     (Number(dynamicCosts.storage_cost) >= 0 && Number(dynamicCosts.storage_cost) <= 300))
                      ? 'bg-emerald-500' : 'bg-rose-500'
                  }`} />
                  {((Number(dynamicCosts.mof_cost) >= 0 && Number(dynamicCosts.mof_cost) <= 30) && 
                    (Number(dynamicCosts.storage_cost) >= 0 && Number(dynamicCosts.storage_cost) <= 300))
                    ? 'FEASIBLE' : 'NOT FEASIBLE'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ResultBox icon={<DollarSign className="w-4 h-4"/>} label="MOF Production Cost" val={dynamicCosts.mof_cost} unit="USD/kg" target="30" ok={Number(dynamicCosts.mof_cost) >= 0 && Number(dynamicCosts.mof_cost) <= 30} />
              <ResultBox icon={<DollarSign className="w-4 h-4"/>} label="Hydrogen Storage Cost" val={dynamicCosts.storage_cost} unit="USD/kg H2" target="300" ok={Number(dynamicCosts.storage_cost) >= 0 && Number(dynamicCosts.storage_cost) <= 300} />
            </div>
          </div>

          {/* SECTION 3: ENERGY SYNTHESIS */}
          <div className="surface-card rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-4 pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200/70 flex items-center justify-center text-amber-600">
                  <Zap className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="font-heading text-sm font-bold text-slate-900 tracking-tight">
                    Energy Synthesis
                  </h3>
                  <p className="text-[11px] text-slate-500">Sensible heat contributions & total thermal budget</p>
                </div>
              </div>
              {loadingStates.costEnergy && (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-blue-700 font-semibold bg-blue-50 border border-blue-200/80 px-2.5 py-1 rounded-full">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  CALCULATING
                </span>
              )}
            </div>

            {/* Table Energi Sensible */}
            <div className="rounded-xl border border-slate-200/90 overflow-hidden bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-slate-50/90 border-b border-slate-200/80 text-slate-500">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold text-[11px] uppercase tracking-wider border-r border-slate-200/80" rowSpan={2}>
                        Cp Linker 1<br/>
                        <span className="text-[10px] font-medium text-slate-400 normal-case font-mono">(J/mol·K)</span>
                      </th>
                      <th scope="col" className="px-4 py-2 font-semibold text-[11px] uppercase tracking-wider text-center" colSpan={6}>
                        Energi Sensible (J)
                      </th>
                    </tr>
                    <tr className="bg-slate-50/60 text-[11px] border-t border-slate-200/80">
                      <th scope="col" className="px-3.5 py-2 font-semibold text-right text-slate-500">Solvent</th>
                      <th scope="col" className="px-3.5 py-2 font-semibold text-right text-slate-500">Additive</th>
                      <th scope="col" className="px-3.5 py-2 font-semibold text-right text-slate-500">Modulator</th>
                      <th scope="col" className="px-3.5 py-2 font-semibold text-right text-slate-500">Metal</th>
                      <th scope="col" className="px-3.5 py-2 font-semibold text-right text-slate-500">Linker</th>
                      <th scope="col" className="px-4 py-2 font-semibold text-right text-blue-700 bg-blue-50/60">Total Sensible</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    <tr className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5 font-mono text-[13px] font-medium text-slate-700 tabular-nums border-r border-slate-100">
                        {costEnergyResults.cp_linker.toFixed(2)}
                      </td>
                      <td className="px-3.5 py-3.5 font-mono text-[13px] text-slate-800 text-right tabular-nums">
                        {costEnergyResults.e_sensible_solvent.toFixed(2)}
                      </td>
                      <td className="px-3.5 py-3.5 font-mono text-[13px] text-slate-800 text-right tabular-nums">
                        {costEnergyResults.e_sensible_additive.toFixed(2)}
                      </td>
                      <td className="px-3.5 py-3.5 font-mono text-[13px] text-slate-800 text-right tabular-nums">
                        {costEnergyResults.e_sensible_modulator.toFixed(2)}
                      </td>
                      <td className="px-3.5 py-3.5 font-mono text-[13px] text-slate-800 text-right tabular-nums">
                        {costEnergyResults.e_sensible_metal.toFixed(2)}
                      </td>
                      <td className="px-3.5 py-3.5 font-mono text-[13px] text-slate-800 text-right tabular-nums">
                        {costEnergyResults.e_sensible_linker.toFixed(2)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[13px] font-bold text-blue-700 text-right tabular-nums bg-blue-50/40">
                        {costEnergyResults.e_sensible_total.toFixed(2)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Energy Metric Boxes */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <EconMiniCard icon={<Zap className="w-3.5 h-3.5 text-amber-600" />} accent="bg-amber-50 border-amber-200/70" label="Q Heat" val={costEnergyResults.q_energy.toFixed(5)} unit="MJ" />
              <EconMiniCard icon={<AlertTriangle className="w-3.5 h-3.5 text-orange-600" />} accent="bg-orange-50 border-orange-200/70" label="Q Loss" val={costEnergyResults.q_loss.toFixed(5)} unit="MJ" />
              <EconMiniCard icon={<Activity className="w-3.5 h-3.5 text-blue-600" />} accent="bg-blue-50 border-blue-200/70" label="E Stirr" val={costEnergyResults.e_stirr.toFixed(5)} unit="MJ" />
              <EconMiniCard icon={<Zap className="w-3.5 h-3.5 text-emerald-600" />} accent="bg-emerald-50 border-emerald-200/70" label="E Tot" val={costEnergyResults.e_tot.toFixed(5)} unit="MJ" />
            </div>
          </div>

          {/* SECTION 4: STRUCTURE ANALYSIS (xTB) */}
          <div className="surface-card rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-700">
                  <FlaskConical className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="font-heading text-sm font-bold text-slate-900 tracking-tight">
                    Structure Analysis (xTB)
                  </h3>
                  <p className="text-[11px] text-slate-500">Quantum-level conformational stability & geometry strain</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                  structureResults.xtb_available
                    ? 'bg-slate-50 text-slate-700 border-slate-200/80'
                    : 'bg-amber-50 text-amber-700 border-amber-200/80'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${structureResults.xtb_available ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  xTB {structureResults.xtb_available ? 'Ready' : 'Unavailable'}
                </span>

                {loadingStates.structure ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-blue-700 font-semibold bg-blue-50 border border-blue-200/80 px-2.5 py-1 rounded-full">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    ANALYZING
                  </span>
                ) : (
                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                    structureResults.conformational_energy_kcal <= 250
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200/80'
                      : 'text-rose-700 bg-rose-50 border-rose-200/80'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${structureResults.conformational_energy_kcal <= 250 ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                    {structureResults.conformational_energy_kcal <= 250 ? 'FEASIBLE' : 'NOT FEASIBLE'}
                  </span>
                )}
              </div>
            </div>

            {/* Structure Status Strip */}
            {structureResults.structure_status && (
              <div className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-medium ${
                structureResults.structure_feasible === true
                  ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200/70'
                  : structureResults.structure_feasible === false
                  ? 'bg-rose-50/70 text-rose-800 border-rose-200/70'
                  : 'bg-slate-50/90 text-slate-600 border-slate-200/80'
              }`}>
                <div className="flex items-center gap-2">
                  {loadingStates.structure ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  ) : structureResults.structure_feasible === true ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : structureResults.structure_feasible === false ? (
                    <XCircle className="w-3.5 h-3.5 text-rose-600" />
                  ) : (
                    <Info className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span>{loadingStates.structure ? "Analyzing structure..." : structureResults.structure_status}</span>
                </div>
              </div>
            )}

            {/* Stability Interpretation Card - Based on ΔE */}
            {(freeLinkerFile || embeddedLinkerFile) && structureResults.conformational_energy_kcal > 0 && (
              <div className={`p-5 rounded-xl border transition-all ${
                structureResults.conformational_energy_kcal <= 50
                  ? 'bg-emerald-50/50 border-emerald-200/90'
                  : structureResults.conformational_energy_kcal <= 85
                  ? 'bg-blue-50/50 border-blue-200/90'
                  : structureResults.conformational_energy_kcal <= 250
                  ? 'bg-amber-50/50 border-amber-200/90'
                  : 'bg-rose-50/50 border-rose-200/90'
              }`}>
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2">
                    {structureResults.conformational_energy_kcal <= 50 && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                    {structureResults.conformational_energy_kcal > 50 && structureResults.conformational_energy_kcal <= 85 && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                    {structureResults.conformational_energy_kcal > 85 && structureResults.conformational_energy_kcal <= 250 && <AlertTriangle className="w-4 h-4 text-amber-600" />}
                    {structureResults.conformational_energy_kcal > 250 && <XCircle className="w-4 h-4 text-rose-600" />}
                    <span className={
                      structureResults.conformational_energy_kcal <= 50
                        ? 'text-emerald-800'
                        : structureResults.conformational_energy_kcal <= 85
                        ? 'text-blue-800'
                        : structureResults.conformational_energy_kcal <= 250
                        ? 'text-amber-800'
                        : 'text-rose-800'
                    }>
                      Stability Assessment
                    </span>
                  </h4>
                  <Badge className={`text-xs font-semibold rounded-full px-2.5 py-0.5 border shadow-none ${
                    structureResults.conformational_energy_kcal <= 50
                      ? 'bg-emerald-100/80 text-emerald-800 border-emerald-200'
                      : structureResults.conformational_energy_kcal <= 85
                      ? 'bg-blue-100/80 text-blue-800 border-blue-200'
                      : structureResults.conformational_energy_kcal <= 250
                      ? 'bg-amber-100/80 text-amber-800 border-amber-200'
                      : 'bg-rose-100/80 text-rose-800 border-rose-200'
                  }`}>
                    {structureResults.conformational_energy_kcal <= 50
                      ? 'Very Stable'
                      : structureResults.conformational_energy_kcal <= 85
                      ? 'Stable'
                      : structureResults.conformational_energy_kcal <= 250
                      ? 'Less Stable'
                      : 'Unstable'}
                  </Badge>
                </div>

                <div className="space-y-3">
                  <div className="flex items-baseline gap-2">
                    <span className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
                      structureResults.conformational_energy_kcal <= 50
                        ? 'text-emerald-900'
                        : structureResults.conformational_energy_kcal <= 85
                        ? 'text-blue-900'
                        : structureResults.conformational_energy_kcal <= 250
                        ? 'text-amber-900'
                        : 'text-rose-900'
                    }`}>
                      ΔE = {structureResults.conformational_energy_kcal.toFixed(2)}
                    </span>
                    <span className="text-sm font-medium text-slate-500">kcal/mol</span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600">
                    {structureResults.conformational_energy_kcal <= 50
                      ? 'Low conformational energy indicates excellent linker adaptability within the MOF framework. Structure is very stable and feasible for synthesis.'
                      : structureResults.conformational_energy_kcal <= 85
                      ? 'Moderate conformational energy shows good linker adaptation. Structure is stable with high synthesis feasibility.'
                      : structureResults.conformational_energy_kcal <= 250
                      ? 'High conformational energy indicates strain on the linker. Structure is less stable, synthesis requires special optimization conditions.'
                      : 'Very high conformational energy shows significant linker distortion. Structure is unstable, synthesis is extremely challenging or not feasible.'}
                  </p>

                  {/* Calibrated Visual Scale */}
                  <div className="pt-2">
                    <div className="relative h-2 bg-gradient-to-r from-emerald-400 via-blue-400 via-amber-400 to-rose-500 rounded-full">
                      <div 
                        className="absolute -top-1 w-1.5 h-4 bg-slate-900 rounded-full ring-2 ring-white shadow-sm transition-all duration-300"
                        style={{
                          left: `calc(${Math.min(100, Math.max(0, (structureResults.conformational_energy_kcal / 300) * 100))}% - 3px)`
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] font-mono font-medium text-slate-500 mt-2">
                      <span>0</span>
                      <span>50</span>
                      <span>85</span>
                      <span>250</span>
                      <span>300+</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 4 Output xTB Metric Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* 1. Conformational Energy */}
              <div className={`p-5 rounded-xl border bg-white transition-all hover:shadow-sm ${
                structureResults.conformational_energy_kcal <= 50
                  ? 'border-emerald-200/80'
                  : structureResults.conformational_energy_kcal <= 85
                  ? 'border-blue-200/80'
                  : structureResults.conformational_energy_kcal <= 250
                  ? 'border-amber-200/80'
                  : 'border-rose-200/80'
              }`}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500">Conformational Energy</span>
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                    structureResults.conformational_energy_kcal <= 50
                      ? 'bg-emerald-50 text-emerald-600'
                      : structureResults.conformational_energy_kcal <= 85
                      ? 'bg-blue-50 text-blue-600'
                      : structureResults.conformational_energy_kcal <= 250
                      ? 'bg-amber-50 text-amber-600'
                      : 'bg-rose-50 text-rose-600'
                  }`}>
                    <Zap className="w-3.5 h-3.5" />
                  </div>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className={`text-2xl sm:text-[28px] font-bold font-mono tabular-nums tracking-tight ${
                    structureResults.conformational_energy_kcal <= 50
                      ? 'text-emerald-700'
                      : structureResults.conformational_energy_kcal <= 85
                      ? 'text-blue-700'
                      : structureResults.conformational_energy_kcal <= 250
                      ? 'text-amber-700'
                      : 'text-rose-700'
                  }`}>
                    {structureResults.conformational_energy_kcal.toFixed(1)}
                  </span>
                  <span className="text-xs font-medium text-slate-400">kcal/mol</span>
                </div>
              </div>

              {/* 2. RMSD Final */}
              <div className={`p-5 rounded-xl border bg-white transition-all hover:shadow-sm ${
                structureResults.rmsd_final_angstrom <= 0.7
                  ? 'border-emerald-200/80'
                  : 'border-rose-200/80'
              }`}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500">RMSD Final</span>
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                    structureResults.rmsd_final_angstrom <= 0.7
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-rose-50 text-rose-600'
                  }`}>
                    <Activity className="w-3.5 h-3.5" />
                  </div>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className={`text-2xl sm:text-[28px] font-bold font-mono tabular-nums tracking-tight ${
                    structureResults.rmsd_final_angstrom <= 0.7 ? 'text-slate-900' : 'text-rose-600'
                  }`}>
                    {structureResults.rmsd_final_angstrom.toFixed(4)}
                  </span>
                  <span className="text-xs font-medium text-slate-400">Å</span>
                </div>
                <p className={`text-[11px] mt-2 font-medium ${
                  structureResults.rmsd_final_angstrom <= 0.7 ? 'text-emerald-700' : 'text-rose-600'
                }`}>
                  {structureResults.rmsd_final_angstrom <= 0.7
                    ? '≤ 0.7 Å · Good structural alignment'
                    : '> 0.7 Å · Poor structural alignment'}
                </p>
              </div>

              {/* 3. ME Δ Length */}
              <div className="p-5 rounded-xl border border-slate-200/80 bg-white transition-all hover:shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500">ME Δ Length</span>
                  <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Box className="w-3.5 h-3.5" />
                  </div>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums tracking-tight text-slate-900">
                    {structureResults.me_delta_length_angstrom < 0
                      ? structureResults.me_delta_length_angstrom.toFixed(6)
                      : structureResults.me_delta_length_angstrom.toFixed(6)}
                  </span>
                  <span className="text-xs font-medium text-slate-400">Å</span>
                </div>
                <p className="text-[11px] mt-2 font-medium text-emerald-700">
                  {structureResults.me_delta_length_angstrom < 0
                    ? '-0.1 (bond shortening)'
                    : structureResults.me_delta_length_angstrom > 0
                    ? '+0.7 (bond elongation)'
                    : '0.0 (no change)'}
                </p>
              </div>

              {/* 4. ME Δ Angle */}
              <div className="p-5 rounded-xl border border-slate-200/80 bg-white transition-all hover:shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500">ME Δ Angle</span>
                  <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Thermometer className="w-3.5 h-3.5" />
                  </div>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums tracking-tight text-slate-900">
                    {structureResults.me_delta_angle_deg < 0
                      ? structureResults.me_delta_angle_deg.toFixed(4)
                      : structureResults.me_delta_angle_deg.toFixed(4)}
                  </span>
                  <span className="text-xs font-medium text-slate-400">deg</span>
                </div>
                <p className="text-[11px] mt-2 font-medium text-emerald-700">
                  {structureResults.me_delta_angle_deg < 0
                    ? '-0.3 (angle narrowing)'
                    : structureResults.me_delta_angle_deg > 0
                    ? '+0.2 (angle widening)'
                    : '0.0 (no change)'}
                </p>
              </div>
            </div>
          </div>

          {/* SECTION 5: 3D LINKER STRUCTURE VISUALIZATION (TWO XYZ FILES) */}
          {(structureResults.free_structure || structureResults.embedded_structure) && (
            <div className="surface-card rounded-2xl p-6 animate-in fade-in slide-in-from-bottom-3 duration-500">
              <LinkerStructureViewer
                freeStructure={structureResults.free_structure}
                embeddedStructure={structureResults.embedded_structure}
                uploadMode={structureResults.upload_mode || 'none'}
                loading={loadingStates.structure}
              />
            </div>
          )}

          {/* SECTION 6: 3D MOF UNIT CELL VISUALIZATION (FROM CIF) */}
          {structure3D && (
            <div className="surface-card rounded-2xl p-6 space-y-5 animate-in fade-in slide-in-from-bottom-3 duration-500">
              <div className="flex items-center justify-between gap-4 pb-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600">
                    <Box className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h3 className="font-heading text-sm font-bold text-slate-900 tracking-tight">
                      3D MOF Structure
                    </h3>
                    <p className="text-[11px] text-slate-500">Interactive crystal unit cell visualization</p>
                  </div>
                </div>
                {loading3D ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-blue-700 font-semibold bg-blue-50 border border-blue-200/80 px-2.5 py-1 rounded-full">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    LOADING
                  </span>
                ) : (
                  <Badge className="bg-slate-100 text-slate-700 border border-slate-200/80 font-medium text-[11px] px-2.5 py-0.5 rounded-full shadow-none">
                    Interactive View
                  </Badge>
                )}
              </div>

              {/* Crystal Info Metric Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">Formula</span>
                    <Database className="w-3.5 h-3.5 text-blue-600" />
                  </div>
                  <div className="text-sm sm:text-base font-mono font-bold text-slate-900 break-all">
                    {structure3D.formula || 'N/A'}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">Atoms</span>
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  </div>
                  <div className="text-xl sm:text-2xl font-mono font-bold text-slate-900 tabular-nums">
                    {structure3D.structure_3d?.atoms?.length || 0}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">Cell a</span>
                    <Box className="w-3.5 h-3.5 text-emerald-600" />
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-xl sm:text-2xl font-mono font-bold text-slate-900 tabular-nums">
                      {structure3D.cell_params?.a?.toFixed(2) || 'N/A'}
                    </span>
                    <span className="text-xs font-medium text-slate-400">Å</span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">Volume</span>
                    <Scale className="w-3.5 h-3.5 text-amber-600" />
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-xl sm:text-2xl font-mono font-bold text-slate-900 tabular-nums">
                      {structure3D.cell_params
                        ? (structure3D.cell_params.a * structure3D.cell_params.b * structure3D.cell_params.c).toFixed(0)
                        : 'N/A'}
                    </span>
                    <span className="text-xs font-medium text-slate-400">Å³</span>
                  </div>
                </div>
              </div>

              {/* 3D Viewport */}
              <div className="relative rounded-xl border border-slate-200/90 overflow-hidden bg-white" style={{ height: '480px' }}>
                {structure3D.cif_content ? (
                  <MOF3DViewer 
                    cifContent={structure3D.cif_content}
                    style={{ width: '100%', height: '100%' }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-8 bg-slate-50/50">
                    <div className="text-center space-y-3">
                      <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
                      <p className="text-sm font-medium text-slate-600">Loading CIF content...</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
      
      {/* About Modal */}
      {showAbout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="relative w-full max-w-3xl bg-white rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden flex flex-col max-h-[86vh] animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 sm:px-7 py-5 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-slate-50 border border-slate-200/80 p-1.5 flex items-center justify-center shrink-0">
                  <img 
                    src="/triaxismof.svg" 
                    alt="TRIAXIS-MOF Logo" 
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <h2 className="font-heading text-xl font-bold tracking-tight text-slate-900">TRIAXIS-MOF</h2>
                  <p className="text-xs sm:text-sm text-slate-500">Triple-Modality Analytics for Explainable, Integrated Screening</p>
                </div>
              </div>
              <button 
                onClick={(e) => {
                  e.preventDefault();
                  setShowAbout(false);
                }}
                aria-label="Close modal"
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            {/* Modal Content */}
            <div className="p-6 sm:p-7 overflow-y-auto space-y-6">
              <p className="text-[15px] leading-relaxed text-slate-600">
                <strong className="font-semibold text-slate-900">TRIAXIS-MOF</strong> (Triple-Modality Analytics for Explainable, Integrated Screening of Metal–Organic Frameworks) 
                is an integrated, data-driven screening platform designed to identify high-performance MOF materials for industrial 
                hydrogen storage applications.
              </p>
              
              <div className="bg-blue-50/70 border border-blue-200/70 p-5 rounded-xl">
                <h3 className="font-heading text-sm font-bold text-blue-950 mb-1.5">Database Coverage</h3>
                <p className="text-sm leading-relaxed text-blue-900/80">
                  Built on a comprehensive database of <strong className="font-semibold text-blue-950">98,694 CoRE-MOF</strong>, more than <strong className="font-semibold text-blue-950">500 SynMOF</strong> and 
                  <strong className="font-semibold text-blue-950"> MOF DB-BAM</strong> structures, ensuring extensive material coverage and reliable predictions.
                </p>
              </div>
              
              <div className="space-y-3">
                <h3 className="font-heading text-sm font-bold text-slate-900">Three Core Analytical Pillars</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div className="bg-slate-50/70 border border-slate-200/80 p-4 rounded-xl space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 bg-emerald-100/80 text-emerald-700 rounded-lg flex items-center justify-center font-mono font-bold text-xs">
                        01
                      </div>
                      <h4 className="font-heading font-semibold text-sm text-slate-900">White-box ML</h4>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Interpretable machine learning for transparent performance prediction with full explainability.
                    </p>
                  </div>
                  
                  <div className="bg-slate-50/70 border border-slate-200/80 p-4 rounded-xl space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 bg-blue-100/80 text-blue-700 rounded-lg flex items-center justify-center font-mono font-bold text-xs">
                        02
                      </div>
                      <h4 className="font-heading font-semibold text-sm text-slate-900">Energy Evaluation</h4>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Synthesis energy assessment for comprehensive economic feasibility analysis.
                    </p>
                  </div>
                  
                  <div className="bg-slate-50/70 border border-slate-200/80 p-4 rounded-xl space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 bg-indigo-100/80 text-indigo-700 rounded-lg flex items-center justify-center font-mono font-bold text-xs">
                        03
                      </div>
                      <h4 className="font-heading font-semibold text-sm text-slate-900">DFT Validation</h4>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Quantum-level density functional theory analysis for stability validation.
                    </p>
                  </div>
                </div>
              </div>
              
              <div className="bg-slate-50 border border-slate-200/80 p-5 rounded-xl space-y-2.5">
                <h3 className="font-heading text-sm font-bold text-slate-900">Unified Decision Pipeline</h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  These three modalities are unified into a single explainable and physically consistent decision pipeline, 
                  ensuring transparency, scientific rigor, and full auditability.
                </p>
                <p className="text-sm leading-relaxed text-slate-600">
                  <strong className="font-semibold text-slate-900">TRIAXIS-MOF</strong> generates robust material fingerprints, interpretable predictions, and 
                  quantum-validated stability insights, accelerating the discovery of hydrogen storage materials that are 
                  both technically viable and economically competitive.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* Footer */}
      <footer className="mt-10 border-t border-slate-200/80 bg-white/70">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-heading font-semibold text-slate-700">TRIAXIS-MOF</span>
            <span className="text-slate-300">·</span>
            <span>Insightful MOF Screening Platform</span>
          </div>
          <p>&copy; 2026 TRIAXIS-MOF. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}

// --- SUB-COMPONENTS ---
function SectionHeader({ step, icon, text, subtitle }: any) {
  return (
    <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200/70 text-blue-600 flex items-center justify-center shrink-0">
          {icon}
        </div>
        <div>
          <h3 className="font-heading text-sm font-bold text-slate-900 tracking-tight leading-tight">
            {text}
          </h3>
          {subtitle && (
            <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
          )}
        </div>
      </div>
      {step && (
        <span className="font-mono text-[11px] font-semibold text-slate-400 bg-slate-50 border border-slate-200/80 px-2 py-0.5 rounded-md">
          {step}
        </span>
      )}
    </div>
  );
}

function InputGroup({ icon, label, unit, val, k, s, d, placeholder }: any) {
  return (
    <div className="space-y-1.5 min-w-0">
      <Label className="text-xs font-medium text-slate-600 ml-0.5 block truncate">{label}</Label>
      <div className="flex items-center gap-1.5 h-10 px-3 rounded-xl border border-slate-200/90 bg-white focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10 hover:border-slate-300 shadow-xs transition-all group">
        {icon && (
          <div className="text-slate-400 group-focus-within:text-blue-600 transition-colors shrink-0 pointer-events-none">
            {icon}
          </div>
        )}
        <Input 
          type="number" 
          step="any"
          placeholder={placeholder || "0"}
          value={val} 
          onChange={(e) => s({...d, [k]: e.target.value})} 
          className="h-full flex-1 min-w-0 border-0 bg-transparent p-0 font-mono text-[13.5px] font-medium text-slate-900 tabular-nums placeholder:text-slate-400 focus-visible:ring-0 focus-visible:border-0 shadow-none no-scroll-jump" 
        />
        {unit && (
          <span className="px-1.5 py-0.5 bg-slate-100/90 text-[10.5px] font-mono font-medium text-slate-500 rounded-md shrink-0 pointer-events-none select-none">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}

function ResultBox({ icon, label, val, unit, target, targetSign = "≤", ok }: any) {
  return (
    <div className={`p-5 rounded-xl border bg-slate-50/40 hover:bg-white transition-all duration-200 hover:shadow-xs flex justify-between items-start gap-4 ${
      ok ? 'border-slate-200/85' : 'border-rose-200/85 bg-rose-50/20'
    }`}>
      <div className="space-y-2 min-w-0">
        <p className="text-xs font-semibold text-slate-500 tracking-tight">{label}</p>
        <div className="flex items-baseline gap-1.5 flex-wrap">
          <span className={`text-2xl sm:text-[30px] font-bold font-mono tabular-nums tracking-tight leading-none ${
            ok ? 'text-slate-900' : 'text-rose-600'
          }`}>
            {val}
          </span>
          <span className="text-xs font-medium text-slate-400">{unit}</span>
        </div>
        <div className="flex items-center gap-2 pt-0.5 flex-wrap">
          <span className="text-[11px] font-medium text-slate-500">
            Target: <span className="font-mono text-slate-700">{target ? `${targetSign} ${target}` : ''}</span> {unit}
          </span>
          {ok ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 text-[11px] font-semibold bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3" />
              Pass
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-rose-700 text-[11px] font-semibold bg-rose-50 border border-rose-200/70 px-2 py-0.5 rounded-full">
              <XCircle className="w-3 h-3" />
              Fail
            </span>
          )}
        </div>
      </div>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
        ok
          ? 'bg-white text-slate-600 border-slate-200/80 shadow-xs'
          : 'bg-rose-50 text-rose-600 border-rose-200/80'
      }`}>
        {icon ? icon : (ok ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <XCircle className="w-5 h-5 text-rose-600" />)}
      </div>
    </div>
  );
}

function EconMiniCard({ icon, accent, label, val, unit }: any) {
  return (
    <div className="bg-slate-50/60 hover:bg-white p-4 rounded-xl border border-slate-200/80 transition-all duration-200 hover:shadow-xs space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-500">{label}</span>
        <div className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${accent || 'bg-white border-slate-200/80'}`}>
          {icon}
        </div>
      </div>
      <div className="flex items-baseline gap-1.5">
        <p className="text-lg font-bold tracking-tight text-slate-900 font-mono tabular-nums">
          {val}
        </p>
        <p className="text-[11px] font-medium text-slate-400">
          {unit}
        </p>
      </div>
    </div>
  );
}