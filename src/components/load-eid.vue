<template>
    <section class="loading">
        <div v-if="Object.keys(savedEIDS.value).length > 1" id="saved-eids">
            <div v-for="[key, label] in Object.entries(savedEIDS.value)" :key="key">
                <button class="load" @click="loadSavedEid(key)">
                Load {{ label || key }}
                </button>
                <button class="edit" :aria-label="`Rename or remove ${label || key}`" @click="renameSavedEid(key, label)">✎</button>
            </div>
        </div>
        <form id="eid" @submit.prevent="fetchEid(eid)">
            <input type="text"
                   placeholder="EIxxxxxxxxxxxxxxxx"
                   :class="{ invalid: !checkEID(eid) }"
                   v-model="eid"
                   />
            <button :disabled="!checkEID(eid) || isLoadingEID"
                    :class="{ invalid: !checkEID(eid), 'tooltip-icon': !checkEID(eid) }"
                    >
                Load from EID
                <span v-if="!checkEID(eid)" class="tooltip-text invalid-text">
                    Player EID must be of the form<br/>
                    EI1234567890123456 (16 digits)
                </span>
            </button>
        </form>
        <div v-if="isLoadingEID" class="status active-text">
            <img src="/img/icons/loading.svg" />
        </div>
        <pre v-else-if="errorMsg" class="invalid-text">{{ errorMsg }}</pre>
        <div v-else-if="!userData || !userData.items" class="status invalid-text">
            No inventory loaded
        </div>
        <div v-else-if="userData.items.length" class="status valid-text">
            {{ itemCount.toLocaleString() }} items loaded - {{ userData.date.toLocaleString() }}
            <span v-if="Date.now() - userData.date.getTime() > 3600000*24*7" tabindex="0" class="tooltip-icon warning-text">
                ⚠
                <span class="tooltip-text">
                    This inventory has not been updated for over a week.<br/>
                    Load it again to take new artifacts into account.
                </span>
            </span>
            <br/>
            <span v-if="userData.colleggtibles === null" class="warning-text">
                Colleggtible bonuses will be ignored, failed to detect them.
            </span>
        </div>
        <div v-else class="status invalid-text">
            Empty inventory
        </div>
    </section>
</template>

<script setup lang="ts">
import { onMounted, ref, computed } from 'vue';
import * as T from '@/scripts/types.ts';
import { checkEID, checkSID } from '@/scripts/utils.ts';
import { createSetting } from '@/scripts/settings.ts';
import { getUserData } from '@/scripts/api.ts';
import { Effects } from '@/scripts/effects.ts';
import type { EffectKey } from '@/scripts/effects.ts';

const userData = defineModel<T.UserData>({ required: true });

const eid = ref<string>("");
const isLoadingEID = ref<boolean>(false);
const errorMsg = ref<string>("");
const savedEIDS = createSetting<Record<string, string>>({
    localStorageKey: 'saved-eids',
    defaultValue: {},
});

const itemCount = computed((): number => {
    return userData.value?.items?.reduce((tot: number, cur: T.Item) => tot + (cur.quantity ?? 1), 0) ?? 0;
});

onMounted(async () => {
    const queryEID = (new URLSearchParams(window.location.search)).get('eid');
    const storedEID = localStorage.getItem('player-eid');

    let reload: boolean = (new URLSearchParams(window.location.search)).has('reload');

    if (queryEID && checkEID(queryEID)) {
        eid.value = queryEID;
        reload ||= queryEID !== storedEID;
    } else if (storedEID && checkEID(storedEID)) {
        eid.value = storedEID;
    }

    await load(eid.value, reload);

    // Clean up obsolete entries
    if ('user-data' in localStorage) {
        localStorage.removeItem('user-data')
    }
});

async function loadSavedEid(saved: string) {
    const reload = (eid.value == saved);
    eid.value = saved;
    await load(saved, reload);
}

function renameSavedEid(key: string, label: string) {
    const newLabel = prompt('Enter an alias for this EID, leave empty to remove:', label)
    if (newLabel) {
        savedEIDS.value[key] = newLabel;
    } else if (newLabel != null) {
        delete savedEIDS.value[key];
        if ('user-data-'+key in localStorage) {
            localStorage.removeItem('user-data-'+key);
        }
    }
    savedEIDS.value = { ...savedEIDS.value };
}

async function load(eid: string, reload: boolean) {
    const saved = localStorage.getItem('user-data-'+eid);
    let loaded = null;
    if (!reload && saved) {
        try {
            loaded = JSON.parse(saved);
            if (loaded && loaded.date)
                loaded.date = new Date(loaded.date);
            if (loaded && loaded.baseEffects)
                loaded.baseEffects = Effects.fromJSON(loaded.baseEffects as Record<EffectKey, number>);
            if (loaded && loaded.maxedEffects)
                loaded.maxedEffects = Effects.fromJSON(loaded.maxedEffects as Record<EffectKey, number>);
        } catch (err) {
            console.warn('Clearing invalid JSON from user-data:', err);
            localStorage.removeItem('user-data-'+eid);
            loaded = null;
        }
    }

    if (loaded) {
        // User data found in localStorage, use it
        userData.value = loaded;
    } else if (checkEID(eid)) {
        await fetchEid(eid);
    }
}

async function fetchEid(eid: string) {
    if (!checkEID(eid))
        throw new Error("Invalid EID format");

    if (isLoadingEID.value) return;

    console.log("Loading from EID", eid);

    isLoadingEID.value = true;
    errorMsg.value = "";


    let loaded: T.UserData|null = null;
    try {
        loaded = await getUserData(eid);
    } catch (e) {
        console.error("Error loading user data:", e);
        errorMsg.value = String(e);
    }

    isLoadingEID.value = false;

    if (loaded) {
        userData.value = loaded;
        if (!checkSID(eid)) {
            localStorage.setItem('player-eid', eid);
            localStorage.setItem('user-data-'+eid, JSON.stringify(loaded));
            if (!(eid in savedEIDS.value)) {
                savedEIDS.value = { ...savedEIDS.value, [eid]: eid };
            }
        }
    }
}

</script>

<style scoped>

.loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 100%;
    overflow-wrap: anywhere;
}

#saved-eids {
    display: flex;
    flex-flow: row wrap;
    justify-content: center;
    align-content: center;
    gap: 0.75rem;
    min-height: 2.25rem;
}

#saved-eids > div {
    display: flex;
}

#saved-eids button {
    padding: 0.4em;
}

#saved-eids button:first-child {
    border-radius: 10px 0 0 10px;
}

#saved-eids button:last-child {
    border-radius: 0 10px 10px 0;
}

#saved-eids .load {
    padding-inline: 0.8em;
}

#saved-eids .edit {
    flex: none;
    background-color: var(--invalid-color);
}

#saved-eids .edit:hover {
    background-color: var(--invalid-hover-color);
}

#eid {
    display: flex;
    box-sizing: border-box;
    max-width: 100%;
    padding: 1em;
}

#eid input, #eid button {
    box-sizing: border-box;
    width: 13.2em;
    max-width: 100%;
    padding: 0.75em 1.5em;
    font-size: 0.95em;
}

#eid input {
    border-radius: 10px 0 0 10px;
}

/* Conceal the EID unless something in this component has focus */
.loading:not(:focus-within) #eid input:not(:placeholder-shown) {
    color: transparent;
    text-shadow: 0 0 .5em var(--text-color);
    text-align: center;
    -webkit-text-security: disc;
}

#eid button {
    border-radius: 0 10px 10px 0;
}

@media (max-width: 29em) {
    #eid {
        flex-direction: column;
    }

    #eid input {
        border-radius: 10px 10px 0 0;
    }

    #eid button {
        border-radius: 0 0 10px 10px;
    }
}

.loading pre {
    white-space: pre-wrap;
}

/* Message line: keeps its height whether it holds text or the spinner */
.status {
    font-size: 0.75em;
    font-style: italic;
    min-height: 3em;
    align-content: center;
    text-align: center;
}

.loading img {
    height: min(4em, 12vw);
    width: min(4em, 12vw);
    margin: auto;
}

</style>
