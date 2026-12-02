# Store release

`catalog-entry.json` is the entry for `hyadeOSS/store-catalog` (`store-catalog.json`, and the `stable/`, `beta/` and `insiders/` copies), in the same shape as ACode's.

To publish HyadeCalc:

1. Merge the release branch into `main` (the store reads `version.json` and downloads the repository from there).
2. Add the entry to the catalog files of the channels that should offer it.
3. Tag the release (`git tag v1.0.0 && git push origin v1.0.0`).

Nothing here is done automatically.
