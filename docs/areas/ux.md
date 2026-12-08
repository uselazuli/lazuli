# UX

Flows that cut the steps nobody needs and keep one moment worth remembering, forms that ask little and recover from errors, checked by a simulated task with the audience profile.

Skills:

- `lazuli-ux-flows-and-forms`: Use when designing or reviewing a flow or a form (signup, checkout, booking or contact form): which steps and fields it asks for, its labels, input types, autocomplete, required marks, and how it behaves on an error (where the message sits, the answers kept).
- `lazuli-ux-task-test`: Use when running a simulated task, where an agent with the audience profile tries the main task of a page step by step and records where it hesitates, gets stuck or gives up.

## How it runs

`rules/ux/` holds rules for flows (`XF`: write the task and its end first, cut the steps and fields everyone assumes are required, keep one memorable moment, recover from errors), forms (`XM`: labels, input types, autocomplete, required marks, errors tied to their field) and their review (`XR`). `check-design --area ux` runs a forms check on the render: it lists fields with no visible label, data about the person without an autocomplete token, a keyboard that does not match the data, required and optional marked two ways, an invalid field with no message tied to it, and a form that asks more questions than the cutoff (`maxFields`, hypothesis H6). Every cutoff is a hypothesis with an id in `rules/ux/HYPOTHESES.md`, so ux findings are hints, never failures. The forms check never types, selects or submits: only an invalid field already in the render is seen, so an error state is staged through the app's own means as its own URL or file, or reported as not checked.

A simulated task (hypothesis H7) is walked with two helpers: `map-page <target> --piece <piece>` maps one screen (screenshots and a numbered list of what can be used), one `lazuli-task-tester` agent, started fresh for the task and continued at each step, plays a person from the `## Audience` of `LAZULI.md` and picks one element for the goal's `Do`, and `record-task --file <json>` stores the answer and prints the next step, or the summary with the steps, the choices offered, the hesitations and the outcome. Safety line: local means a file or localhost (127.0.0.1, [::1], .localhost, .test). Any other host, staging included, is read-only: the CLI loads, scrolls and moves the pointer, and never types, selects or submits. On such a host every page the walk opens is checked before it loads: step 1 stays on the start host (with or without a leading `www.`), later steps stay on the origin step 1 reached, and no checkout or payment address is opened. A redirect or a script navigation anywhere else is stopped before the browser asks for it, so the other page never loads, and the task ends as `stopped`; so does a next screen that cannot be opened or that moves to another site while it is mapped. A local target (a file or a local app) is checked the same way: it may move between local pages, and a redirect or a script navigation to any host that is not local is stopped before it loads and ends the task as `stopped`. A window the page opens never loads. Frames embedded in a page load as the page asks, outside this check, so their content may appear in the screenshots. The CLI never creates an account. Two skills carry the content: `lazuli-ux-flows-and-forms` and `lazuli-ux-task-test`.

## Rules

### Create

#### XF1 The main task and where it ends are written first

Before designing any screen of a flow, write the main task as the goal's Do line on its piece and the first screen of that task as its Target line in LAZULI.md, and write in one sentence where the task ends (the screen or message that tells the person it is done). Every step of the flow is judged against that task and that end.

- Why: A flow drawn without a named task collects screens that each look reasonable and lead nowhere in particular; with the task and its end written down, every step can be asked whether it moves the person toward that end. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-25 states this as a rule. It follows the kit's own practice of judging every effect against a goal (set-goals, the Do and Target lines of LAZULI.md).
- When to break: An exploratory space with no single task (a gallery, an archive meant for browsing) may name a few small tasks instead of one main task, declared with break-a-rule first.
- Effect of the break: The person is free to wander, and the flow is judged by how easily each small task is found rather than by one path.
- Test: The reviewer checks that the goal has a Do line and a Target line before the flow is designed and that the end of the task is written. record-task walks the flow from the Target screen and records whether the tester reached that end.
- Example: Do: book a first visit to the clinic. Target: the home page. The task ends on the screen that shows the booked date and time.
- Counterexample: A booking flow designed screen by screen with no written task, where nobody can say which screen means the booking is done.
- Checked by: your agent or a reviewer

#### XF2 Cut the steps and fields everyone assumes are required

For each step and each field of the flow, write what it is for: the person's task or a stated business need. A step or field that serves neither is removed, or moved after the task is done. Do not keep a step only because flows of this kind usually have it.

- Why: Every question and every screen costs the person time and attention, and the ones carried over from habit are the easiest to cut without losing anything the task needs.
- Origin: Published source
- Source: GOV.UK Design System, Question pages, https://design-system.service.gov.uk/patterns/question-pages/ (section on asking only what you need, opened 2026-11-25): make sure you know why you are asking every question, and use a question protocol to check each one is needed. GOV.UK Service Manual, Designing good questions, https://www.gov.uk/service-manual/design/designing-good-questions (section "Ask questions that users understand", opened 2026-11-25): know why you are asking every question. That the same test applies to whole steps, and that steps kept from habit are the easiest to cut, are our claim.
- When to break: A step a regulation or a contract requires (an identity check, a consent) stays even when it serves neither the task nor the business directly, declared with break-a-rule first and named as the requirement it meets.
- Effect of the break: The flow is longer by that step, and the person is told why it is there, which costs less trust than an unexplained question.
- Test: The reviewer checks that each step and field has a written purpose and that none without one remains before the task ends. record-task counts the steps the tester walked to finish the task.
- Example: A quote request that asks for name, e-mail and the job to be done, with company size moved to an optional question after the request is sent.
- Counterexample: A contact form that asks for date of birth, gender and how the person heard about the company before it lets them send a question.
- Checked by: your agent or a reviewer

#### XF3 One memorable moment in the flow, chosen on purpose

Choose one moment of the flow for the person to remember (a confirmation that feels personal, a step that shows progress in a way the brand owns) and log the choice with record-decision. Keep every other step plain, so the chosen moment stands out.

- Why: A flow where every step tries to delight blurs into noise, while one chosen moment gives the person something to recall and tell, and the rest of the flow stays fast. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-25 supports it. It comes from the kit author's internal product plan (award level for UX: one moment of the flow the person remembers) and is checked only by the tester's recall until the A/B tests it.
- When to break: A flow done under stress or in a hurry (a payment error, an urgent support request) may have no designed moment at all, declared with break-a-rule first.
- Effect of the break: The flow stays quiet and quick, which suits a person who wants it over with.
- Test: The decision is logged with record-decision on the flow's piece. record-task asks the tester, at the end of the simulated task, which moment they remember, and the reviewer compares the answer with the logged decision when one tester saw every step (otherwise remembered is not measured).
- Example: A booking that ends on a confirmation naming the person and the professional they will meet, with a small map of the street, while every earlier step is a plain question.
- Counterexample: A signup where every step has its own animation and illustration, so the tester remembers none of them.
- Checked by: your agent or a reviewer

#### XF4 Each step offers one main next action

Give each step of the flow one main action that moves the task forward, shown as the strongest control of the step. Other actions (go back, save for later, cancel) are present but weaker, so the person never has to choose between two equal ways forward.

- Why: When two controls look equally important, the person stops to decide which one continues the task; one main action removes that pause. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-25 states it. record-task counts the choices offered in the first view and where the tester hesitated, which is how it gets tested.
- When to break: A step whose purpose is a real choice between two paths (sign in or continue as a guest) shows both as equals, declared with break-a-rule first.
- Effect of the break: The person sees the choice as theirs to make instead of being nudged, at the cost of a short pause.
- Test: The reviewer checks one main action per step in the captures. record-task records the choices offered in the first view of each step and the steps where the tester hesitated.
- Example: A step of a booking with one filled Continue button and a plain Back link beside it.
- Counterexample: A step with Continue, Save and Next as three buttons of the same size and color.
- Checked by: your agent or a reviewer

#### XF5 Do not ask for what the person already gave

Within one flow, information the person already entered or was given is filled in for them or offered to select, never asked again. The exceptions are the ones WCAG 2.2 3.3.7 names: re-entry that is essential, re-entry for security (confirming a new password), and information that is no longer valid.

- Why: Asking twice adds work and makes the person recall what they typed steps ago, which weighs most on people with memory or cognitive disabilities.
- Origin: Norm
- Source: W3C, Understanding SC 3.3.7 Redundant Entry (level A), https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html (sections "Success Criterion", "Intent", opened 2026-11-25): information previously entered or provided in the same process is auto-populated or available to select, with the exceptions essential, security and no longer valid; browser autocomplete alone is not sufficient. GOV.UK Design System, Question pages, https://design-system.service.gov.uk/patterns/question-pages/ (opened 2026-11-25): ask for a piece of information only once within a journey and reuse earlier answers.
- When to break: The criterion's own exceptions are the only room: a password confirmation, a game of memory, data that expired. A declared break never waives the criterion beyond them.
- Effect of the break: No effect is bought by asking twice outside the exceptions. Inside them, the repeat protects the person (a mistyped new password is caught).
- Test: The reviewer walks the flow and lists every field that asks again for something given earlier in the same process. record-task records the steps of the simulated task, so the repeated question shows in the walk.
- Example: A checkout whose billing address offers "Same as delivery address", already checked.
- Counterexample: A booking that asks for the e-mail on the first step and again on the confirmation step.
- Checked by: your agent or a reviewer

#### XF6 An error keeps the input and says how to fix it

When the flow rejects an answer, keep everything the person typed, say in text what went wrong and how to fix it, and show that message next to the field it is about (and, on a long form, in a summary at the top that links to it). Never clear the fields or show only a color.

- Why: A cleared form makes the person start over and hides what was wrong; a message that only says something is invalid leaves them guessing the fix, and many give up there.
- Origin: Published source
- Source: GOV.UK Design System, Error message, https://design-system.service.gov.uk/components/error-message/ (opened 2026-11-25): show the message next to the field and in the error summary, explain what went wrong and how to fix it, do not clear any form fields. GOV.UK Design System, Recover from validation errors, https://design-system.service.gov.uk/patterns/validation/ (opened 2026-11-25): redisplay the page with the answers still in the fields, error summary at the top, each message next to its field. W3C, Understanding SC 3.3.1 Error Identification, https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html (opened 2026-11-25): the item in error is identified and the error described in text; the criterion does not fix where the message appears. W3C, Understanding SC 3.3.3 Error Suggestion, https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html (opened 2026-11-25): when a correction is known it is suggested, unless that would jeopardize security or purpose. That the message belongs next to the field is the GOV.UK guidance, not a WCAG requirement.
- When to break: A field that must be typed again for security (a password, a card security code) is cleared on purpose, declared with break-a-rule first, and the message says it was cleared.
- Effect of the break: The secret is not left in the page, at the cost of the person typing it once more.
- Test: The error state is staged on a local run (the CLI renders only the default state). The reviewer checks in the capture that the typed values stay, that each message names the problem and the fix, and that it sits next to its field.
- Example: "Enter a date of birth in the past, like 27 3 1990", under the date field, with the typed day and month still there.
- Counterexample: A form that reloads empty with a red border on two fields and the words "Invalid input" at the top.
- Checked by: your agent or a reviewer

#### XF7 Ask for accounts, newsletters and surveys after the task

Let the person finish the main task first. Offer account creation, newsletter signup and surveys after the task is done (on the confirmation screen), and when the flow starts tell the person that the offer will come at the end.

- Why: An account invitation before or during the task pulls the person away from finishing it, makes them think an account is required, and makes the task fields look like account fields; at the end most data is already given.
- Origin: Published source
- Source: Baymard Institute, Save Account Creation for the Confirmation Step, https://baymard.com/blog/delayed-account-creation (sections on where to ask and why the confirmation step works, opened 2026-11-25): invite guests to create an account on the order confirmation page, never before or during checkout; tell guests at the start that they can create one after checkout. That newsletters and surveys follow the same rule is our claim.
- When to break: A product the task cannot be done without an account (a bank, a private dashboard) asks for the account first, declared with break-a-rule first and saying why on the first screen.
- Effect of the break: The person knows the account is the price of entry before investing time, which costs less than finding out halfway.
- Test: The reviewer checks that no account, newsletter or survey prompt appears before the task ends. record-task records the step where any such prompt appeared during the simulated task.
- Example: An order confirmation that says "Save your details for next time" with only a password field.
- Counterexample: A modal asking for a newsletter signup over the first step of the checkout.
- Checked by: your agent or a reviewer

#### XM1 Every field has a visible label, a placeholder is not one

Give every field a label that stays visible while the person types, above or beside the field. Placeholder text is not a label and is not the place for hints or examples. That the field has an accessible name at all is AR1; this rule asks that the name be seen.

- Why: A placeholder disappears as soon as the person types, so they cannot check their answers, recover from an error or remember what a field wanted; some screen readers do not announce it, and its default gray often fails contrast.
- Origin: Published source
- Source: GOV.UK Design System, Text input, https://design-system.service.gov.uk/components/text-input/ (sections "Labels" and "Avoid placeholder text", opened 2026-11-25): all text inputs must have labels, in most cases visible; do not use placeholder text in place of a label or for hints. Nielsen Norman Group, Placeholders in Form Fields Are Harmful, https://www.nngroup.com/articles/form-design-placeholders/ (sections "Placeholders That Replace Labels" and "Placeholders and Accessibility", opened 2026-11-25). W3C, Understanding SC 3.3.2 Labels or Instructions, https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html (section "Intent", opened 2026-11-25): labels or instructions need to be persistently available; the page does not say a placeholder fails the criterion.
- When to break: A single search field in a header, whose purpose the magnifier icon and the button next to it make plain, may show its label only to screen readers, declared with break-a-rule first. AR1 still applies.
- Effect of the break: The header stays compact, and the cost is small because the field has one well-known purpose.
- Test: check-design runs the forms measurer at review (XR1) and lists, as a hint, the fields with no visible label. The reviewer checks floating labels and labels drawn by a script in the capture.
- Example: A field labeled "E-mail" above it, with "We only use it to confirm the booking" as a hint below the label.
- Counterexample: A field whose only label is the gray text "Your e-mail" inside it, gone at the first keystroke.
- Checked by: your agent or a reviewer

#### XM2 The input type and keyboard match the data

Use the input type and the inputmode that match the data, so a phone keyboard shows the right keys: type email for an e-mail, type tel for a phone, inputmode numeric for digits that are not a quantity (a postal code, a document number) and inputmode decimal for amounts with decimals.

- Why: The right keyboard saves the person from switching layouts on a phone and cuts typing errors, at no cost on a desktop.
- Origin: Published source
- Source: WHATWG HTML Living Standard, 6.8.9 Input modalities: the inputmode attribute, https://html.spec.whatwg.org/multipage/interaction.html#input-modalities:-the-inputmode-attribute (opened 2026-11-25): inputmode hints which virtual keyboard to show (text, tel, url, email, numeric, decimal, search, none); without it the browser chooses from the type. GOV.UK Design System, Text input, https://design-system.service.gov.uk/components/text-input/ (sections on numbers, opened 2026-11-25): inputmode numeric for whole numbers, decimal for decimals, and avoid type number unless research shows a need. That a wrong keyboard causes typing errors, and that the right one costs nothing on a desktop, are our claim.
- When to break: A field that accepts letters and digits mixed (a promo code, a postal code with letters) keeps the text keyboard, declared with break-a-rule first.
- Effect of the break: The person can type every character the field accepts without switching keyboards back.
- Test: check-design runs the forms measurer at review (XR3) and lists, as a hint, the fields whose name or label reads as e-mail, phone or a number while their type and inputmode do not. The reviewer confirms on a phone width capture.
- Example: A CEP field with inputmode numeric and a phone field with type tel.
- Counterexample: An e-mail field of type text, so the phone keyboard has no at sign on its first screen.
- Checked by: your agent or a reviewer

#### XM3 Data about the person carries its autocomplete token

Every field that collects information about the person (name, e-mail, phone, address, postal code, birthday, company) carries the autocomplete token for its purpose, for example autocomplete="email" or autocomplete="postal-code". Fields about something else (an amount, a message) do not need one.

- Why: The token lets the browser fill the field and lets assistive tools show its purpose in a form the person knows, which saves typing, most of all for people with memory or motor disabilities.
- Origin: Norm
- Source: W3C, Understanding SC 1.3.5 Identify Input Purpose (level AA), https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html (sections "Success Criterion", "Intent" and the note on information about the user, opened 2026-11-25): the purpose of each field collecting information about the user can be programmatically determined; the autocomplete attribute is the technique; fields not about the user need not expose it. WHATWG HTML Living Standard, 4.10.19.7.1 Autofilling form controls: the autocomplete attribute, https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill (opened 2026-11-25): the token list, among them name, given-name, family-name, email, tel, tel-national, street-address, address-line1, postal-code, address-level2, organization, bday. GOV.UK Design System, Text input, https://design-system.service.gov.uk/components/text-input/ (section on autocomplete, opened 2026-11-25).
- When to break: The criterion leaves no room for a field about the person: a declared break never waives it. A form may still turn browser autofill off for one field (a one-time code) when that field is not information about the person.
- Effect of the break: No effect is bought by leaving the token out of a personal field; the person types again what the browser already knows.
- Test: check-design runs the forms measurer at review (XR2) and lists, as a hint, the fields whose name or label reads as personal data and that carry no matching token (reading the purpose from words is a guess). The reviewer confirms each one.
- Example: input type email autocomplete email, and a CEP field with autocomplete postal-code.
- Counterexample: A delivery form whose name, phone and address fields carry no autocomplete attribute.
- Checked by: your agent or a reviewer

#### XM4 Required and optional are marked one way across the form

Mark required or optional fields in one way, in the label, the same on every step of the form. Mark the smaller group: when most fields are required, mark the optional ones with "(optional)"; when most are optional, mark the required ones with the word "(required)" in the label, not an asterisk alone (GOV.UK, the source below, marks only optional fields and never uses asterisks; marking required fields at all is our departure from it). Never mix both kinds of mark in one form.

- Why: A consistent mark lets the person see at a glance what they may skip; marking the smaller group keeps the labels quiet. A mark that changes between steps makes them guess. (the last two clauses are our claim)
- Origin: Published source
- Source: GOV.UK Design System, Question pages, https://design-system.service.gov.uk/patterns/question-pages/ (section on optional and mandatory fields, opened 2026-11-25): add "(optional)" to the label of optional fields and never mark mandatory fields with asterisks. W3C, Understanding SC 3.3.2 Labels or Instructions, https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html (techniques H90 and ARIA2, opened 2026-11-25): required controls can be indicated in the label or legend. Marking the smaller group, and allowing a required mark when required fields are few, are our claim and depart from GOV.UK, which marks only optional fields.
- When to break: A form where every field is required may carry no mark at all, with one line above the form saying so, declared with break-a-rule first.
- Effect of the break: The labels stay clean, and the one line does the work of every mark.
- Test: check-design runs the forms measurer at review (XR4) and lists, as a hint, forms that mix required and optional marks. The reviewer checks that the mark is the same on every step.
- Example: A signup of five required fields and one field labeled "Company (optional)".
- Counterexample: A form with asterisks on some required fields, "(optional)" on one field and no mark on the rest.
- Checked by: your agent or a reviewer

#### XM5 An error message is tied to its field and says the fix

Tie each error message to its field in the markup, with aria-describedby (listing the hint and the error) or with aria-errormessage on a field marked aria-invalid, and write the message so it says how to fix the answer. XF6 covers where the message sits and that the input is kept.

- Why: A message that is linked is read out when the person reaches the field, so a screen reader user hears the problem where it is; a message that names the fix saves them a guess.
- Origin: Published source
- Source: W3C, WAI-ARIA 1.2, https://www.w3.org/TR/wai-aria-1.2/ (property definitions aria-describedby and aria-errormessage, opened 2026-11-25): aria-describedby identifies the element or elements that describe the object; aria-errormessage identifies the element that provides an error message for an object, see aria-invalid. GOV.UK Design System, Error message, https://design-system.service.gov.uk/components/error-message/ (opened 2026-11-25): explain what went wrong and how to fix it; the examples link hint and error to the input with aria-describedby. W3C, Understanding SC 3.3.3 Error Suggestion, https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html (opened 2026-11-25): a known correction is suggested. That a linked message is read out at the field is our claim about screen readers.
- When to break: None that the person benefits from: an error the form detects is always tied to its field. What a designer can vary is the wording and whether a summary at the top repeats it.
- Effect of the break: No effect is bought by an unlinked message.
- Test: check-design runs the forms measurer at review (XR5) on a rendered error state (staged on a local run) and lists, as a hint, invalid fields with no linked message. The reviewer reads each message for the fix.
- Example: An e-mail field with aria-invalid true and aria-describedby pointing to "Enter an e-mail address in the correct format, like name@example.com".
- Counterexample: A red "Required" paragraph at the end of the form, not linked to any field.
- Checked by: your agent or a reviewer

#### XM6 Ask only what the task needs

Keep in the form only the fields the task needs; each other field goes, or moves after the task (XF7), or becomes optional and marked so (XM4). Before adding a field, write why it is asked. XF2 applies the same test to the steps of the whole flow.

- Why: Every field is work the person must do before the task is done, and a form that looks long is abandoned before it is started. (the second clause is our claim)
- Origin: Published source
- Source: GOV.UK Design System, Question pages, https://design-system.service.gov.uk/patterns/question-pages/ (section on asking only what you need, opened 2026-11-25): make sure you know why you are asking every question and check each is needed with a question protocol. GOV.UK Service Manual, Designing good questions, https://www.gov.uk/service-manual/design/designing-good-questions (opened 2026-11-25): know why you are asking every question. No opened page gives a number of fields; any count the kit uses is a hypothesis.
- When to break: A form whose task is the information itself (an insurance quote, a tax return) asks many questions, declared with break-a-rule first, split into short steps.
- Effect of the break: The person gets an exact answer at the end, and the steps keep the length from showing all at once.
- Test: check-design runs the forms measurer at review (XR6) and gives a hint when a form asks many questions. The reviewer checks that each field has a written reason.
- Example: A newsletter signup with one e-mail field.
- Counterexample: A newsletter signup asking for name, phone, city and date of birth.
- Checked by: your agent or a reviewer

### Review

#### XR1 Every field has a visible label

Check that every named field of the page shows a label a person can see (XM1). A placeholder, a title or an aria-label alone is not a visible label, and neither is a label hidden from sight (sr-only, clipped, inside a collapsed parent). A field with no name at all is AR1's and is left out of this count.

- Why: A field whose only label is a placeholder or a name for screen readers leaves a sighted person guessing what it wants once they start typing.
- Origin: Hypothesis H1
- Source: GOV.UK Design System, Text input, https://design-system.service.gov.uk/components/text-input/ (sections "Labels" and "Avoid placeholder text", opened 2026-11-25): all text inputs must have labels, in most cases visible; do not use placeholder text in place of a label. Nielsen Norman Group, Placeholders in Form Fields Are Harmful, https://www.nngroup.com/articles/form-design-placeholders/ (section "Placeholders That Replace Labels", opened 2026-11-25). Reading from the render which label a person sees, and listing a field whose name comes from a placeholder, title, aria-label or hidden label alone, is our claim; no number is used as a cutoff (H1).
- When to break: A single search field in a header whose purpose the icon and the button make plain, declared with break-a-rule first (XM1).
- Effect of the break: The header stays compact, and the cost is small because the field has one well-known purpose.
- Test: check-design runs the forms measurer at review and lists, as a hint, the named fields with no visible label and where their name comes from. The reviewer checks floating labels and labels drawn by a script in the capture.
- Example: A signup whose every field has its label painted above it.
- Counterexample: A signup whose e-mail field is named only by its placeholder and whose password label is sr-only.
- Checked by: check-design, `forms.labels`

#### XR2 Data about the person carries its autocomplete token

Check that every field that asks for data about the person carries the autocomplete token for its purpose (XM3). The purpose is guessed from the field's type and from the words of its name, id and label (company, e-mail, phone, postal code, address, city, birthday, name); a field whose words name no purpose is not checked. Boxes to tick, radios, files, sliders and color pickers are not checked.

- Why: A personal field without its token makes the person type again what the browser already knows, and hides its purpose from assistive tools.
- Origin: Hypothesis H2
- Source: W3C, Understanding SC 1.3.5 Identify Input Purpose (level AA), https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html (sections "Success Criterion", "Intent" and the note on information about the user, opened 2026-11-25): the purpose of each field collecting information about the user can be programmatically determined; the autocomplete attribute is the technique. WHATWG HTML Living Standard, 4.10.19.7.1 Autofilling form controls: the autocomplete attribute, https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill (opened 2026-11-25): the token list. The criterion is a norm (XM3), but guessing a field's purpose from its words is our claim, so this check is a hint and never a fail; no number is used as a cutoff (H2).
- When to break: None for a field about the person (XM3 is a norm). A field about something else (a one-time code) needs no token, and the reviewer drops it from the list when its words were misread.
- Effect of the break: No effect is bought by leaving the token out of a personal field.
- Test: check-design runs the forms measurer at review and lists, as a hint, each field whose words read as personal data with the token it expected and the one it found. The reviewer confirms each purpose, since reading it from words is a guess.
- Example: A delivery form whose name, e-mail, phone and CEP fields carry name, email, tel and postal-code.
- Counterexample: A contact form whose e-mail and phone fields carry no autocomplete attribute.
- Checked by: check-design, `forms.autocomplete`

#### XR3 The keyboard matches the data

Check that a field that reads as e-mail, phone or a number opens the matching keyboard on a phone (XM2): type email or inputmode email for an e-mail, type tel or inputmode tel for a phone, type number or tel or inputmode numeric, decimal or tel for digits. Only fields a person types into are checked; a select named quantity opens no keyboard.

- Why: The wrong keyboard makes the person switch layouts on every field, which slows them and invites typing errors.
- Origin: Hypothesis H3
- Source: WHATWG HTML Living Standard, 6.8.9 Input modalities: the inputmode attribute, https://html.spec.whatwg.org/multipage/interaction.html#input-modalities:-the-inputmode-attribute (opened 2026-11-25): inputmode hints which virtual keyboard to show; without it the browser chooses from the type. GOV.UK Design System, Text input, https://design-system.service.gov.uk/components/text-input/ (sections on numbers, opened 2026-11-25): inputmode numeric for whole numbers, decimal for decimals. Reading a field as numeric from the words of its name, id and label is our claim; no number is used as a cutoff (H3).
- When to break: A field that takes letters and digits mixed (a promo code, a postal code with letters) keeps the text keyboard, declared with break-a-rule first (XM2).
- Effect of the break: The person can type every character the field accepts without switching keyboards back.
- Test: check-design runs the forms measurer at review and lists, as a hint, the fields whose words read as e-mail, phone or numeric data while their type and inputmode open another keyboard. The reviewer confirms on a capture at a phone width.
- Example: A CEP field with inputmode numeric and a phone field with type tel.
- Counterexample: A CPF field of type text with no inputmode, so the phone opens the letter keyboard.
- Checked by: check-design, `forms.input-mode`

#### XR4 Required and optional are marked one way

Check that each form that holds both required and optional questions marks them one way (XM4): every required question carries a required mark (an asterisk or the word required) or every optional one carries the word optional. A field marked required that the form does not require is listed too. A radio or checkbox group is one question; a mark written only on a group's legend is not read.

- Why: A form that marks some required fields and not others makes the person guess which ones they may skip.
- Origin: Hypothesis H4
- Source: GOV.UK Design System, Question pages, https://design-system.service.gov.uk/patterns/question-pages/ (section on optional and mandatory fields, opened 2026-11-25): add "(optional)" to the label of optional fields and never mark mandatory fields with asterisks. W3C, Understanding SC 3.3.2 Labels or Instructions, https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html (techniques H90 and ARIA2, opened 2026-11-25): required controls can be indicated in the label or legend. Accepting a required mark, an asterisk included, departs from GOV.UK, which marks only optional fields (our claim, as in XM4). Reading the marks from the label words and setting them against the required attribute is our claim; no number is used as a cutoff (H4).
- When to break: A form where every field is required may carry no mark, with one line above the form saying so, declared with break-a-rule first (XM4).
- Effect of the break: The labels stay clean, and the one line does the work of every mark.
- Test: check-design runs the forms measurer at review and lists, as a hint, the required questions with no mark in a form that marks neither group fully, and the fields marked required that the form does not require. The reviewer checks that the mark is the same on every step.
- Example: A form of five required fields and one labeled "Company (optional)".
- Counterexample: A form with an asterisk on two of its four required fields and no other mark.
- Checked by: check-design, `forms.required`

#### XR5 An error message is tied to its field

Check that every field marked aria-invalid has a visible error message tied to it with aria-errormessage or aria-describedby (XM5). Only an invalid field already in the render is seen: the CLI never submits a form, so the error state is staged as US8 says (on a local run, through the app's own means) and check-design runs on the staged render.

- Why: A message that is not tied to its field is not read out when a screen reader user reaches the field, so they hear that something is wrong without hearing where.
- Origin: Hypothesis H5
- Source: W3C, WAI-ARIA 1.2, https://www.w3.org/TR/wai-aria-1.2/ (property definitions aria-describedby and aria-errormessage, opened 2026-11-25): aria-errormessage identifies the element that provides an error message for an object, see aria-invalid. GOV.UK Design System, Error message, https://design-system.service.gov.uk/components/error-message/ (opened 2026-11-25): the examples link hint and error to the input with aria-describedby. Listing an invalid field whose linked text is missing or hidden is our claim; whether the message says the fix is left to the reviewer; no number is used as a cutoff (H5).
- When to break: None that the person benefits from (XM5); the wording and a summary at the top may vary.
- Effect of the break: No effect is bought by an unlinked message.
- Test: check-design runs the forms measurer at review on a staged error render and lists, as a hint, the fields marked invalid with no visible message tied to them. Silent when the render holds no invalid field, and the report notes it. The reviewer reads each message for the fix.
- Example: An e-mail field with aria-invalid true and aria-describedby pointing to "Enter an e-mail address like name@example.com".
- Counterexample: A field with aria-invalid true and a red "Invalid" line under it that nothing points to.
- Checked by: check-design, `forms.errors`

#### XR6 A form asks few questions

Check that each form asks no more questions than the cutoff, counting each field once and each radio or checkbox group once (XM6). Fields outside any form (a header search, a footer signup) are not counted as one form. More questions than the cutoff asks whether each one has a written reason, never that the form is wrong.

- Why: Every question is work before the task is done, and a form that looks long is abandoned before it is started (our claim).
- Origin: Hypothesis H6
- Source: GOV.UK Design System, Question pages, https://design-system.service.gov.uk/patterns/question-pages/ (section on asking only what you need, opened 2026-11-25): make sure you know why you are asking every question. No opened page gives a number of questions: the cutoff is a round starting value set before any form was measured, our claim; the H6 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A form whose task is the information itself (an insurance quote, a tax return), split into short steps, declared with break-a-rule first (XM6).
- Effect of the break: The person gets an exact answer at the end, and the steps keep the length from showing all at once.
- Test: check-design runs the forms measurer at review and counts the questions of each form. Hint when a form asks more than the cutoff, naming the form and its count. The reviewer checks that each field has a written reason.
- Example: A newsletter signup with one e-mail field.
- Counterexample: A newsletter signup asking for name, phone, city, birthday, company, job title and e-mail.
- Checked by: check-design, `forms.field-count`, cutoff `maxFields 6`

#### XR7 The main task runs without getting stuck

Run the main task (the goal's Do line on its piece, XF1) as a simulated task: one agent with the audience profile of LAZULI.md, fresh for the task and continued at each step, sees one screen at a time, picks what it would press, and record-task counts the steps, the choices offered in the first view, the hesitations, the scrolls and the outcome. Read the steps where it hesitated or stopped before the review.

- Why: A flow that reads well to its designer can still lose a newcomer at one screen; walking it with the audience profile points at that screen before people meet it (our claim).
- Origin: Hypothesis H7
- Source: Our claim, not verified yet. That an agent with the audience profile hesitates and stops where people from that audience would is the hypothesis H7 states; no number is used as a cutoff, and the counts are reported as counts, never a score.
- When to break: A page with no task to finish (a manifesto, a single image) has no walk to run.
- Effect of the break: Not applicable; the review covers what the page has.
- Test: map-page reads each screen and record-task records the tester's answer for it; the CLI never acts on the page: it loads, scrolls and moves the pointer, never clicks, types, selects or submits, and on a site that is not local the walk follows links only. The reviewer reads the steps where the tester hesitated, the outcome (done, stuck, stopped or left) and why. A recorded task does not satisfy the review gate for the goal.
- Example: A booking task done in four steps, with one hesitation at the date screen that the reviewer then fixes.
- Counterexample: A review that approves a booking flow no one walked, with no word on where a newcomer would stop.
- Checked by: your agent or a reviewer

## Hypotheses

| ID | Principle | Candidate limit | How to validate |
| --- | --- | --- | --- |
| H1 | XR1 (every field has a visible label, forms.labels) | Our claim, a hint only; no number is used as a cutoff. A named field is listed when no label a person sees names it: its name comes from a placeholder, a title or an aria-label alone, or from a label or aria-labelledby text that is hidden (sr-only, clipped, in a collapsed or transparent parent, off the page). A field with no name at all is AR1's and is left out of the list and of the count. A custom checkbox, radio or file input hidden by its own style counts through its visible label. How it was picked: no value to pick; what counts as a visible label was fixed before any page was measured. Limits: controls built from ARIA roles (a button with role checkbox, as in Radix or shadcn, or a div with role combobox) are not fields, so this check does not read them; a floating label that moves into the field, and a label drawn by a script after load, are read as they sit at rest. Observed so far, not evidence: forms-signup 3 of 17 (placeholder alone, aria-label alone, an sr-only label), forms-kinds 1 of 13, forms-marks 4 of 8 with 1 unnamed field left to AR1; the home pages of test site A and test site B and a second page of test site B have no visible form field at 1440 and 390 px, so no real page with a form has tested it | Needs pages outside the test sites: real forms with reviewers marking which fields they could not name once typing started, against the list |
| H2 | XR2 (data about the person carries its autocomplete token, forms.autocomplete) | Our claim, a hint only; no number is used as a cutoff. A field's purpose is guessed from its type (email, tel) and from whole words of its name, id and label, checked in a fixed order (company, e-mail, phone, postal code, address, city, birthday, name); the field is listed when its autocomplete is empty, off or no token accepted for that purpose. Boxes to tick, radios, files, sliders and color pickers are not checked. How it was picked: no value to pick; the word lists were fixed before any page was measured and are not edited after a site reading. Limits: controls built from ARIA roles (a button with role checkbox, as in Radix or shadcn, or a div with role combobox) are not fields, so this check does not read them; the word lists hold no login-name purpose: a login field named only "Username" has no purpose, so a missing autocomplete="username" is not flagged; a field whose words also read as a name or an e-mail ("User name", "E-mail or username") is checked for that purpose, and autocomplete="username" on it reads as missing; a token for another purpose counts as missing; a field whose words name no purpose is not checked. Observed so far, not evidence: forms-signup 7 of 7 checked fields missing, forms-kinds 2 of 5 (one with autocomplete off); no real page with a form has been read (the home pages of test site A and test site B and a second page of test site B have no visible form field) | Needs pages outside the test sites: real forms with their purposes written down by their authors, against the purposes the words gave |
| H3 | XR3 (the keyboard matches the data, forms.input-mode) | Our claim, a hint only; no number is used as a cutoff. A field a person types into (a textarea, or an input of type text, search, email, tel, url, number or password) is listed when it reads as e-mail, phone or numeric data and neither its type nor its inputmode opens that keyboard (numeric data accepts type number or tel, inputmode numeric, decimal or tel). Numeric is read from whole words of the name, id and label (cpf, cnpj, cep, zip, number, code, quantity and their Portuguese forms). How it was picked: no value to pick; the word list was fixed before any page was measured and is kept as written. Limits: controls built from ARIA roles (a button with role checkbox, as in Radix or shadcn, or a div with role combobox) are not fields, so this check does not read them; promo, coupon and invite codes, tracking numbers and postal codes with letters read as numeric, so they can get a false hint (XM2 lets such a field keep the text keyboard by a declared break); a house number reads as numeric too. Observed so far, not evidence: forms-signup 1 of 3 checked fields (the CEP field), forms-kinds 2 of 4; no real page with a form has been read (the home pages of test site A and test site B and a second page of test site B have no visible form field) | Needs pages outside the test sites: real forms opened on a phone by reviewers who note each field where the keyboard was wrong, against the list |
| H4 | XR4 (required and optional marked one way, forms.required) | Our claim, a hint only; no number is used as a cutoff. In a form with both required and optional questions (the required attribute or aria-required), the marks pass when every required question carries a required mark (an asterisk anywhere in the visible label, or the word required or obrigatorio) or every optional one carries optional or opcional; otherwise the required questions with no mark are listed. A field marked required that the form does not require is listed in any form. A radio or checkbox group is one question. How it was picked: no value to pick; the mark words were fixed before any page was measured. Limits: controls built from ARIA roles (a button with role checkbox, as in Radix or shadcn, or a div with role combobox) are not fields, so this check does not read them; a mark written only on a group's legend is not read; a form that requires fields by a script and not by the attribute reads as all optional; with no form holding both kinds, only the required marks are set against the form. Observed so far, not evidence: forms-signup marked one way (1 form checked), forms-kinds 2 required fields unmarked and 1 marked field not required; no real page with a form has been read (the home pages of test site A and test site B and a second page of test site B have no visible form field) | Needs pages outside the test sites: real forms with reviewers saying which fields they thought they could skip, against the list |
| H5 | XR5 (an error message is tied to its field, forms.errors) | Our claim, a hint only; no number is used as a cutoff. A field with aria-invalid true is listed when neither aria-errormessage nor aria-describedby points to text a person sees. Only an invalid field already in the render is seen: the CLI never submits a form, so the error state is staged as US8 says (on a local run, through the app's own means), and a render with no invalid field gives no finding and a note. How it was picked: no value to pick; what counts as a tied message was fixed before any page was measured. Limits: an error shown only by a class or a color, with no aria-invalid, is not seen; whether the message says the fix is left to the reviewer. Observed so far, not evidence: forms-signup 1 of 2 invalid fields untied, forms-kinds 2 of 2; no real page has rendered an invalid field (the test sites are read only and never submitted) | Needs pages outside the test sites: staged error renders of real forms read with a screen reader by reviewers, who note each error they did not hear at its field, against the list |
| H6 | XR6 (a form asks few questions, forms.field-count) | Cutoff: maxFields 6. How it was picked: a round starting value, our claim, set before any form was measured; the stub used the same. Each field counts once and each radio or checkbox group once; fields outside any form are not one form. No opened page gives a number of questions. Limits: controls built from ARIA roles (a button with role checkbox, as in Radix or shadcn, or a div with role combobox) are not fields, so this check does not read them, and a form built from them reads as shorter than it is. Observed so far, not evidence: forms-signup 14 questions, forms-kinds 11 in form#order; no real page with a form has been read (the home pages of test site A and test site B and a second page of test site B have no form), so the cutoff has met no real form. Whatever real forms show later is recorded here and is not a reason to change it | Needs pages outside the test sites: real forms of different lengths for the same task, with completion counted per form, before the cutoff is applied; then compare cutoffs of 4, 6 and 10 |
| H7 | XR7 (the main task runs without getting stuck, simulated task) | Our claim, a hint only; no number is used as a cutoff. One agent given the audience profile of LAZULI.md and the goal's Do line, started fresh for the task and continued at each step, sees one screen at a time (map-page) and picks one element per step, or says it is done or stuck; record-task counts the steps, the choices offered in the first view, the hesitations, the scrolls and the outcome (done, stuck, stopped or left), never a weighted score. How it was picked: no value to pick; the counts were chosen before any task was walked. Limits: the CLI never clicks, types or submits, so on a site that is not local the walk follows links only and stops at any form control; every page the walk opens on a site that is not local is checked before it loads (step 1 stays on the start host, with or without a leading www., later steps on the origin step 1 reached, and no checkout or payment address is opened), and a redirect or a script navigation anywhere else is stopped before the browser asks for it, so the other page never loads and the task ends as stopped; a next screen that cannot be opened (a download, an error that stays after one retry) or that moves to another site while it is mapped also ends the task as stopped; a local target (a file or a local app) is checked the same way: it may move between local pages, and a redirect or a script navigation to any host that is not local is stopped before it loads and ends the task as stopped; a window the page opens never loads and is only noted, service workers are blocked, and frames embedded in a page load as the page asks, outside the guard, so their content may appear in the screenshots; a host that cannot continue the tester starts a fresh one per step, and then remembered is not measured on a walk of more than one step; at 390 px a collapsed menu button is a stop on a real site and the links behind it are not in the map, so the walk of a site with a menu button ends there as stopped; an agent reads the whole screen and may not hesitate where a person would. Observed so far, not evidence: test site A at 390 px (the smoke, and one read-only map-page run on 2026-11-25): step 1 has 20 actions, 2 in the first view, 17 stop, 2 follow, 1 leave and 0 act; the smoke answers with a stop action, so the task closed stopped after 1 step. No task has been walked past step 1 on a real site, and no tester has answered one | Needs pages outside the test sites: the same task with people from the audience, comparing where each hesitates or stops with where the agent did, step by step, before the counts are trusted |

Generated from rules/ux/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/ux.md, then run node scripts/gen-area-docs.mjs.
