import { describe, expect, it } from 'vitest';
import { inspectDicomFile } from './dicomInspect';

function buildDicomBuffer({
  transferSyntax = '1.2.840.10008.1.2.1',
  rows = 2,
  columns = 2,
  includePixelData = true,
}: {
  transferSyntax?: string;
  rows?: number;
  columns?: number;
  includePixelData?: boolean;
}) {
  const parts: number[] = [];
  const pushBytes = (bytes: number[]) => parts.push(...bytes);
  const pushAscii = (str: string) => pushBytes(Array.from(str).map((c) => c.charCodeAt(0)));
  const pushU16 = (val: number) => pushBytes([val & 0xff, (val >> 8) & 0xff]);
  const pushU32 = (val: number) => pushBytes([val & 0xff, (val >> 8) & 0xff, (val >> 16) & 0xff, (val >> 24) & 0xff]);

  // 128-byte preamble + DICM
  for (let i = 0; i < 128; i += 1) parts.push(0);
  pushAscii('DICM');

  const addShortTag = (group: number, elem: number, vr: string, bytes: number[]) => {
    pushU16(group);
    pushU16(elem);
    pushAscii(vr);
    pushU16(bytes.length);
    pushBytes(bytes);
  };

  // Transfer Syntax UID (0002,0010)
  addShortTag(0x0002, 0x0010, 'UI', Array.from(transferSyntax).map((c) => c.charCodeAt(0)));
  // Modality (0008,0060)
  addShortTag(0x0008, 0x0060, 'CS', Array.from('CR').map((c) => c.charCodeAt(0)));
  // Simulated PHI tag (0010,0010) - must be ignored safely
  addShortTag(0x0010, 0x0010, 'PN', Array.from('DOE^JOHN').map((c) => c.charCodeAt(0)));
  // Rows (0028,0010) & Columns (0028,0011)
  addShortTag(0x0028, 0x0010, 'US', [rows & 0xff, (rows >> 8) & 0xff]);
  addShortTag(0x0028, 0x0011, 'US', [columns & 0xff, (columns >> 8) & 0xff]);

  if (includePixelData) {
    pushU16(0x7fe0);
    pushU16(0x0010);
    pushAscii('OB');
    pushU16(0); // reserved
    const pxCount = rows * columns;
    pushU32(pxCount);
    for (let i = 0; i < pxCount; i += 1) parts.push((i * 50) & 0xff);
  }

  return new Uint8Array(parts);
}

describe('inspectDicomFile', () => {
  it('rejects non-DICOM files safely', async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'bad.dcm', { type: 'application/dicom' });
    const result = await inspectDicomFile(file);
    expect(result.isDicom).toBe(false);
    expect(result.supportedForInference).toBe(false);
    expect(result.notice).toMatch(/missing DICM header/i);
  });

  it('rejects compressed transfer syntaxes cleanly', async () => {
    const buffer = buildDicomBuffer({ transferSyntax: '1.2.840.10008.1.2.4.90' });
    const file = new File([buffer], 'compressed.dcm', { type: 'application/dicom' });
    const result = await inspectDicomFile(file);
    expect(result.isDicom).toBe(true);
    expect(result.supportedForInference).toBe(false);
    expect(result.transferSyntaxUid).toBe('1.2.840.10008.1.2.4.90');
    expect(result.notice).toMatch(/uncompressed Explicit VR Little Endian/i);
  });

  it('parses uncompressed explicit VR DICOM imaging geometry without retaining patient PHI', async () => {
    const buffer = buildDicomBuffer({ rows: 4, columns: 4 });
    const file = new File([buffer], 'valid.dcm', { type: 'application/dicom' });
    const result = await inspectDicomFile(file);
    expect(result.isDicom).toBe(true);
    expect(result.modality).toBe('CR');
    expect(result.rows).toBe(4);
    expect(result.columns).toBe(4);
    // Patient name 'DOE^JOHN' must never appear anywhere in notice or returned fields
    expect(JSON.stringify(result)).not.toContain('DOE');
  });
});
