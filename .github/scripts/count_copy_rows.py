"""Count rows per table in a plain-SQL pg_restore output (COPY ... FROM stdin blocks).

usage: python3 count_copy_rows.py FILE   (or - for stdin)
prints: schema.table<TAB>rows, one line per table. Prints no data.
"""
import re
import sys

src = sys.stdin if sys.argv[1] == "-" else open(sys.argv[1], encoding="utf-8", errors="replace")
copy = re.compile(r"^COPY ([^ (]+)")
table, n = None, 0
for line in src:
    if table is None:
        m = copy.match(line)
        if m:
            table, n = m.group(1).replace('"', ""), 0
    elif line.rstrip("\n") == "\\.":
        print(f"{table}\t{n}")
        table = None
    else:
        n += 1
