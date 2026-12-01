import {
  auth,
  db,
  doc,
  setDoc,
  createUserWithEmailAndPassword
} from "./firebase.js";

const form = document.getElementById("signupForm");

const FRIENDLY = {
    "auth/email-already-in-use": "An account with this email already exists. Try logging in.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/weak-password": "Password is too weak. Use at least 6 characters.",
    "auth/network-request-failed": "Network error. Check your connection and try again."
};

form.addEventListener("submit", async (e) => {

    e.preventDefault();

    const name = document.getElementById("name").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    if (name === "") {
        alert("Please enter your full name.");
        return;
    }

    if (password.length < 6) {
        alert("Password must be at least 6 characters.");
        return;
    }

    if (password !== confirmPassword) {
        alert("Passwords do not match.");
        return;
    }

    try {

        const cred = await createUserWithEmailAndPassword(auth, email, password);

        // Keep the name entered at signup (previously it was discarded).
        try {

            await setDoc(doc(db, "users", cred.user.uid), {
                name: name.slice(0, 60),
                email: email,
                avatar: "images/avatars/avatar1.png"
            }, { merge: true });

        } catch (profileError) {

            console.warn("Profile could not be saved at signup:", profileError);

        }

        alert("🎉 Account created successfully!");

        window.location.href = "login.html";

    } catch (error) {

        alert(FRIENDLY[error.code] || error.message);

    }

});
