// My Mathified portal: Google sign-in (Supabase Auth), credits, students.
// The publishable key is meant to be public; Row Level Security protects the data.
(function () {
  var sb = supabase.createClient(
    "https://fijgmqeqgzhngewtsqhg.supabase.co",
    "sb_publishable_KZd7iG67eWt_nXC5EhZu1Q_M_N3wMdx"
  );
  var $ = function (id) { return document.getElementById(id); };
  function show(which) {
    $("mm-loading").hidden = true;
    $("mm-signed-out").hidden = which !== "out";
    $("mm-signed-in").hidden = which !== "in";
  }
  function esc(t) { var d = document.createElement("div"); d.textContent = t || ""; return d.innerHTML; }

  async function load(user) {
    show("in");
    var m = user.user_metadata || {};
    $("mm-name").textContent = m.full_name || m.name || user.email;
    $("mm-email").textContent = user.email;
    var bal = await sb.from("family_balance").select("credits_left").maybeSingle();
    $("mm-credits").textContent = (bal.data && bal.data.credits_left) || 0;
    var adm = await sb.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
    $("mm-admin").hidden = !adm.data;
    var st = await sb.from("students").select("name,grade,google_email,classroom_status").order("created_at");
    $("mm-students").innerHTML = (st.data || []).map(function (s) {
      return "<li><strong>" + esc(s.name) + "</strong>" + (s.grade ? ", grade " + esc(s.grade) : "") +
        (s.google_email ? " (" + esc(s.google_email) + ")" : " (no Google email yet)") + "</li>";
    }).join("") || "<li>No students yet. Add one below.</li>";
  }

  // Google's own Sign in with Google button: the Google window runs from this site's
  // address (mathified.com), not supabase.co. Google returns an ID token; Supabase verifies it.
  var GOOGLE_CLIENT_ID = "76301688220-8nujd5tgsar6d7rm1fagli4ng6jk95aq.apps.googleusercontent.com";
  function renderGoogle() {
    if (!(window.google && google.accounts && google.accounts.id)) return setTimeout(renderGoogle, 200);
    google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: async function (resp) {
        var r = await sb.auth.signInWithIdToken({ provider: "google", token: resp.credential });
        if (r.error) alert("Sign-in failed: " + r.error.message);
      }
    });
    google.accounts.id.renderButton($("mm-google"), { theme: "filled_blue", size: "large", text: "signin_with", shape: "pill" });
  }
  renderGoogle();
  $("mm-signout").addEventListener("click", async function () { await sb.auth.signOut(); show("out"); });
  $("mm-add").addEventListener("submit", async function (e) {
    e.preventDefault();
    var f = e.target, u = (await sb.auth.getUser()).data.user;
    var r = await sb.from("students").insert({
      family_id: u.id, name: f.name.value.trim(), grade: f.grade.value.trim() || null,
      google_email: f.google_email.value.trim() || null
    });
    $("mm-msg").textContent = r.error ? "Could not save: " + r.error.message : "Student added.";
    if (!r.error) { f.reset(); load(u); }
  });

  sb.auth.onAuthStateChange(function (_ev, session) {
    if (session && session.user) load(session.user); else show("out");
  });
})();
