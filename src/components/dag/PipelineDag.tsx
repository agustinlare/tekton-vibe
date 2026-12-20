import { useMemo, useCallback } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type NodeMouseHandler,
  BackgroundVariant,
} from '@xyflow/react';
import type { PipelineRun, TaskRun } from '@/types/tekton';
import { TaskNode, type TaskNodeData } from './TaskNode';
import { buildDag } from './dagLayout';
import { cn } from '@/lib/utils';

interface PipelineDagProps {
  pipelineRun: PipelineRun;
  taskRuns: TaskRun[];
  selectedTaskName?: string;
  onSelectTask: (taskName: string) => void;
  className?: string;
}

const nodeTypes = {
  taskNode: TaskNode,
};

export function PipelineDag({
  pipelineRun,
  taskRuns,
  selectedTaskName,
  onSelectTask,
  className,
}: PipelineDagProps) {
  const { nodes: initialNodes, edges: initialEdges } = useMemo(
    () => buildDag(pipelineRun, taskRuns),
    [pipelineRun, taskRuns]
  );

  // Mark selected node
  const displayNodes = useMemo(() => {
    return initialNodes.map((n) => ({
      ...n,
      selected: n.id === selectedTaskName,
    }));
  }, [initialNodes, selectedTaskName]);

  const [nodes, , onNodesChange] = useNodesState(displayNodes);
  const [edges, , onEdgesChange] = useEdgesState(initialEdges);

  const onNodeClick: NodeMouseHandler = useCallback(
    (_, node) => {
      onSelectTask(node.id);
    },
    [onSelectTask]
  );

  return (
    <div className={cn('relative w-full h-full bg-background select-none', className)}>
      <ReactFlow
        nodes={displayNodes.length ? displayNodes : nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.2}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={16} size={1} color="rgba(255,255,255,0.08)" />
        <Controls
          showInteractive={false}
          className="bg-card border-border shadow-lg rounded-md fill-foreground text-foreground"
        />
        <MiniMap
          nodeStrokeColor="rgba(255,255,255,0.2)"
          nodeColor={(n) => {
            const d = n.data as unknown as TaskNodeData;
            switch (d.status) {
              case 'Succeeded':
                return '#10b981';
              case 'Failed':
                return '#f43f5e';
              case 'Running':
                return '#0284c7';
              default:
                return '#52525b';
            }
          }}
          className="bg-card/80 border border-border rounded-lg overflow-hidden backdrop-blur"
          maskColor="rgba(0,0,0,0.6)"
        />
      </ReactFlow>
    </div>
  );
}
