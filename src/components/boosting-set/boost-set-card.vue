<template>
    <div id="card-frame" @focusin="focused = true" @focusout="focused = false">
        <div id="header-frame" @mousedown="expanded = running || !expanded">
            <button v-if="pinned !== undefined || frozenProps" id="pin"
                    title="Mark as favourite"
                    @click="(e: Event) => emit('changed', !!frozenProps || !pinned)">
                {{ frozenProps ? '🔒' : pinned ? '★' : '☆' }}
            </button>
            <div id="cost-info">
                <div>
                    <span> {{ formatNumber(tokenCost) }} </span>
                    <img src="/img/icons/token.png" alt="tok"/>
                </div>
                <div>
                    <span> {{ formatNumber(geCost) }} </span>
                    <img src="/img/icons/golden-egg.png" alt="GE"/>
                </div>
            </div>
            <div id="boost-info">
                <div v-for="boost in boosts" class="boost">
                    <img v-for="_ in (boost.amount ?? 1)*(boost.streamlined ?? 1)" :src="`/img/boosts/${boost.id}.png`" :alt="boost.id[0].toUpperCase()"/>
                    {{ Boost.getDescription(boost.id) }}
                </div>
            </div>
        </div>
        <div v-if="!collapsed" class="tag-container-population">
            <span v-for="(segment, i) in segments"
                  class="time-tag"
                  :class="{ focused: focusedSegment === i }"
                  :style="{ right: `${100-segment.population1*100}%` }"
                  v-html="formatNumber(segment.population)"
                  />
        </div>
        <div id="details-frame" :class="{ collapsed: collapsed }">
            <svg width="100%" :viewBox="`0 0 100 ${DETAIL_GRAPH_RATIO*100}`">
                <g> <!-- Middle segments -->
                    <polygon v-for="(segment, i) in segments"
                             class="details-graph-segment"
                             :class="[collapsed ? 'hide' : '', segment.speed]"
                             :points="`${segment.time1*100-1},${DETAIL_GRAPH_RATIO*100-2}
                                       ${segment.population1*100-1},2
                                       ${segment.population0*100-1},2
                                       ${segment.time0*100-1},${DETAIL_GRAPH_RATIO*100-2}`"
                             @mouseenter="focusedSegment = i"
                             @touchstart="focusedSegment = i"
                             @mouseleave="focusedSegment = undefined"
                             @touchend="focusedSegment = undefined"
                             />
                </g>
                <g> <!-- Images -->
                <template v-for="(segment, i) in segments">
                    <image v-if="segment.img"
                           :class="{ focused: focusedSegment === i }"
                           :href="segment.img"
                           :x="segment.time1*90 + segment.population1*10 - 4"
                           :y="DETAIL_GRAPH_RATIO*80 - 2.5"
                           height="5" width="5"
                           />
                </template>
                </g>
                <g v-if="progress"> <!-- Progress segment -->
                    <polygon class="details-graph-progress-segment"
                             :points="`${progress.pTime*100-1},${DETAIL_GRAPH_RATIO*100-2}
                                       ${progress.pPopulation*100-1},2
                                       ${0},2
                                       ${0},${DETAIL_GRAPH_RATIO*100-2}`"
                             />
                </g>
                <g> <!-- Population bar -->
                    <rect v-for="segment in segments"
                          class="details-graph-bar" :class="segment.speed"
                          x="0" y="0" height="3" rx="1.5" ry="1.5"
                          :width="segment.population1*100"
                          />
                </g>
                <g> <!-- Time bar -->
                    <rect v-for="segment in segments"
                          class="details-graph-bar" :class="segment.speed"
                          x="0" height="3" rx="1.5" ry="1.5"
                          :y="DETAIL_GRAPH_RATIO*100-3"
                          :width="segment.time1*100"
                          />
                </g>
            </svg>
        </div>
        <button id="timer-button"
            :class="{ invalid: !running && checkpoints.length === 0 }"
                :title="running || checkpoints.length ? undefined :
                        'Nothing to time: invalid starting population, or habs already full (see Show overfill)'"
                @click="timerToggle">
            {{ running ? formatTime(BoostTimer.elapsed.value) : 'start' }}
        </button>
        <div class="tag-container-time">
            <span v-for="(segment, i) in segments.filter(x => x.time)"
                  class="time-tag"
                  :class="{ focused: focusedSegment === i }"
                  :style="{ right: collapsed ? `${100-segment.population1*100}%`
                                             : `${100-segment.time1*100}%`}"
                  v-html="formatTime(segment.time, 'm')"
                  />
        </div>
    </div>
</template>

<script setup lang="ts">
import * as T from '@/scripts/types.ts';
import { ref, computed } from 'vue';
import { formatNumber, formatTime } from '@/scripts/utils.ts';
import { focusRef } from '@/scripts/settings.ts';
import * as Boost from '@/scripts/boosts.ts';
import * as BoostTimer from '@/scripts/boost-timer.ts';


// Aspect ratio of detailed graph
const DETAIL_GRAPH_RATIO = .30;


const emit = defineEmits<{
    (e: 'changed', value: boolean): void
}>();


const props = defineProps<{
    boosts: { id: T.Boost, amount?: number, streamlined?: number }[],
    stats: { ihr: number, habCapacity: number }[], // ihr in /min
    dili: number,
    startPopulation?: number,
    pinned?: boolean, // not shown if undefined
    showOverfill?: boolean, // not shown if undefined
}>();

// When a timer is started, the current state is frozen. It is saved with the timer, so the card shows the same
// when it is created again while the timer runs, instead of whatever its props are at that point (e.g. still loading)
type Frozen = {
    boosts: typeof props.boosts;
    stats: typeof props.stats;
    dili: number;
    startPopulation?: number;
    pinned?: boolean;
    showOverfill?: boolean;
};

function isFrozen(x: unknown): x is Frozen {
    // The saved timer may come from another version
    const f = x as Partial<Frozen>;
    return Array.isArray(f?.boosts) && Array.isArray(f?.stats) && typeof f?.dili === 'number';
}

// The timer itself lives in BoostTimer, this card shows it if it is its own (identified by its boosts)
const timerKey = computed(() => props.boosts.map(b => `${b.id}:${b.amount ?? 1}:${b.streamlined ?? 1}`).join('+'));
const timer = computed(() => BoostTimer.current.value?.key === timerKey.value ? BoostTimer.current.value : null);
const running = computed(() => timer.value !== null);
const frozenProps = computed(() => timer.value && isFrozen(timer.value.data) ? timer.value.data : null);

const boosts = computed(() => (frozenProps.value ? frozenProps.value : props).boosts);
const stats  = computed(() => (frozenProps.value ? frozenProps.value : props).stats);
const dili   = computed(() => (frozenProps.value ? frozenProps.value : props).dili);
const startPopulation = computed(() => (frozenProps.value ? frozenProps.value : props).startPopulation);
const pinned = computed(() => (frozenProps.value ? frozenProps.value : props).pinned);
const showOverfill = computed(() => (frozenProps.value ? frozenProps.value : props).showOverfill);


// Logic for expanding to detailed view
const expanded = ref<boolean>(false);
const focused = focusRef();
const collapsed = computed<boolean>(() => !expanded.value && !focused.value && !running.value);

const focusedSegment = ref<number>();


// Starting population, or null if it is not valid (no milestones then, hence no timer)
const initialPopulation = computed(() => {
    const x = startPopulation.value ?? 0;
    return Number.isFinite(x) && x >= 0 ? x : null;
});

const tokenCost = computed(() => {
    let tot = 0;
    for (const b of boosts.value) {
        tot += Boost.getTokenCost(b.id)*(b.amount ?? 1)*(b.streamlined ?? 1);
    }
    return tot;
});

const geCost = computed(() => {
    let tot = 0;
    for (const b of boosts.value) {
        tot += Boost.getGECost(b.id)*(b.amount ?? 1)*(b.streamlined ?? 1);
    }
    return tot;
});

type Milestone = {
    time: number,
    population: number,
    speed: 'fast'|'slow'|'over',
    type: 'artiswap'|'boostswap'|'boostend'|'filled',
};

const milestones = computed<Milestone[]>(() => {
    // Nothing to show if the starting population is not valid, or if the habs start full while overfill is hidden
    const startingPopulation = initialPopulation.value;
    if (startingPopulation === null || stats.value.length === 0) return [];

    // Find the times when the boost state changes
    const times: number[] = [];
    const startTimes: number[] = [];
    for (const boost of boosts.value) {
        const duration = Boost.getDuration(boost.id);
        for (let i = 1; i <= (boost.streamlined ?? 1); i++) {
            if (!times.includes(duration*i)) times.push(duration*i);
        }
        for (let i = 1; i < (boost.streamlined ?? 1); i++) {
            if (!startTimes.includes(duration*i)) startTimes.push(duration*i);
        }
    }
    times.sort((a,b) => a-b);

    const ret: Milestone[] = [];

    let nextStatIdx = 0;
    let ihr = 0, habCapacity = 0;
    let filled = false;

    // At each time threshold, calculate the increased population
    let population = startingPopulation, prevTime = 0;

    while (population >= habCapacity) {
        if (nextStatIdx === stats.value.length) {
            habCapacity = population;
            break;
        }
        ihr = stats.value[nextStatIdx].ihr;
        habCapacity = stats.value[nextStatIdx].habCapacity;
        nextStatIdx++;
    }

    for (const time of times) {
        // step between prevTime and time
        let totalTachyon = 0;
        let totalBoost = 0;
        for (const boost of boosts.value) {
            if (Boost.getDuration(boost.id)*(boost.streamlined ?? 1) < time) continue;

            if (Boost.isTachyon(boost.id)) {
                totalTachyon += Boost.getMultiplier(boost.id)*(boost.amount ?? 1);
            } else if (Boost.isBoostBeacon(boost.id)) {
                totalBoost += Boost.getMultiplier(boost.id)*(boost.amount ?? 1);
            }
        }
        // no more tachyons? we're done.
        if (!totalTachyon) break;
        const boostBonus = (totalTachyon || 1)*(totalBoost || 1);


        while (true) {
            const filledTime = prevTime + (habCapacity - population)/(boostBonus*ihr*dili.value);
            if (filledTime >= time) break;

            // Milestone: Hab capacity reached + potential artifact swap
            population = habCapacity;
            prevTime = filledTime;

            if (nextStatIdx === stats.value.length) {
                // Milestone: We're out of IHR sets, we're done
                if (!filled) {
                    // Only register the first time we fill habs, unless they were already full to begin with
                    if (filledTime > 0) {
                        const speed = totalBoost ? 'fast' : 'slow';
                        ret.push({ population: habCapacity, time: filledTime*dili.value, speed, type: 'filled' });
                    }
                    filled = true;
                }
                if (showOverfill.value) {
                    break;
                } else {
                    return ret;
                }
            }

            // Milestone: Move to next IHR set
            const speed = filled ? 'over' : (totalBoost ? 'fast' : 'slow');
            ret.push({ population: habCapacity, time: filledTime*dili.value, speed, type: 'artiswap' });
            ihr = stats.value[nextStatIdx].ihr;
            habCapacity = stats.value[nextStatIdx].habCapacity;
            nextStatIdx++;
        }

        // Milestone: boost state change
        population += boostBonus*ihr*(time - prevTime)*dili.value;
        prevTime = time;

        const type = startTimes.includes(time) ? 'boostswap' : 'boostend';
        const speed = filled ? 'over' : (totalBoost ? 'fast' : 'slow');
        ret.push({ population, time: time*dili.value, speed, type });
    }

    return ret;
});



// Visual segments used for showing population and time progress
type Segment = {
    population0: number, population1: number, // population ratios on the graph
    population: number, // actual population
    time0: number, time1: number, // time ratios on the graph
    time: number, // actual time
    speed: ''|'fast'|'slow'|'over',
    img?: string,
};

const segments = computed<Segment[]>(() => {
    const ret: Segment[] = [];
    if (milestones.value.length === 0) return ret;

    const maxTime = milestones.value.at(-1)!.time;
    const maxPopulation = Math.max(stats.value.at(-1)!.habCapacity, milestones.value.at(-1)!.population);

    let prevTime = 0, prevPopulation = initialPopulation.value!;

    if (prevPopulation > 0) {
        ret.push({
            population0: 0,
            population1: prevPopulation/maxPopulation,
            time0: 0,
            time1: 0,
            population: prevPopulation,
            time: 0,
            speed: '',
        });
    }

    for (const { time, population, speed, type } of milestones.value) {
        ret.push({
            population0: prevPopulation/maxPopulation,
            population1: population/maxPopulation,
            time0: prevTime/maxTime,
            time1: time/maxTime,
            population,
            time,
            speed,
            img: type === 'artiswap'  ? '/img/icons/gusset-swap.png' :
                 type === 'boostswap' ? '/img/icons/boost-swap.png' :
                 undefined,
        });
        prevTime = time;
        prevPopulation = population;
    }
    return ret.reverse();
});


// Checkpoints of the timer: when something has to be done, or at the end, in seconds since timer start
const checkpoints = computed<BoostTimer.Checkpoint[]>(() => {
    const ret = [];

    for (const milestone of milestones.value) {
        let time = milestone.time, title, msg;
        switch (milestone.type) {
            case 'filled':
                title = "⏱️ eica - Habs filled";
                break;
            case 'artiswap':
                // remove 5s to give some margin
                time -= 5/60;
                title = "⏱️ eica - Time to swap artifacts";
                break;
            case 'boostswap':
                title = "⏱️ eica - Time to restart boosts";
                break;
        }
        if (title) {
            ret.push({ time: time*60, title, msg });
        }
    }

    if (ret.length === 0 && milestones.value.length > 0) {
        ret.push({ time: milestones.value.at(-1)!.time*60, title: "⏱️ eica - Boosts have expired" });
    }

    return ret.sort((a,b) => a.time - b.time);
});

// Proportions of the total time and population reached by the running timer
const progress = computed(() => {
    const maxTime = milestones.value.at(-1)?.time;
    if (!running.value || !maxTime) return null;

    const pTime = Math.min(BoostTimer.elapsed.value/60/maxTime, 1);
    for (const segment of segments.value) {
        if (pTime < segment.time0) continue;
        const p = (pTime - segment.time0)/(segment.time1 - segment.time0);
        return { pTime, pPopulation: p*(segment.population1 - segment.population0) + segment.population0 };
    }
    return null;
});

function timerToggle() {
    if (running.value) {
        BoostTimer.stop();
        return;
    }
    BoostTimer.start(timerKey.value, checkpoints.value, {
        boosts: props.boosts.map(b => ({ ...b })),
        stats:  props.stats.map(s => ({ ...s })),
        dili: props.dili,
        startPopulation: props.startPopulation,
        pinned: true,
        showOverfill: props.showOverfill,
    } satisfies Frozen);
    emit('changed', true);
}

</script>

<style scoped>

#card-frame {
    position: relative;
    display: flex;
    flex-flow: column nowrap;
    align-items: center;
    border-radius: 1em;
    font: 1.1em always-together;
    outline: none;
}

#card-frame:focus-within #header-frame {
    outline: auto;
}

#header-frame {
    position: relative;
    display: flex;
    flex-flow: row nowrap;
    gap: .5em;
    padding: 0.5em 1em 0 1em;
    background-color: #333333;
    border-radius: 2em 2em 0 0;
    box-shadow: 0 0 .5em var(--bg-hover-color) inset;
    cursor: pointer;
}

img {
    height: 0.75em;
    transform: scale(1.5);
}

#details-frame {
    position: relative;
    width: 16em;
    border: 1px var(--bg-alt-color) solid;
    border-radius: 0.48em;
    padding: 0.16em;
    background: var(--bg-color);
    height: calc(16em * v-bind(DETAIL_GRAPH_RATIO));
    overflow: clip;
    transition: height 0.3s;
}

#details-frame.collapsed {
    height: 0.48em;
}

#pin {
    position: absolute;
    top: 0;
    left: 0;
    width: 1em;
    height: 1em;
    scale: 1.8;
    padding: 0;
    background: none;
    cursor: pointer;
}

#pin:hover {
    color: var(--valid-hover-color);
}

#pin:focus {
    outline: none;
    color: var(--valid-color);
}

#cost-info {
    display: flex;
    flex-flow: column;
    align-items: flex-end;
}

#cost-info div span {
    padding: 0 0.2em;
}

#boost-info {
    display: flex;
    flex-flow: column;
    align-items: flex-start;
}

#bar-frame {
    position: relative;
    display: flex;
    flex-flow: row nowrap;
    align-items: center;
    border: 1px var(--bg-alt-color) solid;
    border-radius: 0.5em;
}

.details-graph-bar,
.details-graph-segment {
    stroke: var(--bg-color);
    stroke-width: 0.1;
}

.details-graph-bar:not(:first-child),
.details-graph-segment:not(:first-child) {
    filter: drop-shadow(1px 0 0.5px #0004);
}

.details-graph-segment {
    opacity: 1;
    transition: opacity .2s;
}
.details-graph-segment.hide {
    opacity: 0;
}

.details-graph-segment            { fill: #8888; }
.details-graph-segment:hover      { fill: #888; }
.details-graph-segment.fast       { fill: #3848; }
.details-graph-segment.fast:hover { fill: #384; }
.details-graph-segment.slow       { fill: #3878; }
.details-graph-segment.slow:hover { fill: #387; }
.details-graph-segment.over       { fill: #7848; }
.details-graph-segment.over:hover { fill: #784; }

.details-graph-progress-segment {
    fill: #8884;
    stroke: var(--valid-color);
    stroke-width: 0.5;
    pointer-events: none;
}

.details-graph-bar      { fill: #888; }
.details-graph-bar.fast { fill: #384; }
.details-graph-bar.slow { fill: #387; }
.details-graph-bar.over { fill: #784; }

svg image {
    pointer-events: none;
    opacity: 0.5;
}

svg image.focused {
    opacity: 1;
}

.tag-container-time {
    position: relative;
    width: 16em;
}

.tag-container-population {
    position: relative;
    width: 16em;
    z-index: 1;
    top: 0.8em;
}

.time-tag {
    position: absolute;
    padding: .25em .5em 0 .5em;
    border-radius: .5em 0 .5em .5em;
    box-shadow: .0em 0 .4em #0008;
    background: var(--bg-alt-color);
    opacity: 0.9;
    text-wrap: nowrap;
    transition: right 0.3s;
}

.time-tag:hover,
.time-tag:active,
.time-tag:focus,
.time-tag.focused {
    z-index: 2;
    opacity: 1;
    box-shadow: .0em 0 .6em #000;
}

#timer-button {
    position: absolute;
    bottom: 0;
    left: 0;
    padding: 0.16em 0.4em 0 .4em;
    height: 1.2em;
    min-width: 1.2em;
    border-radius: v-bind(collapsed ? '0.4em' : '0') 0.4em 0 0.4em;
    font: inherit;
    opacity: 1;
    transition: all .15s;
}

#timer-button.hide {
    opacity: 0;
}

</style>

