# Content

Interface text and voice: generic or long labels, error message parts, one term per thing across screens, and what breaks with longer, Portuguese, empty, single and hundreds of items.

Skills:

- `lazuli-content-interface-writing`: Use when writing or reviewing the words of an interface, such as button and link labels that only say Submit or OK, headings, form labels, the wording of error messages that only say Invalid and of empty states, one consistent name or term per thing across screens, and checking that layouts survive longer translated text, long Portuguese text, empty lists, one item and hundreds of items.
- `lazuli-content-voice`: Use when defining or reviewing how a product speaks, such as its brand voice and tone of voice, words to use and avoid, tone by moment in errors, empty states and success, plain language for the audience, and copy only this product could have instead of generic sentences that sound like any company.

## How it runs

`rules/content/` holds the rules to write the words of an interface (`CW`), to give a product a voice (`CV`) and the checks (`CR`). Two skills carry the content: `lazuli-content-interface-writing` (button and link labels, headings, error and empty-state messages, one name per thing, and layouts under longer, Portuguese, empty, one and many items) and `lazuli-content-voice` (three "this, not that" traits in `## Voice` of `LAZULI.md`, tone by moment, the audience's words, copy only this product could have). Run it with `check-design --area content`, for example `check-design ./index.html --area content`. Three measurers run:

- `content` reads the words of the page as rendered: the accessible name of every button (a name that is only a generic word such as "Submit" or "OK", the number of words, one capitalization style across buttons) and the visible error messages (a generic phrase, a code alone, or a message tied to a field that does not name it). Only what is already on the page is read: the CLI never submits a form, so an error state has to be staged by the app's own means and checked as its own page.
- `terms` compares screens and runs only with two or more screens (`check-design ./home.html ./pricing.html`, or `--site` for the `Target` lines in `LAZULI.md`): one destination linked from navigation under two names (CR5), and one term written two ways such as "E-mail" and "Email" (CR6). With one screen it does not run and the report says so.
- `extreme` runs the cases that need a fresh page, at every width: every text grown by one factor (the language changes), long Portuguese text in every label, heading and paragraph, every list emptied, with one item and with hundreds. The cases run on a script-free copy of the page: nothing in it runs, and nothing but styles, fonts and images is requested, on any host, a local file or a site that is not local alike. On a page that is not local nothing is clicked, typed, selected or submitted. The report gives only new breaks: the copy is also read untouched, and only what a case adds (a sideways scroll, a text that spills out of its box, a text cut or cut away, a pair of texts that overlap) is reported. Lists are found by structure (list elements and repeated block-level siblings, leaving out navigation, menus, tab lists, selects and forms), and a list built by script does not exist in the copy.

What the extreme cases do not see, said in the report and here: text the page walk does not keep (a box under a clipping parent that is not its containing block, content below the scroll area of an app shell) is never tested. Text inside one block never forms a pair, so inline elements moved by relative positioning or negative margins inside one block are not compared for overlap. Text hidden from assistive technology (`aria-hidden`) is a decorative layer: no case changes or reads it. For overlap, each line box is clamped to its computed line-height, so word boxes of a heading at tight leading do not pair, and neither do texts of two blocks that touch only through tight leading. A visible layer behind the text can still form pairs when the text grows over it, absolutely positioned labels that receive long text pair with every neighbour they reach (true pairs by this definition), and text in a fixed or sticky box can pair with the text that moves under it, so read each pair named before calling it a defect. List items are block-level: the inline word or letter spans of a heading are never a list (the word spans of a flex or grid heading are blockified and can still be read as a list), and a row of inline chips is not tested with many items. A slow page may leave the list cases unchecked: a width has a time cap, the cases left are named in a note, and no cap moves to make them fit.

Which findings are hints and which are norms: CR1 to CR11 each rest on a hypothesis with an id in `rules/content/HYPOTHESES.md` (the phrase lists, the word cutoff of button names, the growth factor, the size and sample of each case), so they are hints, never failures, and the phrase lists are our claim. CW6 (headings and labels describe their topic or purpose, WCAG 2.4.6) is a norm judged by a reviewer in words and a declared break never waives it. CR12 (text only this product could have) has no measure: a fresh agent that did not write the copy runs the swap test in `review-design`, and the CLI never says copy is clear, has a voice or is on brand. The voice itself is prose under `## Voice` and no measure parses it. CR13 (every number, scarcity line and result claim has its source on the page) has no measure either: on a page with sales copy the reviewer walks it as a checklist, one line per claim with where its source is shown, and the CLI never says a claim is true, legal or proven. It rests on two texts opened on 2026-11-27, Brazil's Consumer Defense Code (Law 8.078/1990, articles 36 to 38) and the US FTC Health Products Compliance Guidance; asking for the source on the page itself is our claim. In regulated sectors (food supplements, health, finance) a person who knows the local regulation reviews the claims; the kit does not.

The post-edit hook leaves content out, because the extreme cases add a source open and six case pages per width. It checks every other area except motion; run `check-design <target> --area content` after writing copy, and quote its findings with their limits.

## Rules

### Create

#### CV1 The voice is declared as three traits

Declare the voice in `## Voice` of LAZULI.md before writing copy: three traits, each written as "this, not that", each with a sample sentence in that voice. Every piece of copy is written and reviewed against those lines.

- Why: A voice that is not written down drifts with each writer and each screen; a trait with its opposite and a sample can be checked, a single adjective cannot. (our claim)
- Origin: Hypothesis
- Source: Our claim: the three-trait form comes from the kit author's internal product plan. Related reading, not the source of the rule: Mailchimp Content Style Guide, Voice and Tone, https://styleguide.mailchimp.com/voice-and-tone/ (section "Voice", opened 2026-11-26) describes its voice in pairs such as smart but not snobbish.
- When to break: A product with no copy of its own (a tool whose every word is fixed by a platform), declared with break-a-rule first.
- Effect of the break: No voice to declare, since nothing is written in it.
- Test: The reviewer reads `## Voice` and checks for three traits, each with its opposite and a sample sentence; a missing part is a finding.
- Example: "Direct, not curt: 'Your order ships tomorrow.'"
- Counterexample: "Friendly, innovative and professional." with no opposite and no sample.
- Checked by: your agent or a reviewer

#### CV2 Text only this product could have

Write text only this product could have. Run the swap test on every headline and lead sentence: replace the product name with a competitor's; a sentence that still holds is rewritten around a fact only this product has (a place, a number it owns, a way of working, a person). How the test is run is the hypothesis H10 in `HYPOTHESES.md` of this area.

- Why: Generic sentences that would serve any company are the default level of copy; text that only this product could say is what makes it recognizable. (our claim)
- Origin: Hypothesis H10
- Source: Our claim: the test comes from the kit author's internal product plan (content row, award level: text only that product could have, with a recognizable voice; default level: generic sentences that would serve any company). No page opened on 2026-11-26 states it.
- When to break: A legal or regulatory sentence whose wording is fixed, declared with break-a-rule first.
- Effect of the break: The fixed wording stays exact, at the cost of a generic sentence where it sits.
- Test: The reviewer runs the swap test: a fresh agent that did not write the copy replaces the product name with a competitor's in each headline and lead sentence and lists the ones that still hold (CR12). It is judged in words; the CLI never says copy has a voice.
- Example: "We fit your glasses in the shop on Rua Diamantina while you wait, with the lab behind the counter."
- Counterexample: "We offer innovative solutions with quality and commitment."
- Checked by: your agent or a reviewer

#### CV3 Words to use and words to avoid

List the words the product always uses and the ones it avoids in `## Voice` of LAZULI.md, with the word to use in place of each avoided one, and take every screen's words from there. The names of things chosen for CW2 go on the same list.

- Why: A shared list keeps the same idea in the same word across writers and screens, and keeps out the words the audience reads as cold, vague or foreign. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 sets this as a rule for a product. Related reading, not the source of the rule: GOV.UK, A to Z style guide, https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/ (entry "Words to avoid", opened 2026-11-26) keeps such a list, each avoided word with the word to use instead.
- When to break: Never needed: a product that has no word to avoid writes an empty list and says so.
- Effect of the break: None to buy: the list costs nothing to keep.
- Test: The reviewer reads the list in `## Voice` and searches the copy of every screen for the avoided words; each one found is a finding.
- Example: "Use: appointment. Avoid: slot. Use: plan. Avoid: package."
- Counterexample: The same booking called "appointment", "slot" and "session" on three screens, with no list behind it.
- Checked by: your agent or a reviewer

#### CV4 The tone moves with the moment, the voice stays

The voice stays the same everywhere; the tone moves with the moment. Plainer and calmer for errors, money and loss; warmer for success and empty states (our claim). Write in `## Voice` how the tone changes in errors, empty states and success.

- Why: The same voice keeps the product recognizable, and a tone that fits the moment keeps it from joking at someone who just lost their work. The pairing of moments with tones is our claim.
- Origin: Published source
- Source: Mailchimp Content Style Guide, Voice and Tone, https://styleguide.mailchimp.com/voice-and-tone/ (sections "Voice" and "Tone", opened 2026-11-26): you have the same voice all the time, but your tone changes; it is always more important to be clear than entertaining. Which tone goes with errors, money, loss, success and empty states is our claim.
- When to break: A product whose every moment is serious (a medical result, a legal notice) keeps one calm tone, declared with break-a-rule first.
- Effect of the break: One steady tone, at the cost of warmth in the few good moments.
- Test: The reviewer reads the error, empty and success messages side by side against `## Voice` and says whether each tone fits its moment and the voice is the same in all three.
- Example: Error: "We could not charge your card. Nothing was taken; try another card." Success: "Done. Your first plan starts today."
- Counterexample: Error: "Oops! Something went wrong" with a joke, for a failed payment.
- Checked by: your agent or a reviewer

#### CV5 Plain words of the declared audience

Write in the plain words of the audience declared in `## Audience` of LAZULI.md (reading that section is our claim): no internal jargon, no term only the team uses. In delegate mode, when the kit explains its choices to the owner, no design jargon either (our claim).

- Why: Plain words let the audience act without stopping to translate. The two audiences of the kit (the people who use the product, and the owner in delegate mode) are our claim from the kit author's internal product plan.
- Origin: Published source
- Source: GOV.UK, A to Z style guide, https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/ (entries "plain English" and "Words to avoid", opened 2026-11-26): content should be written in plain English, with a list of words to avoid and the plain word to use instead. Reading the declared audience and the delegate mode is our claim.
- When to break: An audience that uses a technical term every day (clinicians, accountants) may read it plainly, named under `## Audience` and declared with break-a-rule first.
- Effect of the break: The audience's own term is exact for them, at the cost of anyone outside it.
- Test: The reviewer reads the copy as the person in `## Audience` and marks every word that person would not use; in delegate mode the reviewer also marks design terms in the explanations.
- Example: "Your order ships tomorrow" for shoppers, and "The button is larger so it is easier to tap" for the owner.
- Counterexample: "Fulfilment SLA pending" for shoppers, and "Increased the hit area to meet the target size heuristic" for the owner.
- Checked by: your agent or a reviewer

#### CV6 Specific over superlative

Say something specific instead of a superlative: a number, a name, a place or a fact the product owns in place of "best", "innovative", "leading" or "solutions".

- Why: A superlative is claimed by everyone and checked by no one; a specific fact can be believed and only fits this product. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. Related reading: Mailchimp Content Style Guide, Voice and Tone, https://styleguide.mailchimp.com/voice-and-tone/ (section "Voice", opened 2026-11-26) prefers the subtle over the noisy.
- When to break: A superlative that is a checked fact with its source next to it (an award, a ranking), declared with break-a-rule first.
- Effect of the break: A claim that can be believed, since its proof is next to it.
- Test: The reviewer marks every superlative and vague word in the copy and asks for the fact behind it; one with no fact is a finding.
- Example: "Open since 1998 on the same corner, with the same baker."
- Counterexample: "The best bakery in town, with innovative solutions for you."
- Checked by: your agent or a reviewer

#### CW1 A button or link says what happens

A button or link says what happens when it is pressed, in the words of the outcome: "Send message", "Save and continue", "See pricing". Never only "Submit", "OK" or "Click here". For links, AU2 covers a name that says where the link goes. The phrase list the kit reads as naming no outcome is the hypothesis H1 in `HYPOTHESES.md` of this area.

- Why: A person scanning a screen reads the controls first; a label that names the outcome lets them act without reading the text around it, and one that names nothing makes them guess. (our claim)
- Origin: Hypothesis H1
- Source: Our claim: the phrase list of H1 was written before any page was read. Related reading, not the source of the rule: GOV.UK Design System, Button, https://design-system.service.gov.uk/components/button/ (section "How it works", opened 2026-11-26) says to write button text in sentence case, describing the action it performs, and to add words where needed to describe the action.
- When to break: A word that is generic elsewhere may be the outcome in this product ("Send" in a mail app, "Done" closing an editor whose work is already saved), declared with break-a-rule first.
- Effect of the break: A shorter label where the outcome is already plain from the screen, at the cost of meaning when the control is read alone.
- Test: The reviewer reads every button and link name alone, out of its screen, and says what pressing it does; a name that does not say it is a finding. Link names are also checked by AU2, and check-design lists buttons named only by a generic word (CR1).
- Example: "Book a first visit" on the button that books it, and "Save and continue" where the answers are saved.
- Counterexample: "Submit" under a booking form, and "Click here" after a sentence about pricing.
- Checked by: your agent or a reviewer

#### CW2 One name per thing on every screen

The same action, page or object keeps one name and one spelling on every screen, in navigation, buttons, headings and messages. Choose the name once, list it under `## Voice` (CV3), and reuse it. Two names for one destination and one term written two ways ("E-mail" and "Email", "Log in" and "Login") are the hypotheses H5 and H6 in `HYPOTHESES.md` of this area.

- Why: When a thing changes name between screens, people wonder whether it is a different thing, and the second name costs a moment of doubt each time. (our claim)
- Origin: Hypothesis H5, H6
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. It comes from the kit author's internal product plan (content row: terms consistent across screens).
- When to break: A name that changes on purpose with the person's progress ("Cart" before paying, "Order" after), declared with break-a-rule first, with the change said on the screen where it happens.
- Effect of the break: The name follows the state of the thing, at the cost of one more name to learn.
- Test: The reviewer lists the names used for each page, action and object across the screens of the product and marks any thing with two names or two spellings; check-design compares navigation names (CR5) and spellings (CR6) when it gets two or more screens.
- Example: "Plans" in the menu, "Plans" as the page heading and "See plans" on the home page button.
- Counterexample: "Plans" in the menu, "Pricing" as the heading of the same page, and "Log in" in the header beside "Login" in the footer.
- Checked by: your agent or a reviewer

#### CW3 Labels lead with the meaning and stay short

A label leads with the words that carry its meaning and stays short: the verb and the object first, no filler in front ("Download the report", not "Click here in order to download the report"). The word cutoff the kit uses for button labels is the hypothesis H2 in `HYPOTHESES.md` of this area.

- Why: People read the start of a label and skip the rest; the first words decide whether the control is the one they want. (our claim)
- Origin: Hypothesis H2
- Source: Our claim: the cutoff is the round starting value of H2, set before any page was measured. Related reading, not the source of the cutoff and never a reason to move it: GOV.UK Design System, Button, https://design-system.service.gov.uk/components/button/ (section "How it works", opened 2026-11-26) says you may need more or different words to describe the action; W3C, Understanding SC 2.4.6 Headings and Labels, https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels.html (section "Intent", opened 2026-11-26) says labels and headings do not need to be lengthy.
- When to break: A label that needs more words to be exact (a legal confirmation, a payment that cannot be undone), declared with break-a-rule first.
- Effect of the break: The label carries the whole consequence, at the cost of a slower scan.
- Test: The reviewer reads the first words of each label and says whether they name the action or the object; check-design reads the word count of button names (CR2).
- Example: "Download the report" and "Pay now".
- Counterexample: "Click here if you would like to download the full report".
- Checked by: your agent or a reviewer

#### CW4 An error says what went wrong and how to fix it

An error message says what went wrong, on which field, and how to fix it, in the person's words, without blame and never as a code alone. Where the message sits and how it is tied to its field are XM5 and XR5 of the ux area. The generic-error phrase list the kit reads is the hypothesis H4 in `HYPOTHESES.md` of this area.

- Why: A message that only says something failed leaves the person to find the field and guess the fix; one that names both lets them repair it in one step. (our claim)
- Origin: Hypothesis H4
- Source: Our claim: the phrase list of H4 was written before any page was read. Related reading, not the source of the rule: GOV.UK Design System, Error message, https://design-system.service.gov.uk/components/error-message/ (sections "Be clear and concise" and "Be specific", opened 2026-11-26) says to describe what has happened and tell people how to fix it, and not to use technical jargon, "valid" and "invalid", or blaming words such as "you forgot"; Nielsen Norman Group, Tim Neusesser and Evan Sunwall, Error-Message Guidelines, https://www.nngroup.com/articles/error-message-guidelines/ (section "Communication Guidelines", opened 2026-11-26) says to offer remedies, to avoid phrasing that blames users, and to show error codes for diagnosis only. W3C, Understanding SC 3.3.1 Error Identification, https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html, and Understanding SC 3.3.3 Error Suggestion, https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html (sections "Success Criterion" and "Intent", opened 2026-11-26), are related reading only and are not restated here as a norm.
- When to break: A message that cannot say the fix without exposing data (a failed sign in that must not say which of the two answers was wrong), declared with break-a-rule first.
- Effect of the break: The account stays private, at the cost of a less specific message.
- Test: The reviewer reads each error message of the product and marks the parts it lacks: what went wrong, which field, how to fix it; a message that blames or shows only a code is a finding. XR5 checks that the message is tied to its field, and check-design reads the messages shown on the page (CR4).
- Example: "Enter your phone number with the area code, like 31 98765 4321".
- Counterexample: "Invalid input", "Error 0x0643" and "You forgot the phone".
- Checked by: your agent or a reviewer

#### CW5 One capitalization style for every control

Every control of the product uses one capitalization style, sentence case or title case, chosen once and written under `## Voice`. Proper nouns and brand names keep their own capitals. How the style of a label is read is the hypothesis H3 in `HYPOTHESES.md` of this area.

- Why: Mixed styles make controls look as if they came from different products and draw the eye to the difference instead of the words. (our claim)
- Origin: Hypothesis H3
- Source: Our claim: no page opened on 2026-11-26 sets which style to use. Related reading, not the source of the rule: GOV.UK Design System, Button, https://design-system.service.gov.uk/components/button/ (section "How it works", opened 2026-11-26) writes button text in sentence case.
- When to break: A single control in capitals as part of the brand (a logo-like call to action), declared with break-a-rule first.
- Effect of the break: One control stands apart on purpose, at the cost of reading as louder than the rest.
- Test: The reviewer lists the capitalization of every button, link, tab and menu item and marks any that breaks the declared style; check-design reads the styles of button names (CR3).
- Example: "Book a visit", "See plans" and "Contact us", all in sentence case.
- Counterexample: "Book a Visit" beside "See plans" and "CONTACT US".
- Checked by: your agent or a reviewer

#### CW6 Headings and labels describe topic or purpose

WCAG 2.2 Success Criterion 2.4.6 Headings and Labels (Level AA): Headings and labels describe topic or purpose. Write each heading so it names the topic of the section under it, and each form label so it names what to enter.

- Why: Clear and descriptive headings and labels let people find the information they seek and understand how the parts of a page relate.
- Origin: Norm
- Source: W3C, Understanding SC 2.4.6 Headings and Labels, https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels.html (sections "Success Criterion" and "Intent", opened 2026-11-26): the criterion reads "Headings and labels describe topic or purpose.", Level AA; the intent is to help users understand what information is contained in web pages and how it is organized; labels and headings do not need to be lengthy.
- When to break: No room: the criterion is met or not. A declared break never waives this norm.
- Effect of the break: No effect is bought by a heading or label that does not say its topic or purpose.
- Test: The reviewer reads each heading and label of the page alone and says the topic or purpose it names; one that names neither is a finding, and a declared break never waives it.
- Example: A section headed "Delivery times by region" and a field labelled "Postcode".
- Counterexample: A section headed "Welcome" over the delivery table, and a field labelled "Info".
- Checked by: your agent or a reviewer

#### CW7 Text can grow and the interface still works

The interface keeps working when text grows in another language or arrives longer from real content: buttons wrap or grow instead of cutting their label, headings wrap without covering what follows, and no box with a fixed height hides text. Design with the longest real text in view, Portuguese included. The growth factor and the long samples the kit uses are the hypotheses H7 and H8 in `HYPOTHESES.md` of this area.

- Why: Text written in English and laid out to fit is the shortest it will ever be; translations and real names arrive longer, and a layout fitted to the sample breaks on them. (our claim)
- Origin: Hypothesis H7, H8
- Source: Our claim: the factor of H7 and the samples of H8 were set before any page was measured. Related reading, not the source of the factor and never a reason to move it: W3C Internationalization, Text size in translation, https://www.w3.org/International/articles/article-text-size.en (opened 2026-11-26) gives a table of average expansion from English to European languages, larger for short strings, and says short labels are the most likely to be squeezed into small spaces.
- When to break: A label that will never be translated and whose text is fixed by the product (a product name on a badge), declared with break-a-rule first.
- Effect of the break: A tighter box where the text cannot change, at the cost of a fix if it ever does.
- Test: The reviewer replaces the text of buttons, headings and paragraphs with longer text and looks at each width for cut, spilled or overlapping text; check-design runs the longer-text cases (CR7 and CR8).
- Example: A button that wraps "Solicitar orçamento personalizado para minha empresa" onto two lines and keeps all of it.
- Counterexample: A tab bar that cuts "Configurações" to "Configura" in a box sized for "Settings".
- Checked by: your agent or a reviewer

#### CW8 Every list works with none, one and hundreds

Every list is designed for zero, one and hundreds of items: an empty list says what to do next, one item does not look broken, and hundreds stay usable (search, filter or pages). How the empty state looks is designed with `lazuli-ui-states-and-system`; this rule covers its words and the list in each case. How lists are found and the size of the hundreds case are the hypothesis H9 in `HYPOTHESES.md` of this area.

- Why: Lists are designed with a handful of sample items, and the first real account has none while the busiest has hundreds; both ends are where people get stuck. (our claim)
- Origin: Hypothesis H9
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. It comes from the kit author's internal product plan (extreme content: empty lists, one item, hundreds of items).
- When to break: A list whose length is fixed by the product (the days of the week, the steps of a fixed flow), declared with break-a-rule first.
- Effect of the break: No empty or huge case to design, since it cannot happen.
- Test: The reviewer renders each list empty, with one item and with hundreds, and says what the person can do in each; check-design runs the list cases (CR9, CR10 and CR11).
- Example: An empty orders list that says "No orders yet. Your first order will show here after checkout." with a link "Browse products".
- Counterexample: An empty table with its headers and nothing under them, and a single card stretched across the whole row.
- Checked by: your agent or a reviewer

### Review

#### CR1 Buttons name an outcome

Check that no button is named only by a word that names no outcome, such as "Submit", "OK" or "Enviar" (CW1). Links are also read by AU2.

- Why: A button named only by a generic word makes the person read the screen around it to know what pressing it does. (our claim)
- Origin: Hypothesis H1
- Source: Our claim, a hint only (H1): the phrase list is rule data, written before any page was read; the H1 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A word that is the outcome in this product ("Send" in a mail app), declared with break-a-rule first.
- Effect of the break: A shorter label where the outcome is plain from the screen, at the cost of meaning when the control is read alone.
- Test: check-design reads every button the composition walk keeps (a link painted as a button counts, input buttons too) by its accessible name. Hint when a whole name, normalized, is one of the phrases, naming each one; pass when none is; nothing when the page shows no button. A name that holds a generic word next to an outcome is not listed, and meaning is not judged.
- Example: "Send message" and "Book a first visit".
- Counterexample: "Submit" under a booking form and "OK" closing a payment.
- Checked by: check-design, `content.generic-labels`, list `phrases`: submit, send, ok, okay, go, click, click here, button, enviar, submeter, ir, clique, clique aqui, botão

#### CR2 Button labels stay short

Check that no button name uses more words than the cutoff of H2 (CW3).

- Why: A long button name is read slowly and wraps in narrow layouts; the words that carry the meaning get lost among the rest. (our claim)
- Origin: Hypothesis H2
- Source: Our claim: the cutoff is the round starting value of H2, set before any page was measured; the H2 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A label that needs more words to be exact (a payment that cannot be undone), declared with break-a-rule first.
- Effect of the break: The label carries the whole consequence, at the cost of a slower scan.
- Test: check-design counts the words of every button's accessible name (a word keeps an inner hyphen, period or apostrophe, so "e-mail" is one word). Hint when one uses more words than the cutoff, naming each with its count; pass when every one is within it; nothing when the page shows no button. Portuguese needs more words than English for the same label, and a short name that says nothing passes here (CR1 reads that).
- Example: "Download the report".
- Counterexample: "Create my free account now today please".
- Checked by: check-design, `content.label-length`, cutoff `maxWords 5`

#### CR3 One capitalization style

Check that the buttons of a page share one capitalization style (CW5).

- Why: Mixed styles make controls look as if they came from different products. (our claim)
- Origin: Hypothesis H3
- Source: Our claim, a hint only (H3): no number is used as a cutoff; the H3 row says how a style is read.
- When to break: A single control in capitals as part of the brand, declared with break-a-rule first.
- Effect of the break: One control stands apart on purpose, at the cost of reading as louder than the rest.
- Test: check-design reads each button's style from its text-transform, else from its source text (uppercase, lowercase, title or sentence; a name of one word has none). Hint when the buttons mix styles, listing each style in order of first appearance; pass when every button with a readable style shares one; nothing when fewer than two have a style. A proper noun in a sentence-case label reads as title case, and a brand name in capitals reads as uppercase.
- Example: "Book a visit", "See plans" and "Contact us".
- Counterexample: "Book A Visit" beside "See plans" and "SAVE DRAFT".
- Checked by: check-design, `content.label-case`

#### CR4 Error messages carry their parts

Check that no visible error message is a generic phrase or a code alone, and that each one tied to a field names that field (CW4). Where the message sits and how it is tied are XM5 and XR5.

- Why: A message that only says something failed leaves the person to find the field and guess the fix. (our claim)
- Origin: Hypothesis H4
- Source: Our claim, a hint only (H4): the phrase list is rule data, written before any page was read; the H4 row says what counts as naming the field and lists what was observed afterwards, which is not evidence.
- When to break: A message that cannot say more without exposing data (a failed sign in), declared with break-a-rule first.
- Effect of the break: The account stays private, at the cost of a less specific message.
- Test: check-design reads the messages shown on this render: the error text tied to each invalid field and each visible alert. Hint when one is a phrase of the list, a code alone (no lowercase letter and a digit) or a field message that does not name its field, with the reasons; pass when none is; nothing when no message is shown, with a note to stage an error state. The CLI never submits a form, so only messages already on the page are read; the fix part is read by the reviewer; text the composition walk does not keep is not read.
- Example: "Enter your full name as it appears on your ID" under the name field.
- Counterexample: "Invalid" under the name field and "ERR_422" as an alert.
- Checked by: check-design, `content.errors`, list `phrases`: error, invalid, invalid value, invalid input, something went wrong, an error occurred, oops, try again, erro, inválido, invalido, valor inválido, campo inválido, algo deu errado, ocorreu um erro, tente novamente, ops

#### CR5 One destination, one name

Check that each destination linked from navigation keeps one name across the screens checked (CW2).

- Why: A page with two names in navigation reads as two pages. (our claim)
- Origin: Hypothesis H5
- Source: Our claim, a hint only (H5): no number is used as a cutoff; the H5 row says what one destination is and lists what was observed afterwards, which is not evidence.
- When to break: A name that changes on purpose with the person's progress, declared with break-a-rule first.
- Effect of the break: The name follows the state of the thing, at the cost of one more name to learn.
- Test: This rule runs only when check-design gets two or more screens (--site or several targets). check-design reads the links in navigation regions of every screen; one name inside another is the same name, and a link named only by an image or an aria-label is not a name. Hint when one destination carries two names, naming the destination and the screens; pass when every destination linked more than once keeps one; nothing when no destination is linked more than once.
- Example: "Plans" in the header of every screen and in the footer.
- Counterexample: "Plans" in the header and "Pricing" in the footer, both to the same page.
- Checked by: check-design, `terms.same-target`

#### CR6 One term, one spelling

Check that no term is written two ways across the screens checked, such as "E-mail" and "Email" or "Log in" and "Login" (CW2).

- Why: One term written two ways makes the person wonder whether it is two things. (our claim)
- Origin: Hypothesis H6
- Source: Our claim, a hint only (H6): no number is used as a cutoff; the H6 row says how spellings are compared and lists what was observed afterwards, which is not evidence.
- When to break: A spelling fixed by a brand or a quoted name, declared with break-a-rule first.
- Effect of the break: The brand keeps its own spelling, at the cost of a second form on the screen.
- Test: This rule runs only when check-design gets two or more screens (--site or several targets). check-design compares the words and adjacent word pairs of every screen with separators removed and accents and apostrophes kept, so "você" and "voce" stay apart and numbers never form a term. Hint when a term is written two ways, listing the forms; pass when none is.
- Example: "E-mail" on the sign up form and on the contact page.
- Counterexample: "E-mail" on the sign up form and "Email" on the contact page.
- Checked by: check-design, `terms.spelling`

#### CR7 Text that grows does not break the layout

Check that the page keeps working when every text grows by the factor of H7, as when the language changes (CW7).

- Why: Text laid out to fit in one language breaks when a translation arrives longer. (our claim)
- Origin: Hypothesis H7
- Source: Our claim: the factor is the round starting value of H7, set before any page was measured; the H7 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A page that will never be translated and whose text is fixed by the product, declared with break-a-rule first.
- Effect of the break: Tighter boxes where the text cannot change, at the cost of a fix if it ever does.
- Test: The cases run on a script-free copy of the page and report only what the case adds: at each width check-design loads the copy untouched and with every visible text grown, and compares them. Hint when the grown copy adds a sideways scroll, a text that spills out of its box, a text cut or cut away, or a pair of texts that overlap, naming each; pass when it adds none; nothing when the case did not run. Text the composition walk does not keep (a box under a clipping parent that is not its containing block, content below an app shell's scroll area) is never tested; inline elements moved by position relative or negative margins inside one block are never compared for overlap; text hidden from assistive technology (aria-hidden) is never changed, and is read only for the UC1 count at rest; for overlap, each line box is clamped to its computed line-height, so texts of two blocks that touch only through tight leading are not reported; overlap is read only where a box paints the text: a line that runs past the edge of a box with hidden, clip or scroll overflow up its containing blocks is compared only inside that edge; a visible layer behind the text can form overlap pairs when the text grows over it. What the case adds is grouped by element, one line each, marked (bleeds at rest) when its box already crossed the left or right edge of the viewport in the untouched copy, on a page that does not scroll sideways at rest (the gate of the layout bleeds); a page whose html or body hides horizontal overflow does not scroll, so there the case says how much further text runs past the clipped right edge instead of a sideways scroll; for either, the texts past the right edge that were not past it at rest, or run further past it, are named. With UC1 followed or broken for the piece, the hint becomes declared only when every element that breaks already bleeds at rest and a sideways scroll or text past the clipped right edge is named by one of them; otherwise it stays a hint and names the elements that do not bleed at rest; on a page where no text crosses the edge at rest, or that scrolls sideways at rest, the hint says the move is not on that page at that width.
- Example: Buttons that wrap a longer label onto two lines and keep all of it.
- Counterexample: A tab bar that cuts a longer tab name in a box sized for the English one.
- Checked by: check-design, `extreme.growth`, cutoff `growth 1.3`

#### CR8 Long Portuguese text breaks nothing

Check that the page keeps working with long Portuguese text in every label, heading and paragraph, one very long word included (CW7).

- Why: Real names, headings and descriptions arrive longer than the sample, and Portuguese takes more room than English. (our claim)
- Origin: Hypothesis H8
- Source: Our claim, a hint only (H8): no number is used as a cutoff; the three samples were written before any page was measured, and the H8 row lists what was observed afterwards, which is not evidence.
- When to break: A page whose text is fixed and never arrives from content, declared with break-a-rule first.
- Effect of the break: Boxes sized to the fixed text, at the cost of a fix if the text ever changes.
- Test: The cases run on a script-free copy of the page and report only what the case adds: at each width check-design loads the copy untouched and with the long samples in labels, headings and the other text, and compares them. Hint when the case adds a sideways scroll, a spill, a cut, a text cut away or an overlap, naming each; pass when it adds none; nothing when the case did not run. Inputs, placeholders and text drawn in images, canvas or SVG are not filled; text the composition walk does not keep (a box under a clipping parent that is not its containing block, content below an app shell's scroll area) is never tested; inline elements moved by position relative or negative margins inside one block are never compared for overlap; text hidden from assistive technology (aria-hidden) is never changed, and is read only for the UC1 count at rest; for overlap, each line box is clamped to its computed line-height, so texts of two blocks that touch only through tight leading are not reported; overlap is read only where a box paints the text: a line that runs past the edge of a box with hidden, clip or scroll overflow up its containing blocks is compared only inside that edge; a visible layer behind the text can form overlap pairs when the text grows over it; absolutely positioned labels that receive long text overlap every neighbour they reach, and those pairs are true by definition; text in a fixed or sticky box can form pairs with the text that moves under it. What the case adds is grouped by element, one line each, marked (bleeds at rest) when its box already crossed the left or right edge of the viewport in the untouched copy, on a page that does not scroll sideways at rest (the gate of the layout bleeds); a page whose html or body hides horizontal overflow does not scroll, so there the case says how much further text runs past the clipped right edge instead of a sideways scroll; for either, the texts past the right edge that were not past it at rest, or run further past it, are named. With UC1 followed or broken for the piece, the hint becomes declared only when every element that breaks already bleeds at rest and a sideways scroll or text past the clipped right edge is named by one of them; otherwise it stays a hint and names the elements that do not bleed at rest; on a page where no text crosses the edge at rest, or that scrolls sideways at rest, the hint says the move is not on that page at that width.
- Example: A card whose title wraps "Informações completas sobre atendimento" and pushes the link below it down.
- Counterexample: A card with a fixed height that cuts its description and hides its "See details" link.
- Checked by: check-design, `extreme.long-text`

#### CR9 An empty list breaks nothing

Check that the page keeps working when every list is emptied (CW8).

- Why: The first real account has no items, and a layout that leans on the list collapses without it. (our claim)
- Origin: Hypothesis H9
- Source: Our claim, a hint only (H9): no number is used as a cutoff; how lists are found was fixed before any page was measured, and the H9 row lists what was observed afterwards, which is not evidence.
- When to break: A list whose length is fixed by the product, declared with break-a-rule first.
- Effect of the break: No empty case to design, since it cannot happen.
- Test: The cases run on a script-free copy of the page and report only what the case adds: at each width check-design loads the copy untouched and with every list emptied, and compares them. Hint when the case adds a break, naming each; pass when it adds none; nothing when no list was found or the case did not run, with a note. What the empty list says to the person is read by the reviewer (CW8): a list rendered by script shows no empty state in the copy. A slow page may leave the list cases unchecked, with a note; text the composition walk does not keep (a box under a clipping parent that is not its containing block, content below an app shell's scroll area) is never tested; inline elements moved by position relative or negative margins inside one block are never compared for overlap; text hidden from assistive technology (aria-hidden) is neither changed nor read; for overlap, each line box is clamped to its computed line-height, so texts of two blocks that touch only through tight leading are not reported; overlap is read only where a box paints the text: a line that runs past the edge of a box with hidden, clip or scroll overflow up its containing blocks is compared only inside that edge; a visible layer behind the text can form overlap pairs; list items are block-level: a child whose computed display is inline, inline-block, inline-flex or inline-grid is never an item, so the inline word or letter spans of a heading are never a list (a flex or grid heading's word spans are blockified and can still be read as a list) and an inline chip row is not tested with many items.
- Example: A results section that keeps its heading and footer in place with no item under it.
- Counterexample: A footer that rides up over the heading when the grid above it is empty.
- Checked by: check-design, `extreme.empty`

#### CR10 One item breaks nothing

Check that the page keeps working when every list holds one item (CW8).

- Why: A layout made for a full row can stretch or misplace a single item. (our claim)
- Origin: Hypothesis H9
- Source: Our claim, a hint only (H9): no number is used as a cutoff; how lists are found was fixed before any page was measured, and the H9 row lists what was observed afterwards, which is not evidence.
- When to break: A list that always holds several items, declared with break-a-rule first.
- Effect of the break: No single-item case to design, since it cannot happen.
- Test: The cases run on a script-free copy of the page and report only what the case adds: at each width check-design loads the copy untouched and with one item in every list, and compares them. Hint when the case adds a break, naming each; pass when it adds none; nothing when no list was found or the case did not run, with a note. Whether one item looks broken is also judged by the reviewer (CW8). A slow page may leave the list cases unchecked, with a note; text the composition walk does not keep (a box under a clipping parent that is not its containing block, content below an app shell's scroll area) is never tested; inline elements moved by position relative or negative margins inside one block are never compared for overlap; text hidden from assistive technology (aria-hidden) is neither changed nor read; for overlap, each line box is clamped to its computed line-height, so texts of two blocks that touch only through tight leading are not reported; overlap is read only where a box paints the text: a line that runs past the edge of a box with hidden, clip or scroll overflow up its containing blocks is compared only inside that edge; a visible layer behind the text can form overlap pairs; list items are block-level: a child whose computed display is inline, inline-block, inline-flex or inline-grid is never an item, so the inline word or letter spans of a heading are never a list (a flex or grid heading's word spans are blockified and can still be read as a list) and an inline chip row is not tested with many items.
- Example: A single card that keeps its width in the grid.
- Counterexample: A single card stretched across the whole row with its text running past the image.
- Checked by: check-design, `extreme.one`

#### CR11 Hundreds of items break nothing

Check that the page keeps working when every list holds hundreds of items (CW8).

- Why: The busiest account has hundreds of items, and a box sized for a handful cuts them or pushes the page sideways. (our claim)
- Origin: Hypothesis H9
- Source: Our claim, a hint only (H9): no number is used as a cutoff; the size of the case is a definition fixed before any page was measured, and the H9 row lists what was observed afterwards, which is not evidence.
- When to break: A list whose length is fixed and short, declared with break-a-rule first.
- Effect of the break: No large case to design, since it cannot happen.
- Test: The cases run on a script-free copy of the page and report only what the case adds: at each width check-design loads the copy untouched and with every list filled with copies of its items, and compares them. Hint when the case adds a break, naming each; pass when it adds none; nothing when no list was found or the case did not run, with a note. A list that already hides some of its items (a carousel) is not judged for cut items; whether hundreds stay usable (search, filter or pages) is judged by the reviewer (CW8). A slow page may leave the list cases unchecked, with a note; text the composition walk does not keep (a box under a clipping parent that is not its containing block, content below an app shell's scroll area) is never tested; inline elements moved by position relative or negative margins inside one block are never compared for overlap; text hidden from assistive technology (aria-hidden) is neither changed nor read; for overlap, each line box is clamped to its computed line-height, so texts of two blocks that touch only through tight leading are not reported; overlap is read only where a box paints the text: a line that runs past the edge of a box with hidden, clip or scroll overflow up its containing blocks is compared only inside that edge; a visible layer behind the text can form overlap pairs; list items are block-level: a child whose computed display is inline, inline-block, inline-flex or inline-grid is never an item, so the inline word or letter spans of a heading are never a list (a flex or grid heading's word spans are blockified and can still be read as a list) and an inline chip row is not tested with many items.
- Example: A list in a scroll box that keeps every item reachable.
- Counterexample: A list in a box of fixed height with hidden overflow, whose later items are cut away.
- Checked by: check-design, `extreme.many`

#### CR12 The copy passes the swap test

Judge, from the capture and the page text, whether the headlines and lead sentences hold only for this product (CV2).

- Why: The award level of the kit author's internal product plan for content is text only that product could have, with a recognizable voice; no count can tell that. (our claim)
- Origin: Hypothesis H10
- Source: Our claim: the award row of the kit author's internal product plan for content (default "generic sentences that would serve any company", award "text only that product could have, with a recognizable voice"). Judged in words by the reviewer (H10).
- When to break: A page whose wording is fixed by law or a regulator, declared with break-a-rule first and logged with record-decision.
- Effect of the break: The fixed wording stays exact, at the cost of a generic sentence where it sits.
- Test: The reviewer runs the swap test: a fresh agent that did not write the copy reads the capture and the page text, replaces the product name with a competitor's in each headline and lead sentence, and lists the ones that still hold, in words. This rule has no measure: the CLI never says copy has a voice, is clear or fits the audience.
- Example: A review that lists the two headlines that still hold with a competitor's name and the fact each could be rewritten around.
- Counterexample: A review that calls the copy on brand without swapping a single name.
- Checked by: your agent or a reviewer

#### CR13 Every number, scarcity line and claim shows its source

Check that every number, scarcity line and result claim has its source on the page. Numbers and statistics say where they come from, next to them or in a note the page links to. A discount matches the page's own prices: the old price, the new price and the discount agree wherever they appear. A scarcity or deadline line (a countdown, "few left", "offer ends today") is true for every visitor, not generated from the date of the visit or a random stock. A health, income or result claim names the study, the data or the condition it rests on, and a testimonial with a result is one people can generally expect, or the page says next to it what result a typical buyer gets; a results-not-typical line alone is not a source. In regulated sectors (food supplements, health, finance) a person who knows the local regulation reviews the claims; the kit does not.

- Why: A number, a deadline or a result claim with nothing behind it misleads the person who acts on it, and the advertiser has to be able to prove it (Law 8.078/1990, article 38; FTC Health Products Compliance Guidance, section II.A). A discount that does not add up with the page's own prices, or a countdown that starts again on every visit, shows as soon as the person checks, and every other claim of the page loses weight with it. (our claim, the second sentence)
- Origin: Published source
- Source: Brazil, Law 8.078/1990 (Consumer Defense Code), Section III "Da Publicidade", articles 36 to 38, https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm, opened 2026-11-27: the advertiser keeps in its possession, for those with a legitimate interest, the factual, technical and scientific data that support the message (article 36, sole paragraph); advertising that is wholly or partly false, or that misleads even by omission about the nature, characteristics, quality, quantity, properties, origin, price or any other data of a product or service, is misleading and prohibited (article 37, paragraphs 1 and 3); the burden of proving that the advertising is true and correct falls on whoever sponsors it (article 38). US Federal Trade Commission, Health Products Compliance Guidance, https://www.ftc.gov/business-guidance/resources/health-products-compliance-guidance, opened 2026-11-27: before disseminating an ad, advertisers must have adequate substantiation for all objective product claims, and health claims need competent and reliable scientific evidence (section II.A); the same principles apply to any health-related product (section I); testimonials that report results more dramatic than users can generally expect are likely to be deceptive, and a "Results not typical" line does not cure that (section III.C.1). Neither text says the source must be shown on the page, and neither names countdowns or "few left" lines: showing the source on the page, and reading a generated deadline or stock line as false data about quantity or price, are our claim. Neither text is the law of every country, and the kit gives no legal opinion.
- When to break: Never for numbers, prices, discounts and health or financial claims. A tone of urgency is allowed only when the deadline is real (a sale that ends on a stated date for everyone), and then the date is shown.
- Effect of the break: Numbers and health or financial claims have no break. A real deadline told with urgency helps people who already wanted to act, at the cost of pressure on those who did not. (our claim)
- Test: No measure: the agent checks it while writing and the reviewer walks it as a checklist, one line per claim on the page: the claim as written, its kind (number, discount, scarcity or deadline, health, income or result), and where its source is shown on the page (next to it, in a note, on a linked page) or "no source on the page". A discount line also names the prices it was checked against, and a deadline line says whether it changes between two visits or two days. A claim with no source on the page is a finding. The CLI never says a claim is true, legal or proven: the reviewer says where the source is shown, and a person who knows the local regulation judges a regulated claim.
- Example: "Rated 4.8 by 1,200 buyers" with the reviews below it, and "From 120 to 90, 25% off" with both prices the same in the cart.
- Counterexample: "Only a few left, offer ends today" with today's date on every visit, and a food supplement page that says it cures a disease with no study named.
- Checked by: your agent or a reviewer

#### CR14 Proof images keep the look of the original

Check that an image that serves as proof (a customer photo, a result, the product as received) is shown close to the original: not recolored by a filter (grayscale, sepia, saturate, hue-rotate, invert, contrast, brightness, url) or by a blend mode. Name each large image shown recolored and ask, for each, whether it is proof. Keep proof close to the original, or declare the treatment.

- Why: A customer photo in duotone or high contrast can read as stock or staged, so the proof it was there to give weakens. (our claim)
- Origin: Hypothesis H11
- Source: Our claim, not verified yet. No page was opened for it; the filter list and the blend rule are our claim, and the H11 row says how they were fixed and what the measure leaves out. Whether a treated image is proof is a judgment for the reviewer.
- When to break: A treatment that is the idea of the design (a duotone applied to every photo of a campaign, with the originals shown elsewhere), declared with break-a-rule first.
- Effect of the break: The images share one look and the page feels designed; the photos may stop reading as evidence of real people or a real product.
- Test: check-design lists the visible img elements that are large (the size of AP6) and reads, for each, the color-changing filter functions of the image or of an ancestor up to its nearest section, article or body, and its mix-blend-mode when not normal; a function at its identity value (grayscale(0), sepia(0), invert(0), saturate(1), contrast(1), brightness(1), hue-rotate(0deg)) leaves the image as it is and is not counted, while url() always counts. Hint naming the images shown recolored; pass when none is; when the page has more large images than are read, the message says how many were read. The reviewer asks, for each treated image, whether it is proof. With no large image there is no finding. Background images, svg and canvas are not read.
- Example: A testimonial portrait in its own colors, with a duotone only on the decorative hero photo.
- Counterexample: Four customer portraits in grayscale with a multiply blend, on a page whose offer rests on what those customers got.
- Checked by: check-design, `a11y.image-treatment`, cutoff `blends true`, list `filters`: grayscale, sepia, saturate, hue-rotate, invert, contrast, brightness, url

## Hypotheses

| ID | Principle | Candidate limit | How to validate |
| --- | --- | --- | --- |
| H1 | CW1 and CR1 (a button or link says what happens when it is pressed) | Our claim, a hint only; no number is used as a cutoff. A button is listed when its whole name, normalized, is one of the phrases of CR1 that name no outcome. How it was picked: the phrase list is rule data, our claim, fixed before any page was read: words that name no outcome in English and Portuguese. Limits: a word that is generic in one product is specific in another ("Send" in a mail app names the outcome there); a name that holds a generic word next to an outcome is not listed; the meaning of a label is not judged. Observed so far, not evidence: labels.html at 1440 px (check-design with the stub rules, which carry the kit list): 3 of 10 buttons named only by a generic word ("Submit", "OK", "Enviar"); clean-labels.html, none of 3. | Needs labels outside the test fixtures that people from the audience call clear or unclear when read alone, checked against the list before it is applied; then compare a shorter and a longer list on how well each separates the two groups |
| H2 | CW3 and CR2 (labels lead with the meaning and stay short) | Cutoff: maxWords 5. How it was picked: a round starting value, our claim, set before any page was measured. Published guidance opened on 2026-11-26 is related reading and never moves it: GOV.UK Design System, Button, https://design-system.service.gov.uk/components/button/ (section "How it works") says you may need more or different words to describe the action; W3C, Understanding SC 2.4.6 Headings and Labels, https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels.html (section "Intent") says labels and headings do not need to be lengthy. Neither gives a number of words. What is counted: the words of a button's accessible name, as matches of WORD (a word keeps an inner hyphen, period or apostrophe, so "e-mail" is one word). Limits: Portuguese needs more words than English for the same label; a label is not judged by its meaning, so a short label that says nothing passes this check (CR1 reads that). Observed so far, not evidence: labels.html at 1440 px: 1 of 10 buttons over the cutoff, at 7 words (planted far from it); clean-labels.html, each of 3 within it. | Needs button labels outside the test fixtures that people from the audience scan quickly or slowly, checked against the word counts before the cutoff is applied; then compare neighboring cutoffs on how well each separates the two groups, in English and in Portuguese apart |
| H3 | CW5 and CR3 (one capitalization style for every control) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value to pick; how a style is read was fixed before any page was measured: a label's style comes from its rendered text after text-transform; the first word sets nothing apart, and a later word counts for the style only when it has CASE_WORD_LETTERS letters or more, so "of", "to", "a" and "de" are neutral; labels all in capitals are their own style. Limits: a proper noun in a sentence-case label reads as title case; brand names written in capitals read as an uppercase label; a label of one word has no style to read. Observed so far, not evidence: labels.html at 1440 px: 3 styles, sentence (3), title (3) and uppercase (1, by text-transform), with "Fale com a Maria" and "Terms of Service" read as title (the proper-noun limit); clean-labels.html, 3 buttons, all sentence. | Needs products outside the test fixtures with a declared style, checked label by label against the style read, before the reading is applied; the proper-noun misreads are counted apart |
| H4 | CW4 and CR4 (an error message says what went wrong, on which field, and how to fix it) | Our claim, a hint only; no number is used as a cutoff. A visible error message is listed when its normalized text is one of the generic-error phrases of CR4, when it is a code alone, or when it is tied to a field and does not name it. How it was picked: the phrase list is rule data, our claim, fixed before any page was read. What counts as naming the field: the message and the field's label share a folded word (lowercase, accents removed) of MIN_WORD_LETTERS letters or more. Limits: only messages shown on this render are read, since the CLI never submits a form; the fix part is read by the reviewer, not by the CLI; a message that names the field with a synonym is missed; text the composition walk does not keep (inside a clipping parent that is not its containing block, below an app shell's scroll area) is not read. Observed so far, not evidence: errors.html at 1440 px: 4 of 5 messages say too little ("Invalid" a generic phrase, "ERR_422" a code alone, the date message does not name its field, the alert "Something went wrong" a generic phrase); "Enter your full name" names its field; the hidden template and the sr-only error are not read; no-errors.html, no message and the staged-error note. | Needs error messages outside the test fixtures that people from the audience could or could not act on, checked against the list and the field-name match before they are applied |
| H5 | CW2 and CR5 (one destination, one name) | Our claim, a hint only; no number is used as a cutoff. A destination is listed when links to it in navigation regions (NAV_REGIONS) carry two names across the screens checked. How it was picked: no value to pick; what one destination is was fixed before any page was measured: names are compared as folded word sequences, and one name inside another is the same name ("Contact" and "Contact us"). Limits: navigation regions only; a destination reached through a redirect or a query is another destination; a link named only by an image or a label (a logo link) is not a name, but a logo written as text is, so a text wordmark and a "Home" link to one page read as two names; a closed drawer or a sheet moved off the page is not read; it runs only when check-design gets two or more screens. Observed so far, not evidence: terms-a.html and terms-b.html at 1440 px: 1 destination named two ways (pricing.html); terms-home-a.html and terms-home-b.html, 1 destination named two ways ("Contact" and "Get in touch" to the fragment #contact), while "Home" keeps one name; terms-pt-a.html and terms-pt-b.html, no destination linked more than once, so names were not compared. | Needs products outside the test fixtures whose owners say which pairs of names are one thing, checked against the pairs listed before the reading is applied |
| H6 | CW2 and CR6 (one term, one spelling) | Our claim, a hint only; no number is used as a cutoff. A term is listed when it is written two ways across the screens checked. How it was picked: no value to pick; the comparison was fixed before any page was measured: spellings are compared with separators (space, hyphen, period) removed and accents and apostrophes kept (a curly apostrophe reads as a straight one), so "E-mail" and "Email", "Log in" and "Login" are one term written two ways, while "você" and "voce", "it's" and "its" are not merged. Limits: "a gente" and "agente", "por que" and "porque", "se não" and "senão" read as one key; digits are not words, so "1.000" and "1000" never form a term; it runs only when check-design gets two or more screens. Observed so far, not evidence: terms-a.html and terms-b.html at 1440 px: 2 terms written two ways ("log in" and "login", "e-mail" and "email"); terms-pt-a.html and terms-pt-b.html, 1 ("bem-vindo" and "bem vindo"), with "1.000" and "1000" not listed; terms-apos-a.html and terms-apos-b.html, 1 ("e-mail" and "email"), with "it's" and "its" not listed. | Needs products outside the test fixtures whose owners mark which listed pairs are the same term, checked before the reading is applied; the accent and separator misreads are counted apart |
| H7 | CW7 and CR7 (text that grows does not break the layout) | Cutoff: growth 1.3. How it was picked: a round starting value, our claim, set before any page was measured, standing for Portuguese or another language taking more room than English (the kit author's internal product plan: Portuguese takes more room than English). Related reading, opened on 2026-11-26, never moves it, even where it gives larger factors for short strings: W3C Internationalization, Text size in translation, https://www.w3.org/International/articles/article-text-size.en gives a table of average expansion from English to European languages that is larger the shorter the source text. What is done: on a script-free copy of the page, every visible text node grows to at least 1.3 times its length with GROWTH_FILL words, and only the spills, cuts and overlaps the case adds over the untouched copy are reported. Limits: real translations grow unevenly, short labels most; the reverse direction, Portuguese to English, is not read; text the composition walk does not keep (a box under a clipping parent that is not its containing block, content below an app shell's scroll area) is not tested. Inline elements moved by position relative or negative margins inside one block are never compared for overlap (texts that share one block container never form a pair); text hidden from assistive technology (aria-hidden) is never changed, and is read only for the UC1 count at rest; for overlap, each line box is clamped to its computed line-height, so texts of two blocks that touch only through tight leading are not reported; a visible layer behind the text can form overlap pairs when the text grows over it. Each element that breaks is one evidence line, marked when its box already crossed the left or right edge of the viewport at rest on a page that does not scroll sideways, and a declared UC1 makes the hint declared only when every such element bleeds at rest. With no text past the edge at rest, or on a page that scrolls sideways at rest, a declared UC1 leaves the hint saying the move is not on that page at that width. A page whose html or body hides horizontal overflow does not scroll: there the case says how much further text runs past the clipped right edge, and names only texts newly past the right edge or further past it than at rest. Observed so far, not evidence: clean.html, fixed-card.html, overlap.html, many-cut.html, nowrap-nav.html, already-broken.html and tight-heading.html pass at 1440 and 390 px; split-words.html, split-words-flex.html (a heading of word boxes at line-height 0.9) and ghost.html (an aria-hidden ghost word) pass at 1440 px; list-clip.html passes at 1440 px and adds 1 text that spills out of its box at 390 px. Each width took from 1.2 to 2.0 s on these fixtures on this machine. | Needs translated versions of real pages, checked for breaks against what the growth case predicted before the factor is applied; then compare neighboring factors on how many real breaks each predicts |
| H8 | CW7 and CR8 (long Portuguese text breaks nothing) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value to pick; the three fixed samples were written before any page was measured: LONG_LABEL goes into labels (LABEL_SCOPE), LONG_HEADING into headings (HEADING_SCOPE), and LONG_TEXT, which holds one very long dictionary word, into the other text. Limits: inputs and placeholders are not filled; text drawn in images, canvas or SVG is not read; a closed drawer or a sheet moved off the page is not read; text the composition walk does not keep (a box under a clipping parent that is not its containing block, content below an app shell's scroll area) is not tested. Inline elements moved by position relative or negative margins inside one block are never compared for overlap (texts that share one block container never form a pair); text hidden from assistive technology (aria-hidden) is never changed, and is read only for the UC1 count at rest; for overlap, each line box is clamped to its computed line-height, so texts of two blocks that touch only through tight leading are not reported; a visible layer behind the text can form overlap pairs when the text grows over it; absolutely positioned labels that receive long text overlap every neighbour they reach, and those pairs are true by definition; text in a fixed or sticky box can form pairs with the text that moves under it. Each element that breaks is one evidence line, marked when its box already crossed the left or right edge of the viewport at rest on a page that does not scroll sideways, and a declared UC1 makes the hint declared only when every such element bleeds at rest. With no text past the edge at rest, or on a page that scrolls sideways at rest, a declared UC1 leaves the hint saying the move is not on that page at that width. A page whose html or body hides horizontal overflow does not scroll: there the case says how much further text runs past the clipped right edge, and names only texts newly past the right edge or further past it than at rest. Observed so far, not evidence: fixed-card.html at 1440 and 390 px: 1 text cut and 1 cut away entirely (the link); overlap.html, 1 text cut and 1 pair of texts overlapping; nowrap-nav.html, the page scrolls sideways by 585 px at 1440 and 1635 px at 390; already-broken.html, 2 pairs of texts overlapping that the case adds; tight-heading.html and clean.html pass; split-words.html, split-words-flex.html and ghost.html pass at 1440 px. | Needs real Portuguese content of the audience's products, checked for breaks against what the long-text case predicted before the samples are applied |
| H9 | CW8 and CR9 to CR11 (an empty list, one item and hundreds of items break nothing) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value to pick; how lists are found was fixed before any page was measured: LIST_SELECTOR plus repeated siblings, with lists inside navigation, menus, tab lists, selects and forms left out; MANY_ITEMS is the size of the hundreds case, not a cutoff. Limits: a list rendered by script shows no empty state in a script-free copy, so the app's own empty state is judged from a staged render; virtualized lists are not lists in the DOM; a carousel that already hides some items is not judged for cut items; a closed drawer or a sheet moved off the page is not read; a slow page may leave the list cases unchecked; text the composition walk does not keep (a box under a clipping parent that is not its containing block, content below an app shell's scroll area) is not tested. Inline elements moved by position relative or negative margins inside one block are never compared for overlap (texts that share one block container never form a pair); text hidden from assistive technology (aria-hidden) is neither changed nor read; for overlap, each line box is clamped to its computed line-height, so texts of two blocks that touch only through tight leading are not reported; a visible layer behind the text can form overlap pairs when the text grows over it; list items are block-level: a child whose computed display is inline, inline-block, inline-flex or inline-grid is never an item, so the inline word or letter spans of a heading are never a list (a flex or grid heading's word spans are blockified and can still be read as a list) and an inline chip row is not tested with many items. Observed so far, not evidence: clean.html at 1440 and 390 px: empty, one and many pass (1 list); list-clip.html at 1440 px: empty adds 1 pair of texts overlapping, one passes, many cuts away 2 texts (2 lists); many-cut.html, many cuts away 2 texts; nowrap-nav.html, many scrolls the page sideways by 14944 px (a nowrap row); split-words.html and split-letters.html (a heading of word or letter spans) find no list at 1440 px. | Needs real lists with no, one and many items from the audience's products, checked for breaks against what the cases predicted before the cases are applied |
| H10 | CV2 and CR12 (text only this product could have) | Our claim, judged in words; no number is used as a cutoff. How it was picked: no value to pick; the swap test was fixed in advance from the award line of the kit author's internal product plan: a fresh agent that did not write the copy replaces the product name with a competitor's in each headline and lead sentence and lists the ones that still hold; the CLI never says copy has a voice. Limits: an agent's sense of "generic" is not a person's; a competitor the agent does not know cannot be swapped in. Observed so far, not evidence: nothing measured; judged in words by the reviewer. | Needs headlines outside the test fixtures that people from the audience call generic or specific, checked against the agent's swap test lists before the test is relied on |
| H11 | CR14 (proof images keep the look of the original, a11y.image-treatment) | Our claim, judged in words after a measure picks the images; the list is our claim, not a cutoff. The filter functions read are grayscale, sepia, saturate, hue-rotate, invert, contrast, brightness and url (a url() filter points to an SVG filter that can recolor); drop-shadow and blur are not read, since they do not change the colors; a function at its identity value (grayscale(0), sepia(0), invert(0), saturate(1), contrast(1), brightness(1), hue-rotate(0deg)) leaves the colors as they are and is not counted. A blend counts when the image or an ancestor up to its nearest section, article or body has a mix-blend-mode other than normal. How it was picked: no value is picked from a page; the list was written before any page was read, from the functions of the CSS filter property that change color. Large means the AP6 size: visible img elements at least minSidePx on both sides. Limits: a treatment on a wrapper above the nearest section is not read; background images, svg, canvas and video are not read; a treatment applied by a script after load is read only if it is in place when the page is measured; whether an image is proof is not read, the reviewer says. Observed so far, not evidence: proof-duotone.html reads one portrait with grayscale, contrast and a multiply blend, and no treatment on an image with drop-shadow only, on a plain image, or under a filter set above its section; identity-filters.html reads no treatment on an image whose every function is at its identity value, sepia next to grayscale(0), and url on an SVG filter | Needs pages whose large images people sorted into proof and not proof, and pages where the same photo is shown with and without a treatment, to ask whether the treated version reads as staged; then compare the list with and without contrast and brightness, which only change tone |

Generated from rules/content/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/content.md, then run node scripts/gen-area-docs.mjs.
