import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractComfyExecutionError,
  extractComfyOutputAsset,
  reconcileLiveRenderJobs,
} from './comfyHistoryParser';
import { DEFAULT_H3_SETTINGS } from './h3WorkflowBuilder';
import type { RenderJob } from '../types/studio';

function makeJob(overrides: Partial<RenderJob> = {}): RenderJob {
  return {
    id: 'job-1',
    promptId: 'prompt-abc',
    createdAt: '12:00:00',
    status: 'queued',
    progressStep: 0,
    totalSteps: 8,
    currentNode: 'Queued on Colab ComfyUI',
    compiledPrompt: 'integrated_multimodal_description: [Shot 1] Test shot.',
    settings: DEFAULT_H3_SETTINGS,
    hasAudio: true,
    isSimulated: false,
    ...overrides,
  };
}

test('extractComfyOutputAsset prefers SaveVideo videos array and preserves subfolder', () => {
  const asset = extractComfyOutputAsset({
    outputs: {
      '12': {
        videos: [{ filename: 'H3_PRISM_Ref2VA_00001_.mp4', subfolder: 'video', type: 'output' }],
      },
    },
  });
  assert.deepEqual(asset, {
    filename: 'H3_PRISM_Ref2VA_00001_.mp4',
    subfolder: 'video',
    type: 'output',
  });
});

test('extractComfyOutputAsset falls back to VHS_VideoCombine gifs array', () => {
  const asset = extractComfyOutputAsset({
    outputs: {
      '15': {
        gifs: [{ filename: 'vhs_render_00001.mp4', subfolder: '', type: 'output' }],
      },
    },
  });
  assert.deepEqual(asset, {
    filename: 'vhs_render_00001.mp4',
    subfolder: '',
    type: 'output',
  });
});

test('extractComfyExecutionError formats node type and exception message', () => {
  const err = extractComfyExecutionError({
    status: {
      status_str: 'error',
      messages: [
        [
          'execution_error',
          {
            node_type: 'MiniMaxH3ReferenceToVideo',
            exception_type: 'RuntimeError',
            exception_message: 'Missing checkpoint Minimax-h3.safetensors',
          },
        ],
      ],
    },
  });
  assert.equal(err, 'MiniMaxH3ReferenceToVideo · RuntimeError: Missing checkpoint Minimax-h3.safetensors');
});

test('reconcileLiveRenderJobs strips simulated sandbox jobs and tracks live queue -> running -> completed', () => {
  const sandboxJob = makeJob({ id: 'job-demo-1', promptId: 'sim-1', isSimulated: true, status: 'completed' });
  const liveJob = makeJob({ id: 'job-live-1', promptId: 'live-123', status: 'queued' });

  const running = reconcileLiveRenderJobs(
    [sandboxJob, liveJob],
    { queue_running: [[0, 'live-123', {}]], queue_pending: [] },
    {}
  );
  assert.equal(running.length, 1);
  assert.equal(running[0].id, 'job-live-1');
  assert.equal(running[0].status, 'running');

  const completed = reconcileLiveRenderJobs(
    running,
    { queue_running: [], queue_pending: [] },
    {
      'live-123': {
        status: { status_str: 'success', completed: true },
        outputs: {
          '12': {
            videos: [{ filename: 'H3_PRISM_Ref2VA_00002_.mp4', subfolder: 'video', type: 'output' }],
          },
        },
      },
    }
  );
  assert.equal(completed[0].status, 'completed');
  assert.equal(completed[0].outputFilename, 'H3_PRISM_Ref2VA_00002_.mp4');
  assert.equal(completed[0].outputSubfolder, 'video');
});

test('reconcileLiveRenderJobs marks failed jobs with exact ComfyUI error and discovers Colab history takes', () => {
  const liveJob = makeJob({ id: 'job-live-2', promptId: 'live-err', status: 'running' });

  const result = reconcileLiveRenderJobs(
    [liveJob],
    { queue_running: [], queue_pending: [] },
    {
      'live-err': {
        status: {
          status_str: 'error',
          messages: [
            ['execution_error', { node_type: 'SaveVideo', exception_message: 'CUDA OOM' }],
          ],
        },
      },
      'older-colab-take': {
        prompt: [1, 'older-colab-take', { '4': { inputs: { text: 'Prompt from Colab' } } }],
        status: { status_str: 'success', completed: true },
        outputs: {
          '12': {
            videos: [{ filename: 'H3_PRISM_Ref2VA_00001_.mp4', subfolder: 'video', type: 'output' }],
          },
        },
      },
    }
  );

  assert.equal(result.length, 2);
  assert.equal(result[0].status, 'failed');
  assert.match(result[0].errorMessage || '', /SaveVideo: CUDA OOM/);
  assert.equal(result[1].promptId, 'older-colab-take');
  assert.equal(result[1].outputFilename, 'H3_PRISM_Ref2VA_00001_.mp4');
  assert.equal(result[1].compiledPrompt, 'Prompt from Colab');
});
