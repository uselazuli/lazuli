# Typography hypotheses to validate in the A/B

Numbers that are not from a standard. They stay in the rules only as hints (status hypothesis, never a verdict) and become firm only after the A/B shows they improve the result. Pages marked "opened" were read on 2026-11-25; the rest is our claim.

| ID | Principle | Candidate limit | How to validate in the A/B |
|---|---|---|---|
| H1 | TR1 (line length) | Between 45 and 90 characters per line, judged per block (a block of 3 lines or more), not per line. Range from Butterick, Practical Typography, "Line length" (opened: "Aim for an average line length of 45-90 characters, including spaces"). The 3-line minimum is our claim. A block with fewer characters in all than minLines times minChars (135) is a caption, not running text, and is not judged. | Reading time and comprehension of the same text at 40, 65 and 100 characters |
| H2 | TC5 (body size) | Body text between 15 and 25 px on the web. Range from Butterick, Practical Typography, "Point size" (opened: 15 to 25 pixels for body text on the web) | Reported comfort at the real viewing distance on desktop and phone |
| H3 | TR2 (line height) | Between 1.2 and 1.5 times the font size in multi-line blocks. Range from Butterick, Practical Typography, "Line spacing" (opened: 120% to 145% of the point size), upper end raised to 1.5 to agree with WCAG 2.2 SC 1.4.8 (AAA: line spacing at least space-and-a-half). Display type (WCAG 2.2 large scale: 24 px and up, or 18.66 px and up at weight 700 or more) is judged for the upper bound only; the page says nothing about headings, so that is our claim | Reading speed and "does the text feel airy or cramped?" at 1.1, 1.3 and 1.6 |
| H4 | TC2 (few families) | At most 3 font families rendered on a page. Our claim | Compare pages with 2, 3 and 5 families on "does it look designed or assembled?" |
| H5 | TC3 (visible scale) | Neighboring sizes in the used scale differ by at least 1.125 times. Our claim | Show scales with steps of 1.05, 1.125 and 1.25 and ask which levels people can tell apart at a glance |
| H6 | TR5 (heading rag) | A heading that wraps to a last line of one word is flagged. Our claim, a hint only | Ask "does the headline look finished?" for headlines with and without a one-word last line |
