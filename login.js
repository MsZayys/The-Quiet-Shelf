import {
  auth,
  signInWithEmailAndPassword,
  isAdminUser
} from "./firebase.js";

const form = document.getElementById("loginForm");

const FRIENDLY = {
    "auth/invalid-credential": "Incorrect email or password.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/user-disabled": "This account has been disabled.",
    "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
    "auth/network-request-failed": "Network error. Check your connection and try again."
};

form.addEventListener("submit", async (e) => {

    e.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    try {

      const cred = await signInWithEmailAndPassword(auth, email, password);

alert("🎉 Login Successful!");

if (isAdminUser(cred.user)) {

    window.location.href = "admin.html";

} else {

    window.location.href = "index.html";

}

    } catch (error) {

        alert("Login failed: " + (FRIENDLY[error.code] || error.message));

    }

});
