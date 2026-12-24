# Worst case data

Feed these into the view (a local fixture or a "Worst case" toggle), then look at it. Do not send them to a production system.

| Case | Value | Look for |
|---|---|---|
| zero items | `[]` | empty state, totals, charts, "select all" |
| one item | one row | plurals ("1 items"), grid that stretches |
| many items | 10,000 rows | scroll, pagination or virtualisation, typing lag |
| long name | `Wolfeschlegelsteinhausenbergerdorff Featherstonehaugh-Cholmondeley` | wrapping, truncation, pushed actions |
| unbroken string | `a.very.long.address.without.any.break.point@subdomain.example-company-name.co` | horizontal overflow |
| one letter | `A` | initials, column widths |
| emoji | a name made of family and flag emoji | cut in the middle of a character, line height |
| right to left | Arabic or Hebrew text, with `dir="rtl"` | alignment, icon direction, mixed numbers |
| non-Latin | Chinese, Thai, Turkish dotted and dotless i | font fallback, uppercase rules |
| missing fields | `null`, `undefined`, `""` | "undefined" on screen, broken images, crashes |
| numbers | `0`, `-1`, `1234567890.55`, `NaN` | formatting, width, divide by zero |
| dates | far past, far future, invalid | "Invalid Date", relative time |
| slow request | 5 seconds | loading state, double submit |
| failed request | 401, 403, 500, offline | error text, retry, typed input kept |
| partial failure | one of two requests fails | the working part stays usable |
