/* PURPOSE: run the real webex.js against a DOM stub, and assert the verdict it reaches.
 * ROLE: the package had no javascript test at all, which is why two faults lived in
 *   solveme_func unseen -- a tolerated answer used to come out carrying webex-correct AND
 *   webex-incorrect, and its section could then never reach "all correct".
 *   It now also guards the MEMORY (an answer is remembered under what its question says, so that
 *   inserting a question cannot make a stored answer come back on the wrong one), the OWNERSHIP
 *   rule (a question belongs to the nearest .webex-check, and a widget in a solution to nobody),
 *   the FREEZE (a submitted section stops accepting answers, of every kind), and the EMPTY
 *   SUBMISSION (a click on a section with no answer at all submits nothing), and the COPY of a
 *   code block with blanks (Quarto's button would copy the code without what was typed).
 * WARNING: the stub is a real TREE, with parents, and that is what makes the last two testable.
 *   It used to be a bag of objects whose getElementsByClassName() returned a hand-written list, so
 *   `closest()` answered nothing and a missing freeze passed in silence.
 * Usage: node check-answers.js <path to webex.js>   -- exits non-zero on the first failure.
 * Driven by tests/testthat/test-js.R, which skips when node is not installed. */
const fs = require("fs");
const src = fs.readFileSync(process.argv[2], "utf8");

// --- un DOM minuscule, mais un vrai arbre -------------------------------------------------------
class CL {
  constructor(){ this.s = new Set(); }
  add(c){ this.s.add(c); } remove(c){ this.s.delete(c); }
  contains(c){ return this.s.has(c); }
  toggle(c, on){ on ? this.s.add(c) : this.s.delete(c); }
  list(){ const v = [...this.s].filter(c => c === "webex-correct" || c === "webex-incorrect");
          return v.sort().join(" ") || "(aucune)"; }
}

// Le moteur de sélecteurs : juste les formes que webex.js écrit -- une classe, un nom de balise,
// une liste séparée par des virgules, un descendant, et l'attribut `[id^='exr-']`.
function simple(n, sel) {
  sel = sel.trim();
  const neg = /^(.*?):not\((.+)\)$/.exec(sel);           // `.a:not(.b)`, which webex.js writes
  if (neg) return (neg[1] === "" || simple(n, neg[1])) && !simple(n, neg[2]);
  if (sel.startsWith(".")) return n.classList.contains(sel.slice(1));
  if (sel.startsWith("#")) return n.id === sel.slice(1);
  if (sel === "[id^='exr-']") return typeof n.id === "string" && n.id.indexOf("exr-") === 0;
  return n.tag === sel;
}

class El {
  constructor(tag, cls = "", props = {}) {
    this.tag = tag;
    this.classList = new CL();
    cls.split(" ").filter(Boolean).forEach(c => this.classList.add(c));
    this.kids = []; this.parentElement = null;
    this.id = ""; this.value = ""; this.textContent = ""; this._html = "";
    this.dataset = {}; this.attrs = {};
    Object.assign(this, props);
  }
  /* innerHTML est une VRAIE affectation de contenu : update_total_correct() écrit le compteur
     ainsi, et check_func() relit ensuite la classe du <label> qui s'y trouve. Un stub qui rendrait
     toujours un label vide laisserait passer un « Bien joué ! » qui n'a jamais été gagné. */
  set innerHTML(html) {
    this._html = String(html);
    this.kids = [];
    const m = /<label class='([^']*)'>([\s\S]*?)<\/label>/.exec(this._html);
    if (m) { const l = new El("label", m[1]); l.textContent = m[2]; this.add(l); }
  }
  get innerHTML() { return this._html; }
  /* webex.js crée le compteur par `el.className = ...`, puis le RETROUVE par sa classe : sans ce
     lien, chaque verdict en poserait une boîte de plus sans qu'aucun test ne le voie. */
  set className(v) { this.classList = new CL(); String(v).split(" ").filter(Boolean).forEach(c => this.classList.add(c)); }
  get className() { return [...this.classList.s].join(" "); }
  add(...kids) { for (const k of kids) { k.parentElement = this; this.kids.push(k); } return this; }
  get nextSibling() {
    if (!this.parentElement) return null;
    const k = this.parentElement.kids;
    return k[k.indexOf(this) + 1] || null;
  }
  get nextElementSibling() {
    let n = this.nextSibling;
    while (n && n.nodeType !== 1) n = n.parentElement.kids[n.parentElement.kids.indexOf(n) + 1] || null;
    return n;
  }
  descendants() { const o = []; for (const k of this.kids) { o.push(k, ...k.descendants()); } return o; }
  matches(sel) { return sel.split(",").some(s => simple(this, s)); }
  closest(sel) { let n = this; while (n) { if (n.matches(sel)) return n; n = n.parentElement; } return null; }
  querySelectorAll(sel) {
    const out = [];
    for (const part of sel.split(",")) {
      const steps = part.trim().split(/\s+/);
      let pool = [this];
      for (const st of steps) pool = pool.flatMap(n => n.descendants().filter(d => simple(d, st)));
      for (const n of pool) if (out.indexOf(n) === -1) out.push(n);
    }
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getElementsByClassName(c) { return this.descendants().filter(n => n.classList.contains(c)); }
  get tagName() { return this.tag.toUpperCase(); }
  get nodeType() { return 1; }
  get childNodes() { return this.kids; }
  blur() { this.blurred = true; }
  getElementsByTagName(t) { return this.descendants().filter(n => n.tag === t); }
  contains(el) { return el === this || this.descendants().indexOf(el) !== -1; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
  insertAdjacentHTML() {}
  appendChild(c) { this.add(c); }
  insertBefore(node, ref) {
    node.parentElement = this;
    const i = ref ? this.kids.indexOf(ref) : -1;
    if (i === -1) this.kids.push(node); else this.kids.splice(i, 0, node);
    return node;
  }
}

/* Un noeud texte : ce que webex_code_text() lit entre les champs d'un bloc de code. Il répond
   aux questions qu'un parcours de l'arbre lui pose, et à aucune autre. */
class Txt {
  constructor(s) { this.nodeValue = s; this.classList = new CL(); this.kids = []; this.tag = "#text"; }
  get nodeType() { return 3; }
  get childNodes() { return []; }
  descendants() { return []; }
}

const out = console.error.bind(console);
global.console = { log(){} };
global.window = { addEventListener(){} };
global.location = { pathname: "/seance.html" };

// Le document EST un noeud : tout ce que webex.js lui demande, un noeud sait déjà le faire.
let ROOT = new El("body");
function page(root) {
  ROOT = root;
  global.document = {
    title: "Une séance",
    documentElement: {},
    getElementsByClassName: c => ROOT.getElementsByClassName(c),
    getElementsByTagName:   t => ROOT.getElementsByTagName(t),
    querySelectorAll: sel => ROOT.querySelectorAll(sel),
    querySelector: sel => ROOT.querySelectorAll(sel)[0] || null,
    getElementById: id => ROOT.descendants().find(k => k.attrs.id === id) || null,
    createElement: tag => new El(tag)
  };
  return root;
}
page(new El("body"));
eval(src);

const R = [];
const check = (label, got, want) => R.push([got === want ? "✓" : "✗", label, got, want]);

// --- les champs à trous -------------------------------------------------------------------------
function field(answers, {tol, ignorecase, regex, code, num} = {}) {
  const el = new El("input", "webex-solveme nospaces");
  if (num) el.classList.add("webex-num");
  if (ignorecase) el.classList.add("ignorecase");
  if (regex) el.classList.add("regex");
  if (code) el.classList.add("webex-code");
  // ce que window.onload fait au chargement : la normalisation porte sur la chaîne JSON entière
  let json = JSON.stringify(answers.map(String));
  if (ignorecase) json = json.toLowerCase();
  json = json.replace(/\s/g, "");
  el.dataset = { answer: json, tol: tol };
  return el;
}
function type(f, v){ f.value = v; solveme_func.call(f); return f.classList.list(); }

// LA PANNE : dans la tolérance mais orthographe différente
let f = field([5.2], {tol: 0.1});
check("5.2 tol .1 <- '5.20'",  type(f, "5.20"), "webex-correct");
check("5.2 tol .1 <- '5.2'",   type(f, "5.2"),  "webex-correct");
check("5.2 tol .1 <- '5,2'",   type(f, "5,2"),  "webex-correct");
check("5.2 tol .1 <- '9'",     type(f, "9"),    "webex-incorrect");
check("5.2 tol .1 <- ''",      type(f, ""),     "(aucune)");

// tolérance sur un entier, l'usage réel des intervalles de confiance
f = field([12, "12%"], {tol: 1});
check("12 tol 1 <- '11.5'",    type(f, "11.5"), "webex-correct");
check("12 tol 1 <- '12%'",     type(f, "12%"),  "webex-correct");
check("12 tol 1 <- '20'",      type(f, "20"),   "webex-incorrect");

// la notation 1/x ne doit PAS être lue comme le nombre 1
f = field(["1/2.41"], {tol: 0.01});
check("1/2.41 <- '1/2.41'",    type(f, "1/2.41"), "webex-correct");
check("1/2.41 <- '1'",         type(f, "1"),      "webex-incorrect");
check("1/2.41 <- '1/2.410'",   type(field(["1/2.41"], {tol: 0.01}), "1/2.410"), "webex-correct");
check("1/2.41 <- '0.415'",     type(field(["1/2.41"], {tol: 0.01}), "0.415"),   "webex-correct");
check("1/2.29 <- '1/2.30'",    type(field(["1/2.29"], {tol: 0.0038}), "1/2.30"), "webex-correct");
check("1/2.29 <- '1/2.20'",    type(field(["1/2.29"], {tol: 0.0038}), "1/2.20"), "webex-incorrect");
check("1.44 <- '1,44'",        type(field(["1.44"], {tol: 0.005}), "1,44"),      "webex-correct");
check("1.44 <- '1.45'",        type(field(["1.44"], {tol: 0.005}), "1.45"),      "webex-incorrect");

// un ratio recopié tel que le tableau l'écrit : « ×2,14 », « *2,14 », « ÷1,87 » -- la magnitude
f = () => field(["×2.14", "2.14"], {tol: 0.005});
check("×2.14 <- '×2,14'",      type(f(), "×2,14"), "webex-correct");
check("×2.14 <- '*2,14'",      type(f(), "*2,14"), "webex-correct");
check("×2.14 <- 'x2.14'",      type(f(), "x2.14"), "webex-correct");
check("×2.14 <- '2,14'",       type(f(), "2,14"),  "webex-correct");
check("×2.14 <- '×2,15'",      type(f(), "×2,15"), "webex-incorrect");
check("×2.14 <- '×2,1'",       type(f(), "×2,1"),  "webex-incorrect");
f = () => field(["÷1.87", "1.87"], {tol: 0.005});
check("÷1.87 <- '÷1,87'",      type(f(), "÷1,87"),  "webex-correct");
check("÷1.87 <- '/1,87'",      type(f(), "/1,87"),  "webex-correct");
check("÷1.87 <- '1/1,87'",     type(f(), "1/1,87"), "webex-correct");
check("÷1.87 <- '1,87'",       type(f(), "1,87"),   "webex-correct");
check("÷1.87 <- '÷1,9'",       type(f(), "÷1,9"),   "webex-incorrect");
check("÷1.87 seul <- '1/1.87'", type(field(["÷1.87"], {tol: 0.005}), "1/1.87"), "webex-correct");
// l'écriture inverse n'ouvre rien quand aucune réponse attendue n'en est une
check("12 tol 1 <- '1/12'",    type(field(["12"], {tol: 1}), "1/12"),  "webex-incorrect");
check("12 tol 1 <- '÷12'",     type(field(["12"], {tol: 1}), "÷12"),   "webex-incorrect");
// une cote « 1/2.41 » reste une VALEUR : ses écritures inverses passent, la magnitude nue non
f = () => field(["1/2.41"], {tol: 0.01});
check("1/2.41 <- '÷2,41'",     type(f(), "÷2,41"),  "webex-correct");
check("1/2.41 <- '/2.41'",     type(f(), "/2.41"),  "webex-correct");
check("1/2.41 <- '2.41'",      type(f(), "2.41"),   "webex-incorrect");
check("×2.14 sans tol <- '*2.14'", type(field(["×2.14", "2.14"]), "*2.14"), "webex-incorrect");

// LA PANNE : un nombre COLLÉ depuis un tableau, avec le séparateur de milliers du producteur.
// Aucun n'est l'espace ASCII -- tabxplor pose U+2007 dans les chiffres, U+00A0 dans les libellés,
// U+202F ailleurs --, et sans `tol` la vérification se réduit à une égalité de chaînes.
f = field(["723844"]);
check("723844 <- '723\\u2007844'", type(f, "723 844"), "webex-correct");
check("723844 <- '723\\u00a0844'", type(f, "723 844"), "webex-correct");
check("723844 <- '723\\u202f844'", type(f, "723 844"), "webex-correct");
check("723844 <- '723 844'",       type(f, "723 844"),      "webex-correct");
check("723844 <- '723845'",        type(f, "723845"),       "webex-incorrect");
// et la réponse ATTENDUE peut elle aussi en porter une : la normalisation du chargement l'ôte
check("'1 497' <- '1497'", type(field(["1 497"]), "1497"), "webex-correct");

// regex, et le mélange tol + ignorecase que le HTML cassait
f = field(["\\d{1,4}"], {regex: true});
check("regex <- '42'",         type(f, "42"),   "webex-correct");
check("regex <- 'abc'",        type(f, "abc"),  "webex-incorrect");
f = field(["Oui"], {ignorecase: true, tol: 0.5});
check("ignorecase <- 'oui'",   type(f, "oui"),  "webex-correct");

// le mode code : une ligne de R, où 'row' et "row" sont la même chaîne -- et rien d'autre
f = () => field(['levels = "first"'], {code: true});
check("code <- 'levels = \"first\"'",  type(f(), 'levels = "first"'), "webex-correct");
check("code <- \"levels='first'\"",    type(f(), "levels='first'"),   "webex-correct");
check("code <- 'levels = first'",      type(f(), "levels = first"),   "webex-incorrect");
check("code <- 'levels = “first”'",    type(f(), "levels = “first”"), "webex-incorrect");
check("code <- 'levels = \"firsts\"'", type(f(), 'levels = "firsts"'), "webex-incorrect");
// une réponse attendue écrite avec des guillemets simples s'accepte aussi sous sa forme double
check("code '...' <- \"...\"",         type(field(["pct = 'row'"], {code: true}), 'pct = "row"'), "webex-correct");
// sans le mode code, les guillemets restent distincts
check("sans code <- \"levels='first'\"", type(field(['levels = "first"']), "levels='first'"), "webex-incorrect");

// un champ numérique (webex-num) sans tol : le même nombre, quelle que soit son écriture
f = () => field([16], {num: true});
check("num 16 <- '16%'",   type(f(), "16%"),   "webex-correct");
check("num 16 <- '16 %'",  type(f(), "16 %"),  "webex-correct");
check("num 16 <- '16,0'",  type(f(), "16,0"),  "webex-correct");
check("num 16 <- '16.4'",  type(f(), "16.4"),  "webex-incorrect");
check("num 16 <- '1.6'",   type(f(), "1.6"),   "webex-incorrect");
check("num 16 <- '16%%'",  type(f(), "16%%"),  "webex-incorrect");
// hors du mode numérique, « 16% » reste une autre chaîne
check("sans num 16 <- '16%'", type(field([16]), "16%"), "webex-incorrect");

// --- une section vérifiée, telle que le filtre Lua l'écrit --------------------------------------
// <div class="webex-check"> ... questions ... <button/><span class="webex-total_correct"/> </div>
function section(exr, ...content) {
  const sec = new El("div", "webex-check unchecked");
  const btn = new El("button", "webex-check-button");
  const span = new El("span", "webex-total_correct");
  const inner = new El("div", "", { id: exr });
  sec.add(inner.add(...content), btn, span);
  sec.btn = btn; sec.span = span;
  return sec;
}
const label = sec => sec.span.innerHTML.replace(/<[^>]*>/g, "").trim().replace(/\s+/g, " ");

const a = field([5.2], {tol: 0.1}), b = field([3], {tol: 0.1});
let sec = page(new El("body").add(section("exr-un", a, b))).kids[0];
type(a, "5.20"); type(b, "3");
update_total_correct();
check("compteur, 2 justes", label(sec), "2 / 2 correct");
type(b, "99");
update_total_correct();
check("compteur, 1 faux",   label(sec), "1 / 2 correct ; 1 incorrect");
type(b, "");
update_total_correct();
check("compteur, 1 sans réponse", label(sec), "1 / 2 correct");

// L'APPARTENANCE. Une partie soumise à part est une section DANS la section : ses questions sont
// à elle. Sans cette règle, l'englobante affichait « 0 / 2 » sur un énoncé qui ne demande rien,
// et son bouton ne pouvait jamais être satisfait.
const dedans = field([7], {tol: 0.1});
const fille  = section("exr-mere-part", dedans);
const mere   = section("exr-mere");
mere.kids[0].add(fille);
page(new El("body").add(mere));
type(dedans, "7");
update_total_correct();
check("la mère ne compte pas la fille", label(mere), "0 / 0 correct");
check("la fille compte la sienne",      label(fille), "1 / 1 correct");

// Un widget dans une solution est une illustration, jamais une question.
const dansSol = field([9], {tol: 0.1});
const sol = new El("div", "webex-solution").add(dansSol);
const propre = field([4], {tol: 0.1});
const s = section("exr-sol", propre, sol);
page(new El("body").add(s));
type(propre, "4"); type(dansSol, "9");
update_total_correct();
check("un widget dans une solution ne compte pour personne", label(s), "1 / 1 correct");

// --- où le bouton se pose -----------------------------------------------------------------------
// PANNE GARDÉE : posé en fin de section, il se retrouvait sous la partie imbriquée ET sous la
// réponse -- deux boutons identiques empilés au bas d'un exercice, et un bouton qui s'enfuit vers
// le bas au moment même où on le presse, puisque la réponse apparaît au-dessus de lui.
function placed(children) {
  const sec = new El("div", "webex-check");
  const exo = new El("div", "", { id: "exr-p" });
  sec.add(exo.add(...children));
  const b = new El("button", "webex-check-button"), sp = new El("span", "webex-total_correct");
  webex_place(sec, b, sp);
  return sec.descendants().filter(k => k !== exo).map(k =>
      k === b ? "BOUTON" : k === sp ? "compteur"
      : k.classList.contains("webex-check")    ? "part"
      : k.classList.contains("webex-unlocked") ? "correction"
      : k.classList.contains("webex-solution") ? "solution" : "prose").join(" ");
}
check("avant une partie imbriquée",
      placed([new El("p"), new El("div", "webex-check")]),   "prose BOUTON compteur part");
check("avant une réponse repliée",
      placed([new El("p"), new El("div", "webex-solution")]), "prose BOUTON compteur solution");
check("mais pas avant une correction",
      placed([new El("div", "webex-solution webex-unlocked"), new El("p")]),
      "correction prose BOUTON compteur");
check("sans rien de tel, à la fin",
      placed([new El("p"), new El("p")]),                     "prose prose BOUTON compteur");

// --- le gel : après « Soumettre », plus rien ne bouge --------------------------------------------
const LABELS = { "--show_answers": '"Soumettre"', "--try_again": '"Réessayer"',
                 "--welldone": '"Bien joué !"',
                 "--webex-reset": '"⚠︎ Réinitialiser mes réponses"',
                 "--webex-reset-confirm": '"⚠︎ Confirmer"',
                 "--webex-reset-done": '"✓ Réponses effacées"',
                 "--webex-progress": '"Exercices terminés :"',
                 "--webex-progress-bonus": '"Exercices bonus :"',
                 "--webex-word": '"{n} mot"', "--webex-words": '"{n} mots"',
                 "--webex-gate-placeholder": '"Rédiger sa réponse pour débloquer la correction possible."' };
global.window.getComputedStyle = () => ({ getPropertyValue: n => LABELS[n] || "" });

const gi = field([1], {tol: 0.1});
const gs = new El("select", "webex-select");
const gt = new El("textarea");
const gc = new El("span", "webex-cell");
const gsec = section("exr-gel", gi, gs, gt, new El("div", "webex-clickcell").add(gc));
page(new El("body").add(gsec));
type(gi, "1"); gc.dataset = { answer: "1" }; clickcell_func.call(gc);
update_total_correct();
check_func.call(gsec.btn);
const gele = el => (el.attrs.disabled ? "gelé" : "libre");
check("le champ est gelé",        gele(gi), "gelé");
check("le menu déroulant aussi",  gele(gs), "gelé");
check("la zone de texte, jamais",  gele(gt), "libre");
check("la case sort du clavier",  gc.attrs.tabindex, "-1");
// et elle n'accepte plus de clic, ce que `pointer-events: none` ne dit qu'à la souris
gc.classList.remove("webex-correct");
clickcell_func.call(gc);
check("une case gelée ne répond plus", gc.classList.list(), "(aucune)");
check_func.call(gsec.btn);                                    // « Réessayer »
check("« Réessayer » rend le menu", gele(gs), "libre");
check("... et la case",             gc.attrs.tabindex, "0");

// Le gel s'arrête à SA section : une partie déjà soumise ne doit pas être rendue par sa mère.
const fi = field([2], {tol: 0.1});
const mi = field([3], {tol: 0.1});
const f2 = section("exr-g-part", fi);
const m2 = section("exr-g", mi);
m2.kids[0].add(f2);
page(new El("body").add(m2));
type(fi, "2"); type(mi, "3");
update_total_correct();
check_func.call(f2.btn);                                      // la fille est soumise
check_func.call(m2.btn);                                      // puis la mère
check_func.call(m2.btn);                                      // et la mère est reprise
check("la fille reste gelée", gele(fi), "gelé");
check("la mère est rendue",   gele(mi), "libre");

// --- la mémoire : sous quel nom une réponse est retenue -----------------------------------------
// L'INVARIANT : la clé vient de ce que la question DIT. Si elle venait de son rang, insérer une
// question décalerait toutes les suivantes et une réponse reviendrait sur la mauvaise question.
const fitb = (exr, answer, tol) => {
  const el = field(answer, {tol});
  const box = new El("div", "", { id: exr });
  box.add(el);
  el.exr = exr;
  return el;
};
function keys(els) {
  const body = new El("body");
  els.forEach(e => body.add(e.closest("[id^='exr-']") || e));
  page(body);
  return webex_widgets();
}

const q1 = fitb("exr-musee", [45], 0.1);
const q2 = fitb("exr-musee", [19], 0.1);
const q0 = fitb("exr-musee", [77], 0.1);            // la question qu'on insère AVANT les deux autres

const avant = keys([q1, q2]);
const apres = keys([q0, q1, q2]);
check("clé stable d'un rendu à l'autre", keys([q1, q2])[0].key, avant[0].key);
check("insérer une question avant",      apres[2].key,          avant[1].key);
check("... ne décale pas la première",   apres[1].key,          avant[0].key);
check("... et la nouvelle diffère",      apres[0].key === avant[0].key ? "égale" : "distincte",
                                         "distincte");
check("question modifiée = autre clé",
      keys([fitb("exr-musee", [46], 0.1)])[0].key === avant[0].key ? "égale" : "distincte",
      "distincte");
check("autre exercice = autre clé",
      keys([fitb("exr-cinema", [45], 0.1)])[0].key === avant[0].key ? "égale" : "distincte",
      "distincte");
check("deux questions identiques",
      (() => { const k = keys([fitb("exr-x", [7]), fitb("exr-x", [7])]);
               return k[0].key === k[1].key ? "égales" : "distinctes"; })(), "distinctes");

// --- aller-retour : ce qu'on a tapé revient, avec son verdict -----------------------------------
function store() {
  const m = new Map();
  return { setItem: (k, v) => m.set(k, String(v)), getItem: k => m.has(k) ? m.get(k) : null,
           removeItem: k => m.delete(k), size: () => m.size };
}
const p1 = fitb("exr-musee", [45], 0.1), p2 = fitb("exr-musee", [19], 0.1);
webex_store = store();
webex_page  = webex_page_key();
webex_list  = keys([p1, p2]);
type(p1, "45"); type(p2, "99");
webex_ready = true;
webex_save();

const n1 = fitb("exr-musee", [45], 0.1), n2 = fitb("exr-musee", [19], 0.1);
webex_ready = false;
webex_list  = keys([n1, n2]);
webex_restore();
check("la réponse juste revient",   n1.value + " " + n1.classList.list(), "45 webex-correct");
check("la fausse aussi",            n2.value + " " + n2.classList.list(), "99 webex-incorrect");

// une page sans stockage ne doit rien casser : c'est le cas Safari sur file://
webex_store = null; webex_ready = true;
check("sans stockage, aucune erreur",
      (() => { try { webex_save(); webex_restore(); webex_bar(); return "ok"; }
               catch (e) { return "exception : " + e.message; } })(), "ok");

// et une page vierge n'écrit rien plutôt qu'un objet vide
const v1 = fitb("exr-musee", [45], 0.1);
webex_store = store(); webex_list = keys([v1]); webex_ready = true;
webex_save();
check("page vierge, rien d'écrit", String(webex_store.size()), "0");

// --- l'état soumis d'une section ----------------------------------------------------------------
// Le rejeu est ORDONNÉ : check_func() lit l'étiquette du compteur, donc le compteur doit être
// rempli avant. Le compteur est rendu FIDÈLEMENT ici : tant qu'il est vide il n'a pas de <label>,
// et check_func() lève -- ce qui est exactement ce qui arrive dans un navigateur.
function soumise(exr, answers) {
  const q = field(answers, {tol: 0.1});
  const sc = section(exr, q);
  page(new El("body").add(sc));
  webex_page = webex_page_key();
  webex_list = webex_widgets();
  return { q: q, sec: sc };
}
let g = soumise("exr-soumis", [45]);
webex_store = store();
type(g.q, "45");
update_total_correct();
check_func.call(g.sec.btn);                                  // l'étudiant·e soumet
webex_ready = true;
webex_save();
check("section soumise", g.sec.classList.contains("unchecked") ? "unchecked" : "soumise", "soumise");

let h = soumise("exr-soumis", [45]);
webex_ready = false;
webex_restore();
check("... et rejouée au retour", h.sec.classList.contains("unchecked") ? "unchecked" : "soumise",
                                  "soumise");
check("... avec la réponse",      h.q.value, "45");

// une section dont la question a changé ne doit PAS revenir soumise
let k3 = soumise("exr-soumis", [46]);                        // la réponse attendue a été corrigée
webex_ready = false;
webex_restore();
check("question réécrite = section vierge",
      k3.sec.classList.contains("unchecked") ? "unchecked" : "soumise", "unchecked");

// LE CAS QUI REND L'ORDRE PORTEUR : une section soumise sans qu'aucune réponse ait été donnée --
// ce que fait quiconque clique « Soumettre » trop tôt. Rien n'est alors à réécrire, donc aucun
// gestionnaire ne rappelle le compteur, et rejouer la section avant de le remplir fait lever
// check_func() sur un compteur vide -- ce qui casse toute la fin du chargement.
let e = soumise("exr-vide", [45]);
webex_store = store(); webex_page = webex_page_key();
update_total_correct();                                      // ce que la passe de chargement fait
check_func.call(e.sec.btn);                                  // soumis, sans avoir rien tapé
webex_ready = true;
webex_save();

let e2 = soumise("exr-vide", [45]);
webex_ready = false;
check("section vide soumise, rejouée",
      (() => { try { webex_restore(); }
               catch (err) { return "lève : " + err.message; }
               return e2.sec.classList.contains("unchecked") ? "unchecked" : "soumise"; })(),
      "soumise");

// --- la barre : le bouton, et rien d'autre ------------------------------------------------------
const main = new El("main").add(section("exr-barre", field([1], {tol: 0.1})));
const body = new El("body").add(main);
main.insertBefore = function (node) { node.parentElement = this; this.kids.unshift(node); };
main.firstChild = null;
page(body);
global.document.querySelector = sel => sel === "main" ? main : null;
webex_store = store(); webex_list = webex_widgets();   /* la barre exige une question sur la page */
webex_bar();
check("la barre est posée",  String(main.kids.length), "2");
check("elle ne porte que le bouton", String(main.kids[0].kids.length), "1");
check("... avec son libellé", main.kids[0].kids[0].textContent, "⚠︎ Réinitialiser mes réponses");

// OÙ elle se pose. PANNE GARDÉE : une séance dit `pagetitle:` et porte son titre en H1 dans le
// corps ; Quarto écrivait alors, pour l'auteur seul, un en-tête SANS titre avant le corps -- et le
// bouton, ancré à cet en-tête, se retrouvait au-dessus du titre de la page.
function posee(...kids) {
  const m = new El("main").add(...kids, section("exr-pose", field([1], {tol: 0.1})));
  page(new El("body").add(m));
  global.document.querySelector = sel => sel === "main" ? m : null;
  webex_list = webex_widgets();
  webex_bar();
  const bar = m.getElementsByClassName("webex-reset-bar")[0];
  const p = bar.parentElement;
  return (p === m ? "main" : p.className || p.tag) + " après " +
         (p === m ? (p.kids[p.kids.indexOf(bar) - 1] || {}).tag || "rien" : "-");
}
const titre1 = () => new El("h1");
check("dans la ligne de l'auteur, sous le H1",
      posee(titre1(), new El("div", "txtheme-byline")), "txtheme-byline après -");
check("un en-tête sans titre n'est pas un repère",
      posee(new El("header", "", { id: "title-block-header" }), titre1()), "main après h1");
check("un en-tête titré en est un",
      posee(new El("header", "", { id: "title-block-header" }).add(new El("h1", "title")), titre1()),
      "main après header");

// --- et ce que le bouton fait : tout défaire SANS recharger --------------------------------------
// Un `location.reload()` perdrait le mode sombre : Quarto garde ce choix dans une variable, et non
// dans localStorage, dès que la page est ouverte comme un fichier -- ce qu'une séance est toujours.
const rq  = field([7], {tol: 0.1});
const rs  = section("exr-reset", rq);
const rbox = new El("div", "webex-box").add(rs);
const rvide = new El("div", "webex-box").add(section("exr-reset-vide", field([3], {tol: 0.1})));
const rbar = new El("main").add(rbox, rvide);
rbar.insertBefore = function (n) { n.parentElement = this; this.kids.unshift(n); };
rbar.firstChild = null;
page(new El("body").add(rbar));
global.document.querySelector = sel => sel === "main" ? rbar : null;
webex_store = store(); webex_page = webex_page_key(); webex_list = webex_widgets();
type(rq, "7");
update_total_correct();
check_func.call(rs.btn);                       // soumis, et juste : le bouton se désactive
webex_ready = true; webex_save();
check("avant la remise à zéro", String(webex_store.size()), "1");

// Les minuteries sont retenues ici et déclenchées à la main : le libellé « effacé » dure un moment.
const minuteries = [];
global.setTimeout = f => minuteries.push(f);
global.clearTimeout = () => {};
webex_bar();
const reset = rbar.kids[0].kids[0];
reset.onclick.call(reset);                     // premier clic : le bouton s'arme
check("armé, il le dit",            reset.dataset.state + "|" + reset.textContent, "armed|⚠︎ Confirmer");
reset.onclick.call(reset);                     // second : il efface
check("la réponse est effacée",     rq.value + "|" + rq.classList.list(), "|(aucune)");
check("la section est rouverte",    rs.classList.contains("unchecked") ? "ouverte" : "soumise",
                                    "ouverte");
check("le bouton se rallume",       rs.btn.attrs.disabled ? "éteint" : "rallumé", "rallumé");
check("le champ est dégelé",        rs.btn.parentElement === rs && !rq.attrs.disabled ? "libre" : "gelé",
                                    "libre");
check("le compteur repart de zéro", label(rs), "0 / 1 correct");
check("et le stockage est vide",    String(webex_store.size()), "0");
// L'effacement se VOIT : le bouton le dit un moment, et l'exercice répondu s'éclaire -- lui seul.
check("le bouton dit que c'est fait", reset.dataset.state + "|" + reset.textContent,
                                      "done|✓ Réponses effacées");
check("l'exercice répondu s'éclaire",      rbox.classList.contains("webex-just-reset") ? "oui" : "non", "oui");
check("... pas celui qui n'avait rien",    rvide.classList.contains("webex-just-reset") ? "oui" : "non", "non");
minuteries.splice(0).forEach(f => f());
check("puis le libellé revient",    reset.textContent, "⚠︎ Réinitialiser mes réponses");
check("... et l'éclair s'éteint",   rbox.classList.contains("webex-just-reset") ? "oui" : "non", "non");
// un bouton armé qui perd le focus se désarme ; le message « effacé », lui, ne s'efface pas au blur
reset.onclick.call(reset); reset.onblur.call(reset);
check("armé puis quitté : désarmé", reset.dataset.state + "|" + reset.textContent,
                                    "|⚠︎ Réinitialiser mes réponses");

// --- un tableau à plusieurs cases : chacune compte pour elle-même --------------------------------
// PANNE GARDÉE : le piège n'est pas le clic mais le COMPTAGE. Une enveloppe valant un point quel
// que soit le nombre de cases attendues, un tableau à trois bonnes cases plafonnait à « 1 / 1 » et
// disait « Bien joué ! » aux deux tiers du travail.
function cell(ok) {
  const c = new El("span", "webex-cell");
  c.dataset = { answer: ok ? "1" : "0" };
  return c;
}
const c1 = cell(true), c2 = cell(true), c3 = cell(true), c4 = cell(false);
const ctab = new El("div", "webex-clickcell").add(c1, c2, c3, c4);
const csec = section("exr-cases", ctab);
page(new El("body").add(csec));

update_total_correct();
check("trois cases à trouver",      label(csec),                        "0 / 3 correct");
clickcell_func.call(c1);
check("une trouvée sur trois",      label(csec),                        "1 / 3 correct");
clickcell_func.call(c4);
check("une fausse s'ajoute",        label(csec),                        "1 / 3 correct ; 1 incorrect");
clickcell_func.call(c4);
check("un second clic la retire",   label(csec),                        "1 / 3 correct");
check("et la case est nue",         c4.classList.list(),                "(aucune)");
clickcell_func.call(c2); clickcell_func.call(c3);
check("les trois font le compte",   label(csec),                        "3 / 3 correct");
check("une case voisine reste",     c1.classList.list(),                "webex-correct");

// une seule case attendue : c'est une question à une case à cocher, sans branche particulière
const cu1 = cell(true), cu2 = cell(false);
const usec = section("exr-une", new El("div", "webex-clickcell").add(cu1, cu2));
page(new El("body").add(usec));
update_total_correct();
clickcell_func.call(cu1);
check("une seule case à trouver",   label(usec),                        "1 / 1 correct");

// la mémoire retient LA LISTE des cases choisies, et la rejoue
const cm1 = cell(true), cm2 = cell(true), cm3 = cell(false);
const msec = section("exr-memo", new El("div", "webex-clickcell").add(cm1, cm2, cm3));
page(new El("body").add(msec));
webex_store = store(); webex_page = webex_page_key(); webex_list = webex_widgets();
clickcell_func.call(cm1); clickcell_func.call(cm3);
webex_save();

const cn1 = cell(true), cn2 = cell(true), cn3 = cell(false);
const nsec = section("exr-memo", new El("div", "webex-clickcell").add(cn1, cn2, cn3));
page(new El("body").add(nsec));
webex_list = webex_widgets(); webex_restore();
check("les deux cases reviennent",  cn1.classList.list() + "|" + cn2.classList.list() + "|" +
                                    cn3.classList.list(),
                                    "webex-correct|(aucune)|webex-incorrect");

// --- un plan factoriel à cliquer : le compte « n / k choisis » sous le graphique ------------------
// PANNE GARDÉE : le compte vit dans `data-choisis`, que webex.css écrit sous le plan ; s'il n'est pas
// recalculé à chaque clic, le plan annonce « 0 / 3 choisis » sous trois anneaux pleins.
const pc1 = cell(true), pc2 = cell(false), pc3 = cell(true);
const plan = new El("div", "webex-clickcell webex-plan").add(pc1, pc2, pc3);
plan.dataset.cells = "2";
const psec = section("exr-plan", plan);
page(new El("body").add(psec));
update_total_correct();
check("un plan sans choix",         String(plan.dataset.choisis),       "0");
clickcell_func.call(pc1); clickcell_func.call(pc2);
check("deux points choisis",        String(plan.dataset.choisis),       "2");
check("le verdict est celui d'un tableau", label(psec),                 "1 / 2 correct ; 1 incorrect");
clickcell_func.call(pc2);
check("un second clic le retire",   String(plan.dataset.choisis),       "1");
check("le compte n'est pas complet",  plan.dataset.complet,               "0");
clickcell_func.call(pc3);
check("deux sur deux : complet",    plan.dataset.complet,               "1");
clickcell_func.call(pc2);
check("un de trop : signalé",       plan.dataset.complet,               "2");

// --- une zone de profils : plusieurs points justes, un seul à choisir ----------------------------
// PANNE GARDÉE : au bout d'un axe, trois profils quasi ex æquo sont tous justes (data-answer="1"),
// et la question en demande un (data-cells="1"). Compter les justes ferait « 1 / 3 correct » à qui
// a bien répondu ; en accepter deux ferait « 2 / 1 ». Et le meilleur ne se montre qu'à qui a juste.
const zc1 = cell(true), zc2 = cell(true), zc3 = cell(true), zc4 = cell(false);
const zone = new El("div", "webex-clickcell webex-plan").add(zc1, zc2, zc3, zc4);
zone.dataset.cells = "1"; zone.dataset.zone = "1";
const zsec = section("exr-zone", zone);
page(new El("body").add(zsec));
update_total_correct();
check("une zone : un seul à trouver",       label(zsec),                "0 / 1 correct");
clickcell_func.call(zc2);
check("n'importe lequel de la zone",        label(zsec),                "1 / 1 correct");
check("la zone est juste",                  zone.dataset.juste,          "1");
clickcell_func.call(zc3);
check("deux de la zone : un de trop",       label(zsec),                "1 / 1 correct ; 1 incorrect");
check("et elle n'est plus juste",           zone.dataset.juste,          "0");
clickcell_func.call(zc3); clickcell_func.call(zc4);
check("hors de la zone : faux",             label(zsec),                "1 / 1 correct ; 1 incorrect");
check("un faux en plus : pas juste",        zone.dataset.juste,          "0");

// --- un tableau à cliquer : le même compte, sous le tableau -----------------------------------------
// PANNE GARDÉE : la consigne dit combien de cases choisir, et la pastille tient le compte ; si
// update_total_correct() ne visait que les plans, un tableau resterait à « / 2 choisis », sans nombre.
const tc1 = cell(true), tc2 = cell(true), tc3 = cell(false);
const tableau = new El("div", "webex-clickcell").add(tc1, tc2, tc3);
tableau.dataset.cells = "2";
page(new El("body").add(section("exr-tableau-compte", tableau)));
update_total_correct();
check("un tableau sans choix",       String(tableau.dataset.choisis),    "0");
clickcell_func.call(tc1); clickcell_func.call(tc3);
check("deux cases choisies",         String(tableau.dataset.choisis),    "2");
check("deux sur deux : complet",     tableau.dataset.complet,            "1");

// --- le compte des exercices terminés ------------------------------------------------------------
// PANNE GARDÉE, deux fois. (1) L'unité est l'exercice NUMÉROTÉ : le filtre Lua enveloppe le div qui
// porte l'identifiant dans une boîte anonyme, donc une boîte compte si elle contient un `exr-`, et
// un `::: encadre` de premier niveau n'en contient pas. (2) Terminé veut dire « Bien joué ! » dans
// toutes ses sections, pas « soumis » : un exercice rendu avec une faute est à refaire, pas fini.
function boxed(exr, ...secs) {
  const b = new El("div", "webex-box");
  if (exr) b.add(new El("div", "", { id: exr }));
  return b.add(...secs);
}
const soumettre = (sec, champ, valeur) => {
  type(champ, valeur); update_total_correct(); check_func.call(sec.btn);
};

const g1 = field([1], {tol: 0.1}), g2 = field([1], {tol: 0.1});
const bx1 = section("exr-p1", g1), bx2 = section("exr-p2", g2);
page(new El("body").add(boxed("exr-p1", bx1), boxed("exr-p2", bx2),
                        boxed("exr-vide", new El("p")),
                        boxed(null, section("encadre", field([1], {tol: 0.1})))));
update_total_correct();
check("rien de fait sur deux",       webex_progress().join("/"),        "0/2");
soumettre(bx1, g1, "1");
check("un exercice réussi",          webex_progress().join("/"),        "1/2");
soumettre(bx2, g2, "9");
check("« Réessayer » ne compte pas",  webex_progress().join("/"),       "1/2");
check_func.call(bx2.btn);                                   /* rouvrir la section */
soumettre(bx2, g2, "1");
check("une fois juste, il compte",   webex_progress().join("/"),        "2/2");

// une boîte à deux parties n'est finie qu'une fois les DEUX réussies
const h1 = field([1], {tol: 0.1}), h2 = field([1], {tol: 0.1});
const bq1 = section("exr-q-a", h1), bq2 = section("exr-q-b", h2);
page(new El("body").add(boxed("exr-q", bq1, bq2)));
update_total_correct();
soumettre(bq1, h1, "1");
check("une partie sur deux",         webex_progress().join("/"),        "0/1");
soumettre(bq2, h2, "1");
check("les deux parties",            webex_progress().join("/"),        "1/1");

// LE BONUS SE COMPTE À PART. Un exercice sous un titre `{.bonus}` -- pandoc porte la classe sur la
// <section> qui englobe tout jusqu'au titre suivant, sous-parties comprises -- n'entre que dans le
// second compteur : compté avec le cœur, il rendrait le total du cœur hors d'atteinte.
const marge = () => { const m = new El("nav"); m.setAttribute("id", "quarto-margin-sidebar"); return m; };
const lu = m => m.getElementsByClassName("webex-progress")
                 .map(b => b.kids.map(k => k.className + " " + k.textContent).join(" | ")).join(" || ");
const k1 = field([1], {tol: 0.1}), k2 = field([1], {tol: 0.1});
const bk1 = section("exr-coeur", k1), bk2 = section("exr-extra", k2);
const mk = marge();
page(new El("body").add(mk, boxed("exr-coeur", bk1),
     new El("section", "level2 unnumbered bonus").add(
       new El("section", "level3").add(boxed("exr-extra", bk2)))));
update_total_correct();
check("le cœur, sans le bonus",      webex_progress().join("/"),        "0/1");
check("le bonus, à part",            webex_progress(true).join("/"),    "0/1");
soumettre(bk2, k2, "1");
check("un bonus fait, le cœur non",  webex_progress().join("/") + " " + webex_progress(true).join("/"),
                                                                        "0/1 1/1");
check("une boîte, deux lignes",      lu(mk),
      "webex-progress-main Exercices terminés : 0/1 | webex-progress-bonus Exercices bonus : 1/1");
const ms = marge();
page(new El("body").add(ms, boxed("exr-seul", section("exr-seul", field([1], {tol: 0.1})))));
update_total_correct();
check("sans bonus, une seule ligne", lu(ms),     "webex-progress-main Exercices terminés : 0/1");
// `webex-progress: false` dans le YAML : le filtre pose une <meta>, et la boîte n'est jamais bâtie.
const mo = marge();
page(new El("body").add(new El("meta", "", { name: "webex-progress", content: "false" }), mo,
                        boxed("exr-sans", section("exr-sans", field([1], {tol: 0.1})))));
update_total_correct();
check("compteur retiré par le YAML",  lu(mo) || "(aucune boîte)",          "(aucune boîte)");

// DANS UN LIVRE, LE COMPTE EST CELUI DU CHAPITRE. La boîte va sous la colonne du livre -- où
// txtheme range aussi la table de la page --, jamais dans la marge ; la ligne principale dit le
// numéro du chapitre, qu'on ne la lise pas comme le compte du livre entier. Une page sans numéro
// (l'index, une annexe) garde le libellé ordinaire.
LABELS["--webex-progress-section"] = '"Exercices section {n} :"';
const livre = n => {
  const side = new El("nav"); side.setAttribute("id", "quarto-sidebar");
  const menu = new El("div", "sidebar-menu-container");
  const head = new El("header"); head.setAttribute("id", "title-block-header");
  if (n) head.add(new El("span", "chapter-number", { textContent: n }));
  return { side: side.add(menu), menu, head };
};
const lv = livre("2"), mlv = marge();
page(new El("body").add(lv.side, mlv, lv.head,
                        boxed("exr-livre", section("exr-livre", field([1], {tol: 0.1})))));
update_total_correct();
check("livre : sous la colonne du livre", lu(lv.menu), "webex-progress-main Exercices section 2 : 0/1");
check("livre : rien dans la marge",       lu(mlv) || "(aucune boîte)",  "(aucune boîte)");
const li = livre(null);
page(new El("body").add(li.side, li.head,
                        boxed("exr-index", section("exr-index", field([1], {tol: 0.1})))));
update_total_correct();
check("livre, page sans numéro",          lu(li.menu), "webex-progress-main Exercices terminés : 0/1");

// UNE SOUMISSION VIDE NE FAIT RIEN. Un clic sur « Soumettre » quand AUCUNE question de la section
// n'a de réponse laisse la section ouverte, et le bouton ne fait que secouer ; une réponse, d'un
// type quelconque, suffit à soumettre. Le rejeu et l'effacement appellent check_func() sans
// événement : une section enregistrée soumise à vide doit revenir soumise.
const clic = { type: "click" };
const ouverte = s => s.classList.contains("unchecked") ? "ouverte" : "soumise";
const vf = field([45], {tol: 0.1});
const vm = new El("select", "webex-select", { selectedIndex: 0 });
const vr = new El("input", "", { type: "radio", checked: false });
const vt = new El("textarea", "", { value: "   " });
let vs = page(new El("body").add(section("exr-vierge", vf, vm, vr, vt))).kids[0];
update_total_correct();
check_func.call(vs.btn, clic);
check("clic, tout vide : rien",        ouverte(vs),                                  "ouverte");
check("... le bouton secoue",          vs.btn.classList.contains("webex-nudge") ? "oui" : "non", "oui");
check("... sans changer de mot",       vs.btn.innerHTML,                             "");
vr.checked = true;
check_func.call(vs.btn, clic);
check("un bouton radio suffit",        ouverte(vs),                                  "soumise");

const wm = new El("select", "webex-select", { selectedIndex: 2 });
let ws = page(new El("body").add(section("exr-menu", field([1], {tol: 0.1}), wm))).kids[0];
update_total_correct();
check_func.call(ws.btn, clic);
check("un menu choisi suffit",         ouverte(ws),                                  "soumise");

const xt = new El("textarea", "", { value: "Une hypothèse." });
let xs = page(new El("body").add(section("exr-texte", xt))).kids[0];
update_total_correct();
check_func.call(xs.btn, clic);
check("une phrase écrite suffit",      ouverte(xs),                                  "soumise");

let ys = page(new El("body").add(section("exr-rejeu", field([1], {tol: 0.1})))).kids[0];
update_total_correct();
check_func.call(ys.btn);
check("le rejeu soumet même à vide",   ouverte(ys),                                  "soumise");

// --- un bloc de code à trous : copier ce qui a été tapé -----------------------------------------
// Le DOM que Quarto 1.10 bâtit autour d'un bloc : l'échafaudage porte le bloc ET le bouton, et
// ClipboardJS copie `innerText`, qui ne contient jamais la valeur d'un <input>.
const copies = [];
global.window.ClipboardJS = { copy: t => { copies.push(t); return t; } };
function bloc(...ligne) {
  const code = new El("code", "sourceCode r").add(...ligne);
  const pre  = new El("pre", "sourceCode r code-with-copy").add(code);
  const btn  = new El("button", "code-copy-button").add(new El("i", "bi"));
  const scaf = new El("div", "code-copy-outer-scaffold").add(new El("div", "sourceCode webex-blanks").add(pre), btn);
  return { scaf, btn, code };
}
function clic_copie(target) {
  const ev = { target, stopped: false, prevented: false,
               stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } };
  webex_copy_code(ev);
  return ev;
}
const t1 = field(["c(A, B)"], {code: true}), t2 = field(['"row"'], {code: true});
const bt = bloc(new Txt("tab(d, "), t1, new Txt(", pct = "), t2, new Txt(")\n"),
                new El("span", "fu").add(new Txt("f")), new Txt("(x)"));
t1.value = "c(A, B)";
check("le code avec ce qui est tapé",   webex_code_text(bt.code), "tab(d, c(A, B), pct = )\nf(x)");
t2.value = "'row'";
let ev = clic_copie(bt.btn.kids[0]);                              // le clic tombe sur l'icône
check("la copie porte les valeurs",      copies[copies.length - 1] || "(rien)",
                                         "tab(d, c(A, B), pct = 'row')\nf(x)");
check("... et Quarto n'en voit rien",    ev.stopped && ev.prevented ? "arrêté" : "passé", "arrêté");
check("... le bouton dit « copié »",     bt.btn.classList.contains("code-copy-button-checked") &&
                                         bt.btn.blurred ? "coché" : "rien", "coché");
const sans = bloc(new Txt("x <- 1"));
const avant_copie = copies.length;
ev = clic_copie(sans.btn);
check("un bloc sans trou : Quarto copie", ev.stopped || copies.length !== avant_copie ? "intercepté" : "laissé",
                                          "laissé");
check("un autre clic : rien",            (clic_copie(new El("p")), copies.length === avant_copie) ? "rien" : "copié",
                                         "rien");

// Un champ dans un <pre> est une question comme une autre : comptée, gelée, rendue par « Réessayer ».
const tp = field(["c(A, B)"], {code: true});
const bp = bloc(new Txt("tab(d, "), tp, new Txt(")"));
const sp = section("exr-bloc", bp.scaf);
page(new El("body").add(sp));
update_total_correct();
check("le trou compte dans sa section",  label(sp), "0 / 1 correct");
type(tp, "c(A,B)");
check("... juste, espaces ignorés",      label(sp), "1 / 1 correct");
check_func.call(sp.btn);
check("... et gelé à la soumission",     gele(tp), "gelé");
check_func.call(sp.btn);
check("... rendu par « Réessayer »",     gele(tp), "libre");

// --- la zone de texte : jamais gelée, son compteur, et la correction qui l'attend ---------------
// Le bilan de la séance 3 de L3 : après « Bien joué ! », la classe ne pouvait plus écrire la
// réécriture demandée juste après le menu, et une section toute juste n'a pas de « Réessayer ».
const tm = new El("select", "webex-select");
const tt = new El("textarea");
const ts = page(new El("body").add(section("exr-reecrire", tm, tt))).kids[0];
tm.value = "answer"; select_func.call(tm);
check_func.call(ts.btn);
check("après « Bien joué ! » le menu est gelé", gele(tm), "gelé");
check("... la zone de texte reste libre",       gele(tt), "libre");

// textbox(mots = 10) : un compteur, et la correction qui suit fermée sous le seuil
const wt  = new El("textarea", "", { dataset: { mots: "10" } });
const wf  = new El("form").add(wt);
const wb  = new El("button", "", { textContent: "Une correction possible" });
const wc  = new El("div", "webex-solution webex-unlocked").add(wb);
const wbox = new El("div", "", { id: "exr-mots" }).add(new El("p"), wf, new El("p"), wc);
page(new El("body").add(wbox));
webex_textboxes();
const compte = () => wf.kids.find(k => k.classList.contains("webex-mots")).textContent;
check("le compteur part de zéro",           compte(), "0 mot");
check("la correction attend",               wb.attrs.disabled ? "fermée" : "ouvrable", "fermée");
check("... sous son propre nom, grisée",     wb.textContent, "Une correction possible");
check("l'invitation dit ce qui l'ouvre",    wt.attrs.placeholder, "Rédiger sa réponse pour débloquer la correction possible.");
wt.value = "35 % des hommes"; wt.oninput();
check("quatre mots comptés",                compte(), "4 mots");
check("toujours fermée sous le seuil",      wb.attrs.disabled ? "fermée" : "ouvrable", "fermée");
wt.value = "35 % des hommes contre 7 % des femmes écoutent du sport"; wt.oninput();
check("au seuil, elle s'ouvre",             wb.attrs.disabled ? "fermée" : "ouvrable", "ouvrable");
check("... sous son propre nom",            wb.textContent, "Une correction possible");
wc.classList.add("open");
wt.value = ""; wt.oninput();
check("ouverte, elle ne se referme pas",    wb.attrs.disabled ? "fermée" : "ouvrable", "ouvrable");

// la correction d'une autre question n'est pas retenue en otage : un titre passe avant elle
const xt2 = new El("textarea", "", { dataset: { mots: "10" } });
const xb2 = new El("button", "", { textContent: "Une correction possible" });
page(new El("body").add(new El("div", "", { id: "exr-loin" }).add(
  new El("form").add(xt2), new El("h6"), new El("div", "webex-solution webex-unlocked").add(xb2))));
webex_textboxes();
check("une correction au-delà d'un titre reste libre", xb2.attrs.disabled ? "fermée" : "ouvrable", "ouvrable");
check("... et la zone garde son invitation",   xt2.attrs.placeholder === undefined ? "inchangée" : "changée", "inchangée");

// choisir puis dire pourquoi : sans correction derrière elle, la zone retient « Soumettre »
const pqm = new El("select", "webex-select");
const pqt = new El("textarea", "", { dataset: { mots: "5" } });
const pqs = section("exr-pourquoi", pqm, new El("form").add(pqt));
page(new El("body").add(pqs));
webex_textboxes();
const soumis = () => pqs.btn.attrs.disabled ? "fermé" : "actif";
check("« Soumettre » attend les mots",      soumis(), "fermé");
check("... et l'invitation le dit",         pqt.attrs.placeholder, "Rédiger sa réponse pour débloquer la correction possible.");
pqt.value = "il dit le résultat"; pqt.oninput();
check("quatre mots : toujours fermé",       soumis(), "fermé");
pqt.value = "il dit le résultat d'abord"; pqt.oninput();
check("cinq mots : « Soumettre » s'active", soumis(), "actif");
pqm.value = "faux"; select_func.call(pqm);
check_func.call(pqs.btn);
check("soumis faux : « Réessayer » actif",  soumis(), "actif");
pqt.value = ""; pqt.oninput();
check("... même la zone vidée",             soumis(), "actif");
check_func.call(pqs.btn);
check("rouverte et vide, il attend",        soumis(), "fermé");
pqt.value = "il dit le résultat d'abord"; pqt.oninput();
webex_clear();
check("tout effacer : il attend de nouveau", soumis(), "fermé");

// une invitation écrite par l'auteur n'est pas remplacée
const zt = new El("textarea", "", { dataset: { mots: "5" },
                                    attrs: { placeholder: "Pourquoi cet extrait ?", "data-webex-ph": "1" } });
const zs = section("exr-invitation", new El("select", "webex-select"), new El("form").add(zt));
page(new El("body").add(zs));
webex_textboxes();
check("l'invitation de l'auteur reste",     zt.attrs.placeholder, "Pourquoi cet extrait ?");
check("... et le verrou tient",             zs.btn.attrs.disabled ? "fermé" : "actif", "fermé");

// sans `mots`, ni compteur ni attente
const nt = new El("textarea");
const nf = new El("form").add(nt);
const nb = new El("button", "", { textContent: "Une correction possible" });
page(new El("body").add(new El("div", "", { id: "exr-sans" }).add(
  nf, new El("div", "webex-solution webex-unlocked").add(nb))));
webex_textboxes();
check("sans seuil, aucun compteur",  nf.kids.some(k => k.classList.contains("webex-mots")) ? "oui" : "non", "non");
check("... et la correction libre",  nb.attrs.disabled ? "fermée" : "ouvrable", "ouvrable");

let bad = 0;
for (const [ok, lab, got, want] of R) {
  if (ok === "✗") bad++;
  out(`${ok} ${lab.padEnd(34)} → ${got}${ok === "✗" ? `   (attendu : ${want})` : ""}`);
}
out(`\n${R.length - bad}/${R.length} vérifications passent`);
process.exit(bad ? 1 : 0);
