## HyadeCalc

HyadeCalc is the spreadsheet for hyadeOS: formulas, charts and `.xlsx` / `.csv` files, drawn in hyadeOS's own glass style and working fully offline.

It is built step by step, one screen at a time.

| Step | What | State |
| --- | --- | --- |
| 1 | Splash, welcome screen, workbooks in `~/HyadeCalc` (new, open, rename, trash), EN + IT | done |
| 2 | The grid: canvas, selection, editing, undo/redo, clipboard, sheets, autosave | done |
| 3 | Formula engine: 155 functions (English and Italian), dependency graph, suggestions | done |
| 4 | Cell formatting, number formats and TEXT(), merged cells, frozen panes, toolbar | done |
| 5 | Pictures and charts (8 chart types, live from the cells), move/resize/copy, paste and drop | done |
| 6 | `.xlsx` and `.csv` (copy or edit in place), Save as / Export, page setup, preview, printing and PDF | done |
| 7 | Insert/delete/hide rows and columns, sort, filter, validation, conditional formatting, pivot tables, tables with structured references | done |
| 8 | Dynamic arrays, LET/LAMBDA, ~100 more functions, sparklines, find and replace, command search, accessibility | done |

### Requirements

A hyadeOS that serves the Store's trusted apps on the system's origin (HyadeCalc keeps its workbooks through `/api/system/files*`). On an older hyadeOS, HyadeCalc says so instead of opening.

### Layout

- `index.html`, `hyadecalc.css`: the screens and the visual language (dark and light).
- `ide/window.js`: the window on the desktop (splash without a frame, welcome, then the big sheet window).
- `ide/core.js`: DOM helper, storage, server calls, toasts, menus, dialogs, translations.
- `ide/strings.js`: HyadeCalc's own translations (English is the text in the code).
- `engine/*.js`: the formula engine (lexer, parser, evaluator, dependency graph, functions by family in `engine/functions/`, English/Italian names, reference shifting). Pure, tested in Node.
- `engine/numfmt.js`: Excel number formats (0.00, dd/mm/yyyy, [Red], E+00...), used by cells and by TEXT().
- `engine/charts.js`: chart data, axes and drawing (pure). `ide/objects.js`, `ide/chart-dialog.js`: pictures and charts floating over the sheet.
- `ide/toolbar.js`, `ide/format-dialog.js`: the formatting toolbar and the Format cells dialog.
- `ide/formula-ui.js`: suggestions, coloured references, pointing and F4 while writing a formula.
- `ide/model.js`: the workbook model (sparse cells, row and column sizes, undo history), pure and tested.
- `ide/grid.js`, `ide/sheet.js`: the canvas grid and its editing, and the screen around it (bars, tabs, autosave).
- `ide/csv.js`, `ide/xml.js`, `ide/xlsx-read.js`, `ide/xlsx-write.js`: `.csv` and `.xlsx` reading and writing (pure, JSZip from the desktop). `ide/io.js`: opening (copy or direct), Save as / Export, file browser, settings, import report.
- `ide/print-layout.js`, `ide/print-render.js`, `ide/print.js`, `engine/pdf.js`: page splitting, page painting (shares the grid's cell painter), page setup and preview, PDF writer (each page a JPEG: the text isn't selectable).
- `ide/data-ui.js`, `ide/validation-ui.js`, `ide/condfmt-ui.js`, `ide/pivot-ui.js`, `ide/table-ui.js`: the Data menu tools. Pure parts: `ide/validation.js`, `engine/condfmt.js`, `engine/pivot.js`, `engine/tables.js` (structured references).
- `engine/functions/extra.js`, `engine/functions/dynamic.js`: financial, regression, distribution, matrix, base-conversion, text and date functions; dynamic arrays, LET, LAMBDA. Results that fill several cells ("spill") are written by `engine/graph.js`. `engine/sparkline.js`, `ide/sparkline-ui.js`: sparklines.
- `ide/find.js`, `ide/find-ui.js`, `ide/commands.js`, `ide/toolbar-overflow.js`, `ide/a11y.js`: find and replace, command search and shortcuts, the toolbar's "more" menu, screen-reader support.
- `ide/files.js`, `ide/home.js`, `ide/app.js`: workbooks on disk, the welcome screen, the start.
- `dev/server.js`: a stand-in for hyadeOS for development: `node dev/server.js [port] [hyadeOS folder]`.
- `test/model.test.js`, `test/engine.test.js`, `test/graph.test.js`: unit tests (`node test/<name>.test.js`); `test/csv`, `xlsx-read`, `xlsx-write`, `pdf`, `print`: the file formats and printing (`test/check_xlsx.py` checks written files with openpyxl and LibreOffice); `test/*.e2e.js`: browser checks against the stand-in, each on a fresh `dev/server.js`.

### Known limits

Importing an `.xlsx` drops pivot tables (their result stays as values), macros, comments, defined names and a few kinds of rules (the import report lists what was lost). Pivot tables are kept in HyadeCalc files and written to `.xlsx` as plain values; a refresh is manual. A sheet has one AutoFilter, shared with its first table. PDF pages are pictures. Compatibility was checked with openpyxl and LibreOffice, not with Microsoft Excel.

### Workbook file

`<name>.hyadecalc.json`: `{ "format": "hyadecalc", "version": 1, "sheets": [{ "name": "Sheet1", "cells": {} }] }`.

Apache 2.0.
