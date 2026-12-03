// ============================================================
//  LANSyncBox 官网 · 首页交互
//  平滑分段跳转 / 顶栏及站内锚点 / 右侧分段指示器 / 语言切换
// ============================================================

(function () {
    'use strict';

    var root = document.documentElement;

    // 下载链接渲染函数（由 initDownload 注入；语言切换后需重算，因为中文走 Gitee）
    var dlRender = null;

    // 平滑滑过去：滚动期间临时关闭 scroll-snap，
    // 否则吸附动画会把程序化滚动抢走，表现成「只换 hash 不动画面」
    var snapTimer = null;
    function goTo(el) {
        if (!el) return;
        var prev = root.style.scrollSnapType || '';
        root.style.scrollSnapType = 'none';
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.clearTimeout(snapTimer);
        snapTimer = window.setTimeout(function () {
            root.style.scrollSnapType = prev;
        }, 780);
    }

    function init() {
        // 先套用当前语言的文案
        window.applyI18n();

        // ---- 站内锚点：平滑滑过去（目标不存在则不做任何接管） ----
        Array.prototype.forEach.call(document.querySelectorAll('a[href^="#"]'), function (a) {
            a.addEventListener('click', function (e) {
                var id = a.getAttribute('href');
                if (!id || id.charAt(0) !== '#' || id.length < 2) return;
                var target = document.querySelector(id);
                if (!target) return;   // 帮助 / 反馈 尚未落地，暂不接管
                e.preventDefault();
                goTo(target);
                history.replaceState(null, '', id);
            });
        });

        initDots();
        initScrollHint();
        initHeroTitle();
        initReveal();
        initLangSwitcher();
        initDownload();
        initFaq();
        initBackLink();
        initDemoShimmer();
        initFeedbackCopy();
        initDownloadStats();
    }

    // ---- 滚动逐层出现：元素进入视口后淡入 + 上移，只触发一次 ----
    //      只动 opacity / transform；用户要求减少动效时不隐藏，直接显示
    function initReveal() {
        var items = document.querySelectorAll('.reveal');
        if (!items.length) return;

        // 标记已接管：<head> 里的兜底定时器据此不再撤销 .js
        document.documentElement.setAttribute('data-reveal-ready', '');

        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!('IntersectionObserver' in window) || reduce) {
            Array.prototype.forEach.call(items, function (el) { el.classList.add('is-in'); });
            return;
        }

        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('is-in');
                io.unobserve(entry.target);   // 出现后不再重复
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });

        Array.prototype.forEach.call(items, function (el) { io.observe(el); });
    }

    // ---- 下载点击统计：只记平台、版本、语言，不涉及用户个人信息 ----
    function initDownloadStats() {
        function currentLang() {
            try { return window.getCurrentLang ? window.getCurrentLang() : 'zh-cn'; }
            catch (e) { return 'zh-cn'; }
        }
        function currentVer() {
            var el = document.querySelector('[data-ver-num]');
            return el ? (el.textContent || '').trim() : '';
        }

        document.addEventListener('click', function (e) {
            var a = e.target.closest && e.target.closest('.dl-row-btn');
            if (!a) return;

            var body = JSON.stringify({
                os: a.getAttribute('data-os') || 'other',
                ver: currentVer(),
                lang: currentLang()
            });

            try {
                navigator.sendBeacon('/api/dl', new Blob([body], { type: 'text/plain' }));
            } catch (err) {
                fetch('/api/dl', { method: 'POST', body: body, keepalive: true }).catch(function () { });
            }
        }, true);
    }

    // ---- 返回按钮（隐私政策页 / 感谢页）：由本站首页点进来的，改走浏览器历史返回 ----
    //      这样首页由 bfcache 原样恢复（滚动位置与已渲染状态都还在），不重新加载、不闪加载动画；
    //      其余情况（直接打开、外链进入、无历史可退）一律不接管，浏览器照 href 正常跳转
    function initBackLink() {
        var links = document.querySelectorAll('.policy-back, .thanks-back');
        if (!links.length) return;

        var ref = document.referrer || '';
        var fromHome = ref.indexOf(window.location.origin + '/') === 0 &&
            !/\/(privacy|terms|thanks)\.html/i.test(ref) &&
            window.history.length > 1;
        if (!fromHome) return;

        Array.prototype.forEach.call(links, function (a) {
            a.addEventListener('click', function (e) {
                e.preventDefault();
                window.history.back();
            });
        });
    }

    // ---- 底部动图演示：图到位后停掉占位扫光 ----
    //      未出图时 .demo img 靠 16:9 占位并跑一道扫光；出图（或失败）后挂 .is-loaded
    //      把扫光和底图撤掉 —— 否则 object-fit: contain 的上下留白区会一直扫个不停
    function initDemoShimmer() {
        Array.prototype.forEach.call(document.querySelectorAll('.demo img'), function (img) {
            if (img.complete && img.naturalWidth) { img.classList.add('is-loaded'); return; }
            var done = function () { img.classList.add('is-loaded'); };
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
        });
    }

    // ---- 右侧分段指示器：每屏一个圆点，并同步顶栏焦点 ----
    function initDots() {
        var screens = Array.prototype.slice.call(document.querySelectorAll('.screen'));
        var dots = document.getElementById('dots');
        if (!screens.length || !dots) return;

        var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab[data-nav]'));
        var tabsEl = document.querySelector('.tabs');
        var underline = document.querySelector('.tab-underline');

        // 顶栏短线指示条：宽度取当前标签的「文字实际范围」（不含标签左右内边距），
        // 位置换算成 .tabs 的内容坐标（窄屏下列表可横向滑动，故补上 scrollLeft）
        function placeUnderline(tab) {
            if (!underline || !tabsEl || !tab) return;
            var range = document.createRange();
            range.selectNodeContents(tab);
            var box = range.getBoundingClientRect();
            if (!box.width) return;
            underline.style.width = box.width + 'px';
            underline.style.transform = 'translateX(' +
                (box.left - tabsEl.getBoundingClientRect().left + tabsEl.scrollLeft) + 'px)';
        }

        var activeTab = null;
        // 语言换字、窗口跨断点（标签字号与内边距会变）之后文字宽度都会变，重新贴合一次
        window.addEventListener('resize', function () { placeUnderline(activeTab); });
        window.addEventListener('i18n-applied', function () { placeUnderline(activeTab); });

        screens.forEach(function (s) {
            var b = document.createElement('button');
            b.type = 'button';
            var label = window.t('dots.aria');
            if (label) b.setAttribute('aria-label', label);
            b.addEventListener('click', function () { goTo(s); });
            dots.appendChild(b);
        });

        var btns = Array.prototype.slice.call(dots.children);

        // 顶栏焦点：按 section id 映射到 tab key，找不到的归入详情
        var idToKey = { 'top': 'home', 'download': 'download', 'details': 'details', 'feedback': 'feedback' };
        function syncTabs(i) {
            var id = (screens[i] && screens[i].id) || '';
            var key = idToKey[id] || 'details';
            tabs.forEach(function (t) {
                var on = t.getAttribute('data-nav') === key;
                t.classList.toggle('active', on);
                if (on) activeTab = t;      // 先定下选中标签（字体加粗会改文字宽），再测指示条
            });
            placeUnderline(activeTab);
        }

        function activate(i) {
            btns.forEach(function (b, j) { b.classList.toggle('active', j === i); });
            syncTabs(i);
        }

        if ('IntersectionObserver' in window) {
            var io = new IntersectionObserver(function (entries) {
                entries.forEach(function (e) {
                    if (e.isIntersecting) activate(screens.indexOf(e.target));
                });
            }, { rootMargin: '-50% 0px -50% 0px', threshold: 0 });
            screens.forEach(function (s) { io.observe(s); });
        } else {
            activate(0);
        }
    }

    // ---- 首屏滚动提示：离开顶部淡出，回到顶部淡入（滚动回调按帧节流） ----
    function initScrollHint() {
        var hint = document.querySelector('.scroll-hint');
        if (!hint) return;
        var ticking = false;
        function update() {
            ticking = false;
            hint.classList.toggle('is-hidden', window.scrollY > 10);
        }
        function onScroll() {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(update);
        }
        window.addEventListener('scroll', onScroll, { passive: true });
        update();   // 首次进入时按当前滚动位置定状态（如带 #锚点 直达）
    }

    // ---- 首屏品牌名：拆成单字，交给 CSS 按 --i 逐字上浮 ----
    //      仅在允许动画时拆字；用户要求减少动态效果、或本函数未运行时标题保持完整文本，
    //      无障碍通过 h1 的 aria-label 兜底，读屏不会念成一串散字
    function initHeroTitle() {
        var title = document.querySelector('[data-split-title]');
        if (!title) return;
        var mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
        if (mq && mq.matches) return;

        var frag = document.createDocumentFragment();
        Array.prototype.forEach.call(title.childNodes, function (node) {
            if (node.nodeType === 3) {
                node.textContent.split('').forEach(function (ch) {
                    var s = document.createElement('span');
                    s.className = 'ch';
                    s.textContent = ch === ' ' ? '\u00A0' : ch;
                    frag.appendChild(s);
                });
            } else if (node.nodeType === 1 && node.classList.contains('accent')) {
                node.textContent.split('').forEach(function (ch) {
                    var s = document.createElement('span');
                    s.className = 'ch accent';
                    s.textContent = ch;
                    frag.appendChild(s);
                });
            }
        });
        title.innerHTML = '';
        title.appendChild(frag);
        Array.prototype.forEach.call(title.querySelectorAll('.ch'), function (s, i) {
            s.style.setProperty('--i', i);
            s.setAttribute('aria-hidden', 'true');
        });
        title.classList.add('hero-split');
    }

    // ---- 语言切换：紧凑 中 / EN，沿用 i18n.js 的 switchLang ----
    function initLangSwitcher() {
        Array.prototype.forEach.call(document.querySelectorAll('.lang-option'), function (btn) {
            btn.addEventListener('click', function () {
                var lang = btn.getAttribute('data-lang');
                if (!lang || lang === window.getCurrentLang()) return;
                window.switchLang(lang);
                // 圆点的无障碍文案随语言刷新（switchLang 已同步 localStorage 与地址栏）
                var label = window.t('dots.aria');
                if (label) {
                    Array.prototype.forEach.call(document.querySelectorAll('#dots button'), function (b) {
                        b.setAttribute('aria-label', label);
                    });
                }
                // 中文走 Gitee、英文走 GitHub，下载地址必须随语言重算
                if (dlRender) dlRender();
            });
        });
    }

    // ---- 下载页：单一构建、三个平台纵向条目；从本站 version/ 取最新版本号 ----
    //      中文走 Gitee、英文走 GitHub；点击条目 → 带上下载地址跳到感谢页，由感谢页即时触发下载
    function initDownload() {
        var box = document.querySelector('.dl-grid');
        if (!box) return;

        var S = window.SITE || {};
        var ver = S.versionFallback || '';
        var each = Array.prototype.forEach;

        // 组装真实下载地址：{发布站}{tagPrefix+版本号}/{文件名}
        function buildUrl(os) {
            var assets = S.dlAssets || {};
            var repo = S.dlRepo || {};
            if (!ver || !assets[os]) return '';
            var base = window.getCurrentLang() === 'zh-cn' ? repo.gitee : repo.github;
            var tag = (S.tagPrefix || '') + ver;
            return (base || '') + tag + '/' + assets[os];
        }

        function render() {
            // 版本徽章不在 .dl-cards 内，按整页取，避免只更新卡片区域
            each.call(document.querySelectorAll('[data-ver-num]'), function (el) {
                if (ver) el.textContent = ver;
            });
            each.call(box.querySelectorAll('.dl-btn'), function (a) {
                var os = a.getAttribute('data-os');
                var url = buildUrl(os);
                if (!url) return;
                a.setAttribute('href', 'thanks.html?dl=' + encodeURIComponent(url) +
                    '&p=' + encodeURIComponent(os));
            });
            each.call(box.querySelectorAll('.dl-store'), function (a) {
                if (S.dlStore) a.setAttribute('href', S.dlStore);
            });
        }

        dlRender = render;
        render();

        // 拉取版本号，成功后重绘；取不到则沿用兜底值
        if (!window.fetch || !S.versionUrl) return;
        window.fetch(S.versionUrl, { cache: 'no-store' })
            .then(function (res) { if (!res.ok) throw new Error(res.status); return res.text(); })
            .then(function (txt) {
                var v = (txt || '').trim().split(/\s+/)[0];
                if (!v) return;
                ver = v;
                render();
            })
            .catch(function () { /* 版本号取不到，保留兜底值 */ });
    }

    // ---- 常见问题：保留 <details> 原生语义，只把瞬间开合补成高度过渡 ----
    //      拦下 summary 的原生开合，用内联 height + padding-bottom 做动画；
    //      脚本未运行或报错时 <details> 照常开合（fail-open），只是没有动画
    function initFaq() {
        // 用户要求减少动效时直接交回原生开合
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        var items = Array.prototype.slice.call(document.querySelectorAll('.faq details'));
        if (!items.length) return;

        var OPEN_MS = 340;
        var CLOSE_MS = 240;   // 离场约为入场的 3/4
        var OPEN_EASE = 'cubic-bezier(.16, 1, .3, 1)';
        var CLOSE_EASE = 'cubic-bezier(.7, 0, .84, 0)';
        // 内容区高度含 padding-bottom（全站 border-box），两条属性必须同步过渡，
        // 否则收起末尾会因 padding 卡住出现一次约 24px（窄屏 20px）的瞬间跳变
        function dur(ms, ease) {
            return 'height ' + ms + 'ms ' + ease + ', padding-bottom ' + ms + 'ms ' + ease;
        }

        Array.prototype.forEach.call(items, function (d) {
            var summary = d.querySelector('summary');
            var ans = d.querySelector('.ans');
            if (!summary || !ans) return;

            var shown = !!d.open;   // 意图状态：收起动画期间 d.open 仍为 true，不能拿它判断
            var timer = null;
            var onEnd = null;

            function cancel() {
                if (timer) { window.clearTimeout(timer); timer = null; }
                if (onEnd) { ans.removeEventListener('transitionend', onEnd); onEnd = null; }
            }
            // 收尾：清掉内联值，把最终开合状态交回 <details>
            function settle(isOpen) {
                cancel();
                if (!isOpen) d.open = false;
                d.classList.remove('closing');
                ans.style.height = '';
                ans.style.paddingBottom = '';
                ans.style.transition = '';
            }
            function watch(isOpen, ms) {
                onEnd = function (ev) {
                    if (ev.target === ans && ev.propertyName === 'height') settle(isOpen);
                };
                ans.addEventListener('transitionend', onEnd);
                // 兜底：后台标签页不跑过渡时靠定时器收尾，避免状态卡在半途
                timer = window.setTimeout(function () { settle(isOpen); }, ms + 80);
            }

            summary.addEventListener('click', function (e) {
                e.preventDefault();   // 拦下原生瞬间开合，改由过渡完成
                cancel();
                shown = !shown;

                if (shown) {
                    // ---- 展开：先打开取到自然高度，再从 0 过渡上去 ----
                    d.classList.remove('closing');
                    ans.style.transition = 'none';
                    ans.style.height = '';
                    ans.style.paddingBottom = '';
                    d.open = true;
                    var full = ans.offsetHeight;
                    var pb = window.getComputedStyle(ans).paddingBottom;
                    ans.style.height = '0px';
                    ans.style.paddingBottom = '0px';
                    void ans.offsetHeight;   // 强制回流，把 0 这个起点定下来
                    ans.style.transition = dur(OPEN_MS, OPEN_EASE);
                    ans.style.height = full + 'px';
                    ans.style.paddingBottom = pb;
                    watch(true, OPEN_MS);
                } else {
                    // ---- 收起：从当前高度（可能正处于展开动画中途）过渡到 0 ----
                    var h = ans.offsetHeight;
                    var p = window.getComputedStyle(ans).paddingBottom;
                    d.classList.add('closing');   // 让 +/− 标记立即翻回「+」
                    ans.style.transition = 'none';
                    ans.style.height = h + 'px';
                    ans.style.paddingBottom = p;
                    void ans.offsetHeight;
                    ans.style.transition = dur(CLOSE_MS, CLOSE_EASE);
                    ans.style.height = '0px';
                    ans.style.paddingBottom = '0px';
                    watch(false, CLOSE_MS);
                }
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // ---- 反馈区复制按钮（QQ 群号 / 邮箱）：navigator.clipboard 优先，旧浏览器退居 execCommand ----
    function initFeedbackCopy() {
        var btns = document.querySelectorAll('.fb-copy');
        if (!btns.length) return;
        // 两个 SVG：剪贴板（常态）+ 对勾（复制成功）
        var SVG_COPY = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
        var SVG_OK   = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
        var copy = function (text) {
            if (navigator.clipboard && window.isSecureContext) {
                return navigator.clipboard.writeText(text);
            }
            var ta = document.createElement('textarea');
            ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
            document.body.appendChild(ta); ta.select();
            try { document.execCommand('copy'); } catch (e) { /* 静默失败 */ }
            document.body.removeChild(ta);
            return Promise.resolve();
        };
        Array.prototype.forEach.call(btns, function (btn) {
            var timer = null;
            btn.addEventListener('click', function () {
                var num = btn.getAttribute('data-fb-copy') || '';
                if (!num) return;
                // 防抖：已经在 copied 状态中就不再触发
                if (btn.classList.contains('copied')) return;
                copy(num).then(function () {
                    btn.classList.add('copied');
                    btn.innerHTML = SVG_OK;
                    if (timer) clearTimeout(timer);
                    timer = setTimeout(function () {
                        btn.classList.remove('copied');
                        btn.innerHTML = SVG_COPY;
                    }, 1400);
                });
            });
        });
    }
})();
