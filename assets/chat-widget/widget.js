/* Mental Dynamics website chat widget.
 *
 * How it works
 *   1. The visitor opens the chat bubble and sees Bryan's greeting.
 *   2. They give their name, email, and phone number first.
 *   3. They ask their question.
 *   4. GENERAL questions (hypnotherapy, hypnosis, the mind, how it works,
 *      services, pricing) are answered by the AI agent, from approved facts
 *      only. CASE-SPECIFIC questions (anything about the visitor's own
 *      issue) are NOT answered by the agent — they are emailed to Bryan,
 *      and Bryan texts the visitor back himself on the number they gave.
 *
 * Configuration (set before the script, or edit the defaults below):
 *   window.MD_CHAT_ENDPOINT — the Cloudflare Worker URL, e.g.
 *       "https://mental-dynamics-chat.<your-subdomain>.workers.dev"
 *       Leave empty to run in preview/stub mode.
 *   window.MD_CHAT_AVATAR — URL of Bryan's photo/cartoon.
 *       Default: the site hero photo. Replace with the cartoon/photo
 *       Bryan supplies. If the image fails to load, an initial avatar
 *       ("BS") is shown instead.
 *   window.MD_CHAT_STUB — set to true to force preview/stub mode even
 *       when an endpoint is configured.
 *
 * No dependencies. American English only.
 */
(function () {
  "use strict";

  var ENDPOINT = window.MD_CHAT_ENDPOINT || "";
  var AVATAR_URL =
    window.MD_CHAT_AVATAR ||
    "https://thecryptonightt-hub.github.io/mental-dynamics/assets/phoebe-real-cutout.png";
  var STUB_MODE = window.MD_CHAT_STUB === true || !ENDPOINT;

  var SITE_URL = "https://thecryptonightt-hub.github.io/mental-dynamics/";
  var PHONE_DISPLAY = "954-851-2138";
  var PHONE_TEL = "tel:9548512138";
  var PHONE_SMS = "sms:+19548512138";

  // Bryan's greetings — one is picked at random each time the chat opens,
  // so the little guy sounds alive instead of repeating one line.
  var GREETINGS = [
    "Hi, welcome to Mental Dynamics. Do you have any questions?",
    "Hey, welcome to Mental Dynamics! What can I help you with today?",
    "Hi there! Welcome to Mental Dynamics — ask me anything about hypnotherapy, or tell me about your case."
  ];

  // Lines Phoebe cycles through while the chat sits closed. She starts
  // with the welcome, then keeps talking — fun facts about the mind —
  // until the visitor taps her. The tap-here line sends them to Bryan.
  var SPEECH_LINES = [
    "Hi, welcome to Mental Dynamics! Ask me anything — I'll answer. Got a specific case? Tap me and you can text Bryan directly.",
    "Fun fact: your subconscious runs most of your day.",
    "Fun fact: hypnosis isn't sleep — you're awake and in control.",
    "Fun fact: imagining something lights up your brain like doing it.",
    "Fun fact: one thought can change your heart rate in seconds.",
    "Fun fact: in hypnosis, your brain slows into theta — deep calm.",
    "Fun fact: your subconscious skips 'don't' — it hears 'be nervous.'",
    "Playing mind games keeps your brain young — try MindSprint!",
    "Would you like to talk to Bryan? Tap here and I'll send him your message."
  ];

  var CONTACT_PROMPT =
    "To get started, please share your name, email, and phone number " +
    "below. Then tell us how we can help.";

  var CASE_NOTICE =
    "Thank you. That is something for Bryan himself. I have emailed your " +
    "message and your contact details to Bryan, and he will text you back " +
    "directly with answers specifically about your case.";

  // Approved facts the stub-mode agent may use. The live Worker enforces
  // the same facts server-side; this copy exists only so the preview works
  // with no backend.
  var FACTS = {
    price:
      "A session is $165 for about an hour. There is a 50% off special " +
      "right now, and most issues take a minimum of 3 sessions.",
    consult:
      "The first step is a free 30-minute Zoom consultation with Bryan. " +
      "You can book it by calling or texting " + PHONE_DISPLAY + ".",
    sleep:
      "Bryan has a free 8-minute sleep technique on the website, " +
      "\"Fall Asleep Anywhere, Anytime.\" You can find it on the homepage.",
    what:
      "Hypnotherapy uses a relaxed, focused state of mind to help change " +
      "unwanted habits and patterns. You stay aware and in control the " +
      "whole time \u2014 it is guided hypnosis, not something done to you.",
    how:
      "In a session, Bryan talks with you first about what you want to " +
      "change, then guides you into a relaxed, focused state and works " +
      "with the part of your mind that runs the habit. Most issues take " +
      "a minimum of 3 sessions.",
    where:
      "Mental Dynamics is in Plantation, Florida. Sessions are in person " +
      "or by Zoom, and you can reach Bryan at " + PHONE_DISPLAY + ".",
    who:
      "Bryan Smart is a Transpersonal Hypnotherapist with Mental Dynamics " +
      "in Plantation, Florida.",
  };

  var QUICK_CHIPS = [
    { label: "What is hypnotherapy?", text: "What is hypnotherapy?" },
    { label: "How much is a session?", text: "How much does a session cost?" },
    { label: "How does a session work?", text: "How does a session work?" },
    { label: "I want to talk about my case", text: "I want to talk about my case", case: true },
  ];

  // Words that strongly suggest the visitor is talking about their own
  // issue rather than asking a general question. The Worker runs the same
  // check server-side; this is only a client-side hint for the preview.
  var CASE_HINTS = [
    "my case", "my issue", "my problem", "i feel", "i am feeling", "i'm feeling",
    "i can't", "i cant", "i struggle", "i suffer", "help me", "i need help",
    "my anxiety", "my depression", "my addiction", "my sleep", "my marriage",
    "my husband", "my wife", "my partner", "my child", "my kid", "my trauma",
    "since i", "for years", "i have been", "i've been", "i want to quit",
    "i want to stop", "talk about my",
  ];

  var contact = { name: "", email: "", phone: "" };
  var contactDone = false;
  var awaitingCaseMessage = false;

  /* ---------- DOM ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function avatarImg(sizeCls) {
    var img = el("img");
    img.src = AVATAR_URL;
    img.alt = "Phoebe";
    img.addEventListener("error", function () {
      var fb = el("div", "md-chat__header-avatar-fallback", "P");
      img.replaceWith(fb);
    });
    return img;
  }

  var root = el("div", "md-chat");
  var bubble = el("button", "md-chat__bubble");
  bubble.setAttribute("type", "button");
  bubble.setAttribute("aria-label", "Chat with Mental Dynamics");
  bubble.appendChild(avatarImg());
  bubble.appendChild(el("span", "md-chat__bubble-dot"));

  /* ---------- Speech bubble: the little guy talks ---------- */
  // A cartoon speech bubble pops out of the avatar, types a greeting, holds
  // it a few seconds, then swaps to the next greeting — so it feels like
  // somebody is actually there. Tap it to open the chat.
  var speech = el("div", "md-chat__speech");
  speech.style.display = "none";
  var speechText = el("span", "md-chat__speech-text", "");
  var speechClose = el("button", "md-chat__speech-close", "×");
  speechClose.setAttribute("type", "button");
  speechClose.setAttribute("aria-label", "Hide greeting");
  speech.appendChild(speechText);
  speech.appendChild(speechClose);

  var speechIdx = 0;
  var speechTypeTimer = null;
  var speechHoldTimer = null;
  var speechNextTimer = null;
  var speechDismissedUntil = 0;

  function speechStopTimers() {
    if (speechTypeTimer) clearInterval(speechTypeTimer);
    if (speechHoldTimer) clearTimeout(speechHoldTimer);
    if (speechNextTimer) clearTimeout(speechNextTimer);
    speechTypeTimer = null;
    speechHoldTimer = null;
    speechNextTimer = null;
  }

  function speechShowNext() {
    if (panel.hidden === false) return;
    if (Date.now() < speechDismissedUntil) return;
    speechStopTimers();
    var text = SPEECH_LINES[speechIdx % SPEECH_LINES.length];
    speechIdx += 1;
    speech.style.display = "";
    speech.classList.remove("md-chat__speech--pop");
    void speech.offsetWidth;
    speech.classList.add("md-chat__speech--pop");
    speech.classList.add("md-chat__speech--typing");
    var i = 0;
    speechText.textContent = "";
    speechTypeTimer = setInterval(function () {
      i += 2;
      speechText.textContent = text.slice(0, i);
      if (i >= text.length) {
        clearInterval(speechTypeTimer);
        speechTypeTimer = null;
        speech.classList.remove("md-chat__speech--typing");
        speechHoldTimer = setTimeout(function () {
          speech.style.display = "none";
          speechNextTimer = setTimeout(speechShowNext, 2500);
        }, 4500);
      }
    }, 24);
  }

  function speechHide() {
    speechStopTimers();
    speech.style.display = "none";
  }

  speech.addEventListener("click", function (e) {
    if (e.target === speechClose) return;
    openPanel();
  });
  speechClose.addEventListener("click", function (e) {
    e.stopPropagation();
    speechHide();
    speechDismissedUntil = Date.now() + 45000;
    speechNextTimer = setTimeout(speechShowNext, 45000);
  });

  var panel = el("div", "md-chat__panel");
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Chat with Mental Dynamics");

  var header = el("div", "md-chat__header");
  header.appendChild(avatarImg());
  var headerText = el("div", "md-chat__header-text");
  var headerName = el("div", "md-chat__header-name", "Phoebe");
  if (STUB_MODE) {
    headerName.appendChild(el("span", "md-chat__preview-tag", "PREVIEW"));
  }
  headerText.appendChild(headerName);
  headerText.appendChild(
    el("div", "md-chat__header-sub", "Mental Dynamics \u00b7 Plantation, FL")
  );
  header.appendChild(headerText);
  var closeBtn = el("button", "md-chat__close", "\u00d7");
  closeBtn.setAttribute("type", "button");
  closeBtn.setAttribute("aria-label", "Close chat");
  header.appendChild(closeBtn);

  var body = el("div", "md-chat__body");
  var chips = el("div", "md-chat__chips");

  var form = el("form", "md-chat__form");
  form.appendChild(el("div", "md-chat__form-title", "Your contact details"));
  var nameLabel = el("label", null, "Name");
  var nameInput = el("input");
  nameInput.type = "text";
  nameInput.name = "name";
  nameInput.autocomplete = "name";
  nameInput.placeholder = "Your name";
  nameInput.required = true;
  nameLabel.appendChild(nameInput);
  var emailLabel = el("label", null, "Email");
  var emailInput = el("input");
  emailInput.type = "email";
  emailInput.name = "email";
  emailInput.autocomplete = "email";
  emailInput.placeholder = "you@example.com";
  emailInput.required = true;
  emailLabel.appendChild(emailInput);
  var phoneLabel = el("label", null, "Phone number");
  var phoneInput = el("input");
  phoneInput.type = "tel";
  phoneInput.name = "phone";
  phoneInput.autocomplete = "tel";
  phoneInput.placeholder = "(555) 123-4567";
  phoneInput.required = true;
  phoneLabel.appendChild(phoneInput);
  var formError = el("div", "md-chat__form-error");
  formError.setAttribute("role", "alert");
  var formBtn = el("button", "md-chat__send", "Start chatting");
  formBtn.type = "submit";
  form.appendChild(nameLabel);
  form.appendChild(emailLabel);
  form.appendChild(phoneLabel);
  form.appendChild(formError);
  form.appendChild(formBtn);

  var inputRow = el("div", "md-chat__input-row");
  var input = el("input");
  input.type = "text";
  input.placeholder = "Type your question here...";
  input.setAttribute("aria-label", "Type your question");
  input.autocomplete = "off";
  var sendBtn = el("button", "md-chat__send", "Send");
  sendBtn.type = "button";
  inputRow.appendChild(input);
  inputRow.appendChild(sendBtn);

  var textBryan = el("a", "md-chat__text-bryan", "Text Bryan directly");
  textBryan.href = PHONE_SMS;
  textBryan.setAttribute("aria-label", "Text Bryan directly from your own phone");

  var footer = el("div", "md-chat__footer");
  footer.innerHTML =
    "Prefer to call? <a href=\"" + PHONE_TEL + "\">" + PHONE_DISPLAY + "</a>" +
    " \u00b7 <a href=\"" + SITE_URL + "\" target=\"_blank\" rel=\"noopener\">mentaldynamics</a>";

  panel.appendChild(header);
  panel.appendChild(body);
  panel.appendChild(chips);
  panel.appendChild(textBryan);
  panel.appendChild(form);
  panel.appendChild(inputRow);
  panel.appendChild(footer);
  root.appendChild(bubble);
  root.appendChild(speech);
  root.appendChild(panel);
  document.body.appendChild(root);
  setTimeout(speechShowNext, 1200);

  // Chat input is hidden until contact details are given.
  inputRow.style.display = "none";
  footer.style.display = "none";

  /* ---------- Messages ---------- */

  function scrollDown() {
    body.scrollTop = body.scrollHeight;
  }

  function addAgentMessage(text) {
    var msg = el("div", "md-chat__msg md-chat__msg--agent");
    var row = el("div", "md-chat__avatar-row");
    row.appendChild(avatarImg());
    row.appendChild(el("span", "md-chat__avatar-name", "Phoebe"));
    msg.appendChild(row);
    msg.appendChild(el("div", null, text));
    body.appendChild(msg);
    scrollDown();
  }

  // The greeting types itself out letter by letter, like he is talking.
  function addAgentMessageTyped(text, done) {
    var msg = el("div", "md-chat__msg md-chat__msg--agent");
    var row = el("div", "md-chat__avatar-row");
    row.appendChild(avatarImg());
    row.appendChild(el("span", "md-chat__avatar-name", "Phoebe"));
    msg.appendChild(row);
    var bodyEl = el("div", null, "");
    msg.appendChild(bodyEl);
    body.appendChild(msg);
    scrollDown();
    var i = 0;
    var timer = setInterval(function () {
      i += 2;
      bodyEl.textContent = text.slice(0, i);
      scrollDown();
      if (i >= text.length) {
        clearInterval(timer);
        if (done) done();
      }
    }, 24);
  }

  function addUserMessage(text) {
    body.appendChild(el("div", "md-chat__msg md-chat__msg--user", text));
    scrollDown();
  }

  function addNote(text) {
    body.appendChild(el("div", "md-chat__msg md-chat__msg--note", text));
    scrollDown();
  }

  function showTyping() {
    var t = el("div", "md-chat__typing", "...");
    t.id = "md-chat-typing";
    body.appendChild(t);
    scrollDown();
  }

  function hideTyping() {
    var t = document.getElementById("md-chat-typing");
    if (t) t.remove();
  }

  function showChips() {
    chips.innerHTML = "";
    QUICK_CHIPS.forEach(function (chip) {
      var b = el("button", "md-chat__chip", chip.label);
      b.type = "button";
      b.addEventListener("click", function () {
        if (!contactDone) {
          addNote("Please share your name, email, and phone number first.");
          nameInput.focus();
          return;
        }
        if (chip.case) {
          awaitingCaseMessage = true;
          addUserMessage(chip.text);
          addAgentMessage(
            "Of course. Please tell me about your case in your own words, " +
            "and I will send it straight to Bryan. He will text you back " +
            "directly with answers specifically about your case."
          );
          return;
        }
        sendUserMessage(chip.text);
      });
      chips.appendChild(b);
    });
  }

  /* ---------- Open / close ---------- */

  var opened = false;
  function openPanel() {
    panel.hidden = false;
    panel.classList.remove("md-chat__panel--open");
    void panel.offsetWidth;
    panel.classList.add("md-chat__panel--open");
    bubble.style.display = "none";
    speechHide();
    if (!opened) {
      opened = true;
      var greeting = GREETINGS[Math.floor(Math.random() * GREETINGS.length)];
      showTyping();
      setTimeout(function () {
        hideTyping();
        addAgentMessageTyped(greeting, function () {
          addAgentMessage(CONTACT_PROMPT);
          showChips();
        });
      }, 700);
    }
    if (contactDone) input.focus();
    else nameInput.focus();
    scrollDown();
  }

  function closePanel() {
    panel.hidden = true;
    panel.classList.remove("md-chat__panel--open");
    bubble.style.display = "";
    speechNextTimer = setTimeout(speechShowNext, 2000);
  }

  bubble.addEventListener("click", openPanel);
  closeBtn.addEventListener("click", closePanel);

  /* ---------- Contact form ---------- */

  function validEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  }

  function validPhone(v) {
    return (v.replace(/\D/g, "").length >= 7);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = nameInput.value.trim();
    var email = emailInput.value.trim();
    var phone = phoneInput.value.trim();
    var bad = null;
    nameInput.removeAttribute("aria-invalid");
    emailInput.removeAttribute("aria-invalid");
    phoneInput.removeAttribute("aria-invalid");
    if (!name) bad = nameInput;
    else if (!validEmail(email)) bad = emailInput;
    else if (!validPhone(phone)) bad = phoneInput;
    if (bad) {
      bad.setAttribute("aria-invalid", "true");
      formError.textContent =
        "Please check your details: a name, a valid email, and a phone number are needed so Bryan can reach you.";
      bad.focus();
      return;
    }
    formError.textContent = "";
    contact = { name: name, email: email, phone: phone };
    contactDone = true;
    form.style.display = "none";
    inputRow.style.display = "";
    footer.style.display = "";
    addAgentMessage(
      "Thank you, " + name.split(" ")[0] + ". Now, what can I help you with? " +
      "Ask me anything general about hypnotherapy, or tell me about your case " +
      "and I will send it straight to Bryan."
    );
    input.focus();
  });

  /* ---------- Intent hint (preview only) ---------- */

  function looksCaseSpecific(text) {
    var t = " " + text.toLowerCase() + " ";
    return CASE_HINTS.some(function (h) { return t.indexOf(h) !== -1; });
  }

  function stubGeneralAnswer(text) {
    var t = text.toLowerCase();
    if (t.indexOf("cost") !== -1 || t.indexOf("price") !== -1 || t.indexOf("much") !== -1 || t.indexOf("session") !== -1 && t.indexOf("work") === -1) {
      if (t.indexOf("how does") !== -1 || t.indexOf("how do") !== -1 || t.indexOf("work") !== -1) return FACTS.how;
      return FACTS.price + " " + FACTS.consult;
    }
    if (t.indexOf("sleep") !== -1) return FACTS.sleep;
    if (t.indexOf("where") !== -1 || t.indexOf("location") !== -1 || t.indexOf("plantation") !== -1) return FACTS.where;
    if (t.indexOf("who") !== -1 || t.indexOf("bryan") !== -1) return FACTS.who;
    if (t.indexOf("free") !== -1 || t.indexOf("consult") !== -1 || t.indexOf("zoom") !== -1) return FACTS.consult;
    if (t.indexOf("how") !== -1) return FACTS.how;
    if (t.indexOf("what is") !== -1 || t.indexOf("hypno") !== -1 || t.indexOf("mind") !== -1) return FACTS.what;
    return FACTS.what + " " + FACTS.consult;
  }

  /* ---------- Sending ---------- */

  function sendUserMessage(text) {
    text = (text || "").trim();
    if (!text) return;
    addUserMessage(text);
    input.value = "";
    sendBtn.disabled = true;
    showTyping();

    if (awaitingCaseMessage) {
      awaitingCaseMessage = false;
      escalateCase(text);
      return;
    }

    if (STUB_MODE) {
      setTimeout(function () {
        hideTyping();
        if (looksCaseSpecific(text)) {
          sendBtn.disabled = false;
          addAgentMessage(CASE_NOTICE);
          addNote(
            "PREVIEW: in the live version, this message plus " +
            contact.name + " / " + contact.email + " / " + contact.phone +
            " would be emailed to Bryan at novamind.tech@gmail.com. He gets " +
            "it on his phone and texts you back."
          );
          input.focus();
        } else {
          addAgentMessageTyped(stubGeneralAnswer(text), function () {
            sendBtn.disabled = false;
            input.focus();
          });
        }
      }, 900);
      return;
    }

    fetch(ENDPOINT + "/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: contact.name,
        email: contact.email,
        phone: contact.phone,
        message: text,
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        hideTyping();
        if (data && data.type === "escalated") {
          sendBtn.disabled = false;
          addAgentMessage(CASE_NOTICE);
          input.focus();
        } else if (data && data.answer) {
          addAgentMessageTyped(data.answer, function () {
            sendBtn.disabled = false;
            input.focus();
          });
        } else {
          sendBtn.disabled = false;
          addAgentMessage(
            "Sorry, something went wrong on our side. You can reach Bryan " +
            "directly at " + PHONE_DISPLAY + "."
          );
          input.focus();
        }
      })
      .catch(function () {
        hideTyping();
        sendBtn.disabled = false;
        addAgentMessage(
          "Sorry, I could not reach the office right now. You can call or " +
          "text Bryan directly at " + PHONE_DISPLAY + "."
        );
        input.focus();
      });
  }

  function escalateCase(text) {
    if (STUB_MODE) {
      setTimeout(function () {
        hideTyping();
        sendBtn.disabled = false;
        addAgentMessage(CASE_NOTICE);
        addNote(
          "PREVIEW: in the live version, this message plus " +
          contact.name + " / " + contact.email + " / " + contact.phone +
          " would be emailed to Bryan at novamind.tech@gmail.com. He gets " +
          "it on his phone and texts you back."
        );
        input.focus();
      }, 900);
      return;
    }

    fetch(ENDPOINT + "/escalate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: contact.name,
        email: contact.email,
        phone: contact.phone,
        message: text,
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function () {
        hideTyping();
        sendBtn.disabled = false;
        addAgentMessage(CASE_NOTICE);
        input.focus();
      })
      .catch(function () {
        hideTyping();
        sendBtn.disabled = false;
        addAgentMessage(
          "Sorry, I could not send that to Bryan right now. You can text " +
          "him directly at " + PHONE_DISPLAY + "."
        );
        input.focus();
      });
  }

  sendBtn.addEventListener("click", function () { sendUserMessage(input.value); });
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      sendUserMessage(input.value);
    }
  });
})();
