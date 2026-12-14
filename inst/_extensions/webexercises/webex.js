/* PURPOSE: bind the webexercises widgets -- fill-in-the-blank, select, radio, checkbox, clickable
 *   table cell, the hidden-solution toggle and the check/try-again cycle -- to the markup the R
 *   functions write.
 *   It also REMEMBERS: what the reader typed and which sections they submitted go to localStorage,
 *   and come back on the next visit (see the section "remembering the answers").
 *   And it COPIES a code block with blanks as the reader filled it in (see "copying a code block").
 *   A written answer is never frozen; with `textbox(mots = n)` it counts its words and keeps the
 *   correction that follows it shut until it holds n (see "a written answer").
 *   An option written with a diagnostic sublist shows it after "Soumettre" -- in CSS alone.
 * KEY CONSTRAINTS: four invariants, each stated where it is enforced --
 *   - a widget wears webex-correct OR webex-incorrect, never both (see set_answer_state);
 *   - a question belongs to the NEAREST enclosing .webex-check, and a widget inside a solution is
 *     no one's question (see webex_owned, which the counter, the freeze and the store all use);
 *   - a widget type counts in the score only if it has a term in `total` (see update_total_correct);
 *   - an answer is remembered under what its question SAYS, never under its position (webex_widgets).
 * ROLE: shipped three ways from this one file: as an HTML DEPENDENCY by the Quarto extension
 *   (_extensions/webexercises), and as an `after_body` include by webexercises_default() and
 *   webexercises_default2(), which wrap it in <script> at render time.
 * WARNING: PLAIN JAVASCRIPT, no <script> wrapper. The wrapper used to be part of the file because
 *   rmarkdown's `after_body` takes raw HTML; an HTML dependency takes a script FILE, and a wrapped
 *   one would be a syntax error on the first line. R/webexercises_default.R adds it back. */

/* WHAT A SECTION OWNS -- the one rule three different jobs need, so it is written once.
 *
 * A question belongs to the NEAREST enclosing `.webex-check`, and nothing living inside a
 * `.webex-solution` is a question at all. Both halves guard a silent wrong answer:
 *   - the courses write an exercise as an enclosing block with two or three parts submitted one
 *     after the other, so an outer section that also has a question of its own was counting its
 *     children's widgets as well -- "0 / 2 correct" on an énoncé that asks nothing, a button that
 *     can never be satisfied, and, on "Réessayer", every field of an already-submitted child part
 *     handed back to the reader;
 *   - a widget shown inside a worked answer is an illustration, and counting it would put a score
 *     out of reach.
 * `getElementsByClassName` descends to any depth, which is why neither held before.               */
function webex_owned(section, sel) {
  var all = section.querySelectorAll(sel), out = [], i;
  for (i = 0; i < all.length; i++) {
    if (all[i].closest(".webex-check") !== section) continue;
    if (all[i].closest(".webex-solution") !== null)  continue;
    out.push(all[i]);
  }
  return out;
}

/* update total correct if #webex-total_correct exists
 * WARNING: `total` below is THE coupling point of this file. A widget type missing from that sum
 * never enters the score, so its section can never reach "all correct": its button never turns
 * into "Well done !" and stays on "Try again" whatever the reader does. Adding a widget means
 * adding its term there -- one line, and there is no other place to touch. The shapes differ on
 * purpose: a field, a select, a radiogroup and a clickable table each count ONE (the container is
 * the question), while a checkbox question and a clickable table count one per EXPECTED answer.
 * ⚠ A clickable table used to count ONE whatever it asked: a table with three right cells
 * capped at "1 / 1" and said "Well done !" two thirds of the way through.                    */
update_total_correct = function() {
  console.log("webex: update total_correct");

  var t = document.getElementsByClassName("webex-total_correct");
  for (var i = 0; i < t.length; i++) {
    /* NOT `parentElement`: the counter is placed among the questions it counts, so its parent may
     * be any block of the exercise. Its SECTION is the nearest enclosing one, always. */
    var p = t[i].closest(".webex-check");
    var own = function (sel) { return webex_owned(p, sel).length; };

    var correct     = own(".webex-correct");
    var incorrect   = own(".webex-incorrect");
    var solvemes    = own(".webex-solveme");
    var radiogroups = own(".webex-radiogroup");
    var selects     = own(".webex-select");
    /* one per cell to find -- and `dataset` rather than an attribute selector, which the
       DOM the js test harness stands up does not resolve */
    var groups = webex_owned(p, ".webex-clickcell"), clickcells = 0, g, n, cells;
    for (g = 0; g < groups.length; g++) {
      cells = groups[g].getElementsByClassName("webex-cell");
      n = 0;
      /* A ZONE (`data-zone`, the answer profiles of click_plan()): more cells are right than are to
       * be chosen -- any of the near-ties at the end of an axis. The question asks `data-cells` of
       * them, and a right cell chosen beyond that count is an error, not a second point. */
      if (groups[g].dataset.zone) {
        var k = Number(groups[g].dataset.cells), ok = 0;
        for (var z = 0; z < cells.length; z++) if (cells[z].classList.contains("webex-correct")) ok++;
        clickcells += k;
        if (ok > k) { correct -= ok - k; incorrect += ok - k; }
        continue;
      }
      for (var m = 0; m < cells.length; m++) if (cells[m].dataset.answer === "1") n++;
      clickcells += n > 0 ? n : 1;
    }

    var checkboxes = webex_owned(p, ".webex-checkbox");
    var checkboxes_answers = 0;
    for (var j = 0; j < checkboxes.length; j++) {
      var cbinputs = checkboxes[j].querySelectorAll("label input");
      for (var k = 0; k < cbinputs.length; k++) {
        if (cbinputs[k].value == "answer") {
          checkboxes_answers = checkboxes_answers + 1;
        }
      }
    }

    var total = solvemes + radiogroups + selects + clickcells + checkboxes_answers;
    var score = correct + " / " + total + " correct";

    if (correct == total && incorrect == 0) {
      t[i].innerHTML = "<label class='webex-check_all_correct'>" + score + "</label>";
    } else if (incorrect == 0) {
      t[i].innerHTML = "<label class='webex-check_incorrect'>" + score + "</label>";
    } else {
      t[i].innerHTML = "<label class='webex-check_incorrect'>" + score + " ; " + incorrect +
        " incorrect</label>";
    }
  }

  /* A clickable table or factorial plane says how many cells or points are chosen, under it
   * (webex.css, `.webex-clickcell[data-cells]::after`): every click, restore and reset ends here,
   * so the count cannot lag behind the rings. */
  var plans = document.getElementsByClassName("webex-clickcell");
  for (var q = 0; q < plans.length; q++) {
    if (!plans[q].dataset.cells) continue;
    var pts = plans[q].getElementsByClassName("webex-cell"), nb = 0, nbok = 0;
    for (var r = 0; r < pts.length; r++) {
      if (pts[r].classList.contains("webex-correct")) nbok++;
      if (pts[r].classList.contains("webex-correct") ||
          pts[r].classList.contains("webex-incorrect")) nb++;
    }
    plans[q].dataset.choisis = nb;
    /* a zone answered right: once submitted, webex.css shows the best of the zone beside the
     * reader's choice (`data-meilleur`) -- shown only then, so that "Réessayer" never copies it */
    if (plans[q].dataset.zone)
      plans[q].dataset.juste = nb === nbok && nbok === Number(plans[q].dataset.cells) ? "1" : "0";
    /* "1" the count is reached, "2" it is passed: the pill turns gold, or red */
    plans[q].dataset.complet = nb === Number(plans[q].dataset.cells) ? "1" :
      nb > Number(plans[q].dataset.cells) ? "2" : "0";
    var rel = plans[q].getElementsByClassName("tx-relais");
    for (var w = 0; w < rel.length; w++) if (rel[w]._cible) {
      rel[w].classList.toggle("tx-ok",   rel[w]._cible.classList.contains("webex-correct"));
      rel[w].classList.toggle("tx-faux", rel[w]._cible.classList.contains("webex-incorrect"));
    }
  }

  /* Every verdict handler ends here, so this one line is the whole of the saving: a widget type
   * added to `total` above is remembered too, with nothing else to touch. It is inert until the
   * restore has run (webex_ready), or the setup pass would store a page full of blanks. */
  webex_save();
  webex_progress_render();
}

/* webex-solution button toggling function
 * The button says whether it is open, because nothing else does: a folded solution is a block
 * clipped by `height` and `overflow`, which no assistive technology can see as folded. The text
 * stays in the document on purpose -- Ctrl+F still finds a correction, and nobody here is
 * graded. */
b_func = function() {
  console.log("webex: toggle hide");

  var open = this.parentElement.classList.toggle("open");
  this.setAttribute("aria-expanded", open ? "true" : "false");
}

/* WHERE THE BUTTON GOES: right after the questions it owns, that is, BEFORE the first thing that
 * appears when it is pressed -- a folded answer, or a part that is submitted on its own.
 * Appending it at the very end of the section put it under both: an exercise made of a table plus
 * a boxed question showed two identical buttons stacked at the bottom, the table's one furthest
 * from the table, and pressing a button revealed the answer ABOVE it, so the button dropped away
 * from under the reader's own cursor. A `::: correction` is skipped -- it is open already, so
 * nothing about it moves.
 * WARNING: the button may therefore land anywhere inside the section, which is why nothing reads
 * its `parentElement` to find the section. `closest(".webex-check")` is what does.              */
/* Whether a section holds no answer at all. Same ownership rule as everywhere else (webex_owned):
 * a child part's fields and a widget shown inside a solution are not this section's questions.
 * A clickable table counts as answered once one of its cells is chosen. */
function webex_blank(section) {
  var fields = webex_owned(section, "input, select, textarea"), cells, i, f;
  for (i = 0; i < fields.length; i++) {
    f = fields[i];
    if (f.type === "radio" || f.type === "checkbox") { if (f.checked) return false; }
    else if (f.tagName === "SELECT") { if (f.selectedIndex > 0) return false; }
    else if (String(f.value || "").trim() !== "") return false;
  }
  cells = webex_owned(section, ".webex-cell");
  for (i = 0; i < cells.length; i++)
    if (cells[i].classList.contains("webex-correct") ||
        cells[i].classList.contains("webex-incorrect")) return false;
  return true;
}

function webex_place(section, btn, spn) {
  var mark = section.querySelector(".webex-check, .webex-solution:not(.webex-unlocked)");
  var host = mark ? mark.parentElement : section;
  host.insertBefore(btn, mark || null);
  host.insertBefore(spn, mark || null);
}

/* Submitting a section, and taking it back.
 *
 * WARNING: everything the reader answered with is frozen, not only the `<input>`s. An inline
 * `mcq()` is a `<select>` and a clickable cell is a `<span>` with a tab stop of its own -- both
 * stayed changeable after "Soumettre", so the verdict on screen could stop describing what was on
 * the page. `webex_owned` keeps the freeze to THIS section: a part submitted on its own must not be
 * handed back by its parent's "Réessayer".
 * WARNING: a `<textarea>` is NEVER frozen -- not on "Soumettre", not on "Bien joué !". It carries no
 * verdict for the freeze to protect, and the courses ask for a rewrite right after a menu, in the
 * same section: frozen, the box refused the very sentence the exercise had just asked for, and an
 * all-correct section gave no "Réessayer" to get it back (bilan of L3, séance 3).               */
check_func = function(evt) {
  console.log("webex: check answers");

  var section = this.closest(".webex-check");
  var cl = section.classList;

  /* An EMPTY submission does nothing: the button keeps its look and its word, and only nudges.
   * Submitting reveals the section's folded solution, and a solution read before any attempt is
   * a worked example, not an answer to check -- the reader would go on to "Réessayer" with the
   * answer already in mind. "Empty" means EVERY question of the section is blank: one field
   * filled is an attempt, and a partial attempt submits as before.
   * WARNING: only a CLICK is refused (`evt` is set). webex_restore() and webex_clear() call this
   * function directly to replay or undo a state, and a section stored as submitted while blank
   * must still come back submitted. */
  if (evt && cl.contains("unchecked") && webex_blank(section)) {
    this.classList.remove("webex-nudge");
    void this.offsetWidth;           /* restart the animation when the click is repeated */
    this.classList.add("webex-nudge");
    return;
  }

  var css = window.getComputedStyle(document.documentElement);
  var str = function (n) { return css.getPropertyValue(n).replace(/"/g, ''); };
  var sh_answers = str('--show_answers'), try_again = str('--try_again'), wldone = str('--welldone');
  var label = this.nextSibling.getElementsByTagName("label")[0];
  var all_correct = label.classList;
  var say = webex_owned(section, ".webex-say")[0];
  var fields = webex_owned(section, "input, select");      /* never a textarea: see above */
  var cells  = webex_owned(section, ".webex-cell");
  var i;

  if (cl.contains('unchecked')) {
    cl.remove("unchecked");

    if ( all_correct.contains('webex-check_all_correct') ) {
      this.innerHTML = wldone;
      this.classList.add("webex-done");
      this.setAttribute("disabled", true);

    } else {
      this.innerHTML = try_again;
      this.classList.remove("webex-done");
      this.removeAttribute("disabled");   /* "Réessayer" is never held by a box's gate */
    }

    for (i = 0; i < fields.length; i++) fields[i].setAttribute("disabled", true);
    for (i = 0; i < cells.length;  i++) {
      cells[i].setAttribute("tabindex", "-1");
      cells[i].setAttribute("aria-disabled", "true");
    }

  } else {
    cl.add("unchecked");
    this.innerHTML = sh_answers;
    this.classList.remove("webex-done");

    for (i = 0; i < fields.length; i++) fields[i].removeAttribute("disabled");
    for (i = 0; i < cells.length;  i++) {
      cells[i].setAttribute("tabindex", "0");
      cells[i].removeAttribute("aria-disabled");
    }
  }

  /* the score first, then what the button now says -- the two things the eye reads at a glance
   * and an ear was told nothing about */
  if (say) say.textContent = cl.contains("unchecked") ? this.textContent
                                                      : label.textContent + " — " + this.textContent;

  /* reopened: a box that gates this "Soumettre" holds it again if it is short of its words */
  var boxes = webex_owned(section, "textarea");
  if (cl.contains("unchecked")) for (i = 0; i < boxes.length; i++) webex_text_update(boxes[i]);

  webex_save();      /* submitting is the one state change that never reaches the counter */
  webex_progress_render();
}




/* WARNING: `webex-correct` and `webex-incorrect` are EXCLUSIVE, and no verdict may leave a widget
 * wearing both -- update_total_correct() counts the two classes separately, so an answer carrying
 * both scores as correct AND incorrect at once: its section prints "5 / 6 correct ; 1 incorrect"
 * and its button stays on "Try again" for good, whatever the reader types. The tolerance and the
 * regex branches used to do exactly that, adding one class without taking the other back off.
 * Every verdict in this file now goes through this one function. */
function set_answer_state(cl, correct) {
  cl.toggle("webex-correct", correct);
  cl.toggle("webex-incorrect", !correct);
}

/* The number a reader typed, or NaN when what they typed is not one. The WHOLE string has to be
 * read: a leading-digits parse takes "1/2.41" for 1 and would accept it for any answer near 1.
 * A decimal COMMA counts as a decimal point -- it is what a French keyboard types -- and a
 * trailing % is dropped.
 * "1/2.41" IS a number, and it is read as one. That spelling is what a table of odds below 1
 * displays -- tabxplor prints the magnitude, not the value -- so a reader copying the cell, and a
 * reader dividing it out, must be judged against the same quantity. The anchors are what makes
 * this safe: the fraction is matched whole, so "1" is still 1 and stays wrong for "1/2.41". */
/* `nospaces` drops EVERY kind of space, not the ASCII one. A reader who copies a figure out of the
 * table rather than retyping it brings the separator with it, and that separator is never U+0020:
 * tabxplor pads its thousands with U+2007 (FIGURE SPACE) on the html path, writes U+00A0 inside
 * labels and U+202F elsewhere. `/ /g` left all three standing, so "739 000" was right when typed
 * and wrong when pasted -- silently, since without `data-tol` the check is a string equality.
 * `\s` covers U+0020, U+00A0, U+2000-U+200A (U+2007 among them), U+202F, U+205F and U+FEFF, which
 * is what webex_number() below has always used. */
var WEBEX_WS = /\s/g;

var WEBEX_NUM = "[+-]?(?:\\d+\\.?\\d*|\\.\\d+)";
var WEBEX_PLAIN = new RegExp("^" + WEBEX_NUM + "$");
var WEBEX_FRAC  = new RegExp("^(" + WEBEX_NUM + ")/(" + WEBEX_NUM + ")$");

function webex_clean(x) {
  return String(x).trim().replace(/\s/g, "").replace(",", ".").replace(/%$/, "");
}

/* A leading "×" (or "*", "x") is dropped: a ratio cell prints "×2.14", and a reader copying that
 * spelling must be judged on the number, as fitb_cell() on the R side already reads it. Only
 * reached under `tol`, so a non-numeric field keeps its string check. "÷" is NOT dropped here:
 * see webex_inverse(). */
function webex_number(x) {
  var s = webex_clean(x).replace(/^[×*xX]/, "");
  if (WEBEX_PLAIN.test(s)) return parseFloat(s);
  var f = WEBEX_FRAC.exec(s);
  if (f) {
    var den = parseFloat(f[2]);
    return den === 0 ? NaN : parseFloat(f[1]) / den;
  }
  return NaN;
}

/* The three spellings of "one over m" -- "÷m", "/m", "1/m" -- read as the magnitude m (NaN if the
 * spelling is not one of them). They mean the same quantity but NOT the same number to compare:
 *   * a ratio cell prints "÷1.87" and fitb_cell() expects the MAGNITUDE 1.87 ("1.87 fois moins");
 *   * an odds cell prints "1/2.41" and expects the VALUE 0.415 (see WEBEX_FRAC above).
 * WARNING: so an inverse spelling typed by the reader is tried as BOTH m and 1/m, but only when an
 *   expected answer is itself written as an inverse. Otherwise "1/12" would pass for 12. And an
 *   expected "1/m" keeps its value only: a bare "2.41" must stay wrong for an odds of "1/2.41". */
var WEBEX_INV = new RegExp("^(?:÷|1?/)(" + WEBEX_NUM + ")$");

function webex_inverse(x) {
  var f = WEBEX_INV.exec(webex_clean(x));
  var m = f ? parseFloat(f[1]) : NaN;
  return m > 0 ? m : NaN;
}

function webex_candidates(x, reader, inverse_ok) {
  var out = [webex_number(x)];
  var m = webex_inverse(x);
  if (!isNaN(m) && (reader ? inverse_ok : /^[÷\/]/.test(webex_clean(x)))) out.push(m, 1 / m);
  return out.filter(function(v) { return !isNaN(v); });
}

/* `webex-code`: the field holds a line of R, where 'row' and "row" are the same string.
 * WARNING: applied HERE, to the reader's input and to each PARSED answer -- never at load time,
 *   where the answers are still one raw JSON string: turning its ' into " there would break
 *   JSON.parse on every keystroke. And only the straight quote: R refuses typographic quotes
 *   (« entrée inattendue »), so a field that accepted “row” would teach code that does not run. */
function webex_code_quotes(x) {
  return String(x).replace(/'/g, '"');
}

/* function for checking solveme answers */
solveme_func = function(e) {
  console.log("webex: check solveme");

  var real_answers = JSON.parse(this.dataset.answer);
  var my_answer = this.value;
  var cl = this.classList;
  if (cl.contains("ignorecase")) {
    my_answer = my_answer.toLowerCase();
  }
  if (cl.contains("nospaces")) {
    my_answer = my_answer.replace(WEBEX_WS, "")
  }
  if (cl.contains("webex-code")) {
    my_answer = webex_code_quotes(my_answer);
    real_answers = real_answers.map(webex_code_quotes);
  }

  if (my_answer == "") {
    cl.remove("webex-correct");
    cl.remove("webex-incorrect");
    update_total_correct();
    return;
  }

  var correct = real_answers.includes(my_answer);

  /* within `tol`, a number is right whatever its spelling: "5.20" and "5,2" for "5.2" */
  var tol = webex_number(this.dataset.tol);
  if (!correct && tol > 0) {
    var inverse_ok = real_answers.some(function(x) { return !isNaN(webex_inverse(x)); });
    var mine = webex_candidates(my_answer, true, inverse_ok);
    correct = real_answers.some(function(x) {
      return webex_candidates(x, false).some(function(theirs) {
        return mine.some(function(v) { return Math.abs(theirs - v) < tol; });
      });
    });
  }

  /* `webex-num` without `tol`: the same number is right, whatever its spelling -- "16%", "16 %",
   * "16,0" for "16". A reader types the "%" the sentence already prints after the field.
   * WARNING: an exact equality of the numbers, never a tolerance: "16.4" stays wrong for "16". */
  if (!correct && !(tol > 0) && cl.contains("webex-num")) {
    var mine_n = webex_number(my_answer);
    correct = !isNaN(mine_n) && real_answers.some(function(x) { return webex_number(x) === mine_n; });
  }

  if (!correct && cl.contains("regex")) {
    correct = new RegExp(real_answers.join("|")).test(my_answer);
  }

  set_answer_state(cl, correct);
  update_total_correct();
}

/* function for checking select answers */
select_func = function(e) {
  console.log("webex: check select");

  var cl = this.classList;

  if (this.value == "blank") {
    cl.remove("webex-correct");
    cl.remove("webex-incorrect");
  } else {
    set_answer_state(cl, this.value == "answer");
  }

  update_total_correct();
}

/* function for checking radiogroups answers */
radiogroups_func = function(e) {
  console.log("webex: check radiogroups");

  var checked_button = document.querySelector('input[name=' + this.id + ']:checked');
  var cl = checked_button.parentElement.classList;
  var labels = checked_button.parentElement.parentElement.children;

  /* get rid of styles */
  for (var i = 0; i < labels.length; i++) {
    labels[i].classList.remove("webex-incorrect");
    labels[i].classList.remove("webex-correct");
  }

  set_answer_state(cl, checked_button.value == "answer");

  update_total_correct();
}

/* function for checking checkboxes answers */
checkboxes_func = function(e) {
  console.log("webex: check checkboxes");

  var current_button = document.querySelector('input[name=' + this.id + ']');
  var cl = current_button.parentElement.classList;

  /* add style when checked, remove when unchecked */
  if (current_button.checked) {
    set_answer_state(cl, current_button.value == "answer");
  } else {
    cl.remove("webex-incorrect");
    cl.remove("webex-correct");
  }

  update_total_correct();
}

/* function for checking a clicked table cell
 * The QUESTION is the wrapper (.webex-clickcell), one per table, the way a checkbox question is
 * one per question; the cells inside it are its options, and any number of them may be chosen.
 * A second click on a chosen cell takes the choice back -- which is the only way to change one's
 * mind now that clicking elsewhere no longer clears the rest. A table with ONE right cell needs
 * no branch of its own: it is exactly a question with one box to tick. */
clickcell_func = function() {
  console.log("webex: check clickcell");

  /* `pointer-events: none` stops the mouse once the section is submitted, and stops nothing else:
   * the cell keeps its tab stop and its Enter key. The freeze has to be stated here too. */
  var sec = this.closest(".webex-check");
  if (sec !== null && !sec.classList.contains("unchecked")) return;

  if (this.closest(".webex-clickcell") === null) return;

  var cl = this.classList;
  if (cl.contains("webex-correct") || cl.contains("webex-incorrect")) {
    cl.remove("webex-correct");
    cl.remove("webex-incorrect");
  } else {
    set_answer_state(cl, this.dataset.answer === "1");
  }

  update_total_correct();
}

/* === SECTION: a factorial plane (click_plan() in formations_stat) ===============================
 * Two things R cannot do, because they need the page laid out.
 *   - A level drawn as a LABEL ONLY (an MCA, the classes of a clustering) is its own target: R
 *     wraps its <text> in a <g class="webex-cell tx-etiquette">, and the rounded box around it is
 *     measured here, on the text as the browser draws it, and put behind it.
 *   - A RELAY (`.tx-relais`: the label of a point, the arrow of a PCA variable) chooses the point it
 *     names: a click on it is a click on its cell, and the target and its relays light up
 *     together. Its state is MIRRORED by update_total_correct() as `tx-ok` / `tx-faux`, never as
 *     webex-correct -- a relay is not a question, and the section's score counts that class.
 * WARNING: a relay works through the handler, never through `cell.click()`: an SVG element has no
 *   click() method. */
/* A PLAN WRITTEN ONCE (click_plan() in formations_stat). Two exercises that click the same plane
 * -- same graph, same targets -- differ only by their answers, and a plane of 2 000 answer profiles
 * weighs half a megabyte. The first one carries the SVG (`data-plan`); a copy carries only
 * `data-copie` (the first one's name), the ranks of its right cells (`data-justes`) and of the best
 * of its zone (`data-meilleurs`). The SVG is cloned here, and its answers rewritten.
 * WARNING: called FIRST on load -- before the cells get their handlers, before webex_plans() boxes
 *   the labels and before the memory is read: after this, a copy is a plane like any other.
 * A copy whose first plane is missing (left out of an edition) says so in the page. */
function webex_plan_copies() {
  var copies = document.querySelectorAll(".webex-plan[data-copie]");
  for (var i = 0; i < copies.length; i++) {
    var c = copies[i], src = document.querySelector('.webex-plan[data-plan="' + c.dataset.copie + '"] svg');
    if (!src) {
      c.textContent = "Ce graphique est introuvable (" + c.dataset.copie + ").";
      continue;
    }
    var svg = src.cloneNode(true), set = function (s) {
      var o = {}, v = (s || "").split(" ");
      for (var j = 0; j < v.length; j++) if (v[j] !== "") o[v[j]] = true;
      return o;
    };
    var justes = set(c.dataset.justes), meilleurs = set(c.dataset.meilleurs);
    var cells = svg.querySelectorAll(".webex-cell");
    for (var k = 0; k < cells.length; k++) {
      var rang = cells[k].getAttribute("data-id").replace(/^.*_/, "");
      cells[k].setAttribute("data-answer", justes[rang] ? "1" : "0");
      if (meilleurs[rang]) cells[k].setAttribute("data-meilleur", "1");
      else cells[k].removeAttribute("data-meilleur");
    }
    c.appendChild(svg);
  }
}

/* AN ANSWER PROFILE'S TOOLTIP. click_plan() writes, in each profile's <title>, ggfacto's own
 * tooltip as text, one line per line: its number, n, the weighted n, its coordinates, a blank line,
 * then its answers. A native <title> shows only after the browser's delay, about a second, in the
 * system's font, and the pointer has often moved on. The text leaves the <title> -- which stays in
 * a page without script -- for `aria-label` and for ONE tooltip per page, shared by every plane,
 * styled as ggfacto's (`css_tooltip`, its R/render.R; webex.css, `.tx-infobulle`): it opens 300 ms
 * after the pointer settles, follows it, and keeps off the window's edge.
 * DESIGN: a delay, not an instant: over a cloud of 2 000 points, a tooltip at every move would
 *   flash. Once one is open, moving to the next point switches it at once.
 * DESIGN: on hover, not on click: the click chooses the point.
 * WARNING: called AFTER webex_plan_copies(): a copy clones its first plane's SVG, <title>s included. */
function webex_infobulles() {
  var cibles = document.querySelectorAll(".webex-plan .tx-profil");
  if (!cibles.length || !document.body) return;
  for (var i = 0; i < cibles.length; i++) {
    var t = cibles[i].querySelector("title");
    if (!t) continue;
    var texte = t.textContent;
    cibles[i].setAttribute("data-infobulle", texte);
    cibles[i].setAttribute("aria-label", texte.replace(/\n+/g, " ; "));
    t.parentNode.removeChild(t);
  }
  var bulle = document.createElement("div"), ouvre = null, ferme = null, x = 0, y = 0;
  bulle.className = "tx-infobulle";
  bulle.setAttribute("role", "tooltip");
  bulle.setAttribute("aria-hidden", "true");   /* the target's aria-label already says it */
  document.body.appendChild(bulle);
  var place = function () {
    var w = bulle.offsetWidth, h = bulle.offsetHeight;
    var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    var g = x + 14, haut = y + 14;
    if (g + w > vw - 4) g = Math.max(4, x - 14 - w);
    if (haut + h > vh - 4) haut = Math.max(4, y - 14 - h);
    bulle.style.left = g + "px";
    bulle.style.top = haut + "px";
  };
  var montre = function (el) {
    var lignes = el.getAttribute("data-infobulle").split("\n");
    bulle.textContent = "";
    for (var j = 0; j < lignes.length; j++) {
      if (j) bulle.appendChild(document.createElement("br"));
      var n = document.createTextNode(lignes[j]);
      if (j === 0) { var b = document.createElement("b"); b.appendChild(n); bulle.appendChild(b); }
      else bulle.appendChild(n);
    }
    bulle.classList.add("tx-visible");
    place();
  };
  var cache = function () {
    clearTimeout(ouvre); clearTimeout(ferme);
    bulle.classList.remove("tx-visible");
  };
  var profil = function (e) {
    return e.target && e.target.closest ? e.target.closest(".tx-profil[data-infobulle]") : null;
  };
  document.addEventListener("mouseover", function (e) {
    var el = profil(e);
    if (!el) return;
    x = e.clientX; y = e.clientY;
    clearTimeout(ouvre); clearTimeout(ferme);
    if (bulle.classList.contains("tx-visible")) montre(el);
    else ouvre = setTimeout(function () { montre(el); }, 300);
  });
  document.addEventListener("mouseout", function (e) {
    if (!profil(e)) return;
    clearTimeout(ouvre);
    ferme = setTimeout(cache, 80);   /* a short grace: the next point may be right under the pointer */
  });
  document.addEventListener("mousemove", function (e) {
    x = e.clientX; y = e.clientY;
    if (bulle.classList.contains("tx-visible")) place();
  });
  /* the keyboard: a profile reached by Tab opens its tooltip beside it */
  document.addEventListener("focusin", function (e) {
    var el = profil(e);
    if (!el) return;
    var clavier = true;
    try { clavier = el.matches(":focus-visible"); } catch (err) {}
    if (!clavier) return;
    var r = el.getBoundingClientRect();
    x = r.right; y = r.bottom;
    clearTimeout(ouvre); clearTimeout(ferme);
    ouvre = setTimeout(function () { montre(el); }, 300);
  });
  document.addEventListener("focusout", function (e) { if (profil(e)) cache(); });
  document.addEventListener("scroll", cache, true);
}

function webex_plans() {
  var NS = "http://www.w3.org/2000/svg", i, q;
  var boites = document.querySelectorAll(".webex-plan g.tx-etiquette");
  for (i = 0; i < boites.length; i++) {
    /* ggrepel drew the frame itself (click_plan() turns the label layer into framed labels, so the
     * frames are placed, not guessed): only a label without one gets a measured box */
    if (boites[i].getElementsByClassName("tx-boite").length) continue;
    var t = boites[i].querySelector("text");
    if (!t || !t.getBBox) continue;
    /* a little air on the sides, almost none above and below: two boxes may nearly touch */
    var b = t.getBBox(), r = document.createElementNS(NS, "rect"), px = 2.5, py = 1;
    r.setAttribute("class", "tx-boite");
    r.setAttribute("x", b.x - px);
    r.setAttribute("y", b.y - py);
    r.setAttribute("width", b.width + 2 * px);
    r.setAttribute("height", b.height + 2 * py);
    r.setAttribute("rx", 4);
    boites[i].insertBefore(r, boites[i].firstChild);
  }
  /* A target and its relays are ONE thing: hovering any of them lights all of them, and a click on
   * a relay is a click on the target. Moving straight from one to another fires the leave and the
   * enter in the same task, so the group never flickers. */
  var plans = document.getElementsByClassName("webex-plan");
  for (q = 0; q < plans.length; q++) {
    var groupes = {}, cells = plans[q].getElementsByClassName("webex-cell");
    for (i = 0; i < cells.length; i++)
      groupes[cells[i].getAttribute("data-id")] = { cell: cells[i], tous: [cells[i]] };
    var relais = plans[q].querySelectorAll(".tx-relais");
    for (i = 0; i < relais.length; i++) {
      var gr = groupes[relais[i].getAttribute("data-cible")];
      if (!gr) continue;
      relais[i]._cible = gr.cell;
      gr.tous.push(relais[i]);
      (function (cell) {
        relais[i].addEventListener("click", function () { clickcell_func.call(cell); });
      })(gr.cell);
    }
    for (var k in groupes) (function (gr) {
      var lit = function (on) {
        for (var j = 0; j < gr.tous.length; j++) gr.tous[j].classList.toggle("tx-survol", on);
      };
      for (var j = 0; j < gr.tous.length; j++) {
        gr.tous[j].addEventListener("mouseenter", function () { lit(true); });
        gr.tous[j].addEventListener("mouseleave", function () { lit(false); });
      }
      /* the keyboard lights the group as the pointer does: a target reached by Tab pulses with its
       * relays. `:focus-visible` only -- a mouse click also focuses, and the pointer already lit it. */
      gr.cell.addEventListener("focus", function () {
        var clavier = true;
        try { clavier = gr.cell.matches(":focus-visible"); } catch (e) {}
        if (clavier) lit(true);
      });
      gr.cell.addEventListener("blur", function () { lit(false); });
    })(groupes[k]);
  }
}

/* === SECTION: a written answer: its word count, and the correction that waits for it ==========
 *
 * `textbox(mots = n)` writes `data-mots="n"` on its <textarea>. The box then shows how many words
 * it holds, and the correction written right after it stays shut until the box holds n words: the
 * attempt comes before the answer, as everywhere else in these pages.
 * DESIGN: a LOW threshold, no ceiling, no verdict. The count is a state and never a target to
 * beat -- nothing in this file marks -- and the threshold asks for an attempt, about a sentence.
 * No study measures word counters or gates; what is known is that producing beats ticking (Chi and
 * Wylie 2014), and that a correction read before trying is a worked example, not a correction.
 * WARNING: only the correction that FOLLOWS the box is gated -- the first `.webex-solution` among
 * the next few blocks, and only if no other box, heading or checked part comes first. A correction
 * further down belongs to another question, and locking it would hold an unrelated answer hostage.
 * And only one whose button the reader can press: a `::: solution` inside a checked section opens
 * on "Soumettre", which is its own gate.
 * DESIGN: a box with nothing to gate after it, inside a checked section, gates THAT section's
 * "Soumettre" instead -- "choose, then say why": the verdict, the solution and the diagnostics of
 * the extracts all wait for the few words. Only while the section is open: once submitted, its
 * button belongs to the verdict ("Réessayer", or "Bien joué !" switched off), and the gate lets go.
 * An invitation the author wrote (`textbox(placeholder = )`, which marks it `data-webex-ph`) is
 * never replaced by the page's. */
function webex_words(s) {
  var t = String(s || "").trim();
  return t === "" ? 0 : t.split(/\s+/).length;
}

function webex_label(name, values) {
  var css = window.getComputedStyle(document.documentElement);
  var s = css.getPropertyValue(name).replace(/"/g, "");
  for (var k in values) s = s.split("{" + k + "}").join(values[k]);
  return s;
}

function webex_gate_target(ta) {
  var n = ta.closest("form") || ta, s, k;
  for (s = n.nextElementSibling, k = 0; s && k < 4; s = s.nextElementSibling, k++) {
    if (s.classList.contains("webex-solution")) {
      var pressable = s.classList.contains("webex-unlocked") || s.closest(".webex-check") === null;
      return pressable ? s : null;
    }
    if (s.tagName === "TEXTAREA" || /^H[1-6]$/.test(s.tagName)) return null;
    if (s.classList.contains("webex-check") || s.querySelector("textarea, .webex-solution")) return null;
  }
  return null;
}

/* The counter, and the gate. An OPEN correction is never shut again: a reader who opened it and
 * then rewrote their sentence must still be able to read it, and to fold it. */
function webex_text_update(ta) {
  var w = ta.webex_text;
  if (!w) return;
  var n = webex_words(ta.value);
  w.counter.textContent = webex_label(n <= 1 ? "--webex-word" : "--webex-words", { n: n });
  if (!w.btn) return;
  if (w.sec) {                       /* the box gates its section's "Soumettre" */
    if (!w.sec.classList.contains("unchecked")) return;
    if (n < w.need) w.btn.setAttribute("disabled", true); else w.btn.removeAttribute("disabled");
    return;
  }
  if (n < w.need && !w.sol.classList.contains("open")) {
    w.btn.setAttribute("disabled", true);
    w.sol.classList.add("webex-waiting");
  } else {
    w.btn.removeAttribute("disabled");
    w.sol.classList.remove("webex-waiting");
  }
}

/* Every box is SAVED as it is typed into -- before this, a box was written down only when some
 * other widget of the page changed, so a sentence typed last was lost on closing the page. */
function webex_textboxes() {
  var texts = document.getElementsByTagName("textarea");
  for (var i = 0; i < texts.length; i++) (function (ta) {
    /* `input` for typing; `change` and `keyup` too, the events a pasted or scripted value sends */
    ta.oninput = ta.onchange = ta.onkeyup = function () { webex_text_update(ta); webex_save(); };
    var need = parseInt((ta.dataset && ta.dataset.mots) || "0", 10);
    if (!(need > 0)) return;
    var counter = document.createElement("span");
    counter.className = "webex-mots";
    counter.setAttribute("aria-live", "polite");
    ta.parentElement.insertBefore(counter, ta.nextSibling);
    var sol = webex_gate_target(ta), sec = null;
    var btn = sol ? sol.querySelector("button") : null;
    if (!sol) {
      var own = ta.closest(".webex-check");
      if (own && webex_owned(own, "textarea").indexOf(ta) !== -1) {
        btn = webex_owned(own, ".webex-check-button")[0] || null;
        if (btn) sec = own;
      }
    }
    /* DESIGN: the button keeps its own name, greyed; the box's invitation says what unlocks it.
     * Only when something actually waits -- a box with a count and nothing to gate keeps the
     * page's invitation -- and never over the author's own. */
    var ph = !btn || ta.hasAttribute("data-webex-ph") ? "" :
      webex_label("--webex-gate-placeholder", {}).trim();
    if (ph) ta.setAttribute("placeholder", ph);
    ta.webex_text = { need: need, counter: counter, sol: sol, btn: btn, sec: sec };
    webex_text_update(ta);
  })(texts[i]);
}

/* === SECTION: remembering the answers ==============================================
 *
 * The page keeps what the reader typed, and which sections they submitted, in localStorage.
 * Nothing leaves the browser: there is no server, and no answer is sent anywhere.
 *
 * WARNING: a séance is one .html opened offline, so `file://` is the REAL case, and there the
 *   requirement is undefined: Chrome, Edge and Firefox store (Firefox keys one area per
 *   DIRECTORY, i.e. per student project), Safari refuses. webex_storage() therefore PROBES
 *   rather than assumes, and when it comes back null every function below is a no-op -- the page
 *   behaves exactly as it did before any of this existed, and the bar does not appear.
 *
 * WARNING: a widget is remembered under what its QUESTION SAYS, never under its position or its
 *   id. An id counts positions, so inserting a question in the middle of an exercise shifts every
 *   one after it, and a stored answer would come back ON THE WRONG QUESTION with no message. A
 *   content signature fails the safe way round instead: edit a question and its own answer is
 *   dropped, insert one beside it and nothing else moves. */

var webex_store = null;    /* the Storage, or null -- probed once, at load */
var webex_page  = "";      /* which page these answers belong to */
var webex_list  = null;    /* the widgets, collected once: the DOM does not change after load */
var webex_ready = false;   /* until the restore is done, saving would store a page full of blanks */

function webex_storage() {
  try {
    var s = window.localStorage, k = "webex.probe";
    s.setItem(k, "1");
    s.removeItem(k);
    return s;
  } catch (e) {
    return null;
  }
}

/* FNV-1a, 32 bits, base 36. Not a checksum for safety -- just a short, stable name for a string. */
function webex_hash(s) {
  var h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h.toString(36);
}

/* The page. `document.title` is written by the author, distinct from one séance to the next, and
 * survives the reader MOVING the file -- which they do, since they unzip the project where they
 * like. location.pathname would not. It matters because Firefox shares one storage area between
 * every file:// page of a directory, that is, between the séances of one student project. */
function webex_page_key() {
  var t = (document.title || "").trim();
  if (!t) t = (location.pathname || "").split("/").pop();
  return "webex.v1." + webex_hash(t);
}

/* The exercise a widget belongs to. Measured on the rendered corpus: all 33 checked sections sit
 * under an `#exr-`, which is authored and unique per document. The two fallbacks are a net. */
function webex_scope(el) {
  var ex = el.closest("[id^='exr-']");
  if (ex) return ex.id;
  var box = el.closest(".webex-box");
  if (box) {
    var all = document.getElementsByClassName("webex-box");
    for (var i = 0; i < all.length; i++) if (all[i] === box) return "box" + i;
  }
  return "page";
}

/* Every widget of the page, in document order, each carrying the key it is remembered under and
 * the two operations the store needs. `read` answers null when the question is UNANSWERED, which
 * is the one thing never written down. `write` goes back through the widget's own handler, so the
 * verdict, the icon and the counter come out right with no logic duplicated here. */
function webex_widgets() {
  var out = [], seen = {}, i;

  function add(el, kind, sig, read, write) {
    var base = webex_scope(el) + "|" + kind + "|" + webex_hash(sig);
    seen[base] = (seen[base] || 0) + 1;          /* two identical questions in one exercise */
    out.push({ el: el, key: base + "|" + seen[base], read: read, write: write });
  }

  var fields = document.getElementsByClassName("webex-solveme");
  for (i = 0; i < fields.length; i++) (function (el) {
    add(el, "fitb", el.dataset.answer + "|" + (el.dataset.tol || ""),
        function () { return el.value === "" ? null : el.value; },
        function (v) { el.value = v; solveme_func.call(el); });
  })(fields[i]);

  var selects = document.getElementsByClassName("webex-select");
  for (i = 0; i < selects.length; i++) (function (el) {
    add(el, "select", el.textContent,
        function () { return el.selectedIndex > 0 ? el.selectedIndex : null; },
        function (v) {
          if (v > 0 && v < el.options.length) { el.selectedIndex = v; select_func.call(el); }
        });
  })(selects[i]);

  var radios = document.getElementsByClassName("webex-radiogroup");
  for (i = 0; i < radios.length; i++) (function (el) {
    var ins = el.getElementsByTagName("input");
    add(el, "radio", el.textContent,
        function () {
          for (var j = 0; j < ins.length; j++) if (ins[j].checked) return j;
          return null;
        },
        function (v) {
          if (v >= 0 && v < ins.length) { ins[v].checked = true; radiogroups_func.call(el); }
        });
  })(radios[i]);

  var boxes = document.getElementsByClassName("webex-checkbox");
  for (i = 0; i < boxes.length; i++) (function (el) {
    var inp = el.getElementsByTagName("input")[0];
    add(el, "check", el.textContent,
        function () { return inp && inp.checked ? true : null; },
        function (v) { if (v && inp) { inp.checked = true; checkboxes_func.call(el); } });
  })(boxes[i]);

  var groups = document.getElementsByClassName("webex-clickcell");
  for (i = 0; i < groups.length; i++) (function (el) {
    var cells = el.getElementsByClassName("webex-cell");
    add(el, "cell", el.textContent,
        function () {
          var picked = [], j;
          for (j = 0; j < cells.length; j++)
            if (cells[j].classList.contains("webex-correct") ||
                cells[j].classList.contains("webex-incorrect")) picked.push(j);
          return picked.length ? picked : null;
        },
        function (v) {
          for (var j = 0; j < v.length; j++)
            if (v[j] >= 0 && v[j] < cells.length) clickcell_func.call(cells[v[j]]);
        });
  })(groups[i]);

  /* A textarea says nothing about itself -- no answer, no options -- so its rank inside its
   * exercise is the whole of its identity. Inserting one before another therefore forgets the
   * second rather than mixing the two up, which is the safe way round. */
  var texts = document.getElementsByTagName("textarea");
  for (i = 0; i < texts.length; i++) (function (el) {
    add(el, "text", "",
        function () { return el.value === "" ? null : el.value; },
        function (v) { el.value = v; webex_text_update(el); });
  })(texts[i]);

  return out;
}

/* A section is identified by the questions it holds, so it forgets it was submitted exactly when
 * they change -- which is what keeps a stale "Bien joué !" off an exercise that has been rewritten. */
function webex_sections(list) {
  var out = [], secs = document.getElementsByClassName("webex-check");
  for (var i = 0; i < secs.length; i++) {
    var keys = [];
    for (var j = 0; j < list.length; j++)                      /* the same ownership rule */
      if (list[j].el.closest(".webex-check") === secs[i] &&
          list[j].el.closest(".webex-solution") === null) keys.push(list[j].key);
    out.push({ el: secs[i],
               key: webex_hash(keys.sort().join("\n")),
               button: webex_owned(secs[i], ".webex-check-button")[0] });
  }
  return out;
}

/* Rebuilt from the live DOM every time, so a key left behind by an older version of the page stops
 * being written and disappears on its own -- there is nothing to migrate and nothing to prune. */
function webex_save() {
  if (!webex_ready || !webex_store || !webex_list) return;

  var blob = { a: {}, s: [] }, i, v;
  for (i = 0; i < webex_list.length; i++) {
    v = webex_list[i].read();
    if (v !== null) blob.a[webex_list[i].key] = v;
  }
  var secs = webex_sections(webex_list);
  for (i = 0; i < secs.length; i++)
    if (!secs[i].el.classList.contains("unchecked")) blob.s.push(secs[i].key);

  try {
    if (blob.s.length === 0 && Object.keys(blob.a).length === 0) webex_store.removeItem(webex_page);
    else webex_store.setItem(webex_page, JSON.stringify(blob));
  } catch (e) {
    webex_store = null;              /* full, or refused mid-session: stop trying, break nothing */
  }
}

function webex_restore() {
  if (!webex_store || !webex_list) return;

  var raw, blob, i;
  try { raw = webex_store.getItem(webex_page); } catch (e) { return; }
  if (!raw) return;
  try { blob = JSON.parse(raw); } catch (e) { return; }
  if (!blob || !blob.a) return;

  for (i = 0; i < webex_list.length; i++)
    if (Object.prototype.hasOwnProperty.call(blob.a, webex_list[i].key))
      webex_list[i].write(blob.a[webex_list[i].key]);

  /* WARNING: the order is load-bearing. check_func() reads the counter's label off the span next
   * to the button, so the counter has to be filled BEFORE a submitted section is replayed. */
  update_total_correct();

  var want = blob.s || [], secs = webex_sections(webex_list);
  for (i = 0; i < secs.length; i++)
    if (want.indexOf(secs[i].key) !== -1 && secs[i].button &&
        secs[i].el.classList.contains("unchecked")) check_func.call(secs[i].button);
}

/* Back to a blank page, IN PLACE. The button used to erase the store and reload, which is one line
 * and undoes everything -- but a reload also loses the reader's light/dark choice: Quarto keeps
 * that choice in a variable rather than in localStorage whenever the page is opened as a file
 * (see quarto-html-before-body.ejs), and a séance IS a local file. So the undo is written out,
 * generically: no widget type has a line of its own here, because clearing one is the same three
 * operations wherever it is met -- blank the control, drop the verdict, reopen its section. */
function webex_clear() {
  var i, els;

  els = document.querySelectorAll(".webex-solveme, textarea");
  for (i = 0; i < els.length; i++) els[i].value = "";
  els = document.querySelectorAll(".webex-radiogroup input, .webex-checkbox input");
  for (i = 0; i < els.length; i++) els[i].checked = false;

  els = document.getElementsByClassName("webex-select");
  for (i = 0; i < els.length; i++) els[i].selectedIndex = 0;

  els = document.querySelectorAll(".webex-correct, .webex-incorrect");
  for (i = 0; i < els.length; i++) {
    els[i].classList.remove("webex-correct");
    els[i].classList.remove("webex-incorrect");
  }

  /* Every submitted section goes back to open, through its own button -- so the fields it froze
   * are unfrozen by the one function that knows which fields those are. `disabled` has to come
   * off first: an all-correct button is switched off, and that is what the reset is FOR. */
  var secs = document.getElementsByClassName("webex-check");
  for (i = 0; i < secs.length; i++) {
    var btn = webex_owned(secs[i], ".webex-check-button")[0];
    if (!btn) continue;
    btn.removeAttribute("disabled");
    if (!secs[i].classList.contains("unchecked")) check_func.call(btn);
  }

  /* back to "0 mot", gate shut -- AFTER the sections reopen, which switched every button on */
  els = document.getElementsByTagName("textarea");
  for (i = 0; i < els.length; i++) webex_text_update(els[i]);

  update_total_correct();
}

/* === SECTION: how far through the page one is =======================================
 * Nielsen's first heuristic, and the one place a session of two thousand lines was plainly poorer
 * than what these readers meet everywhere else: the page already KNOWS what has been answered --
 * that is what the memory above restores -- and never said it out loud.
 * ⚠ The unit is the NUMBERED EXERCISE, not the box and not the question. A `::: {#exr-}` becomes a
 *   `.webex-box` WRAPPING the div that carries the identifier, so a numbered exercise is a box
 *   whose own child holds an `exr-` id; a top-level `::: encadre` is a box without one, and is not
 *   counted. (Measured on the rendered corpus: 32 boxes carry questions, all of them numbered.)
 * ⚠ Done means EVERY section of the exercise reached "Well done !", not merely that every section
 *   was submitted: an exercise handed in with a wrong answer is not finished, it is to be retried.
 *   That verdict is `webex-done` on the section's button -- see the WARNING in webex.css.
 * ⚠ TWO counts, the core's and the bonus's, because a bonus is not read by the whole class: counted
 *   together, the core's total is out of reach for most, and finishing the lesson looks like
 *   stopping halfway. A bonus exercise is one inside a `.bonus` element -- written as a HEADING
 *   class (`## Pour aller plus loin {.unnumbered .bonus}`), which pandoc carries onto the
 *   <section> that wraps everything up to the next heading of the same level. Never a title.
 * WARNING: no percentage, no colour of the verdict palette, no wording that praises. A count of
 * what is done is a state; a score of the page would be a mark, and this file does not mark.   */
function webex_progress(bonus) {
  var box = document.getElementsByClassName("webex-box"), done = 0, total = 0, i, j;
  for (i = 0; i < box.length; i++) {
    if (!webex_numbered(box[i])) continue;
    if (!box[i].closest(".bonus") !== !bonus) continue;

    var secs = [].slice.call(box[i].getElementsByClassName("webex-check"));
    if (box[i].classList.contains("webex-check")) secs.unshift(box[i]);
    if (!secs.length) continue;
    total++;

    for (j = 0; j < secs.length && webex_won(secs[j]); j++);
    if (j === secs.length) done++;
  }
  return [done, total];
}

/* The identifier lives INSIDE the box, never on it: the Lua filter builds the box with an empty
   Attr and nests the authored div in it. Same selector as webex_scope() -- one spelling of "this is
   a numbered exercise" for the whole file. */
function webex_numbered(box) {
  return box.querySelectorAll("[id^='exr-']").length > 0;
}

/* One section, submitted and wholly right. `webex_owned` because a parent must read ITS OWN button
   and not the first one a nested part happens to put in front of it. */
function webex_won(sec) {
  if (sec.classList.contains("unchecked")) return false;
  var btn = webex_owned(sec, ".webex-check-button")[0];
  return !!btn && btn.classList.contains("webex-done");
}

/* One box, one line per count that has something to count: the core's in the box's own accent, the
   bonus's under it in the text colour (webex.css), so the eye reads the core first. */
function webex_progress_render() {
  if (webex_progress_off()) return;
  var lines = [["webex-progress-main", "--webex-progress", webex_progress(false)],
               ["webex-progress-bonus", "--webex-progress-bonus", webex_progress(true)]];
  if (lines[0][2][1] === 0 && lines[1][2][1] === 0) return;

  var el = document.getElementsByClassName("webex-progress")[0];
  var chapitre = webex_book_chapter();
  if (!el) {
    var host = webex_book_menu() ||
               document.getElementById("quarto-margin-sidebar") ||
               document.getElementsByClassName("webex-reset-bar")[0];
    if (!host) return;                       /* nowhere yet: the next verdict will place it */
    el = document.createElement("div");
    el.className = "webex-progress";
    host.appendChild(el);
  }
  var css = window.getComputedStyle(document.documentElement);
  lines.forEach(function (l) {
    var line = el.getElementsByClassName(l[0])[0];
    if (l[2][1] === 0) return;
    if (!line) {
      line = document.createElement("div");
      line.className = l[0];
      el.appendChild(line);
    }
    var label = css.getPropertyValue(l[1]).replace(/"/g, '').trim();
    /* In a book the count is the CHAPTER's, not the book's: the main line says which one. */
    var section = chapitre && l[1] === "--webex-progress" ?
      css.getPropertyValue("--webex-progress-section").replace(/"/g, '').trim() : "";
    if (section) label = section.replace("{n}", chapitre);
    line.textContent = label + " " + l[2][0] + "/" + l[2][1];
  });
}

/* A Quarto book (or site) with a sidebar: the book's own column, where the page's contents also go
   (txtheme puts them under the chapter being read), and the count under them. `null` elsewhere. */
function webex_book_menu() {
  var side = document.getElementById("quarto-sidebar");
  return side ? side.getElementsByClassName("sidebar-menu-container")[0] || null : null;
}

/* The number of the chapter being read -- what Quarto writes in the title of a numbered chapter.
   An unnumbered page (the index, an appendix) has none, and keeps the plain label. */
function webex_book_chapter() {
  if (!webex_book_menu()) return "";
  var head = document.getElementById("title-block-header");
  var n = head && head.getElementsByClassName("chapter-number")[0];
  return n ? n.textContent.trim() : "";
}

/* `webex-progress: false` in the document's YAML: the Lua filter writes it as a <meta> in the head.
   Read by tag and not by an attribute selector, so the answer does not depend on the engine. */
function webex_progress_off() {
  var m = document.getElementsByTagName("meta");
  for (var i = 0; i < m.length; i++) {
    if (m[i].name === "webex-progress") return m[i].content === "false";
  }
  return false;
}

/* The one visible sign that the page remembers: the way back to a blank page. Written by the script
 * and not by the author, so a séance carries it without a word of markdown -- and does NOT carry it
 * where the storage does not work, which is the whole of the promise. There is no sentence beside
 * it: a button offering to erase your answers has already said that they are kept. Its three labels
 * are CSS content, like every other string in this file, so `lang:` translates them.
 * Two steps rather than a confirm() dialog: the first click ARMS the button -- it fills with red and
 * asks in its own label --, the second erases. An armed button disarms when it loses focus, or on
 * its own after a few seconds, so a stray click cannot erase a fortnight of work.
 * DESIGN: erasing must be SEEN to happen, or a student clicks again and wonders. The button then
 *   says so for a moment ("Réponses effacées", in the verdict green), and every exercise that held
 *   an answer flashes once -- the answers vanish where the eye already is.                       */
var WEBEX_ARMED_MS = 6000, WEBEX_DONE_MS = 2500;

function webex_bar() {
  if (!webex_store || !webex_list || webex_list.length === 0) return;

  var css  = window.getComputedStyle(document.documentElement);
  var prop = function (n) { return css.getPropertyValue(n).replace(/"/g, "").trim(); };
  var label = prop("--webex-reset"), armed = prop("--webex-reset-confirm"),
      done = prop("--webex-reset-done") || label;

  var bar = document.createElement("div");
  bar.className = "webex-reset-bar";

  var btn = document.createElement("button");
  btn.className = "webex-reset-button";
  btn.type = "button";
  btn.textContent = label;

  var timer = null;
  var rest = function () {
    clearTimeout(timer);
    btn.dataset.state = "";
    btn.textContent = label;
  };

  btn.onclick = function () {
    if (this.dataset.state !== "armed") {
      clearTimeout(timer);
      this.dataset.state = "armed";
      this.textContent = armed;
      timer = setTimeout(rest, WEBEX_ARMED_MS);
      return;
    }
    var touched = webex_answered_boxes();
    try { webex_store.removeItem(webex_page); } catch (e) {}
    webex_clear();
    clearTimeout(timer);
    this.dataset.state = "done";
    this.textContent = done;
    webex_flash(touched);
    timer = setTimeout(rest, WEBEX_DONE_MS);
  };
  /* Only an ARMED button disarms on blur: the "erased" message stays its few seconds even when the
   * reader has already clicked elsewhere. */
  btn.onblur = function () { if (this.dataset.state === "armed") rest(); };

  bar.appendChild(btn);
  webex_bar_place(bar);
}

/* Where the button goes, first match wins:
 *   1. into the author's line under the title (`.txtheme-byline`, written by the txtheme format on
 *      a page whose title is the body's first H1), where it sits on the right of the name;
 *   2. after a title block that holds a title (a book chapter, a document with `title:`);
 *   3. after the first H1 of the page;
 *   4. at the head of <main>.
 * WARNING: a title block WITHOUT a title is not an anchor. Quarto writes one for an author alone,
 *   before the body -- anchoring there put the button above the page's title. */
function webex_bar_place(bar) {
  var host = document.querySelector("main") || document.body;
  var line = host.querySelector(".txtheme-byline");
  if (line) { line.appendChild(bar); return; }

  var title = host.querySelector("#title-block-header");
  var anchor = title && title.querySelector(".title") ? title : host.querySelector("h1");
  if (anchor) anchor.parentElement.insertBefore(bar, anchor.nextSibling);
  else host.insertBefore(bar, host.firstChild);
}

/* The numbered exercises and boxes that hold an answer or a submitted section, read BEFORE the
 * page is cleared -- afterwards nothing tells them apart. */
function webex_answered_boxes() {
  var boxes = document.getElementsByClassName("webex-box"), out = [], i;
  for (i = 0; i < boxes.length; i++) {
    var b = boxes[i], hit = false, els, j;
    els = b.querySelectorAll(".webex-solveme, textarea");
    for (j = 0; j < els.length && !hit; j++) if (els[j].value) hit = true;
    els = b.querySelectorAll(".webex-radiogroup input, .webex-checkbox input");
    for (j = 0; j < els.length && !hit; j++) if (els[j].checked) hit = true;
    els = b.getElementsByClassName("webex-select");
    for (j = 0; j < els.length && !hit; j++) if (els[j].selectedIndex > 0) hit = true;
    if (!hit && b.querySelector(".webex-check:not(.unchecked)")) hit = true;
    if (!hit && b.classList.contains("webex-check") && !b.classList.contains("unchecked")) hit = true;
    /* A nested box is flashed with its parent, never on its own on top of it. */
    if (hit && !(b.parentElement && b.parentElement.closest(".webex-box"))) out.push(b);
  }
  return out;
}

/* One brief flash per box (webex.css, `.webex-just-reset`), removed when it is over so a second
 * reset flashes again. The class is taken off first and the layout read, which restarts the
 * animation on a box that is still flashing. */
function webex_flash(boxes) {
  boxes.forEach(function (b) {
    b.classList.remove("webex-just-reset");
    void b.offsetWidth;
    b.classList.add("webex-just-reset");
    setTimeout(function () { b.classList.remove("webex-just-reset"); }, 1200);
  });
}

/* === SECTION: copying a code block with blanks ======================================
 *
 * A code block with `⟦answer⟧` blanks (the Lua filter) carries its fields INSIDE the <code>, and
 * Quarto's copy button copies `innerText`, which never includes an <input>'s value: the reader
 * would paste the code with holes in it. This handler copies the code as typed instead.
 * WARNING: it is registered on `document` in the CAPTURE phase, so it runs before ClipboardJS,
 *   which listens on document.body in the bubbling phase -- and stops the event only for a block that
 *   holds a field. Every other copy button is Quarto's business, untouched.
 * WARNING: ClipboardJS.copy() first, the static copy of the library Quarto already ships: it
 *   selects a hidden textarea and runs execCommand, which works on a `file://` page -- the REAL
 *   case, a séance is opened offline. navigator.clipboard is only a fallback.                     */

/* The text of a node, each field replaced by what was typed in it (an empty field adds nothing). */
function webex_code_text(node) {
  var s = "", kids = node.childNodes || [], i, n;
  for (i = 0; i < kids.length; i++) {
    n = kids[i];
    if (n.nodeType === 3) s += n.nodeValue;
    else if (n.nodeType === 1) s += n.tagName === "INPUT" ? (n.value || "") : webex_code_text(n);
  }
  return s;
}

function webex_copy_code(e) {
  var t = e.target;
  var btn = t && t.closest ? t.closest(".code-copy-button") : null;
  if (!btn || !btn.parentElement) return;
  /* Quarto 1.10: div.code-copy-outer-scaffold > (div.sourceCode > pre > code) + button */
  var code = btn.parentElement.querySelector("code");
  if (!code || !code.querySelector(".webex-solveme")) return;

  e.preventDefault();
  e.stopPropagation();
  var text = webex_code_text(code);
  if (window.ClipboardJS && window.ClipboardJS.copy) window.ClipboardJS.copy(text);
  else if (window.navigator && navigator.clipboard) navigator.clipboard.writeText(text);

  /* Quarto's own feedback, the icon half of it: the tooltip's words live in Quarto's inline
   * script, translated there, and are not reachable from here. */
  btn.blur();
  btn.classList.add("code-copy-button-checked");
  setTimeout(function () { btn.classList.remove("code-copy-button-checked"); }, 1000);
}

window.addEventListener("load", function() {
  console.log("webex onload");

  webex_plan_copies();     /* first: a copied plane must exist before anything binds to it */
  webex_infobulles();      /* then the profiles' tooltips, copies included */

  document.addEventListener("click", webex_copy_code, true);
  
  
 /* RStudio viewer pane open URLs with ?viewer_pane = 1 : use it in css ?
  var URLparams = new URLSearchParams(window.location.search);
  const viewer_pane = URLparams.get(`viewer_pane`);
  if (viewer_pane = "1") {
      document.style.setProperty('--TOC_width', "20%");
  } else {
      document.style.setProperty('--TOC_width', 0);
  }
  */

  
  /* Quarto PREPENDS an exercise's name into the first paragraph of its body -- and when the body
   * opens with anything else (a part, a comment, a chunk) it INVENTS that paragraph, holding only
   * the name and a non-breaking space. Under the title band that space is an empty line and a
   * paragraph margin: a hole between the band and the statement. No selector can see a text node,
   * so the paragraph is marked here and the space removed. */
  document.querySelectorAll(".exercise > p:first-child > .theorem-title").forEach(function(t) {
    var p = t.parentNode;
    if (p.children.length !== 1) return;
    var others = Array.prototype.filter.call(p.childNodes, function(n) { return n !== t; });
    if (!others.every(function(n) { return n.nodeType === 3 && /^[\s\u00a0]*$/.test(n.nodeValue); })) return;
    others.forEach(function(n) { p.removeChild(n); });
    p.classList.add("webex-title-only");
  });

  /* set up solution buttons */
  var buttons = document.getElementsByTagName("button");

  for (var i = 0; i < buttons.length; i++) {
    if (buttons[i].parentElement.classList.contains('webex-solution')) {
      buttons[i].onclick = b_func;
    }
  }

  var check_sections = document.getElementsByClassName("webex-check");
  console.log("check:", check_sections.length);
  
  var sh_answers = window.getComputedStyle(document.documentElement).getPropertyValue('--show_answers').replace(/"/g, '');


  for (var i = 0; i < check_sections.length; i++) {
    check_sections[i].classList.add("unchecked");

    let btn = document.createElement("button");
    btn.type = "button";        /* textbox() writes a <form>, where a typeless button submits */
    btn.innerHTML = sh_answers ;
    btn.classList.add("webex-check-button");
    btn.onclick = check_func;

    let spn = document.createElement("span");
    spn.classList.add("webex-total_correct");

    webex_place(check_sections[i], btn, spn);

    /* The live region is created NOW and filled later. A region born and filled in the same
     * tick is announced by no screen reader reliably; one that has been in the page all along
     * is read the moment its text changes. */
    let say = document.createElement("p");
    say.classList.add("webex-say");
    say.setAttribute("role", "status");
    check_sections[i].appendChild(say);
  }

  /* set up webex-solveme inputs */
  var solveme = document.getElementsByClassName("webex-solveme");

  for (var i = 0; i < solveme.length; i++) {
    /* make sure input boxes don't auto-anything */
    solveme[i].setAttribute("autocomplete","off");
    solveme[i].setAttribute("autocorrect", "off");
    solveme[i].setAttribute("autocapitalize", "off");
    solveme[i].setAttribute("spellcheck", "false");
    solveme[i].value = "";

    /* adjust answer for ignorecase or nospaces */
    var cl = solveme[i].classList;
    var real_answer = solveme[i].dataset.answer;
    if (cl.contains("ignorecase")) {
      real_answer = real_answer.toLowerCase();
    }
    if (cl.contains("nospaces")) {
      real_answer = real_answer.replace(WEBEX_WS, "");
    }
    solveme[i].dataset.answer = real_answer;

    /* attach checking function */
    solveme[i].onkeyup = solveme_func;
    solveme[i].onchange = solveme_func;
  }

  /* set up radiogroups */
  var radiogroups = document.getElementsByClassName("webex-radiogroup");
  for (var i = 0; i < radiogroups.length; i++) {
    radiogroups[i].onchange = radiogroups_func;
  }

  /* set up checkboxes */
  var checkboxes = document.getElementsByClassName("webex-checkbox");
  
  for (var i = 0; i < checkboxes.length; i++) {
    checkboxes[i].onchange = checkboxes_func;
  }



  /* set up selects */
  var selects = document.getElementsByClassName("webex-select");
  for (var i = 0; i < selects.length; i++) {
    selects[i].onchange = select_func;
  }

  /* set up clickable table cells */
  var clickcells = document.getElementsByClassName("webex-cell");
  for (var i = 0; i < clickcells.length; i++) {
    clickcells[i].onclick = clickcell_func;
    /* a span is not a control: the role, the tab stop and the two keys have to be given to it */
    clickcells[i].setAttribute("role", "button");
    clickcells[i].setAttribute("tabindex", "0");
    /* WARNING: the handler itself, never `this.click()` -- a point of a factorial plane is an SVG
     * element, and SVG elements have no click() method: Enter and Space did nothing on them. */
    clickcells[i].onkeydown = function(e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); clickcell_func.call(this); }
    };
  }

  /* a factorial plane: the boxes around its label targets, and its relays */
  webex_plans();

  /* written answers: the counter and the gate exist BEFORE the restore, which refills them */
  webex_textboxes();

  /* Everything is wired: collect the widgets once, put back what was answered and what was
   * submitted, and only then allow saving. */
  webex_store = webex_storage();
  webex_page  = webex_page_key();
  webex_list  = webex_widgets();
  webex_restore();
  webex_bar();
  webex_ready = true;

  update_total_correct();
});
