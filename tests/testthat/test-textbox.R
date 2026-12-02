# PURPOSE: the textarea markup -- well-formed attributes, and the invitation as a placeholder.
# ROLE: formations_stat kept a private copy of this function for years, for one default; the copy
#   is gone, so what it fixed has to be held here.

test_that("every attribute is quoted and the box borders itself with currentColor", {
  html <- textbox(rows = 3, cols = 40, placeholder = "")
  expect_match(html, ' cols="40"', fixed = TRUE)
  expect_match(html, ' rows="3"', fixed = TRUE)
  expect_match(html, ' name="text_[0-9]+"')
  expect_match(html, "border: 2px solid currentColor;", fixed = TRUE)
  # no stray quote: every `="` opened is closed before the next attribute
  expect_length(gregexpr('"', html)[[1]], 8L)
})

test_that("the invitation is a placeholder, never content", {
  html <- textbox(2, placeholder = "Réponse libre")
  expect_match(html, ' placeholder="Réponse libre"', fixed = TRUE)
  expect_match(html, "></textarea>", fixed = TRUE)          # the box itself is empty

  # `text` still prefills, for the caller who wants it
  expect_match(textbox(2, text = "abc", placeholder = ""), ">abc</textarea>", fixed = TRUE)

  # no placeholder asked, none written
  expect_false(grepl("placeholder", textbox(2, placeholder = ""), fixed = TRUE))
  expect_false(grepl("placeholder", textbox(2, placeholder = NULL), fixed = TRUE))
})

test_that("a placeholder carrying a quote cannot break out of its attribute", {
  html <- textbox(2, placeholder = 'a "b" c')
  expect_false(grepl('placeholder="a "b" c"', html, fixed = TRUE))
  expect_match(html, "&quot;", fixed = TRUE)
})

test_that("`mots` writes the threshold the script gates the correction on, and nothing at 0", {
  # The gate lives in webex.js (tests/testthat/js/check-answers.js); this is the half R owns: the
  # threshold reaches the page as data, and a box without one carries no trace of it.
  expect_match(textbox(3, placeholder = "", mots = 10), ' data-mots="10"', fixed = TRUE)
  expect_false(grepl("data-mots", textbox(3, placeholder = "", mots = 0), fixed = TRUE))
  expect_false(grepl("data-mots", textbox(3, placeholder = ""), fixed = TRUE))
  old <- options(webexercices_textbox_mots = 8)
  on.exit(options(old), add = TRUE)
  expect_match(textbox(3, placeholder = ""), ' data-mots="8"', fixed = TRUE)
  expect_error(textbox(3, mots = -1), "whole number")
  expect_error(textbox(3, mots = "beaucoup"), "whole number")
})

test_that("an invitation the author wrote is marked, so the page does not replace it", {
  # webex.js writes its own invitation over a box that gates a button, unless the box carries
  # data-webex-ph (tests/testthat/js/check-answers.js): only an explicit, non-empty one does.
  expect_match(textbox(2, placeholder = "Pourquoi ?", mots = 5), ' data-webex-ph="1"', fixed = TRUE)
  expect_false(grepl("data-webex-ph", textbox(2, placeholder = "", mots = 5), fixed = TRUE))
  old <- options(webexercices_textbox_text = "Answer")
  on.exit(options(old))
  expect_false(grepl("data-webex-ph", textbox(2, mots = 5), fixed = TRUE))
})
