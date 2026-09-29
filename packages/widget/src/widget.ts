/**
 * Sahayak embeddable chat widget.
 *   <script src="https://your-api/widget.js" data-site-key="pk_..." async></script>
 * Optional attributes: data-color="#4f46e5" data-title="Ask us" data-greeting="Hi! ..." data-position="left"
 *
 * Zero dependencies, rendered in a Shadow DOM so the host site's CSS can't break it (and vice versa).
 * All model output is inserted with textContent, never innerHTML, so replies cannot inject markup.
 */
import { styles } from "./styles.js";

interface Source {
  index: number;
  title: string;
  url: string | null;
}

interface Msg {
  el: HTMLElement;
  body: HTMLElement;
  text: string;
}

const script = document.currentScript as HTMLScriptElement | null;
const siteKey = script?.dataset.siteKey;
const apiBase = script ? new URL(script.src).origin : location.origin;
const color = script?.dataset.color ?? "#4f46e5";
const title = script?.dataset.title ?? "Ask us anything";
const greeting = script?.dataset.greeting ?? "Namaste! 👋 How can I help you today? You can ask in English or हिंदी.";
const suggestions = (script?.dataset.suggestions ?? "Timings|Prices|Book an appointment|हिंदी में बात करें").split("|");
const STORE_KEY = `sahayak:${siteKey}:conversation`;

const store = {
  get: () => {
    try {
      return localStorage.getItem(STORE_KEY) ?? undefined;
    } catch {
      return undefined;
    }
  },
  set: (v: string) => {
    try {
      localStorage.setItem(STORE_KEY, v);
    } catch {
      /* storage unavailable (private mode) — conversation just won't persist */
    }
  },
};

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

/** Render text safely: [n] → citation chips, http(s) URLs → links, everything else as text nodes. */
function renderRich(target: HTMLElement, text: string, sources: Source[]) {
  target.textContent = "";
  const parts = text.split(/(\[\d+\]|https?:\/\/[^\s)]+)/g);
  for (const part of parts) {
    if (!part) continue;
    const cite = part.match(/^\[(\d+)\]$/);
    if (cite) {
      const src = sources.find((s) => s.index === Number(cite[1]));
      const chip = h("a", { class: "cite", title: src?.title ?? "Source", ...(src?.url && /^https?:/.test(src.url) ? { href: src.url, target: "_blank", rel: "noopener" } : {}) }, cite[1]!);
      target.append(chip);
    } else if (/^https?:\/\//.test(part)) {
      target.append(h("a", { href: part, target: "_blank", rel: "noopener noreferrer" }, part.length > 48 ? `${part.slice(0, 45)}…` : part));
    } else {
      target.append(document.createTextNode(part));
    }
  }
}

function mount() {
  if (!siteKey) {
    console.warn("[Sahayak] Missing data-site-key on the widget script tag.");
    return;
  }
  const host = h("div", { id: "sahayak-widget" });
  const root = host.attachShadow({ mode: "open" });
  root.append(h("style", {}, styles(color, script?.dataset.position === "left" ? "left" : "right")));

  const launcher = h("button", { class: "launcher", "aria-label": "Open chat", "aria-expanded": "false" }, "💬");
  const log = h("div", { class: "log", role: "log", "aria-live": "polite" });
  const input = h("textarea", { rows: "1", placeholder: "Type your message…", "aria-label": "Message", maxlength: "2000" });
  const send = h("button", { class: "send", "aria-label": "Send" }, "➤");
  const chips = h("div", { class: "chips" }, ...suggestions.map((s) => h("button", { class: "chip" }, s)));
  const panel = h(
    "section",
    { class: "panel", role: "dialog", "aria-label": title },
    h("header", {}, h("div", {}, h("strong", {}, title), h("small", {}, "AI assistant · replies instantly")), h("button", { class: "close", "aria-label": "Close chat" }, "✕")),
    log,
    chips,
    h("form", { class: "composer" }, input, send),
    h("footer", {}, "Powered by ", h("a", { href: "https://github.com/alokjaiss/sahayak-ai", target: "_blank", rel: "noopener" }, "Sahayak AI")),
  );
  root.append(launcher, panel);
  document.body.append(host);

  let conversationId = store.get();
  let busy = false;

  const addMessage = (role: "user" | "bot", text = ""): Msg => {
    const body = h("div", { class: "bubble" });
    const el = h("div", { class: `msg ${role}` }, body);
    body.textContent = text;
    log.append(el);
    log.scrollTop = log.scrollHeight;
    return { el, body, text };
  };
  addMessage("bot", greeting);

  const toggle = (open: boolean) => {
    panel.classList.toggle("open", open);
    launcher.setAttribute("aria-expanded", String(open));
    launcher.textContent = open ? "✕" : "💬";
    if (open) setTimeout(() => input.focus(), 50);
  };
  launcher.addEventListener("click", () => toggle(!panel.classList.contains("open")));
  root.querySelector(".close")!.addEventListener("click", () => toggle(false));

  async function ask(message: string) {
    if (busy || !message.trim()) return;
    busy = true;
    chips.remove();
    send.setAttribute("disabled", "");
    addMessage("user", message);
    const bot = addMessage("bot");
    bot.body.classList.add("typing");
    let sources: Source[] = [];

    try {
      const res = await fetch(`${apiBase}/v1/chat`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-site-key": siteKey! },
        body: JSON.stringify({ message, conversationId }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "Something went wrong." }));
        throw new Error(err.error ?? "Something went wrong.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const raw of events) {
          const event = raw.match(/^event: (.+)$/m)?.[1];
          const data = JSON.parse(raw.match(/^data: (.+)$/m)?.[1] ?? "null");
          if (event === "conversation") {
            conversationId = data.conversationId;
            store.set(data.conversationId);
          } else if (event === "sources") {
            sources = data.sources;
          } else if (event === "text") {
            bot.body.classList.remove("typing");
            bot.text += data.delta;
            renderRich(bot.body, bot.text, sources);
            log.scrollTop = log.scrollHeight;
          } else if (event === "tool" && data.ok) {
            if (data.data?.link) {
              bot.el.after(h("div", { class: "msg bot" }, h("a", { class: "wa", href: data.data.link, target: "_blank", rel: "noopener" }, "Continue on WhatsApp")));
            } else if (data.name === "capture_lead") {
              bot.el.after(h("div", { class: "toast" }, "✓ Details shared with the team"));
            }
          } else if (event === "error") {
            throw new Error(data.error);
          }
        }
      }
      if (!bot.text) bot.body.textContent = "…";
    } catch (err) {
      bot.body.classList.remove("typing");
      bot.body.classList.add("error");
      bot.body.textContent = (err as Error).message || "Network error. Please try again.";
    } finally {
      busy = false;
      send.removeAttribute("disabled");
      log.scrollTop = log.scrollHeight;
    }
  }

  const submit = () => {
    const v = input.value;
    input.value = "";
    void ask(v);
  };
  root.querySelector("form")!.addEventListener("submit", (e) => {
    e.preventDefault();
    submit();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  });
  chips.addEventListener("click", (e) => {
    const chip = (e.target as HTMLElement).closest(".chip");
    if (chip?.textContent) void ask(chip.textContent);
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
else mount();
