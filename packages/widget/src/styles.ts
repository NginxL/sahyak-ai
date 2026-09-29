export const styles = (color: string, side: "left" | "right") => `
:host { all: initial; }
* { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", sans-serif; }
.launcher {
  position: fixed; ${side}: 20px; bottom: 20px; z-index: 2147483000;
  width: 58px; height: 58px; border-radius: 50%; border: 0; cursor: pointer;
  background: ${color}; color: #fff; font-size: 24px;
  box-shadow: 0 10px 30px rgba(0,0,0,.25); transition: transform .15s ease;
}
.launcher:hover { transform: scale(1.06); }
.panel {
  position: fixed; ${side}: 20px; bottom: 90px; z-index: 2147483000;
  width: min(380px, calc(100vw - 32px)); height: min(600px, calc(100vh - 120px));
  display: flex; flex-direction: column; overflow: hidden;
  background: #fff; color: #111827; border-radius: 18px; box-shadow: 0 24px 60px rgba(0,0,0,.28);
  opacity: 0; visibility: hidden; pointer-events: none; transform: translateY(12px) scale(.98); transition: opacity .18s ease, transform .18s ease, visibility .18s;
}
.panel.open { opacity: 1; visibility: visible; pointer-events: auto; transform: none; }
header { display: flex; justify-content: space-between; align-items: center; padding: 14px 16px; background: ${color}; color: #fff; }
header strong { display: block; font-size: 15px; }
header small { opacity: .85; font-size: 12px; }
.close { background: transparent; border: 0; color: #fff; font-size: 16px; cursor: pointer; padding: 4px 8px; }
.log { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 10px; background: #f8fafc; }
.msg { display: flex; }
.msg.user { justify-content: flex-end; }
.bubble { max-width: 85%; padding: 10px 13px; border-radius: 14px; font-size: 14px; line-height: 1.5; white-space: pre-wrap; word-wrap: break-word; }
.bot .bubble { background: #fff; border: 1px solid #e5e7eb; border-bottom-left-radius: 4px; }
.user .bubble { background: ${color}; color: #fff; border-bottom-right-radius: 4px; }
.bubble a { color: inherit; }
.bubble.error { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
.typing::after { content: "●●●"; letter-spacing: 2px; color: #9ca3af; animation: blink 1.2s infinite; }
@keyframes blink { 50% { opacity: .3; } }
.cite {
  display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; margin: 0 2px;
  padding: 0 5px; border-radius: 9px; background: #eef2ff; color: ${color} !important; font-size: 11px; font-weight: 600;
  text-decoration: none; vertical-align: 1px;
}
.wa { display: inline-block; padding: 9px 14px; border-radius: 999px; background: #25d366; color: #fff; font-weight: 600; font-size: 14px; text-decoration: none; }
.toast { align-self: center; font-size: 12px; color: #047857; background: #ecfdf5; padding: 4px 10px; border-radius: 999px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 10px; background: #f8fafc; }
.chip { border: 1px solid #d1d5db; background: #fff; color: #374151; border-radius: 999px; padding: 6px 11px; font-size: 13px; cursor: pointer; }
.chip:hover { border-color: ${color}; color: ${color}; }
.composer { display: flex; gap: 8px; padding: 10px 12px; border-top: 1px solid #e5e7eb; background: #fff; }
textarea { flex: 1; resize: none; border: 1px solid #d1d5db; border-radius: 12px; padding: 10px 12px; font-size: 14px; outline: none; max-height: 120px; }
textarea:focus { border-color: ${color}; box-shadow: 0 0 0 3px ${color}22; }
.send { width: 42px; border: 0; border-radius: 12px; background: ${color}; color: #fff; font-size: 16px; cursor: pointer; }
.send[disabled] { opacity: .5; cursor: default; }
footer { text-align: center; font-size: 11px; color: #9ca3af; padding: 0 0 8px; background: #fff; }
footer a { color: #6b7280; }
@media (max-width: 480px) { .panel { ${side}: 8px; bottom: 84px; width: calc(100vw - 16px); height: calc(100vh - 100px); } }
`;
