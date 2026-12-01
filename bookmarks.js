import {
    db,
    checkLogin,
    collection,
    getDocs,
    doc,
    deleteDoc
} from "./firebase.js";
import { h, safeSrc } from "./utils.js";

const container = document.getElementById("bookmarkContainer");

function message(title, text) {

    return [h("h2", {}, title), text ? h("p", {}, text) : null];

}

checkLogin(async (user) => {

    container.replaceChildren();

    if (!user) {

        container.append(...message("Please Login First ❤️", "Log in to see your bookmarked stories."));
        return;

    }

    let snapshot;

    try {

        snapshot = await getDocs(collection(db, "users", user.uid, "bookmarks"));

    } catch (error) {

        console.error("Bookmarks could not be loaded:", error);
        container.append(...message("Something went wrong 😢", "Your bookmarks could not be loaded."));
        return;

    }

    if (snapshot.empty) {

        container.append(...message("No Bookmarks Yet", "You haven't bookmarked any stories."));
        return;

    }

    snapshot.forEach((item) => {

        const novel = item.data();

        const card = h("div", { class: "novel-card" },
            h("img", { src: safeSrc(novel.cover, "images/covers/placeholder.jpg"), alt: (novel.title || "Novel") + " cover", loading: "lazy" }),
            h("div", { class: "novel-info" },
                h("h3", {}, novel.title || "Untitled"),
                h("a", {
                    href: "read.html?id=" + encodeURIComponent(novel.novelId || item.id),
                    class: "read-btn"
                }, "Read Now"),
                h("button", {
                    type: "button",
                    class: "remove-btn",
                    onclick: async () => {

                        try {

                            await deleteDoc(doc(db, "users", user.uid, "bookmarks", item.id));

                            card.remove();

                            if (!container.querySelector(".novel-card")) {

                                container.append(...message("No Bookmarks Yet", "You haven't bookmarked any stories."));

                            }

                        } catch (error) {

                            console.error(error);
                            alert("Could not remove the bookmark. Please try again.");

                        }

                    }
                }, "Remove bookmark")
            )
        );

        container.append(card);

    });

});
