import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

const SUPABASE_URL = "https://ceutalekgoeysdjnwnbp.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_JXVsHdbzyRQmR7cA6gFICg_xtHBZzX4";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce"
  }
});

const dialog = document.querySelector("#accountDialog");
const form = document.querySelector("#accountForm");
const title = document.querySelector("#accountTitle");
const intro = document.querySelector("#accountIntro");
const message = document.querySelector("#accountMessage");
const submit = document.querySelector("#accountSubmit");
const modeSwitch = document.querySelector("#accountModeSwitch");
const forgot = document.querySelector("#accountForgot");
const displayNameField = document.querySelector("#accountDisplayNameField");
const passwordField = document.querySelector("#accountPasswordField");
const confirmPasswordField = document.querySelector("#accountConfirmPasswordField");
const password = document.querySelector("#accountPassword");
const confirmPassword = document.querySelector("#accountConfirmPassword");
const nameInput = document.querySelector("#accountDisplayName");
const emailInput = document.querySelector("#accountEmail");
const accountButton = document.querySelector("#accountButton");
const accountButtonText = document.querySelector("#accountButtonText");
const signOutButton = document.querySelector("#accountSignOut");
const signedInPanel = document.querySelector("#accountSignedIn");
const formPanel = document.querySelector("#accountFormPanel");
const recoveryNote = document.querySelector("#accountRecoveryNote");

let mode = "signin";
let currentUser = null;

const siteUrl = () => window.location.origin + window.location.pathname;
const showMessage = (text, kind = "info") => {
  message.textContent = text;
  message.dataset.kind = kind;
  message.hidden = !text;
};
const friendlyError = error => {
  const text = String(error?.message || "Something went wrong. Please try again.");
  if (/invalid login credentials/i.test(text)) return "That email and password combination was not recognised.";
  if (/email not confirmed/i.test(text)) return "Please verify your email address before signing in.";
  if (/user already registered/i.test(text)) return "An account already exists for this email. Try signing in instead.";
  if (/password should be at least/i.test(text)) return "Choose a longer password (at least 8 characters).";
  if (/email address not authorized/i.test(text)) return "Supabase’s default email service only sends to addresses on the project team. Public sign-ups need a custom SMTP email provider configured in Supabase.";\n  if (/rate limit/i.test(text)) return "Too many requests. Please wait a little before trying again.";
  return text;
};
const initials = user => {
  const label = user?.user_metadata?.display_name || user?.email || "IM";
  return label.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("") || "IM";
};

function updateAccountUI(user) {
  currentUser = user || null;
  accountButtonText.textContent = user ? initials(user) : "Sign in";
  accountButton.setAttribute("aria-label", user ? "Account: " + (user.email || "signed in") : "Sign in or create an account");
  signedInPanel.hidden = !user;
  formPanel.hidden = Boolean(user);
  if (user) {
    document.querySelector("#accountSignedInName").textContent = user.user_metadata?.display_name || "Your account";
    document.querySelector("#accountSignedInEmail").textContent = user.email || "";
    document.querySelector("#accountVerifiedStatus").textContent = user.email_confirmed_at ? "Email verified" : "Email verification pending";
  }
}

function setMode(nextMode) {
  mode = nextMode;
  const isSignup = mode === "signup";
  const isForgot = mode === "forgot";
  const isRecovery = mode === "recovery";
  title.textContent = isSignup ? "Create your account" : isForgot ? "Reset your password" : isRecovery ? "Choose a new password" : "Welcome back";
  intro.textContent = isSignup
    ? "Create a secure account for your Infinity Motion Studio identity."
    : isForgot
      ? "We’ll email you a secure password-reset link."
      : isRecovery
        ? "Set a new password for your account."
        : "Sign in to manage your studio account.";
  displayNameField.hidden = !isSignup;
  passwordField.hidden = isForgot;
  confirmPasswordField.hidden = !(isSignup || isRecovery);
  emailInput.closest("label").hidden = isRecovery;
  forgot.hidden = isSignup || isForgot || isRecovery;
  modeSwitch.hidden = isForgot || isRecovery;
  modeSwitch.textContent = isSignup ? "Already have an account? Sign in" : "New to Infinity Motion? Create an account";
  submit.textContent = isSignup ? "Create account" : isForgot ? "Send reset link" : isRecovery ? "Save new password" : "Sign in";
  recoveryNote.hidden = !isRecovery;
  nameInput.required = isSignup;
  password.autocomplete = isSignup || isRecovery ? "new-password" : "current-password";
  nameInput.required = isSignup;
  password.autocomplete = isSignup || isRecovery ? "new-password" : "current-password";
  emailInput.required = !isRecovery;
  password.required = !isForgot;
  confirmPassword.required = isSignup || isRecovery;
  showMessage("");
  password.value = "";
  confirmPassword.value = "";
}

function openDialog() {
  if (!dialog.open) dialog.showModal();
  if (currentUser) return;
  setMode("signin");
  emailInput.focus();
}
accountButton.addEventListener("click", openDialog);
document.querySelector("#accountClose").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", event => {
  if (event.target === dialog) dialog.close();
});
modeSwitch.addEventListener("click", () => setMode(mode === "signup" ? "signin" : "signup"));
forgot.addEventListener("click", () => setMode("forgot"));
document.querySelector("#accountShowPassword").addEventListener("change", event => {
  password.type = event.target.checked ? "text" : "password";
  confirmPassword.type = event.target.checked ? "text" : "password";
});
signOutButton.addEventListener("click", async () => {
  signOutButton.disabled = true;
  const { error } = await supabase.auth.signOut({ scope: "local" });
  signOutButton.disabled = false;
  if (error) {
    showMessage(friendlyError(error), "error");
    return;
  }
  updateAccountUI(null);
  setMode("signin");
  showMessage("You have signed out. Your local device projects have not been deleted.", "success");
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  submit.disabled = true;
  showMessage("");
  try {
    const email = emailInput.value.trim();
    if (mode === "signup") {
      const displayName = nameInput.value.trim();
      if (password.value.length < 8) throw new Error("Password should be at least 8 characters.");
      if (password.value !== confirmPassword.value) throw new Error("Your passwords do not match.");
      const { data, error } = await supabase.auth.signUp({
        email,
        password: password.value,
        options: {
          emailRedirectTo: siteUrl(),
          data: { display_name: displayName }
        }
      });
      if (error) throw error;
      if (data.session) {
        updateAccountUI(data.user);
        showMessage("Your account is ready. Your email has been confirmed.", "success");
      } else {
        setMode("signin");
        showMessage("Account created. Check your inbox for the verification email, then return here to sign in.", "success");
      }
    } else if (mode === "signin") {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password: password.value });
      if (error) throw error;
      updateAccountUI(data.user);
      showMessage("You’re signed in. Your current productions are still stored locally on this device.", "success");
    } else if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: siteUrl() });
      if (error) throw error;
      showMessage("If an account exists for that email, a password-reset link will arrive shortly.", "success");
    } else if (mode === "recovery") {
      if (password.value.length < 8) throw new Error("Password should be at least 8 characters.");
      if (password.value !== confirmPassword.value) throw new Error("Your passwords do not match.");
      const { data, error } = await supabase.auth.updateUser({ password: password.value });
      if (error) throw error;
      updateAccountUI(data.user);
      setMode("signin");
      showMessage("Your password has been updated.", "success");
    }
  } catch (error) {
    showMessage(friendlyError(error), "error");
  } finally {
    submit.disabled = false;
  }
});

supabase.auth.onAuthStateChange((event, session) => {
  if (session?.user) updateAccountUI(session.user);
  else if (event === "SIGNED_OUT") updateAccountUI(null);
  if (event === "PASSWORD_RECOVERY") {
    setMode("recovery");
    if (!dialog.open) dialog.showModal();
  }
});
const { data: initialSession } = await supabase.auth.getSession();
updateAccountUI(initialSession?.session?.user || null);

if (new URLSearchParams(window.location.search).has("code") || window.location.hash.includes("type=recovery")) {
  setTimeout(async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      setMode("recovery");
      if (!dialog.open) dialog.showModal();
    }
  }, 250);
}
