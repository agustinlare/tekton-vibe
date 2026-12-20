import { describe, expect, it } from 'vitest';
import { buildDag } from './dagLayout';
import type { PipelineRun, TaskRun } from '@/types/tekton';
import { TektonLabels } from '@/types/tekton';

describe('buildDag', () => {
  it('places runAfter, implicit result dependencies, and finally tasks in topological columns', () => {
    const pr: PipelineRun = {
      apiVersion: 'tekton.dev/v1',
      kind: 'PipelineRun',
      metadata: { name: 'run-1', namespace: 'default' },
      spec: {
        pipelineSpec: {
          tasks: [
            { name: 'clone', taskRef: { name: 'git-clone' } },
            {
              name: 'build',
              taskRef: { name: 'kaniko' },
              runAfter: ['clone'],
              when: [{ input: '$(params.skip)', operator: 'notin', values: ['true'] }],
            },
            {
              name: 'deploy',
              taskRef: { name: 'helm-upgrade' },
              params: [{ name: 'image', value: '$(tasks.build.results.IMAGE_URL)' }],
            },
          ],
          finally: [{ name: 'notify', taskRef: { name: 'slack-notify' } }],
        },
      },
    };

    const taskRuns: TaskRun[] = [
      {
        apiVersion: 'tekton.dev/v1',
        kind: 'TaskRun',
        metadata: {
          name: 'run-1-clone',
          namespace: 'default',
          labels: { [TektonLabels.pipelineTask]: 'clone' },
        },
        spec: {},
        status: { conditions: [{ type: 'Succeeded', status: 'True' }] },
      },
      {
        apiVersion: 'tekton.dev/v1',
        kind: 'TaskRun',
        metadata: {
          name: 'run-1-build',
          namespace: 'default',
          labels: { [TektonLabels.pipelineTask]: 'build' },
        },
        spec: {},
        status: { conditions: [{ type: 'Succeeded', status: 'Unknown', reason: 'Running' }] },
      },
    ];

    const { nodes, edges } = buildDag(pr, taskRuns);

    const byId = new Map(nodes.map((n) => [n.id, n]));
    expect(byId.get('clone')!.position.x).toBeLessThan(byId.get('build')!.position.x);
    expect(byId.get('build')!.position.x).toBeLessThan(byId.get('deploy')!.position.x);
    expect(byId.get('deploy')!.position.x).toBeLessThan(byId.get('notify')!.position.x);

    expect(byId.get('build')!.data.hasWhen).toBe(true);
    expect(byId.get('clone')!.data.hasWhen).toBe(false);
    expect(byId.get('notify')!.data.isFinally).toBe(true);

    const edgeIds = edges.map((e) => e.id);
    expect(edgeIds).toContain('e-clone-build');
    expect(edgeIds).toContain('e-build-deploy');

    const runningEdge = edges.find((e) => e.id === 'e-clone-build');
    expect(runningEdge?.animated).toBe(true);
  });
});
