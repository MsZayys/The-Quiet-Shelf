import {
    db,
    collection,
    getDocs
} from "./firebase.js";
import { h, safeSrc } from "./utils.js";

const novelsContainer = document.getElementById("novelsContainer");
const searchInput = document.getElementById("searchInput");
const genreButtons = document.querySelectorAll(".genre-btn");

let allNovels = [];
let currentGenre = "All";

function emptyState(title, text) {

    return h("div", { class: "no-novels" },
        h("h2", {}, title),
        text ? h("p", {}, text) : null
    );

}

function novelCard(novel) {

    const cover = h("img", {
        src: safeSrc(novel.cover, "images/covers/placeholder.jpg"),
        alt: (novel.title || "Novel") + " cover",
        loading: "lazy"
    });

    return h("div", { class: "novel-card" },
        cover,
        h("div", { class: "novel-info" },
            h("span", { class: "genre" }, novel.genre || "Story"),
            h("h3", {}, novel.title || "Untitled"),
            h("div", { class: "novel-meta" },
                h("span", {}, "📚 " + (novel.chapters || 0) + " Chapters"),
                h("span", {}, "🟢 " + (novel.status || "Ongoing"))
            ),
            h("p", { class: "description" }, novel.description || ""),
            h("a", {
                href: "read.html?id=" + encodeURIComponent(novel.id),
                class: "read-btn"
            }, "Read Now")
        )
    );

}

function displayNovels(novels) {

    novelsContainer.replaceChildren();

    if (novels.length === 0) {

        novelsContainer.append(emptyState("No Novels Found 📚", "Try a different search or genre."));

        return;

    }

    novels.forEach((novel) => novelsContainer.append(novelCard(novel)));

}

// Search and genre filter work together
function applyFilters() {

    const keyword = searchInput ? searchInput.value.toLowerCase().trim() : "";

    const filtered = allNovels.filter((novel) => {

        const genreOk = currentGenre === "All" || novel.genre === currentGenre;

        if (!genreOk) return false;

        if (!keyword) return true;

        return (
            String(novel.title || "").toLowerCase().includes(keyword) ||
            String(novel.genre || "").toLowerCase().includes(keyword) ||
            String(novel.description || "").toLowerCase().includes(keyword)
        );

    });

    displayNovels(filtered);

}

async function loadNovels() {

    try {

        novelsContainer.replaceChildren();

        const snapshot = await getDocs(collection(db, "novels"));

        allNovels = [];

        snapshot.forEach((doc) => {

            allNovels.push({ id: doc.id, ...doc.data() });

        });

        if (snapshot.empty) {

            novelsContainer.append(emptyState("No Novels Found 📚", "No novels have been added yet."));

            return;

        }

        applyFilters();

    } catch (error) {

        console.error("Error Loading Novels:", error);

        novelsContainer.replaceChildren(
            emptyState("Something went wrong 😢", "The library could not be loaded. Please refresh and try again.")
        );

    }

}

loadNovels();

if (searchInput) {

    searchInput.addEventListener("input", applyFilters);

}

genreButtons.forEach((button) => {

    button.addEventListener("click", () => {

        currentGenre = button.dataset.genre || "All";

        if (allNovels.length) applyFilters();

    });

});
