/*
 * Timer going through checkpoints at given times after its start (used by the boost set cards)
 *
 * The timer needs nothing but the clock. Notifications are a bonus on top: if the browser supports them and
 * the user allowed them, a notification is shown at each checkpoint, otherwise the timer works the same.
 *
 * Browsers throttle the timers of hidden pages, and mobile ones freeze or even discard them.
 * Hence nothing here relies on a timeout being on time: checkpoints are checked against timestamps,
 * and the ones missed are handled as soon as the page wakes up (or reloads, as the timer is saved).
 * Notifications that are too old by then are dropped. Not even this can help if the page is closed.
 *
 * Notifications are shown through a service worker (public/sw.js), the only way on mobile Chrome.
 * Only one timer runs at a time, starting another one replaces it.
 * Several tabs are not synchronized: each one runs the timer it knew when it was loaded.
 */

import { computed, ref } from 'vue';
import { createSetting } from '@/scripts/settings.ts';
import { formatTime } from '@/scripts/utils.ts';


export type Checkpoint = {
    time: number, // in seconds since start
    title: string, // used by the notification
    msg?: string,
};

export type RunningTimer = {
    key: string, // identifies what is timed
    startedAt: number, // in ms since epoch
    checkpoints: Checkpoint[], // sorted, never empty
    reached: number, // number of checkpoints already reached
    data: unknown, // whatever the starter wants back (e.g. its state when starting), must be JSON-friendly
};


// A notification later than this is announced with its delay, and later than STALE_SECONDS it is dropped
const LATE_SECONDS = 15;
const STALE_SECONDS = 10*60;

const WORKER_URL = `${import.meta.env.BASE_URL}sw.js`;

const hasNotifications = 'serviceWorker' in navigator && 'Notification' in window;


const timer = createSetting<RunningTimer|null>({
    localStorageKey: 'boosting-timer',
    defaultValue: null,
    parser: parseTimer,
});

const now = ref(Date.now()); // refreshed every second while a timer runs, for display only

/** The running timer, if any */
export const current = computed(() => timer.value);

/** Seconds since the start of the running timer */
export const elapsed = computed(() => timer.value ? (now.value - timer.value.startedAt)/1000 : 0);


function parseTimer(s: string): RunningTimer|null {
    const t = JSON.parse(s);
    const valid = typeof t?.key === 'string' && Number.isFinite(t.startedAt)
               && Array.isArray(t.checkpoints) && t.checkpoints.length > 0
               && Number.isInteger(t.reached) && t.reached >= 0 && t.reached < t.checkpoints.length
               && t.checkpoints.every((c: Checkpoint) => Number.isFinite(c?.time) && typeof c.title === 'string')
               && typeof t.data === 'object' && t.data !== null;
    return valid ? t : null;
}


let timeouts: number[] = [];
let ticker: number|undefined;

function arm() {
    disarm();
    const t = timer.value;
    if (!t) return;
    // All the timeouts are set from here rather than each from the previous one:
    // browsers throttle chained timers of hidden pages much harder.
    for (let i = t.reached; i < t.checkpoints.length; i++) {
        const delay = Math.max(0, t.startedAt + t.checkpoints[i].time*1000 - Date.now());
        timeouts.push(window.setTimeout(() => advance(i + 1), delay));
    }
    now.value = Date.now();
    ticker = window.setInterval(() => { now.value = Date.now(); }, 1000);
}

function disarm() {
    timeouts.forEach(clearTimeout);
    timeouts = [];
    clearInterval(ticker);
    ticker = undefined;
}

/**
 * Reach every checkpoint that is due, then end the timer after the last one.
 * A timeout vouches for its own checkpoint (and the previous ones) even if the clock disagrees.
 */
function advance(vouchedCount = 0) {
    const t = timer.value;
    if (!t) return;

    now.value = Date.now();
    const seconds = (now.value - t.startedAt)/1000;
    let reached = t.reached;
    while (reached < t.checkpoints.length && (reached < vouchedCount || t.checkpoints[reached].time <= seconds)) {
        const delay = seconds - t.checkpoints[reached].time;
        if (delay <= STALE_SECONDS) notify(t, reached, delay);
        reached++;
    }

    if (reached === t.reached) return;
    if (reached === t.checkpoints.length) {
        stop();
    } else {
        timer.value = { ...t, reached };
    }
}

/** Show the notification of a checkpoint, if notifications are available. Never throws. */
async function notify(t: RunningTimer, index: number, delay: number) {
    if (!hasNotifications || Notification.permission !== 'granted') return;

    const { title, msg } = t.checkpoints[index];
    const body = [msg, delay > LATE_SECONDS ? `${formatTime(delay)} ago` : ''].filter(Boolean).join(' · ');
    try {
        // Without worker, there is nothing to wait for (`ready` would never resolve)
        if (!await navigator.serviceWorker.getRegistration()) return;
        const registration = await navigator.serviceWorker.ready;
        // The tag keeps several tabs running the same timer from piling up the same notification
        await registration.showNotification(title, { body: body || undefined, tag: `eica-timer-${t.startedAt}-${index}` });
    } catch (e) {
        console.error("Cannot show notification", e);
    }
}

async function registerWorker() {
    try {
        await navigator.serviceWorker.register(WORKER_URL);
    } catch (e) {
        console.error("Cannot register service worker", e);
    }
}

/**
 * Get ready to show notifications: ask for the permission if needed, then set the service worker up.
 * Gives up silently if they are not available or refused, the timer does not depend on them.
 */
async function enableNotifications() {
    if (!hasNotifications) return;
    if (Notification.permission === 'default') {
        try {
            await Notification.requestPermission();
        } catch {
            return;
        }
    }
    if (Notification.permission === 'granted') await registerWorker();
}


/**
 * Start a timer, replacing the running one. Does nothing without checkpoints.
 * Call it directly from a user action: it may ask for the permission to show notifications.
 */
export function start(key: string, checkpoints: Checkpoint[], data: object) {
    if (checkpoints.length === 0) return;

    timer.value = { key, startedAt: Date.now(), checkpoints, reached: 0, data };
    arm();
    enableNotifications();
}

export function stop() {
    disarm();
    timer.value = null;
}


// A timer left by a previous page load (reload, or page discarded by the browser) goes on
if (timer.value) {
    arm();
    if (hasNotifications && Notification.permission === 'granted') registerWorker();
}

// Catch up as soon as the page wakes up
document.addEventListener('visibilitychange', () => { if (!document.hidden) advance(); });
window.addEventListener('pageshow', () => advance());
