-- Phase 1: reduce unnecessary API execution of privileged functions.
-- Public onboarding lookups and invite redemption intentionally remain callable
-- by anon; their inputs are bearer codes/tokens and must remain narrowly scoped.
-- This migration is prepared on a feature branch and is NOT applied to production.

begin;

-- Trigger-only functions: application roles must not invoke these as RPCs.
revoke all on function public.cf_create_trial_subscription() from public, anon, authenticated;
revoke all on function public.cf_set_join_code() from public, anon, authenticated;
revoke all on function public.cf_start_trial_on_first_admin() from public, anon, authenticated;

-- Used by authenticated RLS policies; it is not an anonymous API.
revoke all on function public.clinic_has_access(text) from public, anon;
grant execute on function public.clinic_has_access(text) to authenticated;

-- These functions already enforce master/admin identity internally.
-- Remove anonymous invocation while preserving signed-in app workflows.
revoke all on function public.create_clinic_invite(text, text) from public, anon;
grant execute on function public.create_clinic_invite(text, text) to authenticated;

revoke all on function public.request_clinic_subscription(text) from public, anon;
grant execute on function public.request_clinic_subscription(text) to authenticated;

commit;
