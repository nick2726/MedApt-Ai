'use client';

import React from 'react';

interface RedBloodCellSpec {
  id: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotate: number;
  opacity: number;
}

const RED_BLOOD_CELLS: RedBloodCellSpec[] = [
  { id: 'rbc-1', cx: 110, cy: 130, rx: 34, ry: 26, rotate: -18, opacity: 0.72 },
  { id: 'rbc-2', cx: 175, cy: 190, rx: 24, ry: 18, rotate: 28, opacity: 0.52 },
  { id: 'rbc-3', cx: 68, cy: 235, rx: 20, ry: 15, rotate: -40, opacity: 0.44 },
  { id: 'rbc-4', cx: 1290, cy: 520, rx: 38, ry: 28, rotate: 22, opacity: 0.65 },
  { id: 'rbc-5', cx: 1210, cy: 605, rx: 26, ry: 20, rotate: -26, opacity: 0.5 },
  { id: 'rbc-6', cx: 1350, cy: 645, rx: 21, ry: 16, rotate: 12, opacity: 0.4 },
  { id: 'rbc-7', cx: 150, cy: 690, rx: 32, ry: 24, rotate: 16, opacity: 0.54 },
  { id: 'rbc-8', cx: 225, cy: 755, rx: 20, ry: 15, rotate: -32, opacity: 0.42 },
];

const HELIX_PERIOD = 140;

function buildHelixGeometry(count: number, amplitude: number, stepY: number) {
  const rungs = Array.from({ length: count }, (_, idx) => {
    const y = idx * stepY;
    const phase = (y / HELIX_PERIOD) * Math.PI * 2;
    const offset = Number((Math.sin(phase) * amplitude).toFixed(2));
    return {
      y,
      xA: Number((amplitude + offset).toFixed(2)),
      xB: Number((amplitude - offset).toFixed(2)),
    };
  });

  const sampleStep = 10;
  const totalHeight = Math.max(0, (count - 1) * stepY);
  const pathAParts: string[] = [];
  const pathBParts: string[] = [];
  for (let y = 0; y <= totalHeight; y += sampleStep) {
    const phase = (y / HELIX_PERIOD) * Math.PI * 2;
    const offset = Math.sin(phase) * amplitude;
    const xA = (amplitude + offset).toFixed(2);
    const xB = (amplitude - offset).toFixed(2);
    const cmd = y === 0 ? 'M' : 'L';
    pathAParts.push(`${cmd}${xA} ${y}`);
    pathBParts.push(`${cmd}${xB} ${y}`);
  }

  return {
    rungs,
    pathA: pathAParts.join(' '),
    pathB: pathBParts.join(' '),
  };
}

const TOP_HELIX = buildHelixGeometry(14, 24, 34);
const BOTTOM_HELIX = buildHelixGeometry(9, 18, 30);

export function BiomedicalHeroBackdrop() {
  return (
    <div
      aria-hidden="true"
      data-testid="biomedical-backdrop"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Subtle ambient healthcare glow */}
      <div
        className="absolute -left-24 -top-24 h-96 w-96 rounded-full opacity-20 blur-3xl dark:opacity-25"
        style={{
          background:
            'radial-gradient(circle, rgba(239,68,68,0.28) 0%, rgba(37,99,235,0.16) 55%, transparent 75%)',
        }}
      />
      <div
        className="absolute -right-24 top-12 h-[28rem] w-[28rem] rounded-full opacity-25 blur-3xl dark:opacity-30"
        style={{
          background:
            'radial-gradient(circle, rgba(37,99,235,0.32) 0%, rgba(6,182,212,0.18) 55%, transparent 75%)',
        }}
      />

      {/* Delicate Cellular Tissue / Alveolar Mesh + RBCs + DNA Helix */}
      <svg
        viewBox="0 0 1440 820"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full opacity-[0.26] dark:opacity-[0.34]"
      >
        <defs>
          {/* Cellular epithelial tissue tessellation */}
          <pattern id="medadapt-tissue-mesh" width="120" height="104" patternUnits="userSpaceOnUse">
            <path
              d="M30 0 L90 0 L120 52 L90 104 L30 104 L0 52 Z"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.11"
              strokeWidth="1"
            />
            <path
              d="M35 12 C56 6, 82 10, 102 32 C112 46, 106 72, 86 88 C66 98, 36 94, 20 74 C8 54, 14 22, 35 12 Z"
              fill="none"
              stroke="#38bdf8"
              strokeOpacity="0.14"
              strokeWidth="0.9"
            />
            <circle cx="60" cy="52" r="5" fill="#60a5fa" fillOpacity="0.16" />
            <circle cx="60" cy="52" r="10" fill="none" stroke="#60a5fa" strokeOpacity="0.11" strokeWidth="0.8" />
          </pattern>

          {/* Soft vignette mask so foreground copy keeps clean readability */}
          <radialGradient id="medadapt-edge-mask" cx="50%" cy="46%" r="65%">
            <stop offset="28%" stopColor="white" stopOpacity="0.32" />
            <stop offset="80%" stopColor="white" stopOpacity="0.95" />
            <stop offset="100%" stopColor="white" stopOpacity="1" />
          </radialGradient>

          <mask id="medadapt-subtle-mask">
            <rect width="1440" height="820" fill="url(#medadapt-edge-mask)" />
          </mask>

          {/* Biconcave erythrocyte (Red Blood Cell) shading */}
          <radialGradient id="medadapt-rbc-fill" cx="42%" cy="38%" r="62%">
            <stop offset="0%" stopColor="#fca5a5" stopOpacity="0.24" />
            <stop offset="38%" stopColor="#dc2626" stopOpacity="0.14" />
            <stop offset="76%" stopColor="#ef4444" stopOpacity="0.52" />
            <stop offset="100%" stopColor="#991b1b" stopOpacity="0.28" />
          </radialGradient>

          <linearGradient id="medadapt-dna-a" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.4" />
          </linearGradient>
          <linearGradient id="medadapt-dna-b" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.75" />
          </linearGradient>
        </defs>

        {/* Tissue cellular layer */}
        <rect
          width="1440"
          height="820"
          fill="url(#medadapt-tissue-mesh)"
          mask="url(#medadapt-subtle-mask)"
          className="text-slate-500 dark:text-slate-400"
        />

        {/* DNA Double Helix Strand (Top-Right Perimeter) */}
        <g transform="translate(1180, -15) rotate(24)" opacity="0.72">
          <path
            d={TOP_HELIX.pathA}
            fill="none"
            stroke="url(#medadapt-dna-a)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={TOP_HELIX.pathB}
            fill="none"
            stroke="url(#medadapt-dna-b)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {TOP_HELIX.rungs.map((rung) => (
            <g key={`dna-top-${rung.y}`}>
              <line
                x1={rung.xA}
                y1={rung.y}
                x2={rung.xB}
                y2={rung.y}
                stroke="#93c5fd"
                strokeOpacity="0.48"
                strokeWidth="1.4"
              />
              <circle cx={rung.xA} cy={rung.y} r="2.6" fill="#60a5fa" fillOpacity="0.72" />
              <circle cx={rung.xB} cy={rung.y} r="2.6" fill="#22d3ee" fillOpacity="0.68" />
            </g>
          ))}
        </g>

        {/* Secondary DNA Helix Fragment (Bottom-Left) */}
        <g transform="translate(55, 445) rotate(-22)" opacity="0.52">
          <path
            d={BOTTOM_HELIX.pathA}
            fill="none"
            stroke="url(#medadapt-dna-a)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={BOTTOM_HELIX.pathB}
            fill="none"
            stroke="url(#medadapt-dna-b)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {BOTTOM_HELIX.rungs.map((rung) => (
            <line
              key={`dna-bot-${rung.y}`}
              x1={rung.xA}
              y1={rung.y}
              x2={rung.xB}
              y2={rung.y}
              stroke="#93c5fd"
              strokeOpacity="0.42"
              strokeWidth="1.2"
            />
          ))}
        </g>

        {/* Biconcave Red Blood Cells (Erythrocytes) */}
        {RED_BLOOD_CELLS.map((cell) => (
          <g
            key={cell.id}
            transform={`translate(${cell.cx}, ${cell.cy}) rotate(${cell.rotate})`}
            opacity={cell.opacity}
          >
            <ellipse
              cx="0"
              cy="0"
              rx={cell.rx}
              ry={cell.ry}
              fill="url(#medadapt-rbc-fill)"
              stroke="#f87171"
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
            {/* Inner biconcave pallor dimple */}
            <ellipse
              cx="0"
              cy="0"
              rx={cell.rx * 0.48}
              ry={cell.ry * 0.44}
              fill="none"
              stroke="#fecaca"
              strokeOpacity="0.28"
              strokeWidth="1.4"
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function TissueSectionPattern() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none opacity-[0.16] dark:opacity-[0.22]"
    >
      <svg viewBox="0 0 1440 520" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
        <defs>
          <pattern id="medadapt-section-cells" width="96" height="96" patternUnits="userSpaceOnUse">
            <circle
              cx="48"
              cy="48"
              r="34"
              fill="none"
              stroke="#64748b"
              strokeOpacity="0.2"
              strokeWidth="0.9"
            />
            <circle cx="48" cy="48" r="6" fill="#3b82f6" fillOpacity="0.14" />
            <path
              d="M0 48 Q24 28, 48 14 Q72 28, 96 48 Q72 68, 48 82 Q24 68, 0 48 Z"
              fill="none"
              stroke="#38bdf8"
              strokeOpacity="0.14"
              strokeWidth="0.8"
            />
          </pattern>
        </defs>
        <rect width="1440" height="520" fill="url(#medadapt-section-cells)" />
      </svg>
    </div>
  );
}
