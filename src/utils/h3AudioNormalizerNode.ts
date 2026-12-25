/**
 * Pure-PyTorch ComfyUI custom node for MiniMax H3 32 kHz Audio Loudness Normalization,
 * gentle sub-bass high-pass cleanup, and musical -1 dBFS soft-clip limiting.
 * Installed to /content/ComfyUI/custom_nodes/ComfyUI-H3StudioPost/__init__.py
 * with zero third-party dependencies beyond PyTorch.
 */
export const H3_AUDIO_NORMALIZE_NODE_PATH =
  '/content/ComfyUI/custom_nodes/ComfyUI-H3StudioPost/__init__.py';

export const H3_AUDIO_NORMALIZE_NODE_PY = `"""
ComfyUI-H3StudioPost: Pure-PyTorch Audio Loudness Normalizer & Soft Limiter for MiniMax H3.
"""
import math
import torch


class H3AudioNormalize:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "audio": ("AUDIO",),
                "target_rms_db": (
                    "FLOAT",
                    {"default": -16.0, "min": -30.0, "max": -6.0, "step": 0.5},
                ),
                "peak_ceiling_db": (
                    "FLOAT",
                    {"default": -1.0, "min": -6.0, "max": -0.1, "step": 0.1},
                ),
                "highpass_hz": (
                    "FLOAT",
                    {"default": 60.0, "min": 0.0, "max": 200.0, "step": 5.0},
                ),
            }
        }

    RETURN_TYPES = ("AUDIO",)
    RETURN_NAMES = ("audio",)
    FUNCTION = "normalize"
    CATEGORY = "audio/H3Studio"

    def normalize(self, audio, target_rms_db=-16.0, peak_ceiling_db=-1.0, highpass_hz=60.0):
        waveform = audio["waveform"]
        sample_rate = int(audio["sample_rate"])
        orig_dtype = waveform.dtype

        x = torch.nan_to_num(waveform.to(torch.float32), nan=0.0, posinf=0.0, neginf=0.0)
        # Remove DC offset
        x = x - x.mean(dim=-1, keepdim=True)

        # Gentle FFT high-pass filter to remove sub-bass rumble without external libs
        if highpass_hz > 1.0 and x.shape[-1] > 16:
            freqs = torch.fft.rfftfreq(x.shape[-1], d=1.0 / sample_rate, device=x.device)
            # Smooth 2nd-order Butterworth-like magnitude response
            ratio = freqs / max(highpass_hz, 1.0)
            hp_mask = (ratio ** 2) / (1.0 + ratio ** 2)
            spec = torch.fft.rfft(x, dim=-1)
            x = torch.fft.irfft(spec * hp_mask, n=x.shape[-1], dim=-1)

        # RMS loudness normalization (capped at +14 dB gain to avoid boosting pure silence)
        rms = torch.sqrt(torch.mean(x * x, dim=(-2, -1), keepdim=True) + 1e-10)
        target_rms = math.pow(10.0, float(target_rms_db) / 20.0)
        max_gain = math.pow(10.0, 14.0 / 20.0)
        gain = torch.clamp(target_rms / rms, min=0.1, max=max_gain)
        x = x * gain

        # Smooth musical tanh soft-limiter at peak_ceiling_db (-1.0 dBFS default)
        ceiling = math.pow(10.0, float(peak_ceiling_db) / 20.0)
        x = ceiling * torch.tanh(x / max(ceiling, 1e-4))

        return ({"waveform": x.to(orig_dtype), "sample_rate": sample_rate},)


NODE_CLASS_MAPPINGS = {
    "H3AudioNormalize": H3AudioNormalize,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "H3AudioNormalize": "H3 Audio Loudness Normalizer & Limiter",
}
`;
