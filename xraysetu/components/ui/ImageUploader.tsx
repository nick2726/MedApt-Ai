'use client';

import { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { FileCheck2, Upload, X } from 'lucide-react';
import { DicomInspectionResult, inspectDicomFile } from '@/utils/dicomInspect';

interface XRayImage {
  file: File;
  preview: string;
}

interface ImageUploaderProps {
  onImageSelect: (image: XRayImage | null) => void;
  className?: string;
  maxSizeMB?: number;
  disabled?: boolean;
}

async function hasSupportedImageSignature(file: File): Promise<boolean> {
  if (typeof file.slice !== 'function' || typeof File.prototype.arrayBuffer !== 'function') {
    return true;
  }
  try {
    const buffer = await file.slice(0, 8).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 4) return false;
    const isPng =
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    return isPng || isJpeg;
  } catch {
    return true;
  }
}

const ImageUploader: React.FC<ImageUploaderProps> = ({
  onImageSelect,
  className = '',
  maxSizeMB = 10,
  disabled = false,
}) => {
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dicomInfo, setDicomInfo] = useState<DicomInspectionResult | null>(null);
  const [fileMeta, setFileMeta] = useState<{ name: string; sizeKb: string } | null>(null);

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      setError(null);
      setDicomInfo(null);

      const file = acceptedFiles[0];
      if (!file) return;

      const maxSize = maxSizeMB * 1024 * 1024;
      if (file.size > maxSize) {
        setError(`File is too large. Maximum size is ${maxSizeMB}MB.`);
        return;
      }

      const isDicomName = /\.dcm$/i.test(file.name) || file.type === 'application/dicom';
      if (isDicomName) {
        const dicom = await inspectDicomFile(file);
        setDicomInfo(dicom);
        if (!dicom.isDicom || !dicom.supportedForInference || !dicom.convertedPngFile) {
          setError(dicom.notice);
          onImageSelect(null);
          return;
        }
        const objectUrl = URL.createObjectURL(dicom.convertedPngFile);
        setPreview((previous) => {
          if (previous) URL.revokeObjectURL(previous);
          return objectUrl;
        });
        setFileMeta({ name: dicom.convertedPngFile.name, sizeKb: `${(dicom.convertedPngFile.size / 1024).toFixed(1)} KB` });
        onImageSelect({ file: dicom.convertedPngFile, preview: objectUrl });
        return;
      }

      const validTypes = ['image/jpeg', 'image/jpg', 'image/png'];
      if (!validTypes.includes(file.type)) {
        setError('Please upload a valid image file (JPG, JPEG, PNG, or uncompressed Part-10 DICOM .dcm)');
        return;
      }

      const validSignature = await hasSupportedImageSignature(file);
      if (!validSignature) {
        setError('File content does not match a valid PNG or JPEG image.');
        onImageSelect(null);
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      setPreview((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return objectUrl;
      });
      setFileMeta({ name: file.name, sizeKb: `${(file.size / 1024).toFixed(1)} KB` });

      onImageSelect({ file, preview: objectUrl });
    },
    [onImageSelect, maxSizeMB]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: (files) => {
      void onDrop(files);
    },
    accept: {
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'application/dicom': ['.dcm'],
    },
    maxFiles: 1,
    multiple: false,
    disabled,
  });

  const clearImage = () => {
    if (preview) {
      URL.revokeObjectURL(preview);
    }
    setPreview(null);
    setDicomInfo(null);
    setFileMeta(null);
    setError(null);
    onImageSelect(null);
  };

  return (
    <div className={`w-full max-w-[600px] mx-auto ${className}`}>
      {!preview ? (
        <div
          {...getRootProps()}
          className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
            isDragActive
              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
              : disabled
              ? 'border-gray-500 bg-gray-100 dark:bg-gray-800/50 cursor-not-allowed'
              : 'border-gray-300 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-600'
          }`}
        >
          <input {...getInputProps()} />
          <div className="flex flex-col items-center justify-center space-y-3">
            <Upload className={`h-12 w-12 ${disabled ? 'text-gray-500' : 'text-gray-400 dark:text-gray-500'}`} />
            <div className={`${disabled ? 'text-gray-500' : 'text-gray-600 dark:text-gray-400'}`}>
              {isDragActive ? (
                <p>Drop the X-ray image here...</p>
              ) : (
                <>
                  <p className="font-medium">
                    {disabled ? 'Image uploading is disabled' : 'Drag & drop an X-ray image here'}
                  </p>
                  {!disabled && <p className="text-sm mt-1">or click to select a file</p>}
                </>
              )}
            </div>
            <p className="text-xs muted-copy">
              Supported formats: JPG, JPEG, PNG, and local uncompressed Part-10 DICOM (.dcm) preview (Max {maxSizeMB}MB)
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="relative">
            <div className="absolute top-2 right-2 z-10">
              <button
                type="button"
                onClick={clearImage}
                className="p-1.5 bg-slate-900/85 hover:bg-slate-800 rounded-full text-white transition-colors border border-slate-700"
                aria-label="Remove image"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="relative rounded-lg overflow-hidden border border-[var(--border)] bg-slate-950">
              <div className="aspect-square w-full relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={preview}
                  alt="X-ray preview"
                  className="w-full h-full object-contain"
                />
              </div>
            </div>
          </div>
          {fileMeta && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <FileCheck2 className="h-3.5 w-3.5 text-emerald-400" />
                {fileMeta.name} ({fileMeta.sizeKb})
              </span>
              {dicomInfo && (
                <span className="text-sky-400">
                  DICOM converted ({dicomInfo.modality}, {dicomInfo.columns}×{dicomInfo.rows})
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md" role="alert">
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        </div>
      )}
    </div>
  );
};

export default ImageUploader;
