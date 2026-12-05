<template>
    <load-eid v-model="userData"/>

    <a v-if="sets.length" class="quick-link" href="#artifacts">go to artifacts</a>

    <section class="inputs">
        <setting-switch :hide="!userData?.virtueItems.length"
                        label="Path of"
                        id="farm"
                        v-model="farmSetting"
                        :options="[
                                  { value: 0, label: 'Enlightenment' },
                                  { value: 1, label: 'Virtue' },
                                  ]"/>
    </section>

    <section v-if="userData" class="main">
        <div v-if="sets.length" class="sets" id="sets">
            <inventory-frame v-for="set in sets"
                             :key="JSON.stringify(set)"
                             :artifacts="set"
                             :isSet="true"
                             :userData="userData"
                             :column="4" :row="1"
                             />
        </div>
        <div v-if="boxes.length" class="inventory" id="artifacts" :style="{ '--longest': boxes[0].columns }">
            <inventory-frame v-for="box in boxes"
                             :key="box.category"
                             :artifacts="box.items"
                             :style="{ '--wanted': box.columns }"
                             />
        </div>
    </section>
</template>

<style scoped src="@/styles/hoa.css"></style>

<script setup lang="ts">
import { shallowRef, computed } from 'vue';
import * as T from '@/scripts/types.ts';
import { createSetting } from '@/scripts/settings.ts';


const farmSetting = createSetting<number>({
    localStorageKey: 'hoa-farm',
    defaultValue: 0,
});


const userData = shallowRef<T.UserData>();

// Sets belong to the Enlightenment path
const sets = computed(() => farmSetting.value == 0 ? userData.value?.sets ?? [] : []);

// Items of the selected path, one group per family
const groups = computed(() => groupItems(farmSetting.value == 1 ? userData.value?.virtueItems
                                                                : userData.value?.items));

// Groups of a same category share a box: the artifact families, the stones, the ingredients.
// In a box, each group ends its row (null), and `columns` is the length of the longest one.
const boxes = computed(() => {
    const categories = new Map<T.ItemCategory, T.Item[][]>();
    for (const group of groups.value) {
        const category = group[0].category;
        categories.set(category, [...categories.get(category) ?? [], group]);
    }
    return [...categories].map(([category, categoryGroups]) => ({
        category,
        items: categoryGroups.flatMap<T.Item | null>((group, i) => i ? [null, ...group] : group),
        columns: Math.max(...categoryGroups.map(group => group.length)),
    }));
});


function isArtifact(item: T.Item): item is T.Artifact {
    return item.category === T.ItemCategory.ARTIFACT;
}

/*
 * Count the amount of items with a certain rarity
 */
function countRarity(items: T.Item[], rarity: T.Rarity | null): number {
    let c = 0;
    for (const item of items) {
        if (rarity !== null && !isArtifact(item)) continue;
        if (rarity !== null && (item as T.Artifact).rarity !== rarity) continue;
        c += item.quantity ?? 1;
    }
    return c;
}

/*
 * Count the amount of stones slotted in an item
 */
function countStones(item: T.Item): number {
    if (!isArtifact(item)) return 0;
    return (item as T.Artifact).stones.reduce((tot: number, stone: T.Stone | null) =>
                                              tot = (stone === null) ? tot : tot + 1,
                                              0);
}

function groupItems(items?: T.Item[]): T.Item[][] {

    items = [...items ?? []].sort((a, b) =>
           a.category - b.category
        || a.family - b.family
        || b.tier - a.tier
        || (isArtifact(b) ? b.rarity : T.Rarity.COMMON) - (isArtifact(a) ? a.rarity : T.Rarity.COMMON)
        || countStones(b) - countStones(a)
        || (a.id ?? 0) - (b.id ?? 0));

    const groups = new Map<string, T.Item[]>();
    for (const item of items) {
        // Artifacts are grouped by family, while all stones are together, and all ingredients too
        const key = isArtifact(item) ? `${item.category}-${item.family}` : `${item.category}`;
        if (!groups.has(key))
            groups.set(key, []);
        groups.get(key)!.push(item);
    }

    const sortedGroups: T.Item[][] = [...groups.values()].sort((a, b) =>
            a[0].category - b[0].category
         || countRarity(b, T.Rarity.LEGENDARY) - countRarity(a, T.Rarity.LEGENDARY)
         || countRarity(b, T.Rarity.EPIC) - countRarity(a, T.Rarity.EPIC)
         || countRarity(b, T.Rarity.RARE) - countRarity(a, T.Rarity.RARE)
         || countRarity(b, null) - countRarity(a, null));

    return sortedGroups;
}

</script>

