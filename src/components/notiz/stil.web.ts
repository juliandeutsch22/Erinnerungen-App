// stil.web.ts — das Aussehen der Schreibfläche. Die Farben kommen als Variablen
// vom Feld, damit hell und dunkel ohne neues Blatt auskommen.
import { Schrift } from '@/theme/schrift';

const CSS = `
.nf{outline:none;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere;-webkit-user-select:text;user-select:text;font-variant-ligatures:none;
  font-family:${Schrift.text};font-size:16px;line-height:24px;color:var(--text);caret-color:var(--teal);min-height:220px;padding:16px 24px 24px;box-sizing:border-box;-webkit-tap-highlight-color:transparent;}
.nf *{box-sizing:border-box}
.nf p,.nf h2,.nf h3,.nf blockquote{margin:0;font:inherit}
.nf p{min-height:24px}
.nf>.nf-titel,.nf>.nf-titel h2,.nf>.nf-titel h3{font-family:${Schrift.titel};font-size:26px;line-height:34px;min-height:34px}
.nf>.nf-titel{margin-bottom:6px}
.nf strong{font-family:${Schrift.fett};font-weight:inherit}
.nf em{font-family:${Schrift.kursiv};font-style:normal}
.nf strong em,.nf em strong{font-family:${Schrift.fett};font-style:italic}
.nf u{text-underline-offset:3px}
.nf mark{background:var(--auswahl);color:inherit;border-radius:3px;padding:0 1px}
.nf-kopf{display:flex;align-items:flex-start;gap:4px;margin-top:14px}
.nf-kopf.nf-titel{margin-top:0}
.nf-kopf>h2,.nf-kopf>h3{flex:1;min-width:0;min-height:26px;font-family:${Schrift.fett}}
.nf-kopf>h2{font-size:20px;line-height:28px}
.nf-kopf>h3{font-size:17px;line-height:26px}
.nf-klappe{flex:none;width:32px;height:28px;margin-right:-8px;border:0;padding:0;background:none;color:var(--text3);display:flex;align-items:center;justify-content:center;cursor:pointer;border-radius:8px}
.nf-klappe[hidden]{display:none}
.nf-klappe svg{transition:transform var(--dauer) cubic-bezier(0.23,1,0.32,1)}
.nf-klappe[aria-expanded=false] svg{transform:rotate(-90deg)}
.nf-weg{display:none!important}
.nf blockquote{padding-left:14px;border-left:2px solid var(--linie2);color:var(--text2)}
.nf hr{border:0;height:1px;background:var(--linie2);margin:14px 0}
.nf hr.ProseMirror-selectednode{outline:2px solid var(--teal);outline-offset:3px}
.nf-punkt{display:flex;align-items:flex-start;padding-left:calc(var(--tiefe,0)*24px)}
.nf-punkt[data-form=check]{padding-top:2px;padding-bottom:2px}
.nf-marke{flex:none;width:28px;height:24px;color:var(--text2);-webkit-user-select:none;user-select:none;font-variant-numeric:tabular-nums}
.nf-punkt[data-form=strich]>.nf-marke::before{content:"";display:block;width:5px;height:5px;border-radius:50%;background:var(--text2);margin:10px 0 0 7px}
.nf-punkt[data-form=nummer]>.nf-marke{width:auto;min-width:28px;padding-right:6px}
.nf-punkt[data-form=nummer]>.nf-marke::before{content:var(--nr)}
.nf-punkt[data-form=check]>.nf-marke{position:relative;width:32px;cursor:pointer;display:flex;align-items:center}
.nf-punkt[data-form=check]>.nf-marke::after{content:"";position:absolute;inset:-8px -2px -8px -12px}
.nf-kasten{width:20px;height:20px;border-radius:4px;border:1.5px solid var(--rand);background:var(--blatt);display:flex;align-items:center;justify-content:center;transition:background-color var(--dauer) ease-out,border-color var(--dauer) ease-out}
.nf-kasten svg{width:13px;height:13px;stroke:var(--auf)}
.nf-kasten path{stroke-dasharray:1;stroke-dashoffset:1;opacity:0;transition:stroke-dashoffset var(--dauer) ease-out,opacity 0ms}
.nf-punkt[data-done] .nf-kasten{background:var(--fill);border-color:var(--fill)}
.nf-punkt[data-done] .nf-kasten path{stroke-dashoffset:0;opacity:1}
.nf-inhalt{flex:1;min-width:0;min-height:24px}
.nf-punkt[data-form=check][data-done]>.nf-inhalt{color:var(--text3);text-decoration:line-through;text-decoration-color:var(--text3)}
.nf-tabelle{overflow-x:auto;margin:10px 0;-webkit-overflow-scrolling:touch}
.nf-tabelle table{border-collapse:collapse;min-width:100%}
.nf-tabelle td{border:1px solid var(--linie2);padding:6px 10px;min-width:96px;vertical-align:top;position:relative}
.nf-tabelle .selectedCell{background:var(--auswahl)}
.nf-verweis{display:inline-flex;align-items:center;gap:4px;max-width:100%;vertical-align:bottom;color:var(--teal);cursor:pointer;-webkit-user-select:none;user-select:none;border-radius:4px}
.nf-verweis>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-decoration:underline;text-decoration-color:var(--linie2);text-underline-offset:3px}
.nf-verweis>svg{flex:none}
.nf-verweis[data-fehlt]{color:var(--text3)}
.nf-verweis[data-fehlt]>span{text-decoration:line-through}
.nf-verweis.nf-gewaehlt{background:var(--auswahl)}
.nf-tag{color:var(--teal);cursor:pointer}
.nf a,.nf-link{color:var(--teal);text-decoration:underline;text-decoration-color:var(--linie2);text-underline-offset:3px;cursor:pointer}
.nf-treffer{background:var(--auswahl);box-shadow:0 0 0 1px var(--kontur);border-radius:2px}
.nf-hier{background:var(--fill);color:var(--auf)}
.nf-leer::before{content:attr(data-platzhalter);color:var(--text3);float:left;height:0;pointer-events:none}
.nf .ProseMirror-separator{display:inline!important;border:none!important;margin:0!important;width:0!important;height:0!important}
.nf li{list-style:none}
@media(min-width:760px){.nf{padding:24px 32px 32px}}
`;

export function stilEinsetzen(): void {
  if (document.getElementById('nf-stil')) return;
  const s = document.createElement('style');
  s.id = 'nf-stil';
  s.textContent = CSS;
  document.head.append(s);
}
