# Blind test

This is the protocol of the blind test: a test with people that compares pieces made with Lazuli against pieces made without it and with other kits. Nothing in this repository claims that the kit improves a design until this test has run and its results are published.

## What this measures

Whether the result is better for people: for the designers who judge the work, and for the public who look at it for the first time. It does not measure whether the kit has more commands, more rules or more checks than another kit.

## Arms

The test has four arms. All four use the same model, the same model version and the same prompt text:

1. No kit: the model alone.
2. Lazuli.
3. A competing kit.
4. Another competing kit.

The two competing kits are two of the strongest competing kits, chosen and named by the owner of the test in [CRITERIA.md](CRITERIA.md) before the run. The version of every kit, Lazuli included, is recorded there too. Each arm is set up as recorded in CRITERIA.md: the harness, the install commands and the versions.

A failed run is recorded and judged as failed, and it is never run again.

In the four-arm round, Lazuli runs in delegate mode: the kit decides and explains, and nobody steers it.

A second round runs Lazuli in director mode on the same briefs. The decisions the kit asks for are made by an operator who is on neither panel and who answers from a written script. The script is written before the run by someone outside the authors of the kit, and it is committed with CRITERIA.md. Who writes it is a decision of the owner, recorded in CRITERIA.md. A question the script did not foresee gets the fixed answer "no preference, decide", and every such question is listed in the published results. The director round is judged by the same panels, under the same blinding and order rules as the four-arm round. The comparison stays open for the owner: what the director round is compared against is fixed in CRITERIA.md before the run.

## Inputs

The inputs are the fixed briefs in [briefs](briefs), each for an invented product: no brief names a real client or a real site, and no brief gives an address. Each brief file has two sections:

- `## Brief`: the product, the audience, the language, what to make, and for each piece what people should understand, feel and be able to do. This section is handed verbatim to every arm.
- `## Protocol notes`: the kit areas the brief exercises and the mode of the Lazuli arm. This section is never shown to any arm.

Arms receive only the `## Brief` section: the title line is not handed over, and neither are the Protocol notes. Each arm gets that section and the same request sentence, recorded in CRITERIA.md. No arm gets anything else: no extra instructions, no examples, no second request, and no file in any kit's own format. The Lazuli arm reaches its own project file through its own commands, as part of the arm, the same way a competing kit sets itself up.

## Outputs

Nothing is selected: every run is judged and no run is picked. Each run of each arm on each brief is shown to the panels and scored on its own. Results are kept per run and combined by the aggregation rule recorded in CRITERIA.md.

Raters see only the rendered outputs. For a page, that is screenshots captured with `capture` at the widths 1440, 768 and 390, and, when the designer panel judges usability, the page itself, served from a neutral address and hosted as recorded in CRITERIA.md. How it is hosted is a decision of the owner. For a symbol, a favicon set or a sharing image, it is the image files, checked with `check-design --asset`. The public panel sees the page at the width and for the exposure time recorded in CRITERIA.md.

Before anything is shown, a person who judges nothing removes every trace of the arm from every output, the same way for every arm: code comments, the break log, the decision log, LAZULI.md and any other project or memory file of a kit, check-design reports and other kit reports, and the agent's explanations and rationale. File names and page metadata that name a kit are replaced too.

The same person then gives each output a letter. Letters are reshuffled for each brief, so a letter never points to the same arm across briefs. The order in which outputs are shown is randomised for each rater and each brief. Both the letters and the order are derived from the seed by the randomisation procedure recorded in CRITERIA.md, which states the method and how order and letters come from the seed.

The key that maps letters to arms, with the letters for each brief, stays sealed until scoring ends, for both panels. Before any scoring, the key holder publishes a hash of the sealed key, and the hash is recorded in CRITERIA.md. At unblinding, the key is checked against that hash, and a key that does not match it is reported.

The authors of the kit never act as anonymizer, key holder or arm operator.

## Two panels, kept apart

**Designer panel.** Experienced designers invited from outside the project judge each piece on design, usability, creativity and content, the way an award jury does, on the scale recorded in CRITERIA.md. For each brief they pick the best piece.

**Public panel.** People recruited on a research platform such as Prolific or Lyssna look at each page for the first time and answer the first look questions recorded in CRITERIA.md: what it is about, what the main action is, and how it makes them feel. Coders who do not know the arm code each answer against what the brief says people should understand, do and feel, following the coding rules recorded in CRITERIA.md.

The panels are kept apart: nobody sits on both panels. The author of the kit neither judges nor codes. The public answers also calibrate the kit's own first look procedure: where the people and the procedure disagree, the procedure is what changes, after the results are published, and never by scoring this run again.

## Criteria before the run

[CRITERIA.md](CRITERIA.md) is filled in, committed, and its commit id recorded in the file before the first arm runs. After that commit, nothing in it changes: not the kits or their versions, the arm setup, the request sentence, the director script, the randomisation procedure, the first look questions, the coding rules, the scales, the order seed, the panel sizes, the win rules, the aggregation rule or the exclusions. The one line added later is the key hash, written before any scoring and never changed. A question the criteria did not foresee is reported as such, with how it was handled.

## Publishing

Everything is published: the method, the briefs, the criteria, the director script, the anonymized answers of both panels and every result of every run, including each brief and panel where Lazuli lost or tied. A loss is reported the way CRITERIA.md says, in the same place and at the same size as a win.

## Not set here

Panel sizes, the recruiting budget and the win margins are not set in this protocol. They are decisions of the owner of the test, recorded in CRITERIA.md before the run, as is who writes the director script.
