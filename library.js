import {
    db,
    checkLogin,
    collection,
    getDocs
} from "./firebase.js";
import { h, safeSrc } from "./utils.js";

const container = document.getElementById("libraryContainer");

function message(title, text) {

    return [h("h2", {}, title), text ? h("p", {}, text) : null];

}

checkLogin(async (user) => {

    container.replaceChildren();

    if (!user) {

        container.append(...message("Please Login First 📚", "Log in to see the novels you have started."));
        return;

    }

    let snapshot;

    try {

        snapshot = await getDocs(collection(db, "users", user.uid, "library"));

    } catch (error) {

        console.error("Library could not be loaded:", error);
        container.append(...message("Something went wrong 😢", "Your library could not be loaded."));
        return;

    }

    if (snapshot.empty) {

        container.append(...message("No Reading Progress Yet 📖", "Start reading a novel first."));
        return;

    }

    snapshot.forEach((item) => {

        const novel = item.data();

        const index = Number.isInteger(novel.chapterIndex) ? novel.chapterIndex : 0;
        const pct = typeof novel.scroll === "number" ? Math.round(novel.scroll * 100) : null;

        container.append(
            h("div", { class: "novel-card" },
                h("img", { src: safeSrc(novel.cover, "images/covers/placeholder.jpg"), alt: (novel.title || "Novel") + " cover", loading: "lazy" }),
                h("div", { class: "novel-info" },
                    h("h3", {}, novel.title || "Untitled"),
                    h("p", {}, "Continue from Chapter " + (novel.chapterNumber || index + 1) + (pct ? " (" + pct + "% read)" : "")),
                    h("a", {
                        href: "read.html?id=" + encodeURIComponent(novel.novelId || item.id) + "&chapter=" + index,
                        class: "read-btn"
                    }, "Continue Reading")
                )
            )
        );

    });

});
