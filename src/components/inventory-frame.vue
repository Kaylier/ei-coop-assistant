<template>
    <div class="frame" ref="frame"
         :style="frameStyles"
         tabindex="0"
         @keydown="handleKeydown"
         @focus="changeFocus(sandboxLink ? -1 : 0)"
         @blur="changeFocus()">
        <a v-if="sandboxLink" :href="sandboxLink" target='_blank'
           class="sandbox-link"
           title="Open in sandbox"
           tabindex="-1">
            <img src="/img/icons/sandbox.png" alt="🔗"/>
        </a>
        <div v-for="(item, index) in artifacts"
             class="subframe" :class="{ 'rowbreak': !isSet && !item, 'focused': index === currentFocusIndex }"
             @click="changeFocus(index)">
            <item-frame v-if="item" :item="item" />
        </div>
    </div>
</template>

<script setup lang="ts">
import { ref, watch, computed, nextTick } from 'vue';
import * as T from '@/scripts/types.ts';
import { getSandboxLink } from '@/scripts/api.ts';

const props = defineProps<{
    // A null is an empty slot in a set. Elsewhere, it ends the row: the next item starts a new one
    artifacts: T.Item[],
    isSet?: boolean,
    deflectorBonus?: number,
    userData?: T.UserData,
    boosts?: T.BoostCategory[],
    column?: number,
    row?: number,
    virtue?: boolean,
    enlightenment?: boolean,
}>();

const sandboxLink = ref<string | null>(null);
const previousFocusIndex = ref<number | null>(null);
const currentFocusIndex = ref<number>(-1);
const frame = ref<HTMLElement | null>(null);

// With `column` (and `row`), a fixed grid, such as a set. Otherwise the items flow, and wrap to the width
const frameStyles = computed(() => ({
    gridTemplateColumns: props.column && `repeat(${props.column}, var(--cell, 1fr))`,
    gridTemplateRows   : props.row    && `repeat(${props.row   }, var(--cell, 1fr))`,
}));

/*
 * Index of the item a row below (direction 1) or above (-1): the one in the same column, or else the
 * closest on its left. Rows and columns are whatever the layout made of them, so look at where the
 * items are drawn. Past the last or first row, go to the last item or `minIndex`.
 */
function verticalNeighbour(direction: 1 | -1, minIndex: number): number {
    const drawn = Array.from(frame.value?.querySelectorAll('.subframe') ?? [])
        .map((element, index) => ({ index, box: element.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0);   // a row break is not drawn
    const here = drawn.find(({ index }) => index === currentFocusIndex.value)?.box;
    if (!drawn.length) return currentFocusIndex.value;
    if (!here) return direction > 0 ? drawn[0].index : minIndex;   // from the sandbox link

    const distance = (box: DOMRect) => (box.top - here.top) * direction;
    const ahead = drawn.filter(({ box }) => distance(box) > 1);
    if (!ahead.length) return direction > 0 ? drawn[drawn.length - 1].index : minIndex;

    const nearest = Math.min(...ahead.map(({ box }) => distance(box)));
    const row = ahead.filter(({ box }) => distance(box) - nearest < 1);
    return (row.filter(({ box }) => box.left <= here.left + 1).pop() ?? row[0]).index;
}

async function handleKeydown(event: KeyboardEvent) {
    const { key } = event;
    // sandbox link is treated as index -1
    const minIndex = sandboxLink.value ? -1 : 0;
    const maxIndex = props.artifacts.length - 1;
    let newIndex = currentFocusIndex.value;

    switch (key) {
        case 'ArrowRight':
            // Move right to the first non-empty slot, with wrapping to next line
            if (newIndex < maxIndex)
                newIndex += 1;
            while (!props.artifacts[newIndex] && newIndex < maxIndex) {
                newIndex += 1;
            }
            break;
        case 'ArrowLeft':
            // Move left to the first non-empty slot, with wrapping to previous line
            if (minIndex < newIndex)
                newIndex -= 1;
            while (!props.artifacts[newIndex] && minIndex < newIndex) {
                newIndex -= 1;
            }
            break;
        case 'ArrowDown':
            newIndex = verticalNeighbour(1, minIndex);
            break;
        case 'ArrowUp':
            newIndex = verticalNeighbour(-1, minIndex);
            break;
        case 'Enter':
            if (currentFocusIndex.value === -1) {
                frame.value?.querySelector('a')?.click();
            }
            break;
        default:
            return;
    }

    if (await changeFocus(newIndex))
        event.preventDefault();
}

async function changeFocus(index?: number) {
    if (index === currentFocusIndex.value) return false;
    previousFocusIndex.value = currentFocusIndex.value;
    currentFocusIndex.value = index !== undefined ? index : -1;

    await nextTick();
    if (!frame.value) return false;

    const subframes = frame.value.querySelectorAll('.subframe');
    const prevIndex = previousFocusIndex.value;
    const currIndex = currentFocusIndex.value;

    if (prevIndex !== null) {
        subframes[prevIndex]?.querySelector('.item-frame')?.dispatchEvent(new Event('blur'));
    }

    if (currIndex !== null) {
        const currItem = subframes[currIndex]?.querySelector('.item-frame');
        if (currItem) {
            currItem.dispatchEvent(new Event('focus'));

            subframes[currIndex].scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
                inline: 'nearest'
            });
        }
    }
    return true;
}

watch(() => [props.userData, props.artifacts, props.deflectorBonus], updateSandboxLink, { immediate: true });

async function updateSandboxLink() {
    if (!props.isSet) return;
    try {
        sandboxLink.value = await getSandboxLink(props.artifacts as T.Artifact[],
                                                 props.userData, {
                                                 deflectorBonus: props.deflectorBonus,
                                                 boosts: props.boosts,
                                                 virtue: props.virtue,
                                                 enlightenment: props.enlightenment,
                                                 });
    } catch {
        sandboxLink.value = null;
    }
}
</script>

<style scoped>
.frame {
    position: relative;
    align-self: stretch;
    display: grid;
    grid-template-columns: repeat(auto-fill, var(--cell, 4.5rem));
    justify-content: center;
    height: auto;
    gap: var(--gap, min(0.5vw, 0.4em));
    padding: var(--gap, min(0.5vw, 0.4em));
    overflow: auto clip;
    background: var(--bg-hover-color);
    border-radius: 1em;
}

.subframe {
    background: var(--bg-alt-color);
    border-radius: 1em;
    max-width: var(--cell, 4.5rem);
    aspect-ratio: 1/1;
}

.subframe.focused {
    outline: auto;
}

/* Takes no room: it only makes the next item start a new row */
.rowbreak {
    display: none;
}

.rowbreak + .subframe {
    grid-column-start: 1;
}

.sandbox-link {
    position: absolute;
    top: 0.2em;
    left: 0.2em;
    font-size: 0.75em;
    text-decoration: none;
    width: 2em;
    height: 2em;
    text-align: left;
    z-index: 1;
}

.sandbox-link img {
    width: 1.1em;
    height: 1.1em;
}

</style>
