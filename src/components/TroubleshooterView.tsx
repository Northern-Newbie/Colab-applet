import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileCode2,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
  Wrench,
} from 'lucide-react';
import type {
  ColabTelemetry,
  ConnectionMode,
  DiagnosisResult,
  RepairProposal,
} from '../types/studio';
import { SANDBOX_ERROR_LOG_SAMPLE } from '../utils/sandboxData';

interface TroubleshooterViewProps {
  connectionMode: ConnectionMode;
  telemetry: ColabTelemetry | null;
  logsInput: string;
  onLogsInputChange: (val: string) => void;
  diagnosis: DiagnosisResult | null;
  isDiagnosing: boolean;
  diagnosisError: string | null;
  applyingProposalId: string | null;
  actionNotice: string | null;
  onPullLiveLogs: () => Promise<void>;
  onReadColabFile: (path: string) => Promise<string | null>;
  onAnalyze: (payload: {
    logs: string;
    filePath?: string;
    fileContent?: string;
    userQuestion?: string;
  }) => Promise<void>;
  onApproveProposal: (proposal: RepairProposal) => Promise<void>;
  onRollbackProposal: (proposal: RepairProposal) => Promise<void>;
}

export function TroubleshooterView({
  connectionMode,
  telemetry,
  logsInput,
  onLogsInputChange,
  diagnosis,
  isDiagnosing,
  diagnosisError,
  applyingProposalId,
  actionNotice,
  onPullLiveLogs,
  onReadColabFile,
  onAnalyze,
  onApproveProposal,
  onRollbackProposal,
}: TroubleshooterViewProps) {
  const [userQuestion, setUserQuestion] = useState('');
  const [inspectPath, setInspectPath] = useState('/content/ComfyUI/comfy_api/latest/_input_impl/video_types.py');
  const [inspectedContent, setInspectedContent] = useState('');
  const [isLoadingFile, setIsLoadingFile] = useState(false);

  const handleLoadFile = async () => {
    setIsLoadingFile(true);
    try {
      const content = await onReadColabFile(inspectPath);
      if (content !== null) {
        setInspectedContent(content);
      }
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handleRunDiagnosis = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAnalyze({
      logs: logsInput,
      filePath: inspectedContent ? inspectPath : undefined,
      fileContent: inspectedContent || undefined,
      userQuestion,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Gemini Reasoning Diagnostics · Human-in-the-Loop Colab Patching
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            AI Troubleshooter &amp; Patch Workbench
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {connectionMode !== 'disconnected' && (
            <button
              type="button"
              onClick={onPullLiveLogs}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Pull Latest Colab Logs
            </button>
          )}
          <button
            type="button"
            onClick={() => onLogsInputChange(SANDBOX_ERROR_LOG_SAMPLE)}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Load Sample H3 Crash Log
          </button>
        </div>
      </div>

      {actionNotice && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium">
          {actionNotice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Log & File Evidence Input */}
        <form onSubmit={handleRunDiagnosis} className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <label htmlFor="troubleshooter-logs" className="block text-xs font-medium text-slate-700 mb-1.5">
              Colab / ComfyUI Crash Log
            </label>
            <textarea
              id="troubleshooter-logs"
              rows={10}
              value={logsInput}
              onChange={(e) => onLogsInputChange(e.target.value)}
              placeholder="Paste ComfyUI or pip setup errors here, or click 'Pull Latest Colab Logs'..."
              className="w-full p-3 text-xs font-mono bg-slate-900 text-slate-100 placeholder:text-slate-400 border border-slate-800 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-600"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label htmlFor="inspect-file-path" className="block text-xs font-medium text-slate-700">
              Optional Colab File to Inspect (confined to /content/ComfyUI/ or /content/h3_scripts/)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="inspect-file-path"
                type="text"
                value={inspectPath}
                onChange={(e) => setInspectPath(e.target.value)}
                className="flex-1 h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
              />
              <button
                type="button"
                onClick={handleLoadFile}
                disabled={isLoadingFile || connectionMode === 'disconnected'}
                className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                {isLoadingFile ? 'Reading...' : 'Read File'}
              </button>
            </div>
            {inspectedContent && (
              <p className="text-xs text-emerald-700 font-mono break-all">
                Loaded {inspectedContent.length.toLocaleString()} chars from {inspectPath}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="troubleshooter-question" className="block text-xs font-medium text-slate-700 mb-1.5">
              Specific Question or Symptom (optional)
            </label>
            <input
              id="troubleshooter-question"
              type="text"
              value={userQuestion}
              onChange={(e) => setUserQuestion(e.target.value)}
              placeholder="e.g., Why did AAC muxing return EINVAL (22) after step 6?"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600"
            />
          </div>

          {diagnosisError && (
            <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {diagnosisError}
            </div>
          )}

          <button
            type="submit"
            disabled={isDiagnosing || (!logsInput.trim() && !userQuestion.trim())}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Stethoscope className="w-4 h-4" />
            {isDiagnosing ? 'Analyzing Root Cause with Gemini...' : 'Diagnose & Generate Patch Plan'}
          </button>

          <p className="text-xs text-slate-500">
            Target runtime context: {telemetry ? `${telemetry.gpuName} · ${telemetry.comfyFlags.join(' ')}` : 'Disconnected (log-only analysis)'}
          </p>
        </form>

        {/* Right: Structured Root Cause + Reviewable Patch Approvals */}
        <section className="xl:col-span-7 space-y-5">
          {isDiagnosing ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4" aria-busy="true">
              <div className="h-3 w-48 bg-slate-200 rounded animate-pulse" />
              <div className="h-6 w-3/4 bg-slate-200 rounded animate-pulse" />
              <div className="space-y-2 pt-2">
                <div className="h-3.5 w-full bg-slate-100 rounded animate-pulse" />
                <div className="h-3.5 w-11/12 bg-slate-100 rounded animate-pulse" />
                <div className="h-3.5 w-4/5 bg-slate-100 rounded animate-pulse" />
              </div>
              <p className="text-xs text-slate-500 pt-2">
                Gemini is inspecting stack traces, VRAM flags, and generating reviewable patch proposals...
              </p>
            </div>
          ) : !diagnosis ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <Wrench className="w-7 h-7 text-slate-400 mx-auto" />
              <h2 className="text-base font-semibold text-slate-900">
                Ready to Diagnose Colab &amp; MiniMax H3 Issues
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Load your latest Colab logs or try the sample H3 FP16/OOM crash log, then run Gemini analysis. Every proposed file edit or ComfyUI restart requires your explicit approval before executing on Colab.
              </p>
            </div>
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">
                    {diagnosis.affectedComponent} · Severity:{' '}
                    <span
                      className={
                        diagnosis.severity === 'critical' || diagnosis.severity === 'high'
                          ? 'text-red-700 font-semibold'
                          : diagnosis.severity === 'medium'
                          ? 'text-amber-700 font-semibold'
                          : 'text-emerald-700 font-semibold'
                      }
                    >
                      {diagnosis.severity.toUpperCase()}
                    </span>
                  </span>
                  <AlertTriangle
                    className={`w-4 h-4 ${
                      diagnosis.severity === 'critical' || diagnosis.severity === 'high'
                        ? 'text-red-600'
                        : 'text-amber-600'
                    }`}
                  />
                </div>

                <h2 className="text-lg font-semibold text-slate-900">{diagnosis.summary}</h2>
                <p className="text-sm text-slate-700 leading-relaxed">{diagnosis.rootCause}</p>

                <div className="pt-3 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-800 mb-2">Remediation Plan</p>
                  <ol className="space-y-1.5 text-sm text-slate-600 list-decimal list-inside">
                    {diagnosis.steps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                </div>
              </div>

              {/* Actionable Proposals */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Reviewable Repair Actions ({diagnosis.proposals.length})
                </h3>

                {diagnosis.proposals.map((prop) => (
                  <div
                    key={prop.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-mono text-slate-500">
                          {prop.actionType === 'patch_file'
                            ? `File Patch · ${prop.filePath || '/content/ComfyUI/...'}`
                            : prop.actionType === 'restart_comfy'
                            ? 'ComfyUI Launch Flags Restart'
                            : prop.actionType === 'install_package'
                            ? `Pip Install · ${prop.packageName}`
                            : `Clone Custom Node · ${prop.repoUrl}`}
                        </p>
                        <h4 className="mt-1 text-sm font-semibold text-slate-900">{prop.title}</h4>
                        <p className="mt-1 text-xs text-slate-600">{prop.rationale}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {prop.applied && prop.actionType === 'patch_file' && !prop.rolledBack && (
                          <button
                            type="button"
                            onClick={() => onRollbackProposal(prop)}
                            disabled={applyingProposalId === prop.id}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Rollback .h3bak
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onApproveProposal(prop)}
                          disabled={
                            applyingProposalId === prop.id ||
                            connectionMode === 'disconnected' ||
                            Boolean(prop.applied && !prop.rolledBack)
                          }
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            prop.applied && !prop.rolledBack
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50'
                          }`}
                        >
                          {prop.applied && !prop.rolledBack ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              Applied on Colab
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5" />
                              {applyingProposalId === prop.id ? 'Applying...' : 'Approve & Apply'}
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Diff Preview for File Patches */}
                    {prop.actionType === 'patch_file' && (prop.originalSnippet || prop.patchedSnippet) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                        <div className="bg-red-950 text-red-100 rounded-lg p-3 overflow-x-auto">
                          <p className="text-[11px] text-red-300 mb-1.5">Before</p>
                          <pre className="whitespace-pre-wrap">{prop.originalSnippet || '(new insertion)'}</pre>
                        </div>
                        <div className="bg-emerald-950 text-emerald-100 rounded-lg p-3 overflow-x-auto">
                          <p className="text-[11px] text-emerald-300 mb-1.5">After (Backup saved to .h3bak)</p>
                          <pre className="whitespace-pre-wrap">{prop.patchedSnippet || prop.newFileContent}</pre>
                        </div>
                      </div>
                    )}

                    {/* Flag Preview for ComfyUI Restart */}
                    {prop.actionType === 'restart_comfy' && prop.comfyOptions && (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700">
                        vramMode={prop.comfyOptions.vramMode || 'lowvram'} · bf16Unet=
                        {String(prop.comfyOptions.bf16Unet ?? true)} · fp32Vae=
                        {String(prop.comfyOptions.fp32Vae ?? true)} · reserveVramGb=
                        {prop.comfyOptions.reserveVramGb ?? 1.5}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
