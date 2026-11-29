-- Scrub personal data from the jonin-test copy (plan v2 working rule: no real customer data in tests).
-- Runs ONLY against jonin-test, after the restore check (restore-test.yml guards the target).
-- Keeps cards, sets, sales, listings and the shape of member data (collections, votes, memberships)
-- so features can be tested, but no one can be identified or contacted.

do $$
declare t text;
begin
  -- Tables that are personal or secret through and through: emptied.
  foreach t in array array['sell_leads','feedback','feedback_files','premium_invites','premium_waitlist',
                           'email_outbox','app_secrets','stripe_subscriptions','discord_role_sync','messages','psa_requests']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('truncate public.%I cascade', t);
    end if;
  end loop;

  if to_regclass('public.alert_prefs') is not null then
    update public.alert_prefs set email = null, discord_user_id = null;
  end if;
end $$;

-- Accounts: keep the rows (members' collections hang off them), replace who they are.
update auth.users set
  email = 'user-' || left(id::text, 8) || '@test.invalid',
  phone = null,
  encrypted_password = null,
  raw_user_meta_data = jsonb_build_object('full_name', 'Test user ' || left(id::text, 8)),
  email_change = '', email_change_token_new = '', email_change_token_current = '',
  confirmation_token = '', recovery_token = '', reauthentication_token = '';
delete from auth.identities;
delete from auth.sessions;
delete from auth.refresh_tokens;

-- Handles, Instagram names and share links could identify people.
do $$
begin
  if to_regclass('public.profiles') is not null then
    update public.profiles set handle = 'user_' || left(id::text, 8), instagram = null,
      share_slug = 'test-' || replace(id::text, '-', ''), sharing = false, invite_code = null, found_via = null;
  end if;
  if to_regclass('public.memberships') is not null then
    update public.memberships set note = null;
  end if;
end $$;
