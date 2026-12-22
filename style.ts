export const css = `
.um{color-scheme:light;--ac:#22304f;--on:#fbfaf6;--line:#cdd3e0;--soft:#f1efe6;--mute:#69728c;--bg:#fbfaf6;--ink:#22304f;--marker:#ffdd33;--red:#c9261c;--pencil:#8a92a8;--rule:#e3e9f3;
position:relative;height:100%;width:100%;overflow:auto;container-type:inline-size;background:var(--bg) linear-gradient(transparent 27px,var(--rule) 28px) 0 0/100% 28px local;color:var(--ink);font-size:15px;line-height:1.65;word-break:keep-all;overflow-wrap:anywhere;
& *{box-sizing:border-box}
& [hidden]{display:none!important}
& main{max-width:1080px;margin:auto;padding:20px 18px 48px;display:grid;gap:20px;grid-template-columns:minmax(0,1fr)}
@container (min-width:800px){& main{grid-template-columns:minmax(320px,430px) minmax(0,1fr);column-gap:36px}& header{grid-column:1/-1}& .um-map{position:sticky;top:12px;align-self:start}}
& h1{font-size:21px;margin:0;line-height:1.35}& h2{font-size:19px;margin:0 0 6px;line-height:1.4}& h3{font-size:15px;margin:22px 0 6px}& p{margin:0 0 10px}
& .um-mute{color:var(--mute);font-size:14px}
& .um-text{white-space:pre-wrap}
& .um-map{width:100%;max-width:460px;margin:0 auto}
& svg{display:block;width:100%;height:auto;overflow:visible}
& marker path{fill:none;stroke:var(--pencil);stroke-width:1.5;stroke-linecap:round}
& .um-node,& .um-edge{cursor:pointer;outline:none}
& path{stroke-linecap:round;stroke-linejoin:round}
& .um-hit{fill:transparent}
& .um-ring{fill:var(--bg);stroke:var(--line);stroke-width:2.2}
& .um-tick{fill:none;stroke:var(--ink);stroke-width:2.6;opacity:0}
& .um-hl{fill:var(--marker);opacity:0;transform-box:fill-box;transform-origin:left center}
& .um-node text{fill:var(--ink);text-anchor:middle}
& .um-node .um-name{font-size:14px;font-weight:700}
& .um-node .um-no{fill:var(--mute);font-size:11px}
& .um-line{fill:none;stroke:var(--line);stroke-width:2;stroke-dasharray:5 7}
& .um-edge circle{fill:var(--bg);stroke:none}
& .um-edge text{fill:var(--mute);font-size:13px;font-weight:700;text-anchor:middle}
& .um-done .um-ring{stroke:var(--ink)}& .um-done .um-tick{opacity:1}& .um-done .um-hl{opacity:.85}
& .um-done .um-line{stroke:var(--ink);stroke-width:2.4;stroke-dasharray:none}& .um-edge.um-done text{fill:var(--ink)}
& .um-tried .um-ring,& .um-tried .um-line{stroke:var(--pencil);stroke-dasharray:4 4}
& .um-gap .um-ring,& .um-gap .um-line{stroke:var(--red);stroke-dasharray:3 6}& .um-edge.um-gap text{fill:var(--red);font-size:16px}
& .um-sel .um-ring,& .um-node:focus-visible .um-ring{stroke-width:4}
& .um-sel .um-ring{stroke:var(--ink)}& .um-gap.um-sel .um-ring{stroke:var(--red)}
& .um-sel .um-line,& .um-edge:focus-visible .um-line{stroke-width:4}
& .um-sel .um-name{text-decoration:underline;text-underline-offset:3px}
& .um-tools{margin-bottom:14px}
& .um-veil{position:fixed;inset:0;z-index:10;background:rgb(20 26 45/.6);display:grid;place-items:center;padding:16px;overflow:auto}
& .um-card{width:min(420px,100%);background:var(--bg);border-radius:12px;padding:20px;text-align:center}
& .um-card svg{max-height:60vh;margin:8px 0}
& button,& textarea{font:inherit;color:inherit}
& button{background:var(--bg);border:1px solid var(--line);border-radius:7px;padding:6px 12px;min-height:36px;cursor:pointer}
& button:hover{border-color:var(--ac)}& button:disabled{opacity:.5;cursor:default}
& button[aria-pressed=true]{background:#fff0a8;border-color:var(--ac)}
& .um-pri{background:var(--ac);border-color:var(--ac);color:var(--on);font-weight:600}
& .um-wide{width:100%;margin-bottom:6px}
& :focus-visible{outline:2px solid var(--ac);outline-offset:2px}
& textarea{width:100%;min-height:76px;resize:vertical;background:var(--bg);border:1px solid var(--line);border-radius:7px;padding:8px 10px}
& input[type=range]{width:100%;accent-color:var(--ac)}
& .um-row{display:flex;flex-wrap:wrap;gap:7px;margin:8px 0;align-items:center}
& .um-lab{background:var(--soft);border-radius:9px;padding:14px}
& .um-opts{display:grid;gap:7px}& .um-opts button{text-align:left}
& .um-ok{background:#fff0a8;border-color:var(--ac)}& .um-bad{border-color:var(--red)}
& .um-say{margin-top:9px;min-height:1.6em;white-space:pre-wrap}
& .um-next{margin-top:12px}
& .um-bar{display:grid;grid-template-columns:6em 1fr 3.4em;gap:8px;align-items:center;margin:5px 0}
& .um-bar i{display:block;height:16px;background:var(--ac);border-radius:3px;min-width:1px}
& .um-bar span:last-child{text-align:right;font-variant-numeric:tabular-nums}
& .um-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;padding:10px 0}
& .um-chip{text-align:center;min-width:52px}
& .um-chip span{display:block;padding:8px 13px;border:2px solid var(--line);border-radius:8px;background:var(--bg);font-size:19px;font-weight:700}
& .um-chip small{display:block;color:var(--ac);font-weight:700;min-height:1.5em}
& .um-chip.um-on span{background:var(--ac);border-color:var(--ac);color:var(--on)}& .um-chip.um-off span{border-style:dashed;color:var(--mute)}
& .um-rc{border:1px solid var(--line);border-radius:8px;padding:9px 12px;margin:6px 0;cursor:pointer}
& .um-rc.um-current{border-color:var(--ac);background:#fff0a8}
& .um-quote{display:inline-block;max-height:6.4em;overflow:auto;border-radius:4px;padding:2px 6px;font-size:14px;background:#ffe98a}
& .um-comment{border-top:1px solid var(--line);padding:12px 0}& .um-comment p{margin:6px 0;white-space:pre-wrap}
& .um-lab,& .um-task,& .um-rc,& textarea{box-shadow:1px 2px 0 var(--line)}
& .um-lab{background:var(--soft)}& .um-task,& .um-rc{background:var(--bg)}
& .um-pop,& .um-form{position:absolute;z-index:5;box-shadow:0 3px 12px rgb(0 0 0/.22)}
& .um-form{width:min(340px,calc(100% - 16px));background:var(--bg);border:1px solid var(--line);border-radius:9px;padding:12px}
}`;
