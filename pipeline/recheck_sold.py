"""Throwaway: read-only trial of relist_check on past sales. Changes no sales."""
from datetime import datetime, timezone

import relist_check
import supa
from collect_sales import user_token

with supa.Run("recheck_sold") as run:
    run.stats["mode"] = "relist_trial"
    run.stats["result"] = relist_check.sweep(user_token(), datetime.now(timezone.utc), new_days=45, per_run=150, write=False)
