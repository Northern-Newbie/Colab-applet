import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Link2,
  Play,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type { ConnectionMode, NotebookConfig } from '../types/studio';
import {
  generateBootstrapCell1,
  generateBootstrapCell2,
  generateBootstrapDriveCell,
  generateColabAgentPython,
  generateColabNotebookJson,
} from '../utils/notebookGenerator';
import { validateSessionToken, validateTunnelUrl } from '../utils/tunnelValidation';

interface BootstrapViewProps {
  config: NotebookConfig;
  onConfigChange: (next: NotebookConfig) => void;
  connectionMode: ConnectionMode;
  tunnelUrl: string;
  sessionToken: string;
  isConnecting: boolean;
  connectionError: string | null;
  onConnectLive: (url: string, token: string) => Promise<void>;
  onEnterSandbox: () => void;
  onDisconnect: () => void;
  onDownloadNotebook: () => void;
}

export function BootstrapView({
  config,
  onConfigChange,
  connectionMode,
  tunnelUrl,
  sessionToken,
  isConnecting,
  connectionError,
  onConnectLive,
  onEnterSandbox,
  onDisconnect,
  onDownloadNotebook,
}: BootstrapViewProps) {
  const [urlInput, setUrlInput] = useState(tunnelUrl);
  const [tokenInput, setTokenInput] = useState(sessionToken);
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);
  const [activeCodeTab, setActiveCodeTab] = useState<'cell1' | 'cell2' | 'cell3' | 'agent'>('cell3');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const driveCellCode = useMemo(() => generateBootstrapDriveCell(config), [config]);
  const writeAgentCode = useMemo(() => generateBootstrapCell1(config), [config]);
  const launchTunnelCode = useMemo(() => generateBootstrapCell2(config), [config]);
  const agentPyCode = useMemo(() => generateColabAgentPython(config), [config]);
  const notebookSizeKb = useMemo(() => {
    const json = JSON.stringify(generateColabNotebookJson(config));
    return (new Blob([json]).size / 1024).toFixed(1);
  }, [config]);

  const activeCodeText =
    activeCodeTab === 'cell1'
      ? driveCellCode
      : activeCodeTab === 'cell2'
        ? writeAgentCode
        : activeCodeTab === 'cell3'
          ? launchTunnelCode
          : agentPyCode;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const handleSubmitConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalValidationError(null);

    const urlCheck = validateTunnelUrl(urlInput);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      setLocalValidationError(urlCheck.error || 'Enter a valid HTTPS tunnel URL.');
      return;
    }

    const tokenCheck = validateSessionToken(tokenInput);
    if (!tokenCheck.valid || !tokenCheck.token) {
      setLocalValidationError(tokenCheck.error || 'Enter the session token printed by Colab Cell 3.');
      return;
    }

    await onConnectLive(urlCheck.normalizedUrl, tokenCheck.token);
  };

  const displayError = localValidationError || connectionError;

  return (
    <div className="space-y-8">
      {/* Page Lead & Primary Connection Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Notebook Configuration & 3-Step Launch */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Step 1 · Generate Your Reusable Colab Notebook
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                Colab GPU Bootstrap
              </h1>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
                Download this pre-configured notebook once and upload it to Google Colab. Running all cells boots a token-authenticated agent and Cloudflare tunnel so this studio can install MiniMax H3, troubleshoot errors, and steer renders on native BF16 hardware.
              </p>
            </div>
          </div>

          {/* Configuration Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Colab Hardware Runtime
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['L4', 'A100'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      onConfigChange({
                        ...config,
                        gpuPreset: preset,
                        quantProfile: preset === 'L4' ? 'int8_pruned' : 'bf16_full',
                      })
                    }
                    className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      config.gpuPreset === preset
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {preset === 'L4' ? 'L4 · 24 GB' : 'A100 · 40/80 GB'}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {config.gpuPreset === 'L4'
                  ? 'Native BF16 · Uses --lowvram & 1.5 GB reserve for 20B FP8/INT8.'
                  : 'Native BF16 · Uses --normalvram for fast 1–2 min renders.'}
              </p>
            </div>

            <div>
              <label htmlFor="quant-profile" className="block text-xs font-medium text-slate-700 mb-2">
                MiniMax H3 Weight Profile
              </label>
              <select
                id="quant-profile"
                value={config.quantProfile}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    quantProfile: e.target.value as NotebookConfig['quantProfile'],
                  })
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <option value="fp8_pruned">Pruned 20B FP8 (L4 &amp; A100)</option>
                <option value="int8_pruned">Pruned 20B INT8 (Lowest VRAM)</option>
                <option value="bf16_full">Full BF16 (A100 80 GB)</option>
              </select>
              <p className="mt-1.5 text-xs text-slate-500">
                Audio VAE stays locked in FP32 to prevent AAC NaN crashes.
              </p>
            </div>

            <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <div className="space-y-1">
                <label htmlFor="drive-cache-toggle" className="flex items-center gap-2.5 text-sm font-medium text-slate-900 cursor-pointer">
                  <input
                    id="drive-cache-toggle"
                    type="checkbox"
                    checked={config.enableDriveCache}
                    onChange={(e) =>
                      onConfigChange({ ...config, enableDriveCache: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  Cache MiniMax H3 weights in Google Drive
                </label>
                <p className="text-xs text-slate-500 pl-6.5">
                  Avoids re-downloading tens of gigabytes each time your Colab session resets.
                </p>
              </div>
              {config.enableDriveCache && (
                <div className="sm:w-56">
                  <label htmlFor="drive-folder" className="sr-only">
                    Google Drive Cache Folder Name
                  </label>
                  <input
                    id="drive-folder"
                    type="text"
                    value={config.driveCacheFolder}
                    onChange={(e) =>
                      onConfigChange({ ...config, driveCacheFolder: e.target.value })
                    }
                    placeholder="MiniMax-H3"
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onDownloadNotebook}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Download Colab Notebook (.ipynb)
            </button>
            <a
              href="https://colab.research.google.com/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Open Google Colab
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {notebookSizeKb} KB · nbformat 4 · Agent port {config.agentPort}
            </span>
          </div>

          {/* Quick Workflow Checklist */}
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 text-xs text-slate-600">
            <li className="space-y-1">
              <p className="font-semibold text-slate-900">01. Upload & Pick GPU</p>
              <p>Upload the downloaded <span className="font-mono">.ipynb</span> in Colab Web and choose <span className="font-medium text-slate-800">{config.gpuPreset} GPU</span>.</p>
            </li>
            <li className="space-y-1">
              <p className="font-semibold text-slate-900">02. Run All Cells</p>
              <p>Press <span className="font-mono">Ctrl + F9</span>. Cell 3 starts both services in the background and prints your <span className="font-mono">trycloudflare.com</span> URL and session token.</p>
            </li>
            <li className="space-y-1">
              <p className="font-semibold text-slate-900">03. Connect & Shut Down</p>
              <p>Paste both on the right. When done rendering, disconnect the Colab runtime to save compute units.</p>
            </li>
          </ol>
        </section>

        {/* Right: Tunnel Connection Form + Sandbox Toggle */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Step 2 · Link Running Colab Session
            </p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">
              Connect via Cloudflare Tunnel
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Your session token stays in browser memory only and is verified over HTTPS on every request.
            </p>
          </div>

          <form onSubmit={handleSubmitConnect} className="space-y-4">
            <div>
              <label htmlFor="tunnel-url-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Cloudflare Tunnel URL
              </label>
              <div className="relative">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="tunnel-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setLocalValidationError(null);
                  }}
                  placeholder="https://example-words.trycloudflare.com"
                  className="w-full h-10 pl-9 pr-3 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="session-token-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Colab Session Token
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="session-token-input"
                  type="password"
                  value={tokenInput}
                  onChange={(e) => {
                    setTokenInput(e.target.value);
                    setLocalValidationError(null);
                  }}
                  placeholder="Paste the random token printed by Cell 3"
                  className="w-full h-10 pl-9 pr-3 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600"
                />
              </div>
            </div>

            {displayError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed"
              >
                {displayError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isConnecting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {isConnecting ? 'Verifying Tunnel...' : 'Connect Live Colab'}
              </button>

              {connectionMode !== 'disconnected' && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Disconnect
                </button>
              )}
            </div>
          </form>

          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  No Colab GPU running yet?
                </p>
                <p className="text-xs text-slate-500">
                  Test the setup runner, Gemini log troubleshooter, and Ref2VA studio against a simulated L4 runtime first.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onEnterSandbox}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100/80 border border-blue-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-4 h-4" />
              {connectionMode === 'sandbox' ? 'Interactive L4 Sandbox Active' : 'Launch Interactive L4 Sandbox'}
            </button>
          </div>
        </section>
      </div>

      {/* Inspect / Copy Individual Cells */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Terminal className="w-4 h-4 text-slate-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Inspect Notebook Cells &amp; Colab Agent Code
              </h2>
              <p className="text-xs text-slate-500">
                Prefer pasting into an existing notebook? Copy each cell directly below.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Notebook code tabs">
              {[
                { id: 'cell3', label: 'Cell 3: Launch & Tunnel' },
                { id: 'cell2', label: 'Cell 2: Write Agent' },
                { id: 'cell1', label: 'Cell 1: Drive Cache' },
                { id: 'agent', label: 'colab_h3_agent.py' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeCodeTab === tab.id}
                  onClick={() => setActiveCodeTab(tab.id as 'cell1' | 'cell2' | 'cell3' | 'agent')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeCodeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleCopy(activeCodeTab, activeCodeText)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId === activeCodeTab ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Code
                </>
              )}
            </button>
          </div>
        </div>

        <pre className="p-5 bg-slate-900 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto max-h-80">
          <code>{activeCodeText}</code>
        </pre>
      </section>
    </div>
  );
}
