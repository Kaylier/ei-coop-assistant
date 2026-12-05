<template>

    <header>
        <nav>
            <router-link to="/" class="router-link logo" aria-label="Coop Assistant">
                <img src="/favicon.png" id="logo-img" alt="" />
                <h1>Coop Assistant</h1>
            </router-link>
            <router-link to="/hoa" class="router-link" aria-label="Hall of Artifacts">
                <img src="/img/icons/hoa.png" alt="" />
                <span>Hall of Artifacts</span>
            </router-link>
            <router-link to="/earning-set" class="router-link" aria-label="Earning">
                <img src="/img/icons/earning-set.png" alt="" />
                <span>Earning</span>
            </router-link>
            <router-link to="/boosting-set" class="router-link" aria-label="Boosting">
                <img src="/img/icons/boosting-set.png" alt="" />
                <span>Boosting</span>
            </router-link>
            <router-link to="/laying-set" class="router-link" aria-label="Laying">
                <img src="/img/icons/laying-set.png" alt="" />
                <span>Laying</span>
            </router-link>
        </nav>
    </header>

    <main>
        <img src="/img/icons/loading.svg" id="page-loading" />
        <router-view />
        <div class="filler" />
        <item-tooltip ref="itemTooltip" />
    </main>

    <footer>
        <a href="javascript:localStorage.clear();location.reload();">clear cache</a>
        <a href="https://github.com/Kaylier/ei-coop-assistant">source code</a>
    </footer>

</template>

<style src="@/styles/style.css" />

