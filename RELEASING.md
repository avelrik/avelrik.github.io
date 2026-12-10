# The release drill

Every release moves these together, in this order. A release that does one of them and
not the others is how the site came to serve a 1.3.20 setup beside a 1.3.34 language.

1. **The archive first.** The language line cuts `avelrik-<version>.tar.gz` and reports
   its byte count and sha256. Nothing below starts until that hash exists, because every
   line item names it.
2. **The setup from that archive.** Build it with `scripts/windows-setup.nsi` on NSIS
   3.08-3+deb12u1 (the recipe at the top of that file unpacks the tool with no root), from
   the archive's own tree plus `node.exe` and `avelrik.cmd`. The setup's name carries the
   first eight hex of its own sha256.
3. **Prove the payload before anything is published.** `sh scripts/check-setup-payload.sh`
   downloads both files the site serves, opens the setup without running it, and compares
   every file with the archive. Green means every file matches; red means stop.
4. **Record both hashes in one place.** `release-assets.txt` carries the line for the
   version: the archive's name, byte count and sha256, and the setup's name, byte count and
   sha256, with the note naming the archive hash the setup was built from.
5. **Move the version, then the pages.** `site-version.txt` is the one value every page
   stamps from. Add the release line, run `node scripts/stamp-pages.mjs`, and read the
   diff: the setup's name, size and hash on install.html and download.html come from the
   record, not from a person.
6. **Say what is unverified.** install.html states both claims: the payload was proved by
   extraction, and the install itself has not been run on a real Windows machine. That
   unverified install and the CI gap are one blocker, not two, and the reason is in
   CHECKS.md: both are a claim no machine here can make, and closing one does not close the
   other. A green CI run does not prove the install; it cannot, because no runner here is a
   Windows machine. Only a real Windows machine closes it, and until one has run it, the
   sentence stays on install.html.
7. **Gate, then push.** `sh scripts/prepublish.sh`. It runs the stamp check, the built-ins
   table check, the claims check, the numbers audit and the setup-payload check. A push
   that fails any of them is a release that would have shipped a disagreement.
8. **Verify the served bytes.** After Pages builds, fetch the setup back off the site and
   compare its sha256 with the record. Leave the previous setup in place: a link in
   someone's hand must not 404.

The rule behind all of it: the setup is not a follow-up. If the archive is not final, the
setup is not built; if the setup is built, it names the archive it came from.
