// LUI hosting a React island beside the workload (@scriptw/lui-react's reactIsland). Idle: the island draws the same
// thing every time, but LUI re-renders it on every patch of its element, as it would a real inspector whose inputs
// did not change. Active: it shows a summary that changes every step.

import type { ReactElement } from 'react';
import { reactIsland } from '@scriptw/lui-react';
import type { Lane } from '../lane.ts';
import type { WorkloadName } from '../workloads.ts';
import { luiLane } from './lui.ts';
import { reactWork } from './react-views.tsx';

function Inspector({ summary }: { summary: number | null }): ReactElement {
  reactWork.renders++;
  return (
    <aside className="island">
      <h4>Inspector</h4>
      <p>{summary === null ? 'Nothing selected' : `Summary ${summary}`}</p>
    </aside>
  );
}

function counted(lane: Lane): Lane {
  const start = reactWork.renders;
  return { ...lane, reactRenders: () => reactWork.renders - start };
}

export const idleIslandLane = (workload: WorkloadName): Lane =>
  counted(luiLane(workload, () => reactIsland(() => <Inspector summary={null} />, 'island'), false));

export const activeIslandLane = (workload: WorkloadName): Lane =>
  counted(luiLane(workload, (summary) => reactIsland(() => <Inspector summary={summary} />, 'island'), true));
