/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */
/* eslint-disable no-var */
import { readProperty } from 'shared/dynamicProperty';
import type { PriorityLevel } from '../SchedulerPriorities';
import { enableProfiling, frameYieldMs, userBlockingPriorityTimeout, lowPriorityTimeout, normalPriorityTimeout, enableRequestPaint, enableAlwaysYieldScheduler, } from '../SchedulerFeatureFlags';
import { push, pop, peek } from '../SchedulerMinHeap';
// TODO: Use symbols?
import { ImmediatePriority, UserBlockingPriority, NormalPriority, LowPriority, IdlePriority, } from '../SchedulerPriorities';
import { markTaskRun, markTaskYield, markTaskCompleted, markTaskCanceled, markTaskErrored, markSchedulerSuspended, markSchedulerUnsuspended, markTaskStart, stopLoggingProfilingEvents, startLoggingProfilingEvents, } from '../SchedulerProfiling';
// A task callback returns its continuation (a callback) or nothing; the result is typed as a value and narrowed with
// `typeof` where React reads it (the compiled build has no recursive function types yet).
export type Callback = (didTimeout: boolean) => unknown;
export type Task = {
    id: number;
    callback: Callback | null;
    priorityLevel: PriorityLevel;
    startTime: number;
    expirationTime: number;
    sortIndex: number;
    isQueued?: boolean;
};
let getCurrentTime: () => number | DOMHighResTimeStamp;
const hasPerformanceNow = typeof performance === 'object' && typeof performance.now === 'function';
if (hasPerformanceNow) {
    const localPerformance = performance;
    getCurrentTime = () => localPerformance.now();
}
else {
    const localDate = Date;
    const initialTime = localDate.now();
    getCurrentTime = () => localDate.now() - initialTime;
}
// Max 31 bit integer. The max integer size in V8 for 32-bit systems.
// Math.pow(2, 30) - 1
// 0b111111111111111111111111111111
var maxSigned31BitInt = 1073741823;
// Tasks are stored on a min heap
var taskQueue: Array<Task> = [];
var timerQueue: Array<Task> = [];
// Incrementing id counter. Used to maintain insertion order.
var taskIdCounter = 1;
var currentTask: Task | null = null;
var currentPriorityLevel: PriorityLevel = NormalPriority;
// This is set while performing work, to prevent re-entrance.
var isPerformingWork = false;
var isHostCallbackScheduled = false;
var isHostTimeoutScheduled = false;
var needsPaint = false;
// Capture local references to native APIs, in case a polyfill overrides them.
const localSetTimeout = typeof setTimeout === 'function' ? setTimeout : null;
const localClearTimeout = typeof clearTimeout === 'function' ? clearTimeout : null;
// IE and Node.js + jsdom only, read off the global object (`typeof setImmediate` is 'undefined' in a browser page).
const setImmediateGlobal: unknown = readProperty(globalThis, 'setImmediate');
const localSetImmediate = typeof setImmediateGlobal !== 'undefined' ? (setImmediateGlobal as (callback: () => void) => unknown) : null;
function advanceTimers(currentTime: number) {
    // Check for tasks that are no longer delayed and add them to the queue.
    let timer = peek(timerQueue);
    while (timer !== null) {
        if (timer.callback === null) {
            // Timer was cancelled.
            pop(timerQueue);
        }
        else if (timer.startTime <= currentTime) {
            // Timer fired. Transfer to the task queue.
            pop(timerQueue);
            timer.sortIndex = timer.expirationTime;
            push(taskQueue, timer);
            ;
        }
        else {
            // Remaining timers are pending.
            return;
        }
        timer = peek(timerQueue);
    }
}
function handleTimeout(currentTime: number) {
    isHostTimeoutScheduled = false;
    advanceTimers(currentTime);
    if (!isHostCallbackScheduled) {
        if (peek(taskQueue) !== null) {
            isHostCallbackScheduled = true;
            requestHostCallback();
        }
        else {
            const firstTimer = peek(timerQueue);
            if (firstTimer !== null) {
                requestHostTimeout(handleTimeout, firstTimer.startTime - currentTime);
            }
        }
    }
}
function flushWork(initialTime: number) {
    ;
    // We'll need a host callback the next time work is scheduled.
    isHostCallbackScheduled = false;
    if (isHostTimeoutScheduled) {
        // We scheduled a timeout but it's no longer needed. Cancel it.
        isHostTimeoutScheduled = false;
        cancelHostTimeout();
    }
    isPerformingWork = true;
    const previousPriorityLevel = currentPriorityLevel;
    try {
        {
            // No catch in prod code path.
            return workLoop(initialTime);
        }
    }
    finally {
        currentTask = null;
        currentPriorityLevel = previousPriorityLevel;
        isPerformingWork = false;
        ;
    }
}
function workLoop(initialTime: number) {
    let currentTime = initialTime;
    advanceTimers(currentTime);
    currentTask = peek(taskQueue);
    while (currentTask !== null) {
        {
            if (currentTask.expirationTime > currentTime && shouldYieldToHost()) {
                // This currentTask hasn't expired, and we've reached the deadline.
                break;
            }
        }
        const callback = currentTask.callback;
        if (typeof callback === 'function') {
            currentTask.callback = null;
            currentPriorityLevel = currentTask.priorityLevel;
            const didUserCallbackTimeout = currentTask.expirationTime <= currentTime;
            ;
            const continuationCallback = callback(didUserCallbackTimeout);
            currentTime = getCurrentTime();
            if (typeof continuationCallback === 'function') {
                // If a continuation is returned, immediately yield to the main thread
                // regardless of how much time is left in the current time slice.
                currentTask.callback = continuationCallback as Callback;
                ;
                advanceTimers(currentTime);
                return true;
            }
            else {
                ;
                if (currentTask === peek(taskQueue)) {
                    pop(taskQueue);
                }
                advanceTimers(currentTime);
            }
        }
        else {
            pop(taskQueue);
        }
        currentTask = peek(taskQueue);
        ;
    }
    // Return whether there's additional work
    if (currentTask !== null) {
        return true;
    }
    else {
        const firstTimer = peek(timerQueue);
        if (firstTimer !== null) {
            requestHostTimeout(handleTimeout, firstTimer.startTime - currentTime);
        }
        return false;
    }
}
function unstable_runWithPriority<T>(priorityLevel: PriorityLevel, eventHandler: () => T): T {
    switch (priorityLevel) {
        case ImmediatePriority:
        case UserBlockingPriority:
        case NormalPriority:
        case LowPriority:
        case IdlePriority:
            break;
        default:
            priorityLevel = NormalPriority;
    }
    var previousPriorityLevel = currentPriorityLevel;
    currentPriorityLevel = priorityLevel;
    try {
        return eventHandler();
    }
    finally {
        currentPriorityLevel = previousPriorityLevel;
    }
}
function unstable_next<T>(eventHandler: () => T): T {
    var priorityLevel: PriorityLevel;
    switch (currentPriorityLevel) {
        case ImmediatePriority:
        case UserBlockingPriority:
        case NormalPriority:
            // Shift down to normal priority
            priorityLevel = NormalPriority;
            break;
        default:
            // Anything lower than normal priority should remain at the current level.
            priorityLevel = currentPriorityLevel;
            break;
    }
    var previousPriorityLevel = currentPriorityLevel;
    currentPriorityLevel = priorityLevel;
    try {
        return eventHandler();
    }
    finally {
        currentPriorityLevel = previousPriorityLevel;
    }
}
function unstable_wrapCallback<T extends (...rest: Array<unknown>) => unknown>(callback: T): T {
    var parentPriorityLevel = currentPriorityLevel;
    return function (this: unknown, ...args: Array<unknown>) {
        // This is a fork of runWithPriority, inlined for performance.
        var previousPriorityLevel = currentPriorityLevel;
        currentPriorityLevel = parentPriorityLevel;
        try {
            return callback.apply(this, args);
        }
        finally {
            currentPriorityLevel = previousPriorityLevel;
        }
    } as T;
}
function unstable_scheduleCallback(priorityLevel: PriorityLevel, callback: Callback, options?: {
    delay: number;
}): Task {
    var currentTime = getCurrentTime();
    var startTime;
    if (typeof options === 'object' && options !== null) {
        var delay = options.delay;
        if (typeof delay === 'number' && delay > 0) {
            startTime = currentTime + delay;
        }
        else {
            startTime = currentTime;
        }
    }
    else {
        startTime = currentTime;
    }
    var timeout;
    switch (priorityLevel) {
        case ImmediatePriority:
            // Times out immediately
            timeout = -1;
            break;
        case UserBlockingPriority:
            // Eventually times out
            timeout = 250;
            break;
        case IdlePriority:
            // Never times out
            timeout = maxSigned31BitInt;
            break;
        case LowPriority:
            // Eventually times out
            timeout = 10000;
            break;
        case NormalPriority:
        default:
            // Eventually times out
            timeout = 5000;
            break;
    }
    var expirationTime = startTime + timeout;
    var newTask: Task = {
        id: taskIdCounter++,
        callback,
        priorityLevel,
        startTime,
        expirationTime,
        sortIndex: -1,
    };
    ;
    if (startTime > currentTime) {
        // This is a delayed task.
        newTask.sortIndex = startTime;
        push(timerQueue, newTask);
        if (peek(taskQueue) === null && newTask === peek(timerQueue)) {
            // All tasks are delayed, and this is the task with the earliest delay.
            if (isHostTimeoutScheduled) {
                // Cancel an existing timeout.
                cancelHostTimeout();
            }
            else {
                isHostTimeoutScheduled = true;
            }
            // Schedule a timeout.
            requestHostTimeout(handleTimeout, startTime - currentTime);
        }
    }
    else {
        newTask.sortIndex = expirationTime;
        push(taskQueue, newTask);
        ;
        // Schedule a host callback, if needed. If we're already performing work,
        // wait until the next time we yield.
        if (!isHostCallbackScheduled && !isPerformingWork) {
            isHostCallbackScheduled = true;
            requestHostCallback();
        }
    }
    return newTask;
}
function unstable_cancelCallback(task: Task) {
    ;
    // Null out the callback to indicate the task has been canceled. (Can't
    // remove from the queue because you can't remove arbitrary nodes from an
    // array based heap, only the first one.)
    task.callback = null;
}
function unstable_getCurrentPriorityLevel(): PriorityLevel {
    return currentPriorityLevel;
}
let isMessageLoopRunning = false;
// A timer's id is whatever setTimeout answers in the program's types: a number with the DOM's, a Timeout where
// @types/node is in the program too (an Electron app's own tsconfig). No timer is undefined (React's -1).
const startHostTimer = (callback: () => void, ms: number) => localSetTimeout!(callback, ms);
let taskTimeoutID: ReturnType<typeof startHostTimer> | undefined = undefined;
// Scheduler periodically yields in case there is other work on the main
// thread, like user events. By default, it yields multiple times per frame.
// It does not attempt to align with frame boundaries, since most tasks don't
// need to be frame aligned; for those that do, use requestAnimationFrame.
let frameInterval: number = 5;
let startTime = -1;
function shouldYieldToHost(): boolean {
    if (needsPaint) {
        // Yield now.
        return true;
    }
    const timeElapsed = getCurrentTime() - startTime;
    if (timeElapsed < frameInterval) {
        // The main thread has only been blocked for a really short amount of time;
        // smaller than a single frame. Don't yield yet.
        return false;
    }
    // Yield now.
    return true;
}
function requestPaint() {
    {
        needsPaint = true;
    }
}
function forceFrameRate(fps: number) {
    if (fps < 0 || fps > 125) {
        // Using console['error'] to evade Babel and ESLint
        console['error']('forceFrameRate takes a positive int between 0 and 125, ' +
            'forcing frame rates higher than 125 fps is not supported');
        return;
    }
    if (fps > 0) {
        frameInterval = Math.floor(1000 / fps);
    }
    else {
        // reset the framerate
        frameInterval = 5;
    }
}
const performWorkUntilDeadline = () => {
    {
        needsPaint = false;
    }
    if (isMessageLoopRunning) {
        const currentTime = getCurrentTime();
        // Keep track of the start time so we can measure how long the main thread
        // has been blocked.
        startTime = currentTime;
        // If a scheduler task throws, exit the current browser task so the
        // error can be observed.
        //
        // Intentionally not using a try-catch, since that makes some debugging
        // techniques harder. Instead, if `flushWork` errors, then `hasMoreWork` will
        // remain true, and we'll continue the work loop.
        let hasMoreWork = true;
        try {
            hasMoreWork = flushWork(currentTime);
        }
        finally {
            if (hasMoreWork) {
                // If there's more work, schedule the next message event at the end
                // of the preceding one.
                schedulePerformWorkUntilDeadline();
            }
            else {
                isMessageLoopRunning = false;
            }
        }
    }
};
let schedulePerformWorkUntilDeadline: () => void;
if (typeof localSetImmediate === 'function') {
    // Node.js and old IE.
    // There's a few reasons for why we prefer setImmediate.
    //
    // Unlike MessageChannel, it doesn't prevent a Node.js process from exiting.
    // (Even though this is a DOM fork of the Scheduler, you could get here
    // with a mix of Node.js 15+, which has a MessageChannel, and jsdom.)
    // https://github.com/facebook/react/issues/20756
    //
    // But also, it runs earlier which is the semantic we want.
    // If other browsers ever implement it, it's better to use it.
    // Although both of these would be inferior to native scheduling.
    schedulePerformWorkUntilDeadline = () => {
        localSetImmediate!(performWorkUntilDeadline);
    };
}
else if (typeof MessageChannel !== 'undefined') {
    // DOM and Worker environments.
    // We prefer MessageChannel because of the 4ms setTimeout clamping.
    const channel = new MessageChannel();
    const port = channel.port2;
    channel.port1.onmessage = performWorkUntilDeadline;
    schedulePerformWorkUntilDeadline = () => {
        port.postMessage(null);
    };
}
else {
    // We should only fallback here in non-browser environments.
    schedulePerformWorkUntilDeadline = () => {
        localSetTimeout!(performWorkUntilDeadline, 0);
    };
}
function requestHostCallback() {
    if (!isMessageLoopRunning) {
        isMessageLoopRunning = true;
        schedulePerformWorkUntilDeadline();
    }
}
function requestHostTimeout(callback: (currentTime: number) => void, ms: number) {
    taskTimeoutID = startHostTimer(() => {
        callback(getCurrentTime());
    }, ms);
}
function cancelHostTimeout() {
    localClearTimeout!(taskTimeoutID);
    taskTimeoutID = undefined;
}
export { ImmediatePriority as unstable_ImmediatePriority, UserBlockingPriority as unstable_UserBlockingPriority, NormalPriority as unstable_NormalPriority, IdlePriority as unstable_IdlePriority, LowPriority as unstable_LowPriority, unstable_runWithPriority, unstable_next, unstable_scheduleCallback, unstable_cancelCallback, unstable_wrapCallback, unstable_getCurrentPriorityLevel, shouldYieldToHost as unstable_shouldYield, requestPaint as unstable_requestPaint, getCurrentTime as unstable_now, forceFrameRate as unstable_forceFrameRate, };
