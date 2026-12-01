import {
    auth,
    onAuthStateChanged,
    db,
    storage,
    ref,
    uploadBytes,
    getDownloadURL,
    deleteObject,
    collection,
    addDoc,
    getDocs,
    doc,
    updateDoc,
    deleteDoc,
    isAdminUser
} from "./firebase.js";
import { h, toast, confirmDialog, timeAgo, safeSrc } from "./utils.js";

const $ = (id) => document.getElementById(id);

// ===============================
// Access control (client side).
// The real enforcement is in firestore.rules / storage.rules.
// ===============================

onAuthStateChanged(auth, async (user) => {

    if (!user) {

        alert("Please login first.");
        window.location.href = "login.html";
        return;

    }

    if (!isAdminUser(user)) {

        alert("Access Denied!");
        window.location.href = "index.html";
        return;

    }

    document.body.classList.remove("auth-pending");

    await startAdmin();

});

// ===============================
// State
// ===============================

let novels = [];            // [{id, ...data}]
let chapterCounts = {};     // novelId -> uploaded chapters
let selectedChapters = [];  // chapters of the novel chosen in the chapter manager

const novelForm = $("novelForm");
const novelSelect = $("novelSelect");
const chapterForm = $("chapterForm");
const novelsList = $("novelsList");
const chaptersList = $("chaptersList");
const modNovelSelect = $("modNovelSelect");
const commentsList = $("commentsList");

// ===============================
// Cover images
// ===============================

function loadImage(file) {

    return new Promise((resolve, reject) => {

        const url = URL.createObjectURL(file);
        const img = new Image();

        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a readable image.")); };
        img.src = url;

    });

}

// Resize to max 800x1200 and re-encode as JPEG (keeps uploads small)
async function resizeCover(file, quality = 0.85) {

    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) throw new Error("Please choose a PNG, JPG or WebP image.");
    if (file.size > 12 * 1024 * 1024) throw new Error("That image is larger than 12 MB.");

    const img = await loadImage(file);
    const scale = Math.min(1, 800 / img.width, 1200 / img.height);
    const canvas = document.createElement("canvas");

    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return new Promise((resolve, reject) => {

        canvas.toBlob((blob) => blob ? resolve({ blob, canvas }) : reject(new Error("The image could not be processed.")), "image/jpeg", quality);

    });

}

function blobToDataUrl(blob) {

    return new Promise((resolve, reject) => {

        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);

    });

}

// Upload a cover. Preferred: Firebase Storage. If Storage is unavailable
// (not enabled / rules not deployed) the compressed image is stored inside the
// novel document instead, so covers still work on the free plan.
async function uploadCover(file, title) {

    const { blob, canvas } = await resizeCover(file);
    const slug = String(title || "cover").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "cover";

    try {

        const fileRef = ref(storage, `covers/${Date.now()}-${slug}.jpg`);
        await uploadBytes(fileRef, blob, { contentType: "image/jpeg" });
        return { url: await getDownloadURL(fileRef), where: "storage" };

    } catch (error) {

        console.warn("Firebase Storage upload failed, embedding the cover in the novel instead:", error);

        // Firestore documents are limited to 1 MB: shrink until it fits comfortably
        let q = 0.8;
        let dataUrl = await blobToDataUrl(blob);

        while (dataUrl.length > 600 * 1024 && q > 0.3) {

            q -= 0.15;
            dataUrl = canvas.toDataURL("image/jpeg", q);

        }

        if (dataUrl.length > 700 * 1024) throw new Error("The image is too large to store. Try a smaller image.");

        return { url: dataUrl, where: "database" };

    }

}

// Best-effort cleanup of an old uploaded cover
async function deleteOldCover(url) {

    if (typeof url !== "string" || !/^https:\/\/firebasestorage\.googleapis\.com\/|^https:\/\/[^/]+\.firebasestorage\.app\//.test(url)) return;

    try { await deleteObject(ref(storage, url)); } catch (e) { console.warn("Old cover could not be deleted:", e); }

}

function previewInto(box, src) {

    box.replaceChildren(src ? h("img", { src: safeSrc(src, ""), alt: "Cover preview" }) : h("i", { class: "fa-regular fa-image" }));

}

// Add-novel form: preview selected file
$("novelCoverFile").addEventListener("change", (e) => {

    const file = e.target.files[0];

    previewInto($("coverPreview"), file ? URL.createObjectURL(file) : $("novelCover").value.trim());

});

$("novelCover").addEventListener("input", (e) => {

    if (!$("novelCoverFile").files.length) previewInto($("coverPreview"), e.target.value.trim());

});

// ===============================
// Load everything
// ===============================

async function fetchNovels() {

    const snapshot = await getDocs(collection(db, "novels"));

    novels = [];

    snapshot.forEach((d) => novels.push({ id: d.id, ...d.data() }));

    novels.sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));

}

async function loadDashboardStats() {

    $("totalNovels").textContent = novels.length;

    let chapters = 0;
    chapterCounts = {};

    for (const novel of novels) {

        const snap = await getDocs(collection(db, "novels", novel.id, "chapters"));
        chapterCounts[novel.id] = snap.size;
        chapters += snap.size;

    }

    $("totalChapters").textContent = chapters;
    $("totalReaders").textContent = novels.reduce((sum, n) => sum + Number(n.reads || 0), 0);
    $("featuredBooks").textContent = novels.filter((n) => n.status === "Completed").length;

}

function fillSelects() {

    const keepChapter = novelSelect.value;
    const keepMod = modNovelSelect.value;

    novelSelect.replaceChildren(h("option", { value: "" }, "Select Novel"));
    modNovelSelect.replaceChildren(h("option", { value: "" }, "Select novel to review comments"));

    novels.forEach((n) => {

        novelSelect.append(h("option", { value: n.id }, n.title || "Untitled"));
        modNovelSelect.append(h("option", { value: n.id }, n.title || "Untitled"));

    });

    if (novels.some((n) => n.id === keepChapter)) novelSelect.value = keepChapter;
    if (novels.some((n) => n.id === keepMod)) modNovelSelect.value = keepMod;

}

function renderNovelList() {

    const q = ($("novelSearch").value || "").toLowerCase().trim();
    const list = novels.filter((n) => !q || String(n.title || "").toLowerCase().includes(q) || String(n.genre || "").toLowerCase().includes(q));

    novelsList.replaceChildren();

    if (!list.length && novels.length) {

        novelsList.append(h("div", { class: "empty" }, "No novels match your search."));
        return;

    }

    list.forEach((novel) => {

        novelsList.append(h("div", { class: "novel-item" },
            h("img", { class: "thumb", src: safeSrc(novel.cover, "images/covers/placeholder.jpg"), alt: "" }),
            h("div", { class: "info" },
                h("h3", {}, novel.title || "Untitled"),
                h("div", { class: "tags" },
                    h("span", {}, novel.genre || "—"),
                    h("span", {}, novel.status || "Ongoing"),
                    h("span", {}, (chapterCounts[novel.id] ?? "…") + " chapters uploaded")
                )
            ),
            h("div", { class: "actions" },
                h("button", { type: "button", class: "btn-soft", onclick: () => openEditNovel(novel) }, "Edit"),
                h("button", { type: "button", class: "btn-soft", onclick: () => manageChaptersFor(novel.id) }, "Chapters"),
                h("button", { type: "button", class: "btn-del", onclick: () => window.deleteNovel(novel.id) }, "Delete")
            )
        ));

    });

}

// Recompute ratingSum / ratingCount from the ratings subcollection.
// Admin-only (rules). Used to set up older novels and to repair the summary.
async function recalcRating(novel) {

    const snap = await getDocs(collection(db, "novels", novel.id, "ratings"));

    let sum = 0;
    let count = 0;

    snap.forEach((d) => {

        const v = Number(d.data().rating);

        if (Number.isInteger(v) && v >= 1 && v <= 5) { sum += v; count++; }

    });

    await updateDoc(doc(db, "novels", novel.id), {
        ratingSum: sum,
        ratingCount: count,
        rating: count ? Number((sum / count).toFixed(1)) : 0
    });

    return { sum, count };

}

async function recalcAll(onlyMissing) {

    let done = 0;

    for (const n of novels) {

        if (onlyMissing && typeof n.ratingSum === "number") continue;

        await recalcRating(n);
        done++;

    }

    return done;

}

$("recalcRatings").addEventListener("click", async (e) => {

    const btn = e.currentTarget;
    btn.disabled = true;

    try {

        const n = await recalcAll(false);
        toast(`Rating totals recalculated for ${n} novel${n === 1 ? "" : "s"}.`, "success");
        await reloadAll();

    } catch (error) {

        console.error(error);
        toast("Ratings could not be recalculated: " + error.message, "error", 7000);

    } finally {

        btn.disabled = false;

    }

});

async function startAdmin() {

    try {

        await fetchNovels();

        // one-time setup: older novels get their rating summary
        try {

            const migrated = await recalcAll(true);

            if (migrated) { toast(`Rating totals were set up for ${migrated} existing novel${migrated === 1 ? "" : "s"}.`, "success"); await fetchNovels(); }

        } catch (error) {

            console.warn("Rating summary setup failed:", error);

        }

        fillSelects();
        renderNovelList();
        await loadDashboardStats();
        renderNovelList();

    } catch (error) {

        console.error(error);
        toast("The dashboard could not be loaded. Check your connection and Firestore rules.", "error", 7000);

    }

}

async function reloadAll() {

    await fetchNovels();
    fillSelects();
    renderNovelList();
    await loadDashboardStats();
    renderNovelList();

}

$("novelSearch").addEventListener("input", renderNovelList);

// ===============================
// Add novel
// ===============================

novelForm.addEventListener("submit", async (e) => {

    e.preventDefault();

    const submit = novelForm.querySelector("button[type=submit]");
    const title = $("novelTitle").value.trim();
    const file = $("novelCoverFile").files[0];
    let cover = $("novelCover").value.trim();

    if (!file && !cover) { toast("Add a cover: upload an image or type an image path.", "error"); return; }

    submit.disabled = true;

    try {

        if (file) {

            toast("Uploading cover…");
            const result = await uploadCover(file, title);
            cover = result.url;
            if (result.where === "database") toast("Firebase Storage is unavailable, so the cover was saved inside the novel instead.", "info", 6000);

        }

        await addDoc(collection(db, "novels"), {

            title,
            genre: $("novelGenre").value,
            description: $("novelDescription").value,
            cover,
            chapters: $("novelChapters").value,
            status: $("novelStatus").value,

            rating: 0,
            ratingSum: 0,
            ratingCount: 0,
            reads: 0

        });

        toast(`"${title}" was saved.`, "success");

        novelForm.reset();
        previewInto($("coverPreview"), "");

        await reloadAll();

    } catch (error) {

        console.error("FULL ERROR:", error);
        toast("The novel could not be saved: " + error.message, "error", 7000);

    } finally {

        submit.disabled = false;

    }

});

// ===============================
// Edit novel (modal)
// ===============================

function openEditNovel(novel) {

    const previous = document.activeElement;

    const title = h("input", { type: "text", id: "editTitle", required: true, "aria-label": "Title" });
    const genre = h("select", { id: "editGenre", "aria-label": "Genre" }, [...$("novelGenre").options].map((o) => h("option", { value: o.value }, o.value)));
    const desc = h("textarea", { id: "editDescription", required: true, "aria-label": "Description" });
    const cover = h("input", { type: "text", id: "editCover", placeholder: "Cover image path or URL", "aria-label": "Cover path" });
    const fileInput = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp" });
    const chapters = h("input", { type: "number", id: "editChapters", min: "0", "aria-label": "Total chapters" });
    const status = h("select", { id: "editStatus", "aria-label": "Status" }, h("option", { value: "Ongoing" }, "Ongoing"), h("option", { value: "Completed" }, "Completed"));
    const preview = h("div", { class: "cover-preview" });

    title.value = novel.title || "";
    if (![...genre.options].some((o) => o.value === novel.genre) && novel.genre) genre.append(h("option", { value: novel.genre }, novel.genre));
    genre.value = novel.genre || "Fantasy";
    desc.value = novel.description || "";
    // do not dump a huge embedded data URL into the text box
    const embedded = typeof novel.cover === "string" && novel.cover.startsWith("data:");
    cover.value = embedded ? "" : (novel.cover || "");
    cover.placeholder = embedded ? "Cover is stored inside the database. Upload to replace it." : "Cover image path or URL";
    chapters.value = novel.chapters ?? "";
    status.value = novel.status || "Ongoing";
    previewInto(preview, novel.cover);

    fileInput.addEventListener("change", () => { if (fileInput.files[0]) previewInto(preview, URL.createObjectURL(fileInput.files[0])); });
    cover.addEventListener("input", () => { if (!fileInput.files.length) previewInto(preview, cover.value.trim()); });

    const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey); if (previous && previous.focus) previous.focus(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };

    const saveBtn = h("button", { type: "submit", class: "qs-btn primary" }, "Save changes");

    const form = h("form", {
        onsubmit: async (e) => {

            e.preventDefault();
            saveBtn.disabled = true;

            try {

                const changes = {
                    title: title.value.trim(),
                    genre: genre.value,
                    description: desc.value,
                    chapters: chapters.value,
                    status: status.value
                };

                let newCover = embedded && !cover.value.trim() ? novel.cover : cover.value.trim();

                if (fileInput.files[0]) {

                    toast("Uploading cover…");
                    const result = await uploadCover(fileInput.files[0], changes.title);
                    newCover = result.url;
                    if (result.where === "database") toast("Firebase Storage is unavailable, so the cover was saved inside the novel instead.", "info", 6000);

                }

                if (!newCover) throw new Error("A cover image is required.");

                changes.cover = newCover;

                await updateDoc(doc(db, "novels", novel.id), changes);

                if (newCover !== novel.cover) await deleteOldCover(novel.cover);

                toast("Novel updated.", "success");
                close();
                await reloadAll();

            } catch (error) {

                console.error(error);
                toast("The novel could not be updated: " + error.message, "error", 7000);
                saveBtn.disabled = false;

            }

        }
    },
        title, genre, desc,
        h("div", { class: "cover-field" }, preview,
            h("div", { class: "cover-inputs" },
                h("label", { class: "file-btn" }, h("i", { class: "fa-solid fa-upload" }), " Replace cover image", fileInput),
                cover)),
        h("div", { class: "two-col", style: "display:grid;grid-template-columns:1fr 1fr;gap:12px" }, chapters, status),
        h("div", { class: "qs-modal-actions" },
            h("button", { type: "button", class: "qs-btn ghost", onclick: close }, "Cancel"),
            saveBtn));

    const overlay = h("div", { class: "qs-modal-overlay", onclick: (e) => { if (e.target === overlay) close(); } },
        h("div", { class: "qs-modal wide", role: "dialog", "aria-modal": "true", "aria-label": "Edit novel" }, h("h3", {}, "Edit novel"), form));

    document.body.append(overlay);
    document.addEventListener("keydown", onKey);
    title.focus();

}

// ===============================
// Delete novel (with chapters, comments and ratings)
// ===============================

async function deleteSubcollection(novelId, name) {

    const snap = await getDocs(collection(db, "novels", novelId, name));

    for (const d of snap.docs) await deleteDoc(doc(db, "novels", novelId, name, d.id));

    return snap.size;

}

window.deleteNovel = async function (id) {

    const novel = novels.find((n) => n.id === id);

    const ok = await confirmDialog({
        title: "Delete this novel?",
        message: `"${novel ? novel.title : "This novel"}" and all of its chapters, comments and ratings will be permanently deleted. This cannot be undone.`,
        confirmText: "Delete novel"
    });

    if (!ok) return;

    try {

        await deleteSubcollection(id, "chapters");
        await deleteSubcollection(id, "comments");
        await deleteSubcollection(id, "ratings");
        await deleteDoc(doc(db, "novels", id));

        if (novel) await deleteOldCover(novel.cover);

        toast("Novel deleted.", "success");

        if (novelSelect.value === id) { chaptersList.replaceChildren(); }
        if (modNovelSelect.value === id) { commentsList.replaceChildren(); }

        await reloadAll();

    } catch (error) {

        console.error(error);
        toast("The novel could not be fully deleted: " + error.message, "error", 7000);
        await reloadAll();

    }

};

// ===============================
// Chapters: add / list / edit / delete
// ===============================

async function loadChaptersList() {

    const novelId = novelSelect.value;

    chaptersList.replaceChildren();
    selectedChapters = [];

    if (!novelId) {

        $("chaptersHeading").textContent = "Chapters of the selected novel";
        return;

    }

    const novel = novels.find((n) => n.id === novelId);
    const snap = await getDocs(collection(db, "novels", novelId, "chapters"));

    snap.forEach((d) => selectedChapters.push({ id: d.id, ...d.data() }));
    selectedChapters.sort((a, b) => Number(a.chapterNumber) - Number(b.chapterNumber));

    chapterCounts[novelId] = selectedChapters.length;

    $("chaptersHeading").textContent = `${novel ? novel.title : "Novel"}: ${selectedChapters.length} chapter${selectedChapters.length === 1 ? "" : "s"} uploaded`;

    if (!selectedChapters.length) {

        chaptersList.append(h("div", { class: "empty" }, "No chapters yet. Use the form above to add the first one."));
        return;

    }

    selectedChapters.forEach((c) => {

        chaptersList.append(h("div", { class: "manage-item" },
            h("div", { class: "meta" },
                h("b", {}, `Chapter ${c.chapterNumber}: ${c.chapterTitle}`),
                h("small", {}, `${String(c.story || "").trim().split(/\s+/).filter(Boolean).length} words`)),
            h("div", { class: "row-actions" },
                h("button", { type: "button", class: "btn-soft", onclick: () => openEditChapter(novelId, c) }, "Edit"),
                h("button", { type: "button", class: "btn-del", onclick: () => deleteChapter(novelId, c) }, "Delete"))));

    });

}

function manageChaptersFor(id) {

    novelSelect.value = id;
    loadChaptersList().catch(console.error);
    $("addChapter").scrollIntoView({ behavior: "smooth" });

}

novelSelect.addEventListener("change", () => loadChaptersList().catch((e) => { console.error(e); toast("Chapters could not be loaded.", "error"); }));

chapterForm.addEventListener("submit", async (e) => {

    e.preventDefault();

    const novelId = novelSelect.value;
    const chapterNumber = $("chapterNumber").value;
    const chapterTitle = $("chapterTitle").value.trim();
    const story = $("story").value;
    const submit = chapterForm.querySelector("button[type=submit]");

    if (!novelId) { toast("Select a novel first.", "error"); return; }

    submit.disabled = true;

    try {

        // avoid accidental duplicates
        const existing = await getDocs(collection(db, "novels", novelId, "chapters"));

        if (existing.docs.some((d) => Number(d.data().chapterNumber) === Number(chapterNumber))) {

            toast(`Chapter ${chapterNumber} already exists for this novel. Edit it from the list below instead.`, "error", 6000);
            return;

        }

        await addDoc(collection(doc(db, "novels", novelId), "chapters"), { chapterNumber, chapterTitle, story });

        toast(`Chapter ${chapterNumber} saved.`, "success");

        $("chapterNumber").value = Number(chapterNumber) + 1;
        $("chapterTitle").value = "";
        $("story").value = "";

        await loadChaptersList();
        await loadDashboardStats();
        renderNovelList();

    } catch (error) {

        console.error(error);
        toast("The chapter could not be saved: " + error.message, "error", 7000);

    } finally {

        submit.disabled = false;

    }

});

function openEditChapter(novelId, c) {

    const previous = document.activeElement;
    const num = h("input", { type: "number", required: true, "aria-label": "Chapter number" });
    const title = h("input", { type: "text", required: true, "aria-label": "Chapter title" });
    const story = h("textarea", { required: true, "aria-label": "Chapter text", style: "min-height:300px" });

    num.value = c.chapterNumber ?? "";
    title.value = c.chapterTitle ?? "";
    story.value = c.story ?? "";

    const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey); if (previous && previous.focus) previous.focus(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    const saveBtn = h("button", { type: "submit", class: "qs-btn primary" }, "Save chapter");

    const form = h("form", {
        onsubmit: async (e) => {

            e.preventDefault();

            if (selectedChapters.some((x) => x.id !== c.id && Number(x.chapterNumber) === Number(num.value))) {

                toast(`Chapter ${num.value} already exists for this novel.`, "error");
                return;

            }

            saveBtn.disabled = true;

            try {

                await updateDoc(doc(db, "novels", novelId, "chapters", c.id), {
                    chapterNumber: num.value,
                    chapterTitle: title.value.trim(),
                    story: story.value
                });

                toast("Chapter updated.", "success");
                close();
                await loadChaptersList();

            } catch (error) {

                console.error(error);
                toast("The chapter could not be updated: " + error.message, "error", 7000);
                saveBtn.disabled = false;

            }

        }
    }, num, title, story,
        h("div", { class: "qs-modal-actions" },
            h("button", { type: "button", class: "qs-btn ghost", onclick: close }, "Cancel"), saveBtn));

    const overlay = h("div", { class: "qs-modal-overlay", onclick: (e) => { if (e.target === overlay) close(); } },
        h("div", { class: "qs-modal wide", role: "dialog", "aria-modal": "true", "aria-label": "Edit chapter" }, h("h3", {}, "Edit chapter"), form));

    document.body.append(overlay);
    document.addEventListener("keydown", onKey);
    title.focus();

}

async function deleteChapter(novelId, c) {

    const ok = await confirmDialog({
        title: "Delete this chapter?",
        message: `Chapter ${c.chapterNumber}: "${c.chapterTitle}" will be permanently deleted.`,
        confirmText: "Delete chapter"
    });

    if (!ok) return;

    try {

        await deleteDoc(doc(db, "novels", novelId, "chapters", c.id));
        toast("Chapter deleted.", "success");
        await loadChaptersList();
        await loadDashboardStats();
        renderNovelList();

    } catch (error) {

        console.error(error);
        toast("The chapter could not be deleted: " + error.message, "error", 7000);

    }

}

// ===============================
// Comment moderation
// ===============================

async function loadModeration() {

    const novelId = modNovelSelect.value;

    commentsList.replaceChildren();

    if (!novelId) return;

    const snap = await getDocs(collection(db, "novels", novelId, "comments"));
    const items = [];

    snap.forEach((d) => items.push({ id: d.id, ...d.data() }));

    if (!items.length) { commentsList.append(h("div", { class: "empty" }, "No comments on this novel yet.")); return; }

    const ms = (c) => c.createdAt && c.createdAt.toDate ? c.createdAt.toDate().getTime() : 0;

    items.sort((a, b) => ms(b) - ms(a)).forEach((c) => {

        commentsList.append(h("div", { class: "manage-item" },
            h("div", { class: "meta" },
                h("b", {}, c.name || "Reader"),
                h("small", {}, timeAgo(c.createdAt) + (c.parentId ? " · reply" : "") + (c.editedAt ? " · edited" : "")),
                h("p", {}, c.text || "")),
            h("div", { class: "row-actions" },
                h("button", { type: "button", class: "btn-del", onclick: async () => {

                    const ok = await confirmDialog({
                        title: "Remove this comment?",
                        message: c.parentId ? "The reply will be removed." : "The comment and its replies will be removed.",
                        confirmText: "Remove"
                    });

                    if (!ok) return;

                    try {

                        await deleteDoc(doc(db, "novels", novelId, "comments", c.id));

                        if (!c.parentId) {

                            for (const r of items.filter((x) => x.parentId === c.id)) await deleteDoc(doc(db, "novels", novelId, "comments", r.id));

                        }

                        toast("Comment removed.", "success");
                        await loadModeration();

                    } catch (error) {

                        console.error(error);
                        toast("The comment could not be removed: " + error.message, "error", 7000);

                    }

                } }, "Remove"))));

    });

}

modNovelSelect.addEventListener("change", () => loadModeration().catch((e) => { console.error(e); toast("Comments could not be loaded.", "error"); }));
