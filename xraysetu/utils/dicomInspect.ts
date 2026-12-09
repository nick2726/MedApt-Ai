/**
 * Pure-TypeScript read-only DICOM Part-10 metadata inspector.
 * Inspects non-identifying imaging parameters locally in the browser.
 * Never connects to external PACS servers or stores patient-identifying headers.
 */

export interface DicomInspectionResult {
  isDicom: boolean;
  supportedForInference: boolean;
  modality?: string;
  rows?: number;
  columns?: number;
  transferSyntaxUid?: string;
  photometricInterpretation?: string;
  bitsAllocated?: number;
  convertedPngFile?: File;
  notice: string;
}

const UNCOMPRESSED_EXPLICIT_LE = '1.2.840.10008.1.2.1';

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && start + i < bytes.length; i += 1) {
    const code = bytes[start + i];
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
  }
  return out.trim();
}

async function readFileBuffer(file: File): Promise<ArrayBuffer | null> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result instanceof ArrayBuffer ? reader.result : null);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(file);
    });
  }
  if (typeof Response !== 'undefined') {
    return new Response(file).arrayBuffer();
  }
  return null;
}

export async function inspectDicomFile(file: File): Promise<DicomInspectionResult> {
  const buffer = await readFileBuffer(file);
  if (!buffer) {
    return {
      isDicom: false,
      supportedForInference: false,
      notice: 'Browser does not support binary buffer inspection.',
    };
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 136 || readAscii(bytes, 128, 4) !== 'DICM') {
    return {
      isDicom: false,
      supportedForInference: false,
      notice: 'File is not a DICOM Part-10 container (missing DICM header).',
    };
  }

  const view = new DataView(buffer);
  let pos = 132;
  let modality = 'Unspecified';
  let transferSyntaxUid = '';
  let photometricInterpretation = '';
  let rows = 0;
  let columns = 0;
  let bitsAllocated = 8;
  let pixelDataOffset = -1;
  let pixelDataLength = 0;

  // Bounded explicit-VR scan omitting patient-identifying group 0x0010 completely
  while (pos + 8 <= bytes.length) {
    const group = view.getUint16(pos, true);
    const element = view.getUint16(pos + 2, true);
    const vr = readAscii(bytes, pos + 4, 2);
    const longVr = vr === 'OB' || vr === 'OW' || vr === 'OF' || vr === 'SQ' || vr === 'UT' || vr === 'UN';
    let length = 0;
    let valStart = pos + 8;

    if (longVr) {
      if (pos + 12 > bytes.length) break;
      length = view.getUint32(pos + 8, true);
      valStart = pos + 12;
    } else {
      length = view.getUint16(pos + 6, true);
    }

    if (length === 0xffffffff || valStart + length > bytes.length) break;

    if (group === 0x0002 && element === 0x0010) transferSyntaxUid = readAscii(bytes, valStart, length).replace(/\0/g, '');
    if (group === 0x0008 && element === 0x0060) modality = readAscii(bytes, valStart, length);
    if (group === 0x0028 && element === 0x0004) photometricInterpretation = readAscii(bytes, valStart, length);
    if (group === 0x0028 && element === 0x0010 && length >= 2) rows = view.getUint16(valStart, true);
    if (group === 0x0028 && element === 0x0011 && length >= 2) columns = view.getUint16(valStart, true);
    if (group === 0x0028 && element === 0x0100 && length >= 2) bitsAllocated = view.getUint16(valStart, true);
    if (group === 0x7fe0 && element === 0x0010) {
      pixelDataOffset = valStart;
      pixelDataLength = length;
      break;
    }

    pos = valStart + length;
  }

  const supportedSyntax = !transferSyntaxUid || transferSyntaxUid === UNCOMPRESSED_EXPLICIT_LE;
  if (!supportedSyntax || pixelDataOffset < 0 || !rows || !columns || rows > 4096 || columns > 4096) {
    return {
      isDicom: true,
      supportedForInference: false,
      modality,
      rows: rows || undefined,
      columns: columns || undefined,
      transferSyntaxUid: transferSyntaxUid || 'Unknown',
      photometricInterpretation: photometricInterpretation || undefined,
      bitsAllocated,
      notice:
        'DICOM Part-10 metadata extracted locally (PHI tags omitted). Only uncompressed Explicit VR Little Endian pixel data can be rendered to PNG in-browser; convert compressed transfer syntaxes externally.',
    };
  }

  // Safely render uncompressed grayscale matrix onto an offscreen canvas -> PNG File
  try {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = columns;
      canvas.height = rows;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const imgData = ctx.createImageData(columns, rows);
        const total = rows * columns;
        const invertMonochrome = photometricInterpretation === 'MONOCHROME1';
        let maxVal = bitsAllocated === 16 ? 1 : 255;
        if (bitsAllocated === 16) {
          for (let i = 0; i < total && pixelDataOffset + i * 2 + 1 < bytes.length; i += 1) {
            const v = view.getUint16(pixelDataOffset + i * 2, true);
            if (v > maxVal) maxVal = v;
          }
        }
        for (let i = 0; i < total; i += 1) {
          let lum = 0;
          if (bitsAllocated === 16 && pixelDataOffset + i * 2 + 1 < bytes.length) {
            lum = Math.round((view.getUint16(pixelDataOffset + i * 2, true) / Math.max(1, maxVal)) * 255);
          } else if (pixelDataOffset + i < bytes.length && i < pixelDataLength) {
            lum = bytes[pixelDataOffset + i];
          }
          if (invertMonochrome) lum = 255 - lum;
          const idx = i * 4;
          imgData.data[idx] = lum;
          imgData.data[idx + 1] = lum;
          imgData.data[idx + 2] = lum;
          imgData.data[idx + 3] = 255;
        }
        ctx.putImageData(imgData, 0, 0);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
          const pngFile = new File([blob], `${file.name.replace(/\.[^.]+$/, '')}_converted.png`, { type: 'image/png' });
          return {
            isDicom: true,
            supportedForInference: true,
            modality,
            rows,
            columns,
            transferSyntaxUid: transferSyntaxUid || UNCOMPRESSED_EXPLICIT_LE,
            photometricInterpretation,
            bitsAllocated,
            convertedPngFile: pngFile,
            notice: `Converted uncompressed ${modality} DICOM (${columns}×${rows}) to local lossless PNG with PHI tags stripped.`,
          };
        }
      }
    }
  } catch {
    /* fallback cleanly below */
  }

  return {
    isDicom: true,
    supportedForInference: false,
    modality,
    rows,
    columns,
    transferSyntaxUid,
    notice: 'DICOM detected; unable to decode pixel matrix in this browser environment.',
  };
}
