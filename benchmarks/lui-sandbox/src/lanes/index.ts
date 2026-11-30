import type { LaneFactory, LaneName } from '../lane.ts';
import { activeIslandLane, idleIslandLane } from './islands.tsx';
import { luiLane } from './lui.ts';
import { reactHostsLuiLane } from './react-hosts-lui.tsx';
import { reactLane } from './react.tsx';

export const LANE_FACTORIES: { readonly [name in LaneName]: LaneFactory } = {
  lui: (workload) => luiLane(workload),
  react: reactLane,
  'react-hosts-lui': reactHostsLuiLane,
  'lui-idle-island': idleIslandLane,
  'lui-active-island': activeIslandLane,
};
