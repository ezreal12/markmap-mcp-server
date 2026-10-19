// @ts-nocheck
/* markmap-mcp-server: enhanced template runtime.
   Runs after markmap-view created `window.mm`. Plain browser JS, no dependencies
   besides the d3 and markmap globals already on the page. */
(function () {
    "use strict";

    var cfg = window.__MM_ENHANCE__ || {};
    var mm = window.mm;
    if (!mm || !mm.state || !mm.state.data || !mm.svg) return;

    var doc = document;
    var d3 = window.d3;
    var svgEl = mm.svg.node();
    var root = mm.state.data;
    var isKo = /^ko/i.test(navigator.language || "");
    doc.documentElement.lang = isKo ? "ko" : "en";

    /* ------------------------------------------------------------------ */
    /* Labels                                                              */
    /* ------------------------------------------------------------------ */

    var KO = {
        search: "검색",
        placeholder: "노드 검색  ( / )",
        clear: "지우기",
        prev: "이전 결과",
        next: "다음 결과",
        noResult: "결과 없음",
        level: "레벨",
        levelItem: function (n) {
            return n + "단계까지 보기";
        },
        expandAll: "전체 펼치기",
        todoOnly: "미완료 작업만 보기",
        exportLabel: "내보내기",
        exportPng: "PNG로 저장",
        exportJpg: "JPG로 저장",
        exportSvg: "SVG로 저장",
        copyMd: "마크다운 복사",
        copied: "복사했습니다",
        copyFailed: "복사하지 못했습니다",
        panelLabel: "노드 상세",
        close: "닫기",
        detail: "상세",
        progress: "진행률",
        children: "하위 항목",
        links: "링크",
        collapse: "접기",
        expand: "펼치기",
        expandBelow: "하위 모두 펼치기",
        copyText: "텍스트 복사",
        hint: "클릭하면 상세 보기",
        childCount: function (n) {
            return "하위 " + n + "개";
        },
        folded: "접힘",
        moreItems: function (n) {
            return "외 " + n + "개 더 보기";
        },
        lessItems: function (n) {
            return "외 " + n + "개 접기";
        },
        done: "완료",
        todo: "미완료",
        hasDetail: "상세 정보 있음",
        resultsAnnounce: function (n) {
            return "검색 결과 " + n + "개";
        },
        treeLabel: "마인드맵",
        closeImage: "이미지 닫기",
        images: "이미지",
        zoomTitles: {
            "Zoom in": "확대",
            "Zoom out": "축소",
            "Fit window size": "화면에 맞추기",
            "Toggle recursively": "하위 모두 접기/펼치기"
        }
    };

    var EN = {
        search: "Search",
        placeholder: "Search nodes  ( / )",
        clear: "Clear",
        prev: "Previous result",
        next: "Next result",
        noResult: "No results",
        level: "Level",
        levelItem: function (n) {
            return "Show " + n + " level" + (n > 1 ? "s" : "");
        },
        expandAll: "Expand all",
        todoOnly: "Open tasks only",
        exportLabel: "Export",
        exportPng: "Save as PNG",
        exportJpg: "Save as JPG",
        exportSvg: "Save as SVG",
        copyMd: "Copy Markdown",
        copied: "Copied",
        copyFailed: "Copy failed",
        panelLabel: "Node details",
        close: "Close",
        detail: "Details",
        progress: "Progress",
        children: "Items",
        links: "Links",
        collapse: "Collapse",
        expand: "Expand",
        expandBelow: "Expand all below",
        copyText: "Copy text",
        hint: "Click for details",
        childCount: function (n) {
            return n + " item" + (n > 1 ? "s" : "");
        },
        folded: "collapsed",
        moreItems: function (n) {
            return "+" + n + " more";
        },
        lessItems: function (n) {
            return "Show " + n + " fewer";
        },
        done: "done",
        todo: "open",
        hasDetail: "has details",
        resultsAnnounce: function (n) {
            return n + " search results";
        },
        treeLabel: "Mind map",
        closeImage: "Close image",
        images: "Images",
        zoomTitles: {}
    };

    var T = isKo ? KO : EN;
    window.mmeT = T;

    /* ------------------------------------------------------------------ */
    /* Helpers                                                             */
    /* ------------------------------------------------------------------ */

    function h(tag, props, kids) {
        var e = doc.createElement(tag);
        if (props) {
            Object.keys(props).forEach(function (k) {
                var v = props[k];
                if (v == null || v === false) return;
                if (k === "class") e.className = v;
                else if (k === "html") e.innerHTML = v;
                else if (k === "text") e.textContent = v;
                else if (k.slice(0, 2) === "on")
                    e.addEventListener(k.slice(2), v);
                else e.setAttribute(k, v === true ? "" : v);
            });
        }
        (kids || []).forEach(function (c) {
            if (c)
                e.appendChild(
                    typeof c === "string" ? doc.createTextNode(c) : c
                );
        });
        return e;
    }

    function esc(s) {
        return String(s)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    var ICONS = {
        search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
        layers: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/></svg>',
        download:
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>',
        close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
        down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
    };

    function iconButton(icon, label, cls, onClick) {
        return h("button", {
            type: "button",
            class: "mme-btn " + (cls || ""),
            "aria-label": label,
            title: label,
            html: ICONS[icon],
            onclick: onClick
        });
    }

    // While a sibling group is collapsed, `n.children` (what markmap lays out)
    // omits the hidden siblings. `n.__all` always holds every real child plus the
    // "more"/"less" buttons.
    function allKids(n) {
        return n.__all || n.children || [];
    }
    function isSentinel(n) {
        var p = n.payload;
        return !!(p && (p.more || p.less));
    }
    function realKids(n) {
        return allKids(n).filter(function (c) {
            return !isSentinel(c);
        });
    }
    function walk(n, fn) {
        fn(n);
        allKids(n).forEach(function (c) {
            walk(c, fn);
        });
    }

    /* ------------------------------------------------------------------ */
    /* Tree index                                                          */
    /* ------------------------------------------------------------------ */

    var parentOf = new Map();
    var sibIndex = new Map();
    (function index(n, p) {
        parentOf.set(n, p || null);
        allKids(n).forEach(function (c, i) {
            sibIndex.set(c, i);
            index(c, n);
        });
    })(root, null);

    // Sibling groups: a parent with many children shows the first few plus a
    // "more" button that is a leaf sibling (not a parent of the hidden ones).
    var groups = new Map();
    (function collapseGroups(n) {
        var kids = n.children || [];
        var mi = kids.findIndex(function (c) {
            return c.payload && c.payload.more;
        });
        var li = kids.findIndex(function (c) {
            return c.payload && c.payload.less;
        });
        if (mi !== -1 && li !== -1) {
            groups.set(n, {
                visible: kids.slice(0, mi),
                more: kids[mi],
                hidden: kids.slice(mi + 1, li),
                less: kids[li],
                expanded: false
            });
            n.__all = kids.slice();
            n.children = kids.slice(0, mi + 1);
        }
        allKids(n).forEach(collapseGroups);
    })(root);

    function setSiblingsExpanded(p, expanded) {
        var g = groups.get(p);
        if (!g || g.expanded === expanded) return false;
        g.expanded = expanded;
        p.children = expanded
            ? g.visible.concat(g.hidden, [g.less])
            : g.visible.concat([g.more]);
        return true;
    }
    function inView(x) {
        var p = parentOf.get(x);
        return !p || p.children.indexOf(x) !== -1;
    }

    function ancestors(n) {
        var out = [];
        for (var p = parentOf.get(n); p; p = parentOf.get(p)) out.push(p);
        return out;
    }
    function hasKids(n) {
        return allKids(n).length > 0;
    }
    function isFolded(n) {
        return hasKids(n) && !!(n.payload && n.payload.fold);
    }
    function setFold(n, v) {
        n.payload = Object.assign({}, n.payload, { fold: v });
    }
    function isShown(n) {
        return (
            ancestors(n).every(function (a) {
                return !isFolded(a);
            }) && ancestors(n).concat([n]).every(inView)
        );
    }
    // Closest node that is currently on screen: the node itself, a hidden
    // sibling's "more" button, or the nearest visible ancestor.
    function nearestShown(n) {
        for (var x = n; x; x = parentOf.get(x)) {
            if (isShown(x)) return x;
            var p = parentOf.get(x);
            var g = p && groups.get(p);
            if (g && !g.expanded && isShown(g.more)) return g.more;
        }
        return root;
    }
    // Makes `n` visible: unfolds its ancestors and expands any sibling group
    // that hides it or one of its ancestors. Returns whether anything changed.
    function revealSync(n) {
        var changed = false;
        ancestors(n)
            .reverse()
            .concat([n])
            .forEach(function (x) {
                var p = parentOf.get(x);
                if (p && groups.has(p) && !inView(x)) {
                    setSiblingsExpanded(p, true);
                    changed = true;
                }
            });
        ancestors(n).forEach(function (a) {
            if (isFolded(a)) {
                setFold(a, 0);
                changed = true;
            }
        });
        return changed;
    }

    var textCache = new Map();
    function parseHtml(html) {
        return new DOMParser().parseFromString(html, "text/html").body;
    }
    var BADGES = ".mme-count,.mme-progress,.mme-info,.mme-more,.mme-less";
    function textOf(n) {
        if (textCache.has(n)) return textCache.get(n);
        var p = n.payload || {};
        var t;
        if (p.more) {
            t = T.moreItems(p.count || 0);
        } else if (p.less) {
            t = T.lessItems(p.count || 0);
        } else {
            var body = parseHtml(n.content || "");
            body.querySelectorAll(BADGES + ",.mme-task").forEach(function (e) {
                e.remove();
            });
            t = (body.textContent || "").replace(/\s+/g, " ").trim();
            if (!t) {
                var img = body.querySelector("img");
                t = (img && img.getAttribute("alt")) || (img ? T.images : "");
            }
        }
        textCache.set(n, t);
        return t;
    }
    function detailText(n) {
        var d = n.payload && n.payload.detail;
        return d
            ? (parseHtml(d).textContent || "").replace(/\s+/g, " ").trim()
            : "";
    }
    function titleHtml(n) {
        if (isSentinel(n)) return esc(textOf(n));
        var body = parseHtml(n.content || "");
        body.querySelectorAll(BADGES).forEach(function (e) {
            e.remove();
        });
        return body.innerHTML.trim();
    }
    function labelOf(n) {
        var p = n.payload || {};
        var parts = [textOf(n)];
        if (p.task) parts.push(p.task === "done" ? T.done : T.todo);
        if (p.tasks)
            parts.push(T.done + " " + p.tasks.done + "/" + p.tasks.total);
        if (p.detail) parts.push(T.hasDetail);
        if (hasKids(n)) {
            parts.push(T.childCount(realKids(n).length));
            if (isFolded(n)) parts.push(T.folded);
        }
        return parts.join(", ");
    }
    function norm(s) {
        return String(s || "")
            .normalize("NFC")
            .toLowerCase();
    }

    /* ------------------------------------------------------------------ */
    /* State                                                               */
    /* ------------------------------------------------------------------ */

    var S = {
        selected: null,
        focus: root,
        hover: null,
        pathSet: null,
        query: "",
        todoOnly: false,
        searchActive: false,
        matches: [],
        matchSet: new Set(),
        ancSet: new Set(),
        active: -1,
        savedFold: null,
        savedSib: null,
        userMoved: false,
        searchToken: 0
    };
    var gMap = new Map();

    /* ------------------------------------------------------------------ */
    /* Options: color, line width, motion                                  */
    /* ------------------------------------------------------------------ */

    var branchScale = d3.scaleOrdinal(d3.schemeCategory10);
    function colorOf(n) {
        if (isSentinel(n)) return "#8c959f";
        var path = String(n.state.path || "").split(".");
        if (path.length < 2) return "#24292f";
        var base = branchScale(path.slice(0, 2).join("."));
        if (path.length < 3) return base;
        var c = d3.hsl(base);
        c.l = Math.min(
            0.62,
            Math.max(0.32, c.l + (((sibIndex.get(n) || 0) % 3) - 1) * 0.09)
        );
        return String(c);
    }
    function lineWidthOf(n) {
        if (isSentinel(n)) return 1.5;
        var d = n.state.depth;
        return d === 1 ? 5 : Math.max(1.5, 4 - (d - 2) * 0.7);
    }
    var reduceMotion =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var motionMs = reduceMotion ? 0 : 350;
    // No animation while the first layout settles (hidden siblings are removed
    // right after markmap's own first render).
    mm.setOptions({
        color: colorOf,
        lineWidth: lineWidthOf,
        duration: 0
    });

    /* ------------------------------------------------------------------ */
    /* Fit handling                                                        */
    /* ------------------------------------------------------------------ */

    var origFit = mm.fit.bind(mm);
    mm.fit = function () {
        S.userMoved = false;
        return origFit.apply(null, arguments);
    };
    var fitTimer = 0;
    function fitSoon(delay) {
        if (S.userMoved) return;
        clearTimeout(fitTimer);
        fitTimer = setTimeout(
            function () {
                if (!S.userMoved) origFit();
            },
            delay == null ? 200 : delay
        );
    }
    mm.zoom.on("zoom.mme", function (ev) {
        if (ev && ev.sourceEvent) S.userMoved = true;
    });
    svgEl.addEventListener(
        "wheel",
        function () {
            S.userMoved = true;
        },
        { passive: true }
    );
    window.addEventListener("resize", function () {
        fitSoon(250);
    });
    window.addEventListener("orientationchange", function () {
        fitSoon(350);
    });
    window.addEventListener("load", function () {
        fitSoon(250);
    });
    if (doc.fonts && doc.fonts.ready) {
        doc.fonts.ready.then(function () {
            fitSoon(250);
        });
    }
    svgEl.addEventListener(
        "load",
        function (e) {
            if (e.target && e.target.tagName === "IMG") fitSoon(350);
        },
        true
    );

    /* ------------------------------------------------------------------ */
    /* Decoration (ARIA + state classes), re-applied after every render    */
    /* ------------------------------------------------------------------ */

    svgEl.setAttribute("role", "tree");
    // markmap wraps every node in one plain <g>; without this the browser does
    // not expose the nodes as tree items of the tree above.
    mm.g.attr("role", "none");
    svgEl.setAttribute("aria-label", cfg.title || T.treeLabel);

    // markmap appends nodes children-first; assistive tech reads flat tree
    // items in DOM order, so keep the DOM in tree (pre-order) order.
    function orderDom() {
        var pre = visibleList().filter(function (n) {
            return gMap.has(n);
        });
        if (!pre.length) return;
        var parent = gMap.get(pre[0]).parentNode;
        var current = Array.prototype.filter.call(
            parent.children,
            function (c) {
                return c.classList && c.classList.contains("markmap-node");
            }
        );
        var same =
            current.length === pre.length &&
            current.every(function (g, i) {
                return g === gMap.get(pre[i]);
            });
        if (same) return;
        var active = doc.activeElement;
        pre.forEach(function (n) {
            parent.appendChild(gMap.get(n));
        });
        if (active && active !== doc.activeElement && svgEl.contains(active)) {
            active.focus({ preventScroll: true });
        }
    }

    function decorate() {
        gMap.clear();
        if (!S.focus || !isShown(S.focus))
            S.focus = nearestShown(S.focus || root);
        svgEl.querySelectorAll("g.markmap-node").forEach(function (g) {
            var n = g.__data__;
            if (!n || !n.state) return;
            gMap.set(n, g);
            var p = parentOf.get(n);
            g.setAttribute("role", "treeitem");
            g.setAttribute("aria-level", n.state.depth);
            g.setAttribute("aria-setsize", p ? p.children.length : 1);
            g.setAttribute(
                "aria-posinset",
                (p ? p.children.indexOf(n) : 0) + 1
            );
            if (hasKids(n))
                g.setAttribute("aria-expanded", isFolded(n) ? "false" : "true");
            else g.removeAttribute("aria-expanded");
            g.setAttribute(
                "aria-selected",
                n === S.selected ? "true" : "false"
            );
            g.setAttribute("aria-label", labelOf(n));
            g.setAttribute("tabindex", n === S.focus ? "0" : "-1");
            Array.prototype.forEach.call(g.children, function (c) {
                c.setAttribute("aria-hidden", "true");
            });
            g.querySelectorAll("a, img").forEach(function (e) {
                e.setAttribute("tabindex", "-1");
            });
            g.querySelectorAll("img.mme-img").forEach(function (img) {
                img.setAttribute("draggable", "false");
            });
        });
        orderDom();
        paintClasses();
    }

    function paintClasses() {
        var searching = S.searchActive && S.matchSet.size > 0;
        svgEl.classList.toggle("mme-searching", searching);
        svgEl.classList.toggle("mme-focusing", !!S.pathSet && !searching);
        var activeNode = S.matches[S.active];
        gMap.forEach(function (g, n) {
            g.classList.toggle("mme-sentinel", isSentinel(n));
            g.classList.toggle("mme-match", S.matchSet.has(n));
            g.classList.toggle("mme-active", activeNode === n);
            g.classList.toggle("mme-anc", S.ancSet.has(n));
            g.classList.toggle("mme-on-path", !!S.pathSet && S.pathSet.has(n));
        });
        svgEl.querySelectorAll("path.markmap-link").forEach(function (p) {
            var d = p.__data__;
            if (!d) return;
            p.classList.toggle("mme-sentinel-link", isSentinel(d.target));
            p.classList.toggle(
                "mme-anc",
                S.ancSet.has(d.target) || S.matchSet.has(d.target)
            );
            p.classList.toggle(
                "mme-on-path",
                !!S.pathSet &&
                    S.pathSet.has(d.target) &&
                    S.pathSet.has(d.source)
            );
        });
    }

    var firstRender = true;
    var origRender = mm.renderData.bind(mm);
    mm.renderData = function (t) {
        return origRender(t).then(function () {
            decorate();
            if (firstRender) {
                firstRender = false;
                fitSoon(60);
                setTimeout(function () {
                    mm.setOptions({ duration: motionMs });
                }, 400);
            }
        });
    };

    /* ------------------------------------------------------------------ */
    /* Chrome: skeleton                                                    */
    /* ------------------------------------------------------------------ */

    var live = h("div", {
        class: "mme-ui mme-sr",
        "aria-live": "polite",
        role: "status"
    });
    var toastEl = h("div", { class: "mme-ui mme-toast", role: "status" });
    var cardEl = h("div", {
        class: "mme-ui mme-card",
        role: "tooltip",
        "aria-hidden": "true"
    });
    var lightbox = h("div", {
        class: "mme-ui mme-lightbox",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": T.images
    });
    var panelEl = h("aside", {
        class: "mme-ui mme-panel",
        "aria-label": T.panelLabel,
        tabindex: "-1"
    });
    var barEl = h("div", { class: "mme-ui mme-bar" });
    doc.body.appendChild(live);
    doc.body.appendChild(toastEl);
    doc.body.appendChild(cardEl);
    doc.body.appendChild(lightbox);
    doc.body.appendChild(panelEl);
    doc.body.appendChild(barEl);

    function announce(msg) {
        live.textContent = "";
        setTimeout(function () {
            live.textContent = msg;
        }, 30);
    }
    var toastTimer = 0;
    window.mmeToast = function (msg) {
        toastEl.textContent = msg;
        toastEl.classList.add("mme-show");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            toastEl.classList.remove("mme-show");
        }, 1800);
    };

    // Header from front matter
    if (cfg.header && (cfg.header.title || cfg.header.description)) {
        var head = h("header", { class: "mme-ui mme-head" });
        if (cfg.header.title)
            head.appendChild(
                h("h1", { text: cfg.header.title, title: cfg.header.title })
            );
        if (cfg.header.description)
            head.appendChild(h("p", { text: cfg.header.description }));
        if (cfg.header.meta)
            head.appendChild(
                h("p", { class: "mme-meta", text: cfg.header.meta })
            );
        doc.body.appendChild(head);
    }

    /* ------------------------------------------------------------------ */
    /* Dropdown helper                                                     */
    /* ------------------------------------------------------------------ */

    var openMenus = [];
    function closeMenus(except) {
        openMenus.forEach(function (m) {
            if (m.menu !== except) m.close();
        });
    }
    function dropdown(icon, label, items) {
        var wrap = h("div", { class: "mme-dropdown" });
        var menu = h("div", {
            class: "mme-menu",
            role: "menu",
            "aria-label": label
        });
        var btn = h("button", {
            type: "button",
            class: "mme-btn",
            "aria-haspopup": "menu",
            "aria-expanded": "false",
            "aria-label": label,
            title: label,
            html:
                ICONS[icon] +
                '<span class="mme-btn-label">' +
                esc(label) +
                "</span>"
        });
        var entry = {
            menu: menu,
            close: function () {
                menu.classList.remove("mme-open");
                btn.setAttribute("aria-expanded", "false");
            }
        };
        openMenus.push(entry);
        items.forEach(function (it) {
            if (it === "-")
                return menu.appendChild(h("hr", { role: "separator" }));
            var b = h("button", {
                type: "button",
                role: it.checkbox ? "menuitemcheckbox" : "menuitem",
                text: it.label,
                "aria-checked": it.checkbox ? "false" : null,
                tabindex: "-1"
            });
            b.addEventListener("click", function () {
                entry.close();
                it.run(b);
            });
            it.el = b;
            menu.appendChild(b);
        });
        function open() {
            closeMenus(menu);
            menu.classList.add("mme-open");
            btn.setAttribute("aria-expanded", "true");
        }
        btn.addEventListener("click", function (e) {
            e.stopPropagation();
            if (menu.classList.contains("mme-open")) entry.close();
            else open();
        });
        btn.addEventListener("keydown", function (e) {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                open();
                var first = menu.querySelector("button");
                if (first) first.focus();
            }
        });
        menu.addEventListener("keydown", function (e) {
            var btns = Array.prototype.slice.call(
                menu.querySelectorAll("button")
            );
            var i = btns.indexOf(doc.activeElement);
            if (e.key === "ArrowDown") {
                e.preventDefault();
                btns[(i + 1) % btns.length].focus();
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                btns[(i - 1 + btns.length) % btns.length].focus();
            } else if (e.key === "Escape") {
                e.stopPropagation();
                entry.close();
                btn.focus();
            }
        });
        wrap.appendChild(btn);
        wrap.appendChild(menu);
        return { el: wrap, items: items };
    }
    doc.addEventListener("click", function () {
        closeMenus();
    });

    /* ------------------------------------------------------------------ */
    /* Search                                                              */
    /* ------------------------------------------------------------------ */

    var input = h("input", {
        type: "search",
        id: "mme-search-input",
        name: "mme-search",
        placeholder: T.placeholder,
        "aria-label": T.search,
        autocomplete: "off",
        spellcheck: "false"
    });
    var countEl = h("span", {
        class: "mme-search-count",
        "aria-hidden": "true"
    });
    var prevBtn = iconButton("up", T.prev, "mme-step", function () {
        stepMatch(-1);
    });
    var nextBtn = iconButton("down", T.next, "mme-step", function () {
        stepMatch(1);
    });
    var clearBtn = iconButton("close", T.clear, "", function () {
        clearSearchUi();
        input.focus();
    });
    var searchField = h("div", { class: "mme-search-field" }, [
        h("span", {
            class: "mme-search-ico",
            html: ICONS.search,
            "aria-hidden": "true"
        }),
        input,
        countEl,
        prevBtn,
        nextBtn,
        clearBtn
    ]);
    var searchToggle = iconButton(
        "search",
        T.search,
        "mme-search-toggle",
        function () {
            searchWrap.classList.add("mme-open");
            input.focus();
        }
    );
    var searchWrap = h("div", { class: "mme-search", role: "search" }, [
        searchToggle,
        searchField
    ]);
    // inline icon inside the field should not look like a button
    searchField.firstChild.style.cssText =
        "display:inline-flex;width:16px;height:16px;color:#57606a";
    searchField.firstChild.firstChild.style.cssText =
        "width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round";

    function matchesNode(n, q) {
        if (isSentinel(n)) return false;
        if (S.todoOnly && !(n.payload && n.payload.task === "todo"))
            return false;
        if (!q) return true;
        return (
            norm(textOf(n)).indexOf(q) !== -1 ||
            norm(detailText(n)).indexOf(q) !== -1
        );
    }

    function snapshotFold() {
        var m = new Map();
        walk(root, function (n) {
            if (hasKids(n)) m.set(n, (n.payload && n.payload.fold) || 0);
        });
        return m;
    }
    function snapshotSiblings() {
        var m = new Map();
        groups.forEach(function (g, p) {
            m.set(p, g.expanded);
        });
        return m;
    }
    function restoreFold() {
        if (!S.savedFold) return false;
        S.savedFold.forEach(function (v, n) {
            setFold(n, v);
        });
        if (S.savedSib) {
            S.savedSib.forEach(function (expanded, p) {
                setSiblingsExpanded(p, expanded);
            });
        }
        S.savedFold = null;
        S.savedSib = null;
        return true;
    }

    var searchTimer = 0;
    function scheduleSearch() {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(runSearch, 140);
    }

    function updateCount() {
        var q = S.query.trim();
        if (!S.searchActive) {
            countEl.textContent = "";
        } else if (S.matches.length) {
            countEl.textContent = S.active + 1 + "/" + S.matches.length;
        } else {
            countEl.textContent = T.noResult;
        }
        searchField.classList.toggle("mme-has-results", S.searchActive);
        prevBtn.disabled = nextBtn.disabled = S.matches.length < 2;
        clearBtn.style.visibility = q || S.todoOnly ? "visible" : "hidden";
    }

    async function runSearch() {
        var token = ++S.searchToken;
        var q = norm(S.query.trim());
        S.searchActive = !!q || S.todoOnly;
        if (!S.searchActive) {
            await clearSearchState();
            return;
        }
        if (!S.savedFold) {
            S.savedFold = snapshotFold();
            S.savedSib = snapshotSiblings();
        }
        var matches = [];
        walk(root, function (n) {
            if (matchesNode(n, q)) matches.push(n);
        });
        var anc = new Set();
        matches.forEach(function (n) {
            ancestors(n).forEach(function (a) {
                anc.add(a);
            });
        });
        S.matches = matches;
        S.matchSet = new Set(matches);
        S.ancSet = anc;
        var changed = false;
        matches.forEach(function (n) {
            if (revealSync(n)) changed = true;
        });
        S.active = matches.length ? 0 : -1;
        if (changed) await mm.renderData();
        if (token !== S.searchToken) return;
        paintClasses();
        updateCount();
        announce(
            matches.length ? T.resultsAnnounce(matches.length) : T.noResult
        );
        if (matches.length) gotoActive();
    }

    function panelPad() {
        if (!panelEl.classList.contains("mme-open")) return {};
        var r = panelEl.getBoundingClientRect();
        return window.innerWidth <= 640
            ? { bottom: r.height + 16 }
            : { right: r.width + 16 };
    }

    function gotoActive() {
        var n = S.matches[S.active];
        if (!n) return;
        S.focus = n;
        decorate();
        updateCount();
        mm.centerNode(n, panelPad());
    }
    function stepMatch(dir) {
        if (!S.matches.length) return;
        S.active = (S.active + dir + S.matches.length) % S.matches.length;
        gotoActive();
    }

    async function clearSearchState() {
        S.matches = [];
        S.matchSet = new Set();
        S.ancSet = new Set();
        S.active = -1;
        S.searchActive = false;
        var restored = restoreFold();
        updateCount();
        if (restored) await mm.renderData();
        else paintClasses();
    }
    function clearSearchUi() {
        input.value = "";
        S.query = "";
        S.todoOnly = false;
        todoItem.el.setAttribute("aria-checked", "false");
        S.searchToken++;
        clearSearchState();
        searchWrap.classList.remove("mme-open");
    }

    input.addEventListener("input", function () {
        S.query = input.value;
        scheduleSearch();
    });
    input.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
            e.preventDefault();
            clearTimeout(searchTimer);
            if (
                S.searchToken &&
                S.matches.length &&
                norm(input.value.trim()) === norm(S.query.trim()) &&
                S.searchActive
            ) {
                stepMatch(e.shiftKey ? -1 : 1);
            } else {
                S.query = input.value;
                runSearch();
            }
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            stepMatch(1);
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            stepMatch(-1);
        } else if (e.key === "Escape") {
            e.stopPropagation();
            clearSearchUi();
            input.blur();
            focusNode(nearestShown(S.focus));
        }
    });
    input.addEventListener("blur", function () {
        if (!input.value && window.innerWidth <= 640 && !S.todoOnly) {
            searchWrap.classList.remove("mme-open");
        }
    });

    /* ------------------------------------------------------------------ */
    /* Level menu                                                          */
    /* ------------------------------------------------------------------ */

    async function structuralChange() {
        S.savedFold = null;
        S.savedSib = null;
        S.searchToken++;
        S.matches = [];
        S.matchSet = new Set();
        S.ancSet = new Set();
        S.active = -1;
        S.searchActive = !!(S.query.trim() || S.todoOnly);
        await mm.renderData();
        await mm.fit();
        if (S.searchActive) runSearch();
        else updateCount();
    }
    function setLevel(level) {
        walk(root, function (n) {
            if (hasKids(n)) setFold(n, n.state.depth >= level + 1 ? 1 : 0);
        });
        structuralChange();
    }
    function expandAll() {
        walk(root, function (n) {
            if (hasKids(n)) setFold(n, 0);
        });
        groups.forEach(function (g, p) {
            setSiblingsExpanded(p, true);
        });
        structuralChange();
    }

    var todoItem = {
        label: T.todoOnly,
        checkbox: true,
        run: function (b) {
            S.todoOnly = !S.todoOnly;
            b.setAttribute("aria-checked", S.todoOnly ? "true" : "false");
            runSearch();
        }
    };
    var levelItems = [1, 2, 3, 4].map(function (n) {
        return {
            label: T.levelItem(n),
            run: function () {
                setLevel(n);
            }
        };
    });
    levelItems.push({ label: T.expandAll, run: expandAll });
    if (cfg.hasTasks) {
        levelItems.push("-");
        levelItems.push(todoItem);
    }
    var levelDd = dropdown("layers", T.level, levelItems);

    var exportDd = dropdown("download", T.exportLabel, [
        {
            label: T.exportPng,
            run: function () {
                exportAs("png");
            }
        },
        {
            label: T.exportJpg,
            run: function () {
                exportAs("jpg");
            }
        },
        {
            label: T.exportSvg,
            run: function () {
                exportAs("svg");
            }
        },
        "-",
        {
            label: T.copyMd,
            run: function () {
                exportAs("copy");
            }
        }
    ]);
    function exportAs(kind) {
        var api = window.mmExport;
        if (api && api[kind]) api[kind]();
    }

    barEl.appendChild(searchWrap);
    barEl.appendChild(levelDd.el);
    barEl.appendChild(exportDd.el);
    // Menu is built before todoItem exists only if tasks are absent.
    if (!cfg.hasTasks) todoItem.el = h("span");

    /* Export hooks: strip transient visual state while an image is rendered. */
    window.mmeBeforeExport = function () {
        svgEl.classList.add("mme-exporting");
        cardEl.classList.remove("mme-show");
    };
    window.mmeAfterExport = function () {
        svgEl.classList.remove("mme-exporting");
    };

    /* ------------------------------------------------------------------ */
    /* Hover                                                               */
    /* ------------------------------------------------------------------ */

    function pathOf(n) {
        var s = new Set([n]);
        ancestors(n).forEach(function (a) {
            s.add(a);
        });
        if (!isFolded(n)) {
            (n.children || []).forEach(function (c) {
                s.add(c);
            });
        }
        return s;
    }

    function cardHtml(n) {
        var p = n.payload || {};
        var parts = [];
        function list(items, extra) {
            var li = items
                .slice(0, 5)
                .map(function (c) {
                    return "<li>" + esc(textOf(c)) + "</li>";
                })
                .join("");
            var more =
                items.length > 5
                    ? "<li>…" + esc(T.moreItems(items.length - 5)) + "</li>"
                    : "";
            return "<ul>" + li + more + "</ul>" + (extra || "");
        }
        if (p.less) return "";
        if (p.more) {
            var g = groups.get(parentOf.get(n));
            return (
                '<div class="mme-card-title">' +
                esc(textOf(n)) +
                "</div>" +
                list(g ? g.hidden : [])
            );
        }
        var needTitle = !!p.detail || isFolded(n);
        if (needTitle)
            parts.push(
                '<div class="mme-card-title">' + esc(textOf(n)) + "</div>"
            );
        if (p.detail)
            parts.push('<div class="mme-card-detail">' + p.detail + "</div>");
        if (isFolded(n)) {
            parts.push(
                '<div class="mme-card-meta">' +
                    esc(T.childCount(realKids(n).length) + " · " + T.folded) +
                    "</div>" +
                    list(realKids(n))
            );
        }
        if (p.tasks) {
            parts.push(
                '<div class="mme-card-meta">' +
                    esc(T.done + " " + p.tasks.done + "/" + p.tasks.total) +
                    "</div>"
            );
        }
        if (!parts.length) return "";
        if (p.detail)
            parts.push('<span class="mme-hint">' + esc(T.hint) + "</span>");
        return parts.join("");
    }

    function positionCard(n) {
        var g = gMap.get(n);
        if (!g) return;
        var fo = g.querySelector("foreignObject") || g;
        var r = fo.getBoundingClientRect();
        cardEl.style.left = "0px";
        cardEl.style.top = "0px";
        var cw = cardEl.offsetWidth;
        var ch = cardEl.offsetHeight;
        var left = Math.min(Math.max(8, r.left), window.innerWidth - cw - 8);
        var top = r.bottom + 8;
        if (top + ch > window.innerHeight - 8)
            top = Math.max(8, r.top - ch - 8);
        cardEl.style.left = left + "px";
        cardEl.style.top = top + "px";
    }
    function showCard(n) {
        var html = cardHtml(n);
        if (!html) {
            hideCard();
            return;
        }
        cardEl.innerHTML = html;
        var preview = cardEl.querySelector(".mme-card-detail");
        if (preview && preview.scrollHeight > preview.clientHeight + 1) {
            preview.classList.add("mme-clipped");
        }
        positionCard(n);
        cardEl.classList.add("mme-show");
    }
    function hideCard() {
        cardEl.classList.remove("mme-show");
    }
    var cardTimer = 0;
    function startHover(n, immediate) {
        S.hover = n;
        S.pathSet = pathOf(n);
        paintClasses();
        clearTimeout(cardTimer);
        cardTimer = setTimeout(
            function () {
                // The panel already shows the selected node's details.
                if (S.hover === n && S.selected !== n) showCard(n);
            },
            immediate ? 60 : 220
        );
    }
    function endHover() {
        S.hover = null;
        S.pathSet = null;
        clearTimeout(cardTimer);
        hideCard();
        paintClasses();
    }
    var noHover =
        window.matchMedia && window.matchMedia("(hover: none)").matches;
    svgEl.addEventListener("mouseover", function (e) {
        if (noHover || e.buttons) return;
        var g = e.target.closest && e.target.closest("g.markmap-node");
        var n = g && g.__data__;
        if (n === S.hover) return;
        if (!n || !n.state) endHover();
        else startHover(n, false);
    });
    svgEl.addEventListener("mouseleave", endHover);
    svgEl.addEventListener("mousedown", hideCard);
    svgEl.addEventListener("focusin", function (e) {
        var g = e.target.closest && e.target.closest("g.markmap-node");
        var n = g && g.__data__;
        if (n && n.state) {
            S.focus = n;
            startHover(n, true);
        }
    });
    svgEl.addEventListener("focusout", endHover);
    mm.zoom.on("start.mme", hideCard);

    /* ------------------------------------------------------------------ */
    /* Selection panel                                                     */
    /* ------------------------------------------------------------------ */

    function collectLinks(n) {
        var out = [];
        var seen = {};
        [n.content, n.payload && n.payload.detail].forEach(function (html) {
            if (!html) return;
            parseHtml(html)
                .querySelectorAll("a[href]")
                .forEach(function (a) {
                    var href = a.getAttribute("href");
                    if (!href || seen[href]) return;
                    seen[href] = 1;
                    out.push({
                        href: href,
                        text: (a.textContent || href).trim()
                    });
                });
        });
        return out;
    }

    function labelButton(n, extraHtml) {
        var b = h("button", { type: "button" });
        b.appendChild(h("span", { text: textOf(n) }));
        if (extraHtml) b.appendChild(h("small", { text: extraHtml }));
        b.addEventListener("click", function () {
            selectNode(n, { center: true });
        });
        return b;
    }

    function renderPanel(n) {
        var p = n.payload || {};
        panelEl.textContent = "";
        var chain = ancestors(n).reverse();
        var crumbs = h("ol", { class: "mme-crumbs", "aria-label": "path" });
        chain.forEach(function (a) {
            var li = h("li");
            li.appendChild(labelButton(a));
            crumbs.appendChild(li);
        });
        var closeBtn = iconButton("close", T.close, "", function () {
            deselect(true);
        });
        panelEl.appendChild(
            h("div", { class: "mme-panel-head" }, [crumbs, closeBtn])
        );

        var body = h("div", { class: "mme-panel-body" });
        body.appendChild(
            h("div", { class: "mme-panel-title", html: titleHtml(n) })
        );

        if (p.tasks) {
            var pct = Math.round((p.tasks.done / p.tasks.total) * 100);
            body.appendChild(h("h3", { text: T.progress }));
            body.appendChild(
                h("div", { class: "mme-progress-line" }, [
                    h("i", { style: "--p:" + pct + "%" }),
                    h("span", { text: p.tasks.done + "/" + p.tasks.total })
                ])
            );
        }
        if (p.detail) {
            body.appendChild(h("h3", { text: T.detail }));
            body.appendChild(h("div", { class: "mme-detail", html: p.detail }));
        }
        if (hasKids(n)) {
            var kids = realKids(n);
            body.appendChild(
                h("h3", { text: T.children + " (" + kids.length + ")" })
            );
            var ul = h("ul", { class: "mme-list" });
            kids.forEach(function (c) {
                var li = h("li");
                var extra =
                    hasKids(c) && c.payload && c.payload.count
                        ? "+" + c.payload.count
                        : "";
                li.appendChild(labelButton(c, extra));
                ul.appendChild(li);
            });
            body.appendChild(ul);
        }
        var links = collectLinks(n);
        if (links.length) {
            body.appendChild(h("h3", { text: T.links }));
            var lul = h("ul", { class: "mme-list" });
            links.forEach(function (l) {
                lul.appendChild(
                    h("li", null, [
                        h("a", {
                            href: l.href,
                            target: "_blank",
                            rel: "noopener noreferrer",
                            text: l.text
                        })
                    ])
                );
            });
            body.appendChild(lul);
        }

        var actions = h("div", { class: "mme-actions" });
        if (hasKids(n)) {
            actions.appendChild(
                h("button", {
                    type: "button",
                    class: "mme-btn",
                    text: isFolded(n) ? T.expand : T.collapse,
                    onclick: function () {
                        mm.toggleNode(n, false).then(function () {
                            renderPanel(n);
                        });
                    }
                })
            );
            actions.appendChild(
                h("button", {
                    type: "button",
                    class: "mme-btn",
                    text: T.expandBelow,
                    onclick: function () {
                        walk(n, function (x) {
                            if (hasKids(x)) setFold(x, 0);
                        });
                        mm.renderData(n).then(function () {
                            renderPanel(n);
                        });
                    }
                })
            );
        }
        actions.appendChild(
            h("button", {
                type: "button",
                class: "mme-btn",
                text: T.copyText,
                onclick: function () {
                    copyText(textOf(n));
                }
            })
        );
        body.appendChild(actions);
        panelEl.appendChild(body);
        panelEl.setAttribute("aria-label", T.panelLabel + ": " + textOf(n));
    }

    function copyText(text) {
        var done = function () {
            window.mmeToast(T.copied);
        };
        var fail = function () {
            window.mmeToast(T.copyFailed);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done, fail);
        } else fail();
    }

    async function reveal(n) {
        if (revealSync(n)) await mm.renderData();
    }

    // Expands/collapses the hidden siblings of a long child list. The clicked
    // button is swapped for its counterpart, so focus is handed over explicitly.
    async function toggleSiblings(p, keyboard) {
        var g = groups.get(p);
        if (!g) return;
        var expanding = !g.expanded;
        setSiblingsExpanded(p, expanding);
        await mm.renderData(p);
        var target = expanding ? g.hidden[0] : g.more;
        if (keyboard) await focusNode(target);
        else {
            S.focus = target;
            decorate();
        }
        announce(textOf(expanding ? g.less : g.more));
    }

    async function selectNode(n, opts) {
        opts = opts || {};
        if (isSentinel(n)) {
            await toggleSiblings(parentOf.get(n), opts.keyboard);
            return;
        }
        await reveal(n);
        S.selected = n;
        S.focus = n;
        // The panel shows the details now; a lingering hover card would repeat them.
        clearTimeout(cardTimer);
        hideCard();
        renderPanel(n);
        panelEl.classList.add("mme-open");
        doc.body.classList.add("mme-panel-open");
        await mm.setHighlight(n);
        mm.ensureVisible(n, Object.assign({ left: 24, top: 64 }, panelPad()));
        if (opts.keyboard) panelEl.focus({ preventScroll: true });
        announce(T.panelLabel + ": " + textOf(n));
    }

    function deselect(refocus) {
        var had = S.selected;
        S.selected = null;
        panelEl.classList.remove("mme-open");
        doc.body.classList.remove("mme-panel-open");
        mm.setHighlight(null);
        if (refocus && had) focusNode(had);
    }

    /* ------------------------------------------------------------------ */
    /* Lightbox                                                            */
    /* ------------------------------------------------------------------ */

    function openLightbox(img) {
        var cap = "";
        var fig = img.closest && img.closest("figure");
        if (fig && fig.querySelector("figcaption"))
            cap = fig.querySelector("figcaption").textContent;
        else cap = img.getAttribute("alt") || "";
        lightbox.textContent = "";
        lightbox.appendChild(
            h("img", { src: img.currentSrc || img.src, alt: cap })
        );
        if (cap) lightbox.appendChild(h("p", { text: cap }));
        lightbox.classList.add("mme-open");
        lightbox.setAttribute("tabindex", "-1");
        lightbox.focus();
    }
    function closeLightbox() {
        lightbox.classList.remove("mme-open");
    }
    lightbox.addEventListener("click", closeLightbox);
    doc.addEventListener("click", function (e) {
        var img = e.target;
        if (img && img.tagName === "IMG" && panelEl.contains(img))
            openLightbox(img);
    });

    /* ------------------------------------------------------------------ */
    /* Pointer interaction on the map                                      */
    /* ------------------------------------------------------------------ */

    var downPos = null;
    svgEl.addEventListener("pointerdown", function (e) {
        downPos = { x: e.clientX, y: e.clientY };
    });
    var coarse =
        window.matchMedia && window.matchMedia("(pointer: coarse)").matches;

    function nearestCircle(x, y, radius) {
        var best = null;
        var bestD = radius;
        svgEl.querySelectorAll("g.markmap-node > circle").forEach(function (c) {
            var r = c.getBoundingClientRect();
            var dx = r.left + r.width / 2 - x;
            var dy = r.top + r.height / 2 - y;
            var d = Math.sqrt(dx * dx + dy * dy);
            if (d <= bestD) {
                best = c;
                bestD = d;
            }
        });
        return best;
    }

    svgEl.addEventListener("click", function (e) {
        var t = e.target;
        if (
            downPos &&
            Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5
        )
            return;
        if (t.closest && t.closest("a")) return;
        if (t.tagName === "IMG") {
            openLightbox(t);
            return;
        }
        if (t.tagName === "circle") return; // markmap toggles on its own handler
        var c = nearestCircle(e.clientX, e.clientY, coarse ? 22 : 10);
        if (c && c.__data__) {
            mm.toggleNode(c.__data__, e.ctrlKey || e.metaKey);
            return;
        }
        var g = t.closest && t.closest("g.markmap-node");
        if (g && g.__data__ && t.closest("foreignObject")) {
            selectNode(g.__data__, {}); // sibling-group buttons toggle instead
        } else if (!g && S.selected) {
            deselect(false);
        }
    });

    /* ------------------------------------------------------------------ */
    /* Keyboard tree navigation                                            */
    /* ------------------------------------------------------------------ */

    function visibleList() {
        var out = [];
        (function rec(n) {
            out.push(n);
            if (!isFolded(n)) (n.children || []).forEach(rec);
        })(root);
        return out;
    }

    async function focusNode(n) {
        if (!n) return;
        if (!isShown(n)) await reveal(n);
        S.focus = n;
        decorate();
        var g = gMap.get(n);
        if (g) g.focus({ preventScroll: true });
        mm.ensureVisible(n, Object.assign({ left: 24, top: 64 }, panelPad()));
    }

    svgEl.addEventListener("keydown", function (e) {
        var g = e.target.closest && e.target.closest("g.markmap-node");
        var n = g && g.__data__;
        if (!n || !n.state || e.altKey || e.ctrlKey || e.metaKey) return;
        var list = visibleList();
        var i = list.indexOf(n);
        var handled = true;
        switch (e.key) {
            case "ArrowDown":
                focusNode(list[Math.min(list.length - 1, i + 1)]);
                break;
            case "ArrowUp":
                focusNode(list[Math.max(0, i - 1)]);
                break;
            case "Home":
                focusNode(list[0]);
                break;
            case "End":
                focusNode(list[list.length - 1]);
                break;
            case "ArrowRight":
                if (hasKids(n) && isFolded(n)) mm.toggleNode(n, false);
                else if (hasKids(n)) focusNode(n.children[0]);
                break;
            case "ArrowLeft":
                if (hasKids(n) && !isFolded(n)) mm.toggleNode(n, false);
                else if (parentOf.get(n)) focusNode(parentOf.get(n));
                break;
            case "Enter":
                selectNode(n, { keyboard: true });
                break;
            case " ":
                if (isSentinel(n)) toggleSiblings(parentOf.get(n), true);
                else if (hasKids(n)) mm.toggleNode(n, e.shiftKey);
                break;
            default:
                handled = false;
        }
        if (handled) e.preventDefault();
    });

    /* ------------------------------------------------------------------ */
    /* Global shortcuts                                                    */
    /* ------------------------------------------------------------------ */

    function typing(el) {
        return (
            el &&
            (el.tagName === "INPUT" ||
                el.tagName === "TEXTAREA" ||
                el.isContentEditable)
        );
    }
    doc.addEventListener("keydown", function (e) {
        if (
            (e.key === "/" && !typing(e.target) && !e.ctrlKey && !e.metaKey) ||
            ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")
        ) {
            e.preventDefault();
            searchWrap.classList.add("mme-open");
            input.focus();
            input.select();
            return;
        }
        if (e.key !== "Escape") return;
        if (lightbox.classList.contains("mme-open")) {
            closeLightbox();
        } else if (
            openMenus.some(function (m) {
                return m.menu.classList.contains("mme-open");
            })
        ) {
            closeMenus();
        } else if (S.searchActive || input.value) {
            clearSearchUi();
        } else if (S.selected) {
            deselect(true);
        } else {
            endHover();
        }
    });

    /* ------------------------------------------------------------------ */
    /* Toolbar localisation (markmap-toolbar)                              */
    /* ------------------------------------------------------------------ */

    function enhanceZoomBar() {
        var bar = doc.querySelector(".mm-toolbar");
        if (!bar) return false;
        bar.classList.add("mme-ui", "mme-zoombar");
        bar.querySelectorAll(".mm-toolbar-item").forEach(function (item) {
            var title = item.getAttribute("title") || "";
            var local = T.zoomTitles[title] || title;
            item.setAttribute("title", local);
            item.setAttribute("role", "button");
            item.setAttribute("aria-label", local);
            item.setAttribute("tabindex", "0");
            item.addEventListener("keydown", function (e) {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    item.click();
                }
            });
        });
        return true;
    }
    var zoomTries = 0;
    (function waitZoomBar() {
        if (enhanceZoomBar() || ++zoomTries > 40) return;
        setTimeout(waitZoomBar, 100);
    })();

    /* ------------------------------------------------------------------ */
    /* Boot                                                                */
    /* ------------------------------------------------------------------ */

    // Small screens: start with the first levels only so text stays readable.
    if (window.innerWidth <= 640 && cfg.mobileLevel) {
        walk(root, function (n) {
            if (!hasKids(n)) return;
            setFold(n, n.state.depth >= cfg.mobileLevel + 1 ? 1 : 0);
        });
    }

    updateCount();
    mm.renderData();
})();
