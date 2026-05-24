import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { useAppContext } from '../App';
import { uploadFiles } from '../services/api';
import { WizardStep, ColumnMapping } from '../types';
import LoadingSpinner from '../components/common/LoadingSpinner';
import StatCard from '../components/common/StatCard';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle,
  AlertTriangle,
  ChevronRight,
  X,
  BarChart2,
  Calendar,
  Package,
  Database,
} from 'lucide-react';
import { formatDateRange, formatNumber, formatPercent } from '../utils/formatters';

const STANDARD_FIELDS = [
  'sku_id',
  'date',
  'quantity',
  'revenue',
  'channel',
  'category',
  'region',
  'store_id',
  'price',
  'promo_flag',
  'cost',
  'stock_level',
  'lead_time',
  'unmapped',
];

const REQUIRED_FIELDS = ['sku_id', 'date', 'quantity'];

const DATA_TYPE_COLORS: Record<string, string> = {
  date: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
  string: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
  int: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  float: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
  boolean: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  unknown: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
};

export default function Stage1Upload() {
  const { state, dispatch, goToStep } = useAppContext();
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [columnMappings, setColumnMappings] = useState<ColumnMapping[]>([]);

  const uploadData = state.uploadData;

  const onDrop = useCallback((accepted: File[]) => {
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.name));
      return [...prev, ...accepted.filter((f) => !existing.has(f.name))];
    });
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'text/csv': ['.csv'],
      'application/vnd.ms-excel': ['.xls'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
    },
    multiple: true,
  });

  const removeFile = (name: string) => {
    setFiles((prev) => prev.filter((f) => f.name !== name));
  };

  const handleUpload = async () => {
    if (!files.length) {
      toast.error('Please add at least one file to upload.');
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    try {
      const result = await uploadFiles(files, setUploadProgress);
      dispatch({ type: 'SET_SESSION', payload: result.session_id });
      dispatch({ type: 'SET_UPLOAD_DATA', payload: result });
      setColumnMappings(result.column_mapping);
      toast.success(`Uploaded successfully — ${result.total_rows.toLocaleString()} rows detected.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleMappingChange = (index: number, newField: string) => {
    setColumnMappings((prev) =>
      prev.map((m, i) => (i === index ? { ...m, mapped_field: newField } : m))
    );
  };

  const missingRequired = REQUIRED_FIELDS.filter(
    (field) => !columnMappings.some((m) => m.mapped_field === field)
  );

  const canProceed = uploadData !== null && missingRequired.length === 0;

  const handleProceed = () => {
    dispatch({ type: 'SET_STEP', payload: WizardStep.CLEAN });
    goToStep(WizardStep.CLEAN);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8 animate-fade-in">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-white mb-1">Upload & Map Data</h1>
        <p className="text-slate-400 text-sm">
          Upload your sales data files. Supports CSV and Excel formats. Multiple files are merged automatically.
        </p>
      </div>

      {/* Drop zone */}
      <div
        {...getRootProps()}
        className={clsx(
          'border-2 border-dashed rounded-2xl p-10 flex flex-col items-center gap-4 cursor-pointer transition-all duration-200',
          isDragActive
            ? 'border-primary-400 bg-primary-500/5 scale-[1.01]'
            : 'border-slate-600 hover:border-slate-500 hover:bg-slate-800/30'
        )}
      >
        <input {...getInputProps()} />
        <div className={clsx(
          'w-16 h-16 rounded-2xl flex items-center justify-center transition-colors',
          isDragActive ? 'bg-primary-500/20' : 'bg-slate-700/50'
        )}>
          <Upload className={clsx('w-7 h-7', isDragActive ? 'text-primary-400' : 'text-slate-400')} />
        </div>
        <div className="text-center">
          <p className="text-base font-medium text-slate-200">
            {isDragActive ? 'Drop files here…' : 'Drag & drop files here'}
          </p>
          <p className="text-sm text-slate-500 mt-1">or click to browse — CSV, XLS, XLSX supported</p>
        </div>
      </div>

      {/* File list */}
      {files.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-slate-300">Files queued ({files.length})</h3>
          <div className="space-y-1.5">
            {files.map((file) => (
              <div
                key={file.name}
                className="flex items-center gap-3 px-3 py-2 bg-slate-800 rounded-lg border border-slate-700"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span className="text-sm text-slate-200 flex-1 truncate">{file.name}</span>
                <span className="text-xs text-slate-500">{(file.size / 1024).toFixed(1)} KB</span>
                <button
                  onClick={(e) => { e.stopPropagation(); removeFile(file.name); }}
                  className="text-slate-500 hover:text-red-400 transition-colors p-0.5 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <button
            onClick={handleUpload}
            disabled={uploading}
            className="btn-primary w-full mt-3 justify-center"
          >
            {uploading ? (
              <>
                <LoadingSpinner size="sm" inline />
                Uploading… {uploadProgress}%
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" />
                Upload {files.length} File{files.length > 1 ? 's' : ''}
              </>
            )}
          </button>
          {uploading && (
            <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-primary-600 to-primary-400 transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Results area */}
      {uploadData && (
        <div className="space-y-6 animate-slide-up">
          {/* Stats row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard
              title="Total Rows"
              value={formatNumber(uploadData.total_rows)}
              color="blue"
              icon={<Database className="w-4 h-4" />}
            />
            <StatCard
              title="SKUs Detected"
              value={formatNumber(uploadData.sku_count)}
              color="purple"
              icon={<Package className="w-4 h-4" />}
            />
            <StatCard
              title="Date Range"
              value={`${uploadData.date_range?.start?.slice(0, 7) ?? '—'} → ${uploadData.date_range?.end?.slice(0, 7) ?? '—'}`}
              color="cyan"
              icon={<Calendar className="w-4 h-4" />}
            />
            <StatCard
              title="Columns"
              value={uploadData.detected_columns.length}
              color={uploadData.missing_required_fields?.length > 0 ? 'red' : 'green'}
              icon={<BarChart2 className="w-4 h-4" />}
            />
          </div>

          {/* Missing required fields alert */}
          {missingRequired.length > 0 && (
            <div className="flex items-start gap-3 p-4 bg-red-500/10 border border-red-500/30 rounded-xl">
              <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-red-400">Required fields not mapped</p>
                <p className="text-xs text-red-300/70 mt-1">
                  Please map the following required columns:{' '}
                  <span className="font-mono">{missingRequired.join(', ')}</span>
                </p>
              </div>
            </div>
          )}

          {/* Column mapping table */}
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-700">
              <h2 className="text-sm font-semibold text-white">Column Mapping</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Review auto-detected mappings and adjust if needed
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-700 bg-slate-800/50">
                    <th className="text-left px-5 py-3 text-xs text-slate-400 font-medium">Detected Column</th>
                    <th className="text-left px-5 py-3 text-xs text-slate-400 font-medium">Mapped Field</th>
                    <th className="text-left px-5 py-3 text-xs text-slate-400 font-medium">Data Type</th>
                    <th className="text-left px-5 py-3 text-xs text-slate-400 font-medium">Confidence</th>
                    <th className="text-left px-5 py-3 text-xs text-slate-400 font-medium">Completeness</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {columnMappings.map((mapping, idx) => {
                    const completeness = uploadData.completeness_stats?.[mapping.detected_column] ?? 100;
                    const isRequiredMissed =
                      REQUIRED_FIELDS.includes(mapping.mapped_field) === false &&
                      REQUIRED_FIELDS.includes(mapping.detected_column);
                    const isMappedToRequired = REQUIRED_FIELDS.includes(mapping.mapped_field);

                    return (
                      <tr
                        key={mapping.detected_column}
                        className={clsx(
                          'hover:bg-slate-800/30 transition-colors',
                          mapping.mapped_field === 'unmapped' && 'opacity-60'
                        )}
                      >
                        <td className="px-5 py-3">
                          <span className="font-mono text-slate-200">{mapping.detected_column}</span>
                          {isRequiredMissed && (
                            <span className="ml-2 text-xs text-red-400">required</span>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <select
                            value={mapping.mapped_field}
                            onChange={(e) => handleMappingChange(idx, e.target.value)}
                            className={clsx(
                              'select py-1 text-xs max-w-[180px]',
                              isMappedToRequired && 'border-emerald-500/40',
                              mapping.mapped_field === 'unmapped' && 'text-slate-500'
                            )}
                          >
                            {STANDARD_FIELDS.map((f) => (
                              <option key={f} value={f}>
                                {f === 'unmapped' ? '— unmapped —' : f}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={clsx(
                              'badge border',
                              DATA_TYPE_COLORS[mapping.data_type] ?? DATA_TYPE_COLORS.unknown
                            )}
                          >
                            {mapping.data_type}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                              <div
                                className={clsx(
                                  'h-full rounded-full',
                                  mapping.confidence >= 80 ? 'bg-emerald-500' :
                                  mapping.confidence >= 50 ? 'bg-amber-500' : 'bg-red-500'
                                )}
                                style={{ width: `${mapping.confidence}%` }}
                              />
                            </div>
                            <span className="text-xs text-slate-400">{mapping.confidence}%</span>
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                              <div
                                className={clsx(
                                  'h-full rounded-full',
                                  completeness >= 90 ? 'bg-emerald-500' :
                                  completeness >= 70 ? 'bg-amber-500' : 'bg-red-500'
                                )}
                                style={{ width: `${completeness}%` }}
                              />
                            </div>
                            <span className="text-xs text-slate-400">{formatPercent(completeness)}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Preview table */}
          {uploadData.preview_rows?.length > 0 && (
            <div className="card overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-700">
                <h2 className="text-sm font-semibold text-white">Data Preview</h2>
                <p className="text-xs text-slate-400 mt-0.5">First {uploadData.preview_rows.length} rows</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-700 bg-slate-800/50">
                      {Object.keys(uploadData.preview_rows[0]).map((col) => (
                        <th key={col} className="text-left px-4 py-2.5 text-slate-400 font-medium whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/30">
                    {uploadData.preview_rows.slice(0, 20).map((row, i) => (
                      <tr key={i} className="hover:bg-slate-800/20 transition-colors">
                        {Object.values(row).map((val, j) => (
                          <td key={j} className="px-4 py-2 text-slate-300 whitespace-nowrap font-mono">
                            {val === null || val === undefined ? (
                              <span className="text-slate-600 italic">null</span>
                            ) : (
                              String(val)
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Proceed button */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2">
              {canProceed ? (
                <CheckCircle className="w-4 h-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400" />
              )}
              <span className="text-sm text-slate-400">
                {canProceed
                  ? 'All required fields mapped — ready to proceed'
                  : `Map required fields: ${missingRequired.join(', ')}`}
              </span>
            </div>
            <button
              onClick={handleProceed}
              disabled={!canProceed}
              className="btn-primary"
            >
              Proceed to Cleaning
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Empty state when no upload yet */}
      {!uploadData && files.length === 0 && (
        <div className="text-center py-12 text-slate-500">
          <FileSpreadsheet className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Drop your sales data files above to get started</p>
          <p className="text-xs mt-1 text-slate-600">
            Required columns: <span className="font-mono">sku_id, date, quantity</span>
          </p>
        </div>
      )}
    </div>
  );
}
