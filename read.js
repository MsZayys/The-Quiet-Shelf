import {
    db,
    auth,
    checkLogin,
    doc,
    setDoc,
    getDoc,
    deleteDoc,
    collection,
    getDocs,
    addDoc,
    serverTimestamp,
    updateDoc,
    runTransaction,
    isAdminUser
} from "./firebase.js";
import { h, toast, confirmDialog, timeAgo, safeSrc, ratingAverage } from "./utils.js";

// ===============================
// Elements
// ===============================

const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(window.location.search);
const novelId = params.get("id");

const novelCover = $("novelCover");
const novelTitle = $("novelTitle");
const novelGenre = $("novelGenre");
const novelDescription = $("novelDescription");
const totalChapters = $("totalChapters");
const novelStatus = $("novelStatus");
const novelRating = $("novelRating");
const novelReads = $("novelReads");
const chapterContainer = $("chapterContainer");
const chapterTitle = $("chapterTitle");
const storyText = $("storyText");
const storyArea = document.querySelector(".story-area");

const prevBtn = $("prevChapter");
const nextBtn = $("nextChapter");
const bookmarkBtn = $("bookmarkBtn");
const increaseBtn = $("increaseFont");
const decreaseBtn = $("decreaseFont");
const darkModeBtn = $("darkMode");
const lightBtn = $("themeLight");
const sepiaBtn = $("themeSepia");
const fullscreenBtn = $("fullscreenBtn");

const stars = document.querySelectorAll(".star");
const averageRating = $("averageRating");
const ratingCount = $("ratingCount");
const yourRating = $("yourRating");

const commentInput = $("commentInput");
const postComment = $("postComment");
const commentsContainer = $("commentsContainer");
const commentCount = $("commentCount");
const progressBar = document.querySelector(".read-progress span");

// ===============================
// State
// ===============================

let chapterList = [];
let currentChapter = 0;
let currentUser = null;
let admin = false;
let profileCache = null;
let myRating = 0;
let bookmarked = false;
let novelData = null;
let commentItems = [];
let pendingScroll = null;
let lastSave = 0;

const MAX_COMMENT = 2000;

// ===============================
// Reading preferences (font size + theme)
// ===============================

let fontSize = Number(localStorage.getItem("qsFont")) || 18;

function applyFont() {

    fontSize = Math.min(30, Math.max(14, fontSize));
    storyText.style.fontSize = fontSize + "px";
    localStorage.setItem("qsFont", String(fontSize));

}

increaseBtn.onclick = () => { fontSize += 2; applyFont(); };
decreaseBtn.onclick = () => { fontSize -= 2; applyFont(); };

const THEMES = { light: lightBtn, sepia: sepiaBtn, dark: darkModeBtn };

function applyTheme(theme) {

    if (!THEMES[theme]) theme = "light";

    document.body.classList.toggle("dark-mode", theme === "dark");
    document.body.classList.toggle("sepia-mode", theme === "sepia");

    Object.entries(THEMES).forEach(([name, btn]) => {

        btn.setAttribute("aria-pressed", String(name === theme));
        btn.classList.toggle("on", name === theme);

    });

    localStorage.setItem("qsTheme", theme);
    // keep the legacy key in sync for anything that still reads it
    localStorage.setItem("darkMode", String(theme === "dark"));

}

Object.entries(THEMES).forEach(([name, btn]) => { btn.onclick = () => applyTheme(name); });

let savedTheme = localStorage.getItem("qsTheme");
if (!savedTheme) savedTheme = localStorage.getItem("darkMode") === "true" ? "dark" : "light";
applyTheme(savedTheme);
applyFont();

// Full screen (only shown where supported)
if (document.fullscreenEnabled) {

    fullscreenBtn.hidden = false;

    fullscreenBtn.onclick = () => {

        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => toast("Full screen is not available here.", "error"));

    };

    document.addEventListener("fullscreenchange", () => {

        const on = !!document.fullscreenElement;
        fullscreenBtn.textContent = on ? "🗗" : "⛶";
        fullscreenBtn.setAttribute("aria-label", on ? "Exit full screen" : "Full screen");

    });

}

// ===============================
// Auth
// ===============================

let authReadyResolve;
const authReady = new Promise((r) => { authReadyResolve = r; });
let authSeen = false;

checkLogin(async (user) => {

    currentUser = user;
    admin = isAdminUser(user);
    profileCache = null;

    if (!authSeen) {

        authSeen = true;
        authReadyResolve();
        return;

    }

    // login state changed while reading (e.g. logout from the menu)
    await refreshUserState();

});

async function refreshUserState() {

    await Promise.all([loadRating(), refreshBookmark()]);
    renderComments();

}

// ===============================
// Load Novel
// ===============================

function showNotFound(text) {

    novelTitle.textContent = "Novel not found";
    novelDescription.textContent = text;
    chapterTitle.textContent = "";
    storyText.replaceChildren(h("p", {}, text), h("p", {}, h("a", { href: "novels.html", class: "read-btn" }, "Browse novels")));
    document.querySelectorAll(".reading-tools,.chapter-buttons,.rating-section,.comments-section,.translate-box").forEach((el) => { el.hidden = true; });

}

async function loadNovel() {

    if (!novelId) { showNotFound("No novel was selected."); return false; }

    try {

        const snap = await getDoc(doc(db, "novels", novelId));

        if (!snap.exists()) { showNotFound("This novel could not be found. It may have been removed."); return false; }

        const novel = snap.data();
        novelData = novel;

        novelCover.src = safeSrc(novel.cover, "images/covers/placeholder.jpg");
        novelCover.alt = (novel.title || "Novel") + " cover";
        novelTitle.textContent = novel.title || "Untitled";
        document.title = (novel.title || "Read Story") + " | The Quiet Shelf";
        novelGenre.textContent = novel.genre || "";
        novelDescription.textContent = novel.description || "";
        totalChapters.textContent = novel.chapters || 0;
        novelStatus.textContent = "🟢 " + (novel.status || "Ongoing");
        novelRating.textContent = ratingAverage(novel).toFixed(1);

        let reads = Number(novel.reads) || 0;

        // count one read per browser session instead of one per page refresh
        const key = "qsRead:" + novelId;

        if (!sessionStorage.getItem(key)) {

            sessionStorage.setItem(key, "1");
            reads += 1;
            updateDoc(doc(db, "novels", novelId), { reads }).catch(() => { /* reads counter is best-effort */ });

        }

        novelReads.textContent = reads;

        return true;

    } catch (error) {

        console.error("Novel could not be loaded:", error);
        showNotFound("The novel could not be loaded. Please try again.");
        return false;

    }

}

// ===============================
// Chapters
// ===============================

async function loadChapters() {

    chapterContainer.replaceChildren();
    chapterList = [];

    const snapshot = await getDocs(collection(db, "novels", novelId, "chapters"));

    snapshot.forEach((item) => chapterList.push({ id: item.id, ...item.data() }));

    chapterList.sort((a, b) => Number(a.chapterNumber) - Number(b.chapterNumber));

    chapterList.forEach((chapter, index) => {

        const link = h("a", { href: "#" }, `Chapter ${chapter.chapterNumber} — ${chapter.chapterTitle}`);

        link.onclick = (e) => { e.preventDefault(); showChapter(index, { scroll: true }); };

        chapterContainer.append(link);

    });

    if (!chapterList.length) {

        chapterTitle.textContent = "No Chapters";
        storyText.replaceChildren(h("p", {}, "No chapter uploaded yet."));
        prevBtn.disabled = true;
        nextBtn.disabled = true;

    }

}

// Where should the reader start?  ?chapter=N, then saved progress.
async function pickStart() {

    const fromUrl = params.get("chapter");

    if (fromUrl !== null && Number.isInteger(Number(fromUrl))) {

        return { index: Number(fromUrl), scroll: null };

    }

    let saved = null;

    if (currentUser) {

        try {

            const snap = await getDoc(doc(db, "users", currentUser.uid, "library", novelId));
            if (snap.exists()) saved = snap.data();

        } catch (e) { /* fall back to local progress */ }

    }

    if (!saved) {

        try {

            const local = JSON.parse(localStorage.getItem("continueReading") || "null");
            if (local && local.novelId === novelId) saved = local;

        } catch (e) { /* ignore corrupt value */ }

    }

    if (!saved) return { index: 0, scroll: null };

    let index = Number.isInteger(saved.chapterIndex) ? saved.chapterIndex : 0;

    // the chapter id is more reliable than the index if chapters were reordered
    if (saved.chapterId) {

        const byId = chapterList.findIndex((c) => c.id === saved.chapterId);
        if (byId >= 0) index = byId;

    }

    return { index, scroll: typeof saved.scroll === "number" ? saved.scroll : null };

}

function renderStory(text) {

    const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

    storyText.replaceChildren(...lines.map((line) => h("p", {}, line)));

    if (!lines.length) storyText.append(h("p", {}, "This chapter is empty."));

}

function showChapter(index, opts = {}) {

    index = Math.min(Math.max(index, 0), chapterList.length - 1);

    currentChapter = index;

    const chapter = chapterList[index];

    if (!chapter) return;

    chapterTitle.textContent = `Chapter ${chapter.chapterNumber} — ${chapter.chapterTitle}`;

    renderStory(chapter.story);

    document.querySelectorAll("#chapterContainer a").forEach((a, i) => a.classList.toggle("active", i === index));

    prevBtn.disabled = index === 0;
    nextBtn.disabled = index === chapterList.length - 1;

    if (opts.scroll) storyArea.scrollIntoView({ behavior: "smooth", block: "start" });

    if (typeof opts.restoreScroll === "number") pendingScroll = opts.restoreScroll;

    updateProgress();
    saveProgress(true);

}

prevBtn.onclick = () => { if (currentChapter > 0) showChapter(currentChapter - 1, { scroll: true }); };
nextBtn.onclick = () => { if (currentChapter < chapterList.length - 1) showChapter(currentChapter + 1, { scroll: true }); };

// keyboard: left/right arrows (not while typing)
document.addEventListener("keydown", (e) => {

    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") prevBtn.click();
    if (e.key === "ArrowRight") nextBtn.click();

});

// ===============================
// Reading progress (bar + saved position)
// ===============================

function storyFraction() {

    if (!storyArea) return 0;

    const rect = storyArea.getBoundingClientRect();
    const total = rect.height - window.innerHeight * 0.6;

    if (total <= 0) return 1;

    return Math.min(1, Math.max(0, (-rect.top + window.innerHeight * 0.2) / total));

}

function updateProgress() {

    if (progressBar) progressBar.style.width = (storyFraction() * 100) + "%";

}

function saveProgress(force) {

    if (!chapterList[currentChapter] || !novelData) return;

    const now = Date.now();

    if (!force && now - lastSave < 2500) return;

    lastSave = now;

    const chapter = chapterList[currentChapter];

    const progress = {

        novelId: novelId,
        title: novelTitle.textContent,
        cover: novelData.cover || novelCover.getAttribute("src") || "",
        chapterIndex: currentChapter,
        chapterId: chapter.id,
        chapterNumber: chapter.chapterNumber,
        chapterTitle: chapter.chapterTitle,
        scroll: Number(storyFraction().toFixed(3))

    };

    try { localStorage.setItem("continueReading", JSON.stringify(progress)); } catch (e) { /* storage full/blocked */ }

    if (currentUser) {

        setDoc(doc(db, "users", currentUser.uid, "library", novelId), progress)
            .catch((e) => console.warn("Progress could not be saved:", e));

    }

}

window.addEventListener("scroll", () => { updateProgress(); saveProgress(false); }, { passive: true });
window.addEventListener("resize", updateProgress);
window.addEventListener("pagehide", () => saveProgress(true));

// ===============================
// Bookmark (toggle)
// ===============================

function paintBookmark() {

    bookmarkBtn.textContent = bookmarked ? "💔 Remove bookmark" : "❤️ Bookmark";
    bookmarkBtn.setAttribute("aria-pressed", String(bookmarked));

}

async function refreshBookmark() {

    bookmarked = false;

    if (currentUser) {

        try {

            const snap = await getDoc(doc(db, "users", currentUser.uid, "bookmarks", novelId));
            bookmarked = snap.exists();

        } catch (e) { /* leave as not bookmarked */ }

    }

    paintBookmark();

}

bookmarkBtn.onclick = async () => {

    if (!currentUser) { toast("Please log in to bookmark this novel.", "error"); return; }

    const ref = doc(db, "users", currentUser.uid, "bookmarks", novelId);

    try {

        if (bookmarked) {

            await deleteDoc(ref);
            bookmarked = false;
            toast("Bookmark removed.", "success");

        } else {

            await setDoc(ref, {
                novelId: novelId,
                title: novelTitle.textContent,
                cover: (novelData && novelData.cover) || "",
                chapter: currentChapter
            });
            bookmarked = true;
            toast("Bookmarked ❤️", "success");

        }

        paintBookmark();

    } catch (error) {

        console.error(error);
        toast("Could not update your bookmark. Please try again.", "error");

    }

};

// ===============================
// Ratings (one rating per user: document id = user id)
// ===============================

function paintStars(value) {

    stars.forEach((s, index) => {

        const on = index < value;

        s.classList.toggle("fa-solid", on);
        s.classList.toggle("active", on);
        s.classList.toggle("fa-regular", !on);

    });

}

async function loadRating() {

    const snapshot = await getDocs(collection(db, "novels", novelId, "ratings"));

    let total = 0;
    let count = 0;

    myRating = 0;

    snapshot.forEach((item) => {

        const data = item.data();
        const value = Number(data.rating);

        if (value >= 1 && value <= 5) {

            total += value;
            count++;

            if (currentUser && item.id === currentUser.uid) myRating = value;

        }

    });

    const avg = count ? total / count : 0;

    averageRating.textContent = avg.toFixed(1);
    ratingCount.textContent = count;
    novelRating.textContent = avg.toFixed(1);

    paintStars(myRating);

    yourRating.textContent = !currentUser
        ? "Log in to rate this novel."
        : myRating
            ? `Your rating: ${myRating} ★ (click a star to change it)`
            : "Click a star to rate.";

    return { avg, count };

}

stars.forEach((star) => {

    star.setAttribute("role", "button");
    star.setAttribute("tabindex", "0");
    star.setAttribute("aria-label", star.dataset.value + " star" + (star.dataset.value === "1" ? "" : "s"));

    const rate = async () => {

        if (!currentUser) { toast("Please log in to rate this novel.", "error"); return; }

        const value = Number(star.dataset.value);

        if (value === myRating) { toast("That is already your rating.", "info"); return; }

        const novelRef = doc(db, "novels", novelId);
        const ratingRef = doc(db, "novels", novelId, "ratings", currentUser.uid);

        try {

            // One atomic write: your rating document + the novel's summary.
            // The security rules only accept the summary change if it matches
            // exactly this rating, so readers cannot edit the totals directly.
            await runTransaction(db, async (tx) => {

                const novelSnap = await tx.get(novelRef);
                const ratingSnap = await tx.get(ratingRef);
                const n = novelSnap.data() || {};

                if (typeof n.ratingSum !== "number" || !Number.isInteger(n.ratingCount)) {

                    throw new Error("summary-missing");

                }

                const payload = { rating: value, userId: currentUser.uid, updatedAt: serverTimestamp() };

                if (ratingSnap.exists()) {

                    tx.set(ratingRef, payload);
                    tx.update(novelRef, { ratingSum: n.ratingSum - Number(ratingSnap.data().rating) + value, ratingCount: n.ratingCount });

                } else {

                    tx.set(ratingRef, payload);
                    tx.update(novelRef, { ratingSum: n.ratingSum + value, ratingCount: n.ratingCount + 1 });

                }

            });

            await loadRating();

            toast("Rating saved.", "success");

        } catch (error) {

            if (error.message === "summary-missing") console.warn("Rating summary missing for this novel; ask the admin to open the admin panel once.");
            else console.error(error);

            toast(
                error.message === "summary-missing"
                    ? "Ratings for this novel are being set up. Please try again later."
                    : "Your rating could not be saved. Please try again.",
                "error"
            );

        }

    };

    star.onclick = rate;
    star.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); rate(); } };

});

// ===============================
// Comments (threaded, editable)
// ===============================

async function getProfile() {

    if (profileCache) return profileCache;

    let name = "Reader";
    let avatar = "images/default-user.png";

    try {

        const snap = await getDoc(doc(db, "users", currentUser.uid));

        if (snap.exists()) {

            const p = snap.data();
            name = p.name || name;
            avatar = p.avatar || avatar;

        }

    } catch (e) { /* use defaults */ }

    profileCache = { name, avatar };

    return profileCache;

}

async function loadComments() {

    const snapshot = await getDocs(collection(db, "novels", novelId, "comments"));

    commentItems = [];

    snapshot.forEach((item) => commentItems.push({ id: item.id, ...item.data() }));

    renderComments();

}

function millis(c) {

    return c.createdAt && typeof c.createdAt.toDate === "function" ? c.createdAt.toDate().getTime() : Date.now();

}

function renderComments() {

    commentsContainer.replaceChildren();

    const ids = new Set(commentItems.map((c) => c.id));
    const tops = commentItems.filter((c) => !c.parentId).sort((a, b) => millis(b) - millis(a));
    // replies whose parent was deleted are hidden
    const replies = commentItems.filter((c) => c.parentId && ids.has(c.parentId)).sort((a, b) => millis(a) - millis(b));

    commentCount.textContent = commentItems.length ? `(${tops.length + replies.length})` : "";

    if (!tops.length) {

        commentsContainer.append(h("p", { class: "no-comments" }, "No comments yet. Be the first to share your thoughts."));
        return;

    }

    tops.forEach((c) => {

        const card = buildComment(c, false);
        const kids = replies.filter((r) => r.parentId === c.id);

        if (kids.length) card.querySelector(".comment-info").append(h("div", { class: "replies" }, kids.map((r) => buildComment(r, true))));

        commentsContainer.append(card);

    });

}

function buildComment(c, isReply) {

    const mine = !!currentUser && currentUser.uid === c.userId;
    const textEl = h("p", { class: "comment-text" }, c.text || "");
    const info = h("div", { class: "comment-info" });
    const actions = h("div", { class: "comment-actions" });

    const avatar = h("img", { class: "comment-avatar", src: safeSrc(c.avatar), alt: "" });

    if (currentUser && !isReply) {

        actions.append(h("button", { type: "button", class: "link-btn", onclick: () => openReply(c, info) }, "Reply"));

    }

    if (mine) {

        actions.append(h("button", { type: "button", class: "link-btn", onclick: () => openEdit(c, textEl, actions) }, "Edit"));

    }

    if (mine || admin) {

        actions.append(h("button", {
            type: "button",
            class: "link-btn danger",
            onclick: () => removeComment(c)
        }, !mine && admin ? "Delete (moderator)" : "Delete"));

    }

    info.append(
        h("div", { class: "comment-top" },
            h("h4", {}, c.name || "Reader"),
            admin && !mine ? h("span", { class: "mod-tag" }, "moderating") : null
        ),
        h("span", { class: "comment-time" }, timeAgo(c.createdAt) + (c.editedAt ? " · edited" : "")),
        textEl,
        actions
    );

    return h("div", { class: "comment-card" + (isReply ? " reply" : "") }, h("div", { class: "comment-user" }, avatar, info));

}

function validText(text) {

    if (!text) { toast("Write something first.", "error"); return false; }
    if (text.length > MAX_COMMENT) { toast(`Comments can be up to ${MAX_COMMENT} characters.`, "error"); return false; }
    return true;

}

async function addComment(text, parentId) {

    const profile = await getProfile();

    const data = {
        text,
        name: profile.name,
        avatar: profile.avatar,
        userId: currentUser.uid,
        createdAt: serverTimestamp()
    };

    if (parentId) data.parentId = parentId;

    await addDoc(collection(db, "novels", novelId, "comments"), data);

}

function openReply(c, info) {

    const existing = info.querySelector(":scope > .reply-box");

    if (existing) { existing.remove(); return; }

    const ta = h("textarea", { placeholder: "Write a reply...", maxlength: String(MAX_COMMENT), "aria-label": "Reply" });

    const box = h("div", { class: "reply-box" }, ta,
        h("div", { class: "edit-actions" },
            h("button", { type: "button", class: "qs-btn primary", onclick: async (e) => {

                const text = ta.value.trim();
                if (!validText(text)) return;
                e.target.disabled = true;

                try { await addComment(text, c.id); await loadComments(); toast("Reply posted.", "success"); }
                catch (error) { console.error(error); toast("Your reply could not be posted. Please try again.", "error"); e.target.disabled = false; }

            } }, "Post reply"),
            h("button", { type: "button", class: "qs-btn ghost", onclick: () => box.remove() }, "Cancel")));

    info.querySelector(".comment-actions").after(box);
    ta.focus();

}

function openEdit(c, textEl, actions) {

    const ta = h("textarea", { maxlength: String(MAX_COMMENT), "aria-label": "Edit comment" });
    ta.value = c.text || "";

    const box = h("div", { class: "reply-box" }, ta,
        h("div", { class: "edit-actions" },
            h("button", { type: "button", class: "qs-btn primary", onclick: async (e) => {

                const text = ta.value.trim();
                if (!validText(text)) return;
                e.target.disabled = true;

                try {

                    await updateDoc(doc(db, "novels", novelId, "comments", c.id), { text, editedAt: serverTimestamp() });
                    await loadComments();
                    toast("Comment updated.", "success");

                } catch (error) { console.error(error); toast("Could not save your edit. Please try again.", "error"); e.target.disabled = false; }

            } }, "Save"),
            h("button", { type: "button", class: "qs-btn ghost", onclick: () => { box.remove(); textEl.hidden = false; actions.hidden = false; } }, "Cancel")));

    textEl.hidden = true;
    actions.hidden = true;
    actions.after(box);
    ta.focus();

}

async function removeComment(c) {

    const ok = await confirmDialog({
        title: "Delete this comment?",
        message: c.parentId ? "This reply will be removed permanently." : "This comment and any replies to it will be removed.",
        confirmText: "Delete"
    });

    if (!ok) return;

    try {

        await deleteDoc(doc(db, "novels", novelId, "comments", c.id));

        // only moderators may remove other people's replies; the owner's own replies are removed too
        if (!c.parentId) {

            for (const r of commentItems.filter((x) => x.parentId === c.id && (admin || x.userId === currentUser.uid))) {

                await deleteDoc(doc(db, "novels", novelId, "comments", r.id)).catch(() => {});

            }

        }

        await loadComments();
        toast("Comment deleted.", "success");

    } catch (error) {

        console.error(error);
        toast("The comment could not be deleted.", "error");

    }

}

if (commentInput) commentInput.setAttribute("maxlength", String(MAX_COMMENT));

if (postComment) {

    postComment.onclick = async () => {

        if (!currentUser) { toast("Please log in to comment.", "error"); return; }

        const text = commentInput.value.trim();

        if (!validText(text)) return;

        postComment.disabled = true;

        try {

            await addComment(text, null);
            commentInput.value = "";
            await loadComments();
            toast("Comment posted.", "success");

        } catch (error) {

            console.error(error);
            toast("Your comment could not be posted. Please try again.", "error");

        } finally {

            postComment.disabled = false;

        }

    };

}

// ===============================
// Start
// ===============================

async function start() {

    await authReady;

    const ok = await loadNovel();

    if (!ok) return;

    try {

        await loadChapters();

    } catch (error) {

        console.error(error);
        toast("Chapters could not be loaded.", "error");

    }

    if (chapterList.length) {

        const start = await pickStart();

        showChapter(start.index, { restoreScroll: start.scroll });

        if (start.scroll && start.scroll > 0.02) {

            // jump back to where the reader stopped
            setTimeout(() => {

                const rect = storyArea.getBoundingClientRect();
                const total = rect.height - window.innerHeight * 0.6;
                window.scrollTo({ top: window.scrollY + rect.top + start.scroll * Math.max(total, 0) - window.innerHeight * 0.2, behavior: "auto" });

            }, 250);

        }

    }

    await Promise.all([loadRating().catch(console.error), refreshBookmark(), loadComments().catch(console.error)]);

}

start();
