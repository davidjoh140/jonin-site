"""Fit page <title>s within the length Google shows (regression audit, David Dec 1 2026: "trim to about 70 chars").

A title is a list of parts. Parts with a drop number are optional: while the title is too long, the part with the
lowest drop number goes first. Parts without one always stay, so a title can still run long when the card name alone
is long; that is fine, Google still reads it.
"""

TITLE_FIT = 70   # PLACEHOLDER: same as seo_check.TITLE_MAX; Google cuts titles at about 60-70 characters
BRAND = ' | Jonin'


def fit(parts, limit=TITLE_FIT):
    """parts: [(text, drop)] in reading order; drop None = always kept, else 1 is dropped first, then 2, ..."""
    keep = list(parts)
    for rank in sorted({d for _, d in parts if d is not None}):
        if len(''.join(t for t, _ in keep)) <= limit:
            break
        keep = [(t, d) for t, d in keep if d != rank]
    return ''.join(t for t, _ in keep)


def branded(core, limit=TITLE_FIT):
    """'<core> | Jonin', or just '<core>' when the brand would push it over the limit."""
    return fit([(core, None), (BRAND, 1)], limit)
