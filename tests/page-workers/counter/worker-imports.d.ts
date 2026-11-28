// A `?worker` import's default export: the worker's constructor.
declare module "*?worker" {
  const WorkerConstructor: { new (): Worker };
  export default WorkerConstructor;
}
