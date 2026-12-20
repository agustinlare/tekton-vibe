import { describe, expect, it } from 'vitest';
import {
  getGitMetadata,
  getPipelineRunStatus,
  getStepStatus,
  parseTaskCounts,
  safeHttpUrl,
  statusFromCondition,
} from './tekton';
import type { PipelineRun } from '@/types/tekton';

function makePipelineRun(overrides: Partial<PipelineRun> = {}): PipelineRun {
  return {
    apiVersion: 'tekton.dev/v1',
    kind: 'PipelineRun',
    metadata: {
      name: 'demo-run',
      namespace: 'tekton-pipelines',
      ...overrides.metadata,
    },
    spec: {
      ...overrides.spec,
    },
    status: overrides.status,
  };
}

describe('statusFromCondition', () => {
  it('maps Tekton Succeeded conditions to RunStatus', () => {
    expect(statusFromCondition(undefined)).toBe('Pending');
    expect(statusFromCondition({ type: 'Succeeded', status: 'True' })).toBe('Succeeded');
    expect(statusFromCondition({ type: 'Succeeded', status: 'False', reason: 'Failed' })).toBe(
      'Failed',
    );
    expect(statusFromCondition({ type: 'Succeeded', status: 'False', reason: 'Cancelled' })).toBe(
      'Cancelled',
    );
    expect(
      statusFromCondition({ type: 'Succeeded', status: 'Unknown', reason: 'PipelineRunPending' }),
    ).toBe('Pending');
    expect(statusFromCondition({ type: 'Succeeded', status: 'Unknown', reason: 'Running' })).toBe(
      'Running',
    );
  });
});

describe('getPipelineRunStatus', () => {
  it('returns Pending when spec.status is PipelineRunPending before startTime', () => {
    const pr = makePipelineRun({ spec: { status: 'PipelineRunPending' } });
    expect(getPipelineRunStatus(pr)).toBe('Pending');
  });
});

describe('getStepStatus', () => {
  it('handles skipped, cancelled, succeeded, failed, running, and pending steps', () => {
    expect(getStepStatus({ name: 's1', terminationReason: 'Skipped' })).toBe('Skipped');
    expect(
      getStepStatus({
        name: 's2',
        terminationReason: 'TaskRunCancelled',
        terminated: { exitCode: 1, reason: 'Error' },
      }),
    ).toBe('Cancelled');
    expect(getStepStatus({ name: 's3', terminated: { exitCode: 0, reason: 'Completed' } })).toBe(
      'Succeeded',
    );
    expect(getStepStatus({ name: 's4', terminated: { exitCode: 2, reason: 'Error' } })).toBe(
      'Failed',
    );
    expect(getStepStatus({ name: 's5', running: { startedAt: '2026-01-01T00:00:00Z' } })).toBe(
      'Running',
    );
    expect(getStepStatus({ name: 's6' })).toBe('Pending');
  });
});

describe('getGitMetadata', () => {
  it('prefers Pipelines-as-Code annotations over spec.params', () => {
    const pr = makePipelineRun({
      metadata: {
        name: 'pac-run',
        namespace: 'default',
        annotations: {
          'pipelinesascode.tekton.dev/sha': 'abc1234',
          'pipelinesascode.tekton.dev/sender': 'octocat',
          'pipelinesascode.tekton.dev/branch': 'main',
          'pipelinesascode.tekton.dev/repo-url': 'https://github.com/org/repo',
        },
      },
      spec: {
        params: [
          { name: 'COMMIT_ID', value: 'fallback-sha' },
          { name: 'REVISION', value: 'fallback-branch' },
        ],
      },
    });

    expect(getGitMetadata(pr)).toMatchObject({
      sha: 'abc1234',
      author: 'octocat',
      branch: 'main',
      repoUrl: 'https://github.com/org/repo',
    });
  });

  it('falls back to DEFAULT_GIT_PARAM_FALLBACKS spec.params', () => {
    const pr = makePipelineRun({
      spec: {
        params: [
          { name: 'git-revision', value: 'deadbeef' },
          { name: 'git-branch', value: 'feat/dag' },
          { name: 'git-author', value: 'Agustin' },
          { name: 'repository-name', value: 'tekton-vibe' },
          { name: 'repo-url', value: 'https://github.com/example/tekton-vibe' },
        ],
      },
    });

    expect(getGitMetadata(pr)).toMatchObject({
      sha: 'deadbeef',
      branch: 'feat/dag',
      author: 'Agustin',
      repoName: 'tekton-vibe',
      repoUrl: 'https://github.com/example/tekton-vibe',
    });
  });
});

describe('safeHttpUrl', () => {
  it('allows http/https and rejects unsafe protocols', () => {
    expect(safeHttpUrl('https://github.com/tektoncd/pipeline')).toBe(
      'https://github.com/tektoncd/pipeline',
    );
    expect(safeHttpUrl('http://localhost:8080/logs')).toBe('http://localhost:8080/logs');
    expect(safeHttpUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeHttpUrl('data:text/html,<script>')).toBeUndefined();
    expect(safeHttpUrl('not-a-url')).toBeUndefined();
    expect(safeHttpUrl(undefined)).toBeUndefined();
  });
});

describe('parseTaskCounts', () => {
  it('parses Tekton controller summary messages', () => {
    expect(
      parseTaskCounts('Tasks Completed: 2 (Failed: 1, Cancelled 0), Incomplete: 3, Skipped: 1'),
    ).toEqual({
      completed: 2,
      failed: 1,
      cancelled: 0,
      incomplete: 3,
      skipped: 1,
    });
    expect(parseTaskCounts('All Tasks have completed executing')).toBeUndefined();
    expect(parseTaskCounts(undefined)).toBeUndefined();
  });
});
