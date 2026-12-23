export const css = `
.um{--wobble:255px 14px 225px 14px/14px 225px 14px 255px;--sheet:18px 5px 22px 6px/6px 20px 5px 18px;color-scheme:light;--ac:#22304f;--on:#fbfaf6;--line:#cdd3e0;--soft:#f1efe6;--mute:#69728c;--bg:#fbfaf6;--ink:#22304f;--marker:#ffdd33;--hot:#ff9ad0;--red:#c9261c;--pencil:#8a92a8;--rule:#e3e9f3;
position:relative;height:100%;width:100%;overflow:auto;container-type:inline-size;background:var(--bg) linear-gradient(transparent 27px,var(--rule) 28px) 0 0/100% 28px local;color:var(--ink);font-size:15px;line-height:1.65;word-break:keep-all;overflow-wrap:anywhere;
& *{box-sizing:border-box}
& [hidden]{display:none!important}
& main{max-width:1080px;margin:auto;padding:20px 18px 48px;display:grid;gap:20px;grid-template-columns:minmax(0,1fr)}
@container (min-width:800px){& main{grid-template-columns:minmax(320px,430px) minmax(0,1fr);column-gap:36px}& header{grid-column:1/-1}& .um-map{position:sticky;top:12px;align-self:start}}
& h1{font-size:21px;margin:0;line-height:1.35}& h2{font-size:19px;margin:0 0 6px;line-height:1.4}& h3{font-size:15px;margin:22px 0 6px}& p{margin:0 0 10px}
& .um-mute{color:var(--mute);font-size:14px}
& .um-text{white-space:pre-wrap}
& strong{font-weight:800}& em{font-style:italic}
& code{font:.92em ui-monospace,monospace;background:var(--soft);border-radius:4px;padding:1px 5px}
& .um-item,& .um-head,& .um-fence{display:block}
& .um-item{padding-left:1.3em;text-indent:-1.3em}& .um-item.um-deep{margin-left:1.3em}
& .um-head{font-weight:800;margin-top:.4em}
& .um-fence code{display:block;white-space:pre;overflow-x:auto;padding:8px 10px}
& header{position:relative}& .um-out{position:absolute;top:-6px;right:-6px;width:40px;height:40px;padding:10px;border-radius:var(--wobble);color:var(--ink)}& .um-out:hover{background:#fff6bf}& .um-out path{fill:none;stroke:currentColor;stroke-width:2.2}& header:has(.um-out:not([hidden])) h1{padding-right:44px}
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
& .um-node .um-name{font-weight:700;paint-order:stroke;stroke:none}
& .um-node .um-no{fill:var(--mute);font-size:11px}
& .um-back{fill:none;stroke:var(--ink);stroke-width:2}
& .um-line{fill:none;stroke:var(--line);stroke-width:2;stroke-dasharray:5 7}
& .um-edge circle{fill:var(--bg);stroke:none}
& .um-edge text{fill:var(--mute);font-size:13px;font-weight:700;text-anchor:middle}
& .um-done .um-ring{stroke:var(--ink)}& .um-done .um-tick{opacity:1}& .um-done .um-hl{opacity:.85}
& .um-done .um-line{stroke:var(--ink);stroke-width:2.4;stroke-dasharray:none}& .um-edge.um-done text{fill:var(--ink)}
& .um-tried .um-ring,& .um-tried .um-line{stroke:var(--pencil);stroke-dasharray:4 4}
& .um-gap .um-ring,& .um-gap .um-line{stroke:var(--ink)}
& .um-bang{display:none}& .um-gap .um-bang{display:block;animation:um-bob 1.5s ease-in-out infinite}
& .um-bang path{fill:var(--hot);stroke:var(--ink);stroke-width:2}& .um-node .um-bang text,& .um-edge .um-bang text{fill:var(--ink);font-size:19px;font-weight:900;text-anchor:middle}
& .um-edge .um-glow,& .um-glow{fill:var(--hot);stroke:none;opacity:.4;transform-box:fill-box;transform-origin:center;animation:um-pulse 1.5s ease-out infinite}
& .um-sel .um-ring,& .um-node:focus-visible .um-ring{stroke-width:4}
& .um-sel .um-ring{stroke:var(--ink)}
& .um-sel .um-line,& .um-edge:focus-visible .um-line{stroke-width:4}
& .um-sel .um-name{text-decoration:underline;text-underline-offset:3px}
& .um-tools{margin-bottom:14px}
& .um-card svg{max-height:60vh;margin:8px 0}
/* pen on paper: uneven ink outlines, highlighter for what matters, no grey boxes, no soft shadows */
& h2,& h3{width:fit-content;max-width:100%}
& h3{background:linear-gradient(transparent 58%,var(--marker) 58% 92%,transparent 92%);padding:0 5px;margin-left:-3px}
& .um-detail > h2{text-decoration:underline wavy var(--pencil) 1px;text-underline-offset:7px;margin-bottom:14px}
& .um-detail > .um-now + .um-mute{width:fit-content;border:1.5px solid var(--ink);border-radius:var(--wobble);padding:0 10px;color:var(--ink);transform:rotate(-1.5deg);margin-bottom:6px}
& button,& textarea{font:inherit;color:inherit}
& button{background:transparent;border:1.8px solid var(--ink);border-radius:var(--wobble);padding:5px 15px;min-height:36px;cursor:pointer;transition:transform .12s ease-out}
& button:hover{background:#fff6bf}& button:active{transform:scale(.97)}& button:disabled{opacity:.35;cursor:default}
& button[aria-pressed=true]{background:linear-gradient(176deg,transparent 14%,var(--marker) 14% 86%,transparent 86%);font-weight:700}
& .um-pri{background:var(--ink);color:var(--on);font-weight:700}& .um-pri:hover{background:#34487a}
& :focus-visible{outline:2px dashed var(--ink);outline-offset:3px}
& textarea{width:100%;min-height:92px;resize:vertical;line-height:28px;padding:0 6px;border:0;border-bottom:1.8px solid var(--ink);border-left:2px solid #e8908a;border-radius:0;background:linear-gradient(transparent 27px,#c3cfe4 28px) 0 0/100% 28px local}
& textarea::placeholder{color:var(--pencil)}
& input[type=range]{width:100%;accent-color:var(--ink)}
& .um-row{display:flex;flex-wrap:wrap;gap:9px;margin:10px 0;align-items:center}
& .um-lab{position:relative;border:1.8px solid var(--ink);border-radius:var(--sheet);padding:16px;background:var(--bg)}
& .um-opts{display:grid;gap:2px}
& .um-opts button{display:flex;gap:11px;align-items:baseline;text-align:left;border:0;border-radius:0;border-bottom:1px dashed var(--line);padding:7px 4px}
& .um-opts button::before{content:"";flex:none;width:15px;height:15px;transform:translateY(2px) rotate(-3deg);border:1.8px solid var(--ink);border-radius:4px 2px 5px 2px}
& .um-opts button.um-ok{background:#fff3a6}& .um-opts button.um-ok::before{content:"✓";line-height:11px;font-weight:900;font-size:17px}
& .um-opts button.um-bad{color:var(--red)}& .um-opts button.um-bad::before{content:"✕";border-color:var(--red);line-height:12px;font-size:12px;font-weight:900}
& .um-say{margin-top:9px;min-height:1.6em;white-space:pre-wrap}
& .um-next{margin-top:14px}
& .um-bar{display:grid;grid-template-columns:6em 1fr 3.4em;gap:8px;align-items:center;margin:7px 0}
& .um-bar div{border-bottom:1.5px solid var(--line)}
& .um-bar i{display:block;height:17px;min-width:2px;border:1.6px solid var(--ink);border-radius:3px 7px 4px 6px;background:repeating-linear-gradient(115deg,var(--ink) 0 1.5px,transparent 1.5px 6px)}
& .um-bar span:last-child{text-align:right;font-variant-numeric:tabular-nums}
& .um-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:12px;padding:12px 0}
& .um-chip{text-align:center;min-width:52px}
& .um-chip span{display:block;padding:8px 14px;border:2px solid var(--ink);border-radius:var(--sheet);font-size:19px;font-weight:700}
& .um-chip small{display:block;font-weight:700;min-height:1.5em}
& .um-chip.um-on span{background:var(--marker)}& .um-chip.um-off span{border-style:dashed;color:var(--mute)}
& .um-task{position:relative;border:1.8px solid var(--ink);border-radius:var(--sheet);padding:20px 16px 8px;margin:16px 0;background:var(--bg)}
& .um-task::before{content:"";position:absolute;top:-10px;left:22px;width:76px;height:19px;background:rgb(255 221 51/.6);transform:rotate(-3deg)}
& .um-quest{margin:12px 0 22px;border-width:2.2px}& .um-quest::before{background:rgb(255 154 208/.75)}
& .um-quest p{margin:0 0 4px}& .um-said{border-left:3px solid var(--ink);padding-left:10px;margin:0 0 12px!important}
& .um-asks{font-weight:700;margin:14px 0 6px!important}& .um-quest .um-text{margin-bottom:8px}
& .um-recall::before{background:rgb(150 200 255/.7)}
& .um-isles{display:grid;grid-template:auto minmax(0,1fr)/minmax(0,1fr) 300px;overflow:hidden;height:100%;background:var(--bg)}
& .um-isles.um-none{display:block}& .um-isles .um-mute{font-size:14px}
& .um-isles header{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;padding:10px 16px;border-bottom:1.8px solid var(--ink)}
& .um-isles h1{display:flex;gap:8px;align-items:center;font-size:25px}& .um-isles h1 svg{width:30px;height:30px;flex:none;fill:var(--ink)}
& .um-isles input{font:inherit;color:inherit;margin-left:auto;width:190px;min-height:36px;padding:4px 12px;background:var(--bg);border:1.8px solid var(--ink);border-radius:var(--wobble)}
& .um-board{position:relative;min-height:0;overflow:hidden}& .um-board canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab;user-select:none}
& .um-zoom{position:absolute;right:10px;bottom:10px;display:flex;gap:6px}& .um-zoom button{background:var(--bg);min-width:40px}& .um-zoom button:hover{background:#fff6bf}
& .um-side{border-left:1.8px solid var(--ink);padding:14px 16px 28px;overflow:auto;min-height:0}& .um-side h3:first-child{margin-top:4px}
& .um-side ul{list-style:none;margin:0;padding:0}& .um-side li{margin:0 0 8px}& .um-side li .um-said{margin:5px 0 0 6px!important}
& .um-side li button{display:block;width:100%;text-align:left;padding:7px 13px}& .um-side li button>*{display:block}& .um-side li button :is(span,small){font-size:13px;color:var(--mute);line-height:1.45}
& .um-top{display:flex;gap:10px;justify-content:space-between;align-items:start;margin-bottom:4px}& .um-top>button:last-child{flex:none;min-height:30px;padding:1px 11px;font-size:14px}
& .um-side .um-plain{border:0;padding:0;min-height:0;text-align:left;color:var(--mute);font-size:14px;text-decoration:underline;text-underline-offset:3px}
@container (max-width:680px){& .um-isles{grid-template:auto minmax(0,1fr) 38%/minmax(0,1fr)}& .um-isles input{margin:0;flex:1}& .um-side{border-left:0;border-top:1.8px solid var(--ink)}}
& .um-go{background:var(--hot);border-color:var(--ink);color:var(--ink);font-weight:700;min-height:30px;padding:1px 11px;margin-left:6px;font-size:14px}& .um-go:hover{background:#ffb5dd}
& .um-change{border-bottom:1px dashed var(--pencil);padding:9px 2px}& .um-change p{margin:2px 0}& .um-change small{color:var(--mute)}
& .um-change s{color:#8a5a56;text-decoration-color:var(--red);text-decoration-thickness:1.5px}
& .um-change mark{color:inherit;background:linear-gradient(transparent 12%,var(--marker) 12% 88%,transparent 88%);padding:0 4px;font-weight:700;box-decoration-break:clone;-webkit-box-decoration-break:clone}
& .um-now:not(:empty){margin-bottom:22px}
& .um-verdict{margin-top:10px}
& .um-lab.um-ok{background:#fff6bf}& .um-lab.um-bad{border-color:var(--red);border-style:dashed;color:var(--red)}
& .um-rc{border-bottom:1px dashed var(--pencil);padding:11px 6px;cursor:pointer}
& .um-rc.um-current{background:#fff3a6}
& .um-rc button{min-height:28px;padding:1px 11px;font-size:13px;margin-top:5px}
& .um-quote{display:inline-block;max-height:6.4em;overflow:auto;padding:1px 6px;font-size:14px;background:#ffe98a}
& .um-comment{border-bottom:1px dashed var(--pencil);padding:12px 0}& .um-comment p{margin:6px 0;white-space:pre-wrap}
& .um-pop,& .um-form{position:absolute;z-index:5;box-shadow:2px 3px 0 rgb(34 48 79/.25)}
& .um-form{width:min(340px,calc(100% - 16px));background:var(--bg);border:1.8px solid var(--ink);border-radius:var(--sheet);padding:12px}
& .um-tools{margin-bottom:14px}
& .um-veil{position:fixed;inset:0;z-index:10;background:rgb(20 26 45/.6);display:grid;place-items:center;padding:16px;overflow:auto}
& .um-watch{background:var(--marker);font-weight:700}
& .um-sheet{width:min(1040px,100%);max-height:100%;overflow:hidden auto;display:flex;flex-direction:column;gap:6px;background:var(--bg) linear-gradient(transparent 27px,var(--rule) 28px) 0 0/100% 28px;border:2px solid var(--ink);border-radius:var(--sheet);padding:14px 18px}
& .um-sheet-top{display:flex;justify-content:space-between;align-items:start;gap:12px}
& .um-sheet .uf{height:min(56vh,540px);width:100%;flex:none;overflow:hidden}
& .um-tell{text-align:center;min-height:62px}& .um-tell b{display:block;font:700 22px "Um Hand",system-ui,sans-serif}
& .um-sheet .um-row{justify-content:center}& .um-heat{display:flex;gap:8px;align-items:center}& .um-heat input{width:110px}
& .uf text{fill:var(--ink);text-anchor:middle;dominant-baseline:central;font-family:"Um Hand",system-ui,sans-serif;font-weight:700}
& .uf-ink{fill:var(--bg);stroke:var(--ink);stroke-width:2.6}& .uf-line{fill:none;stroke:var(--ink);stroke-width:2.6}
& .uf-hl{fill:var(--marker);opacity:0}& .uf-done .uf-hl{opacity:.9}& .uf-note{display:none}& .uf-gap .uf-note{display:block}
& .uf-station{outline:none}& .uf-open{cursor:pointer}& .uf-open:focus-visible > text{text-decoration:underline}
& .uf-sketch{opacity:.62}
& .um-card{width:min(420px,100%);background:var(--bg);border:2px solid var(--ink);border-radius:var(--sheet);padding:20px;text-align:center}
& h1,& h2,& h3,& .um-node .um-name,& .um-detail > .um-now + .um-mute,& .um-task > b,& .um-card > b{font-family:"Um Hand",system-ui,sans-serif;font-weight:700}
& h1{font-size:28px}& h2{font-size:26px}& h3{font-size:21px}
& .um-detail > .um-now + .um-mute{font-size:17px}& .um-task > b,& .um-card > b{font-size:20px}
& .um-card h2{margin-inline:auto}& .um-card svg{max-height:60vh;margin:8px 0}
}
@keyframes um-bob{50%{transform:translateY(-4px)}}
@keyframes um-pulse{from{opacity:.55;transform:scale(.7)}to{opacity:0;transform:scale(1.75)}}
@media (prefers-reduced-motion:reduce){.um .um-gap .um-bang,.um .um-glow{animation:none}}`;
