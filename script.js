import {
    auth,
    onAuthStateChanged,
    signOut,
    db,
    doc,
    getDoc,
    isAdminUser
} from "./firebase.js";

// Elements
const profileLink = document.getElementById("profileLink");
const accountBtn = document.getElementById("accountBtn");
const dropdownMenu = document.getElementById("dropdownMenu");

const accountName = document.getElementById("accountName");
const userName = document.getElementById("userName");
const userEmail = document.getElementById("userEmail");

const loginLink = document.getElementById("loginLink");
const signupLink = document.getElementById("signupLink");

const libraryLink = document.getElementById("libraryLink");
const bookmarkLink = document.getElementById("bookmarkLink");
const adminLink = document.getElementById("adminLink");
const logoutLink = document.getElementById("logoutLink");

// =======================
// Dropdown
// =======================

if (accountBtn && dropdownMenu) {

    accountBtn.setAttribute("aria-haspopup", "true");
    accountBtn.setAttribute("aria-expanded", "false");

    accountBtn.addEventListener("click", (e) => {

        e.stopPropagation();

        const open = dropdownMenu.classList.toggle("show");

        accountBtn.setAttribute("aria-expanded", String(open));

    });

    document.addEventListener("click", () => {

        dropdownMenu.classList.remove("show");
        accountBtn.setAttribute("aria-expanded", "false");

    });

    document.addEventListener("keydown", (e) => {

        if (e.key === "Escape") {

            dropdownMenu.classList.remove("show");
            accountBtn.setAttribute("aria-expanded", "false");

        }

    });

}

// =======================
// Login Status
// =======================
onAuthStateChanged(auth, async (user) => {

    if(user){

        const profileRef = doc(
            db,
            "users",
            user.uid
        );

        const profileSnap =
        await getDoc(profileRef);

        let name =
        user.email.split("@")[0];

        let avatar =
        "images/default-user.png";

        if(profileSnap.exists()){

            const data =
            profileSnap.data();

            if(data.name){

                name = data.name;

            }

            if(data.avatar){

                avatar = data.avatar;

            }
        }
        

        accountName.textContent = name;

        userName.textContent = name;

        userEmail.textContent = user.email;

// Navbar Avatar
const navbarAvatar = document.getElementById("navbarAvatar");
const dropdownAvatar = document.getElementById("dropdownAvatar");

if (navbarAvatar) {
    navbarAvatar.src = avatar;
}

if (dropdownAvatar) {
    dropdownAvatar.src = avatar;
}
loginLink.style.display = "none";
signupLink.style.display = "none";

profileLink.style.display = "flex";
libraryLink.style.display = "flex";
bookmarkLink.style.display = "flex";
logoutLink.style.display = "flex";
        if(isAdminUser(user)){

            adminLink.style.display = "flex";

        }

    }

    else{
        const navbarAvatar = document.getElementById("navbarAvatar");
const dropdownAvatar = document.getElementById("dropdownAvatar");

if (navbarAvatar) {
    navbarAvatar.src = "images/default-user.png";
}

if (dropdownAvatar) {
    dropdownAvatar.src = "images/default-user.png";
}

        accountName.textContent = "Account";

        userName.textContent = "Guest";

        userEmail.textContent = "Please Login";

        loginLink.style.display = "flex";

signupLink.style.display = "flex";

profileLink.style.display = "none";

libraryLink.style.display = "none";

bookmarkLink.style.display = "none";

adminLink.style.display = "none";

logoutLink.style.display = "none";
    }

});

// =======================
// Logout
// =======================

if (logoutLink) logoutLink.addEventListener("click", (e) => {

    e.preventDefault();

    signOut(auth);

});