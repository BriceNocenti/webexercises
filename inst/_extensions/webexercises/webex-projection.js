/* PURPOSE: a correction projected to the whole class. In every table to reveal (`.tx-reveler`):
 *   - a click on one of its answer cells reveals the answers of every row sharing its key (a second
 *     click hides them), when the switch at the bottom left has hidden them all;
 *   - a click on a row's label puts every row sharing its key in focus, a click on the table's title
 *     the whole table (a second click lifts it); a double click puts only that row in focus; Ctrl,
 *     Cmd or Shift + click adds or removes one row, to choose several by hand.
 *   The key is the `data-focus` of the row's cells, written by tx_reveler()'s `focus` -- by default
 *   the row variable's block.
 * ROLE: loaded by webexercises.lua in a revealjs document only, with webex-projection.css. The
 *   markup comes from formations_stat's tx_reveler() (R/setup.R), on tabxplor's own tables:
 *   `td.tx-rv` is a row label, `span.tx-reveler-reponse` an answer, `.tabxplor-caption` a title,
 *   `div.tx-reveler-grille` the grid of tables.
 * KEY CONSTRAINTS:
 *   - Answers are SHOWN when the page opens, and nothing is remembered: the same file goes to the
 *     students afterwards, who must find the answers in their cells; the teacher hides them with
 *     one click at the start of the correction.
 *   - The state lives in classes only (`.tx-reveler-masque` on <body>, `.tx-reveler-revelee` and
 *     `.tx-reveler-active` on a row), so the stylesheet decides what hidden looks like.
 *   - A double click arrives as two clicks first: the first focuses the rows, the second lifts them,
 *     and the dblclick then focuses its own row. Nothing is lost in between.
 *   - Tables of the same shape share their column widths (align()), so that a column of the grid
 *     reads as one structure.
 *   - The grid is shrunk, never the slide: its columns and its font size are chosen so that the
 *     slide holds it, in height and in width, at the largest font (reveal.js's own scaling then fits
 *     the slide to the screen). A slide is measured only when it is shown: one that reveal.js keeps
 *     at display:none measures zero.
 */
(function () {
  "use strict";
  // RESERVE: the band left free at the bottom of a slide, for the answers switch and the slide number
  //   (the switch sits 12 px from the bottom and is about 22 px high).
  var MAX = 44, MIN = 12, RESERVE = 36;

  function closestRow(el) { return el && el.closest ? el.closest("tr") : null; }

  // The largest font at which the slide holds every grid, in height and in width.
  function shrink(slide, grids, height) {
    var blocs = slide.querySelectorAll(".tx-reveler-bloc, .tx-reveler-bloc .tx-scrollbox");
    // WARNING: the bottom of the CONTENT, not the slide's scrollHeight: a reveal.js slide is as tall
    //   as the presentation (1080 px) whatever it holds, so its scrollHeight never says it fits.
    function bottom() {
      var b = 0;
      for (var c = slide.firstElementChild; c; c = c.nextElementSibling) b = Math.max(b, c.offsetTop + c.offsetHeight);
      return b;
    }
    function over() {
      if (bottom() > height - RESERVE) return true;
      // a table wider than its column overflows into the next one: the column box says so
      for (var k = 0; k < blocs.length; k++) if (blocs[k].scrollWidth > blocs[k].clientWidth + 1) return true;
      return false;
    }
    var px = MAX;
    for (var i = 0; i < grids.length; i++) grids[i].style.fontSize = px + "px";
    while (px > MIN && over()) {
      px--;
      for (var j = 0; j < grids.length; j++) grids[j].style.fontSize = px + "px";
    }
    return px;
  }

  // DESIGN: tables of the same shape (as many columns) are given the same column widths, so that in
  //   each column of the grid their columns line up: a grid of small tables then reads as one
  //   structure. Each column takes the widest of its cells across those tables, measured at the
  //   tables' natural width (max-content) and set in em on the header cells, so that it scales with
  //   the font the fit then chooses.
  // WARNING: `width`, not `min-width`: Chrome ignores min-width on a table cell; in an automatic
  //   table layout, a cell's width is already a minimum.
  // WARNING: offsetWidth, never getBoundingClientRect(): reveal.js scales the slide with a transform,
  //   and a bounding box is in screen pixels, not in the layout pixels the font size is given in.
  function align(slide) {
    var groups = {};
    var tables = slide.querySelectorAll("table.tx-reveler");
    for (var i = 0; i < tables.length; i++) {
      var head = tables[i].querySelector("thead tr:last-child");
      if (!head) continue;
      var k = head.children.length;
      (groups[k] = groups[k] || []).push({ table: tables[i], cells: head.children });
    }
    Object.keys(groups).forEach(function (k) {
      var g = groups[k], widest = [];
      if (g.length < 2) return;
      g.forEach(function (t) {
        t.table.style.width = "max-content";
        for (var c = 0; c < t.cells.length; c++) t.cells[c].style.width = "";
      });
      // WARNING: in the em of each header CELL, which is smaller than the table's (0.75em): in the
      //   table's em, every width came out a quarter too narrow, and the content won.
      var em = function (cell) { return parseFloat(window.getComputedStyle(cell).fontSize) || 16; };
      g.forEach(function (t) {
        for (var c = 0; c < t.cells.length; c++) widest[c] = Math.max(widest[c] || 0, t.cells[c].offsetWidth / em(t.cells[c]));
      });
      g.forEach(function (t) {
        t.table.style.width = "";
        for (var c = 0; c < t.cells.length; c++) {
          t.cells[c].style.boxSizing = "border-box";
          t.cells[c].style.width = widest[c].toFixed(3) + "em";
        }
      });
    });
  }

  // DESIGN: the number of columns is CHOSEN here, not taken from the author: one to four are tried
  //   and the one giving the largest font is kept (the authored one on a tie). Three short tables
  //   read better side by side, five long ones in two columns, and only measuring knows which.
  function fit(slide, height) {
    var grids = slide ? slide.querySelectorAll(".tx-reveler-grille") : [];
    if (!grids.length || !height) return;
    align(slide);
    var blocks = [], authored = [], most = 1;
    for (var i = 0; i < grids.length; i++) {
      blocks[i] = grids[i].querySelectorAll(":scope > .tx-reveler-bloc").length || 1;
      authored[i] = parseInt(grids[i].style.getPropertyValue("--tx-colonnes"), 10) || 2;
      most = Math.max(most, blocks[i]);
    }
    function columns(n) {
      for (var j = 0; j < grids.length; j++)
        grids[j].style.setProperty("--tx-colonnes", Math.min(n, blocks[j]));
    }
    var best = 0, bestN = authored[0];
    for (var n = 1; n <= Math.min(most, 4); n++) {
      columns(n);
      var px = shrink(slide, grids, height);
      if (px > best || (px === best && n === authored[0])) { best = px; bestN = n; }
    }
    columns(bestN);
    shrink(slide, grids, height);
  }

  function setup() {
    var tables = document.querySelectorAll("table.tx-reveler");
    if (!tables.length) return;
    var body = document.body;

    var button = document.createElement("button");
    button.type = "button";
    button.className = "tx-reveler-bouton";
    function label() {
      button.textContent = body.classList.contains("tx-reveler-masque") ?
        "Afficher les réponses" : "Masquer les réponses";
    }
    button.addEventListener("click", function (ev) {
      ev.stopPropagation();
      var hide = !body.classList.contains("tx-reveler-masque");
      body.classList.toggle("tx-reveler-masque", hide);
      var shown = document.querySelectorAll("table.tx-reveler tr.tx-reveler-revelee");
      for (var i = 0; i < shown.length; i++) shown[i].classList.remove("tx-reveler-revelee");
      label();
      button.blur();
    });
    label();
    body.appendChild(button);

    // A row's key: the `data-focus` its cells carry. Rows sharing it are focused and revealed together
    //   -- by default a row variable's block; one tab per variable makes it the whole table.
    function keyOf(row) {
      var c = row && row.querySelector ? row.querySelector("[data-focus]") : null;
      return c ? c.getAttribute("data-focus") : null;
    }
    function rowsWith(table, key) {
      var out = [], rows = table.tBodies.length ? table.tBodies[0].rows : [];
      for (var i = 0; i < rows.length; i++) if (key === null || keyOf(rows[i]) === key) out.push(rows[i]);
      return out;
    }
    function clearFocus() {
      var active = document.querySelectorAll("table.tx-reveler tr.tx-reveler-active");
      for (var i = 0; i < active.length; i++) active[i].classList.remove("tx-reveler-active");
    }
    // These rows in focus, or out of it if they already were, alone.
    function focusRows(rows) {
      var all = rows.length > 0;
      for (var i = 0; i < rows.length; i++) if (!rows[i].classList.contains("tx-reveler-active")) all = false;
      var others = document.querySelectorAll("table.tx-reveler tr.tx-reveler-active").length - (all ? rows.length : 0);
      clearFocus();
      if (all && others === 0) return;
      for (var j = 0; j < rows.length; j++) rows[j].classList.add("tx-reveler-active");
    }
    function labelOf(t) {
      var td = t && t.closest ? t.closest("td") : null;
      // a row label (`tx-rv`), or the block's variable name beside it (`tx-vname`, rowspan)
      var ok = td && (td.classList.contains("tx-rv") || td.classList.contains("tx-vname"));
      return ok && td.closest("table.tx-reveler") && td.closest("tbody") ? td : null;
    }

    document.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var cap = t.closest(".tx-reveler-bloc > .tabxplor-caption");
      if (cap) {
        var tb = cap.parentNode.querySelector("table.tx-reveler");
        if (tb) focusRows(rowsWith(tb, null));
        return;
      }
      var table = t.closest("table.tx-reveler");
      if (!table) return;
      var td = t.closest("td");
      if (!td) return;
      var row = td.parentNode;
      if (td.querySelector(".tx-reveler-reponse")) {
        if (!body.classList.contains("tx-reveler-masque")) return;
        var rows = rowsWith(table, keyOf(row)), on = !row.classList.contains("tx-reveler-revelee");
        for (var i = 0; i < rows.length; i++) rows[i].classList.toggle("tx-reveler-revelee", on);
        return;
      }
      if (!labelOf(t)) return;
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey) { row.classList.toggle("tx-reveler-active"); return; }
      focusRows(rowsWith(table, keyOf(row)));
    });

    document.addEventListener("dblclick", function (ev) {
      var td = labelOf(ev.target);
      if (!td) return;
      clearFocus();
      td.parentNode.classList.add("tx-reveler-active");
    });

    var R = window.Reveal;
    if (R && typeof R.on === "function") {
      var height = function () { var c = R.getConfig ? R.getConfig() : null; return c ? c.height : 0; };
      var current = function () { fit(R.getCurrentSlide && R.getCurrentSlide(), height()); };
      if (R.isReady && R.isReady()) current();
      R.on("ready", current);
      R.on("slidechanged", current);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
  else setup();
})();
