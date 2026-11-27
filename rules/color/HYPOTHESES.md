# Hypotheses to validate in the A/B

Numbers that do not come from Heller's book or from a standard. They were taken out of the active rules by decision of the author (2026-11-24) and only go back into a rule after the A/B shows they improve the result. The WCAG 2.2 minimums (4.5:1 for normal text; 3:1 for large text and components) are not listed here: they are a standard and stay in the rules.

| ID | Principle | Candidate limit | How to validate in the A/B |
|---|---|---|---|
| H1 | PA4 (one pure color) | A saturated pure color covers between 5% and 15% of the area on a screen meant for use; above 25% fails | Correlate the measured area with the human choice "communicates better" |
| H2 | PA4 | Saturated means HSL saturation above 60% and lightness between 25% and 75% | Check whether the definition separates what raters call a "strong color" |
| H3 | PA2 (black inverts) | A black block above 5% of the area touching the brand color | Compare pages above and below the limit on cheerful brands |
| H4 | PA3 (opposites) | An area ratio of at least 4:1 between the two colors of an opposite pair | Pairs with different ratios, asking "does it look intentional?" |
| H5 | PA5 (undertone) | Warm neutrals with HSL hue from 0 to 60 degrees; cool ones from 180 to 260 degrees | See whether the range matches raters' warm and cool judgment |
| H6 | PA6 (purity) | Brand color with HSL saturation above 45%; greenish yellow fails at hue 50 to 65, saturation below 60% and lightness above 55% | Ask "does it look clean or dirty?" for yellows inside and outside the range |
| H7 | PA7 (metal) | Gold below 5% of the area, at most 2 types of element | Perceived ostentation against gold area |
| H8 | PA9 (elegance) | Saturated orange or magenta above 5% on a premium screen fails | "Does it look expensive?" against measured area |
| H9 | PA11, RV9, ES4 | A 20 px blur as the default for the salience test | Compare 10, 20 and 30 px with the element raters point to as most visible |
| H10 | RV3 (neutral text) | Text in a chromatic color below 10% of the total; a block above 80 characters in color fails. Chromatic means the largest and smallest RGB channels of the rendered text color differ by more than 40 (of 255) | Measure reading and comprehension in versions with and without |
| H11 | RV4 (dark background) | A dominant background with relative luminance below 0.2 on a reading screen fails; accents above 80% saturation on #000 in dark mode fail | Reported reading comfort |
| H12 | RV5 (vibration) | Two neighboring chromatic colors with a contrast ratio below 1.5:1 between them fail | The question "does any part bother the eyes?" |
| H13 | RV6 (function) | An overlay on food that shifts the mean hue by more than 10 degrees; saturated red above 5% on a health screen | Reported appetite and comfort |
| H14 | RV7 (finish) | Premium with more than 50% in a single flat gray; solid dark brown above 15% | "Does it look expensive?" |
| H15 | RV8 (white) | Pure white above 85% with no image or warm accent when the intent is welcome | "Does it feel welcoming or like a hospital?" |
| H16 | ES3 (red against green) | A contrast ratio of at least 1.5:1 between the success green and the error red | Test with deuteranopia simulation and, if possible, with color-blind people |
| H17 | ES6 (brand against error) | Brand and error of the same hue separated by at least 1.5:1 or 15 degrees of hue | Time to identify the error on a screen with the brand |
| H18 | ES7 (severity) | Neighboring levels with a luminance ratio of at least 1.2:1 | Correct ordering of the levels in grayscale |
| H19 | ES8 (chart) | At most 6 saturated colors in a categorical chart | Accuracy and reading time of the chart |
| H20 | CX4 (age) | An audience of 50 and older with more than 40% of the area in black, gray or brown fails | Preference of the 50 and older audience |
| H21 | ES5 (yellow text) | Yellow or amber text means HSL hue from 40 to 70 degrees with saturation above 40%. Text counts as a warning when it or an ancestor up to its nearest section, article, aside or body has a class or id containing one of these words, in English and Portuguese, compared without case or accents: warn, warning, alert, caution, aviso, atencao, cuidado; or when the text starts with one of them followed by a colon. The word list is our claim, WCAG and the source name no words for a warning; the ARIA roles alert and status also mark a warning, and they are a standard, not part of the claim | Check whether the band matches what raters call yellow or amber text on a light background. For the words, list the yellow texts the rule skips and the ones it judges on real pages, and ask raters which ones read as a warning; add the words they point to and drop the ones that catch no warning |
