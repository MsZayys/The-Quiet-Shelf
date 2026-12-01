// Small shared helpers (no Firebase). Everything here builds DOM with textContent,
// so user-generated text is never interpreted as HTML.

export function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k === "dataset") Object.assign(el.dataset, v);
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) {
        if (kid === null || kid === undefined || kid === false) continue;
        el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
}

export function toast(message, type = "info", ms = 4200) {
    let wrap = document.getElementById("toastWrap");
    if (!wrap) {
        wrap = h("div", { id: "toastWrap", class: "qs-toast-wrap", "aria-live": "polite" });
        document.body.append(wrap);
    }
    const t = h("div", { class: "qs-toast " + type, role: type === "error" ? "alert" : "status" }, message);
    wrap.append(t);
    requestAnimationFrame(() => t.classList.add("show"));
    setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 400); }, ms);
}

// Styled replacement for confirm(); resolves true / false.
export function confirmDialog({ title = "Are you sure?", message = "", confirmText = "Delete", danger = true } = {}) {
    return new Promise((resolve) => {
        const previous = document.activeElement;
        const done = (val) => { overlay.remove(); document.removeEventListener("keydown", onKey); if (previous && previous.focus) previous.focus(); resolve(val); };
        const onKey = (e) => { if (e.key === "Escape") done(false); };
        const cancel = h("button", { type: "button", class: "qs-btn ghost", onclick: () => done(false) }, "Cancel");
        const ok = h("button", { type: "button", class: "qs-btn " + (danger ? "danger" : "primary"), onclick: () => done(true) }, confirmText);
        const overlay = h("div", { class: "qs-modal-overlay", onclick: (e) => { if (e.target === overlay) done(false); } },
            h("div", { class: "qs-modal", role: "alertdialog", "aria-modal": "true", "aria-label": title },
                h("h3", {}, title),
                h("p", {}, message),
                h("div", { class: "qs-modal-actions" }, cancel, ok)));
        document.body.append(overlay);
        document.addEventListener("keydown", onKey);
        cancel.focus();
    });
}

export function timeAgo(ts) {
    if (!ts || typeof ts.toDate !== "function") return "Just now";
    const secs = Math.floor((Date.now() - ts.toDate().getTime()) / 1000);
    if (secs < 60) return "Just now";
    if (secs < 3600) return Math.floor(secs / 60) + " min ago";
    if (secs < 86400) return Math.floor(secs / 3600) + " hr ago";
    if (secs < 2592000) return Math.floor(secs / 86400) + " days ago";
    return ts.toDate().toLocaleDateString();
}

// Only allow http(s) and relative image paths in img.src
export function safeSrc(src, fallback = "images/default-user.png") {
    if (typeof src !== "string" || !src.trim()) return fallback;
    const s = src.trim();
    if (/^(https?:|data:image\/(png|jpe?g|webp|gif);base64,)/i.test(s)) return s;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return fallback;
    return s;
}

// Average rating of a novel document. New summaries are ratingSum / ratingCount;
// older documents only have a legacy "rating" value.
export function ratingAverage(novel) {
    if (!novel) return 0;
    if (typeof novel.ratingSum === "number" && Number(novel.ratingCount) > 0) return novel.ratingSum / novel.ratingCount;
    if (typeof novel.ratingSum === "number") return 0;
    return Number(novel.rating) || 0;
}
