# Genuine two-session concurrency test harness for Queueless (requires psql and disposable PostgreSQL/Supabase DATABASE_URL).
# Usage: $env:DATABASE_URL="postgresql://..."; pwsh ./supabase/tests/concurrency_two_session.ps1
param(
  [string]$DatabaseUrl = $env:DATABASE_URL
)

$ErrorActionPreference = 'Stop'

if (-not $DatabaseUrl) {
  throw "Set DATABASE_URL to a disposable PostgreSQL/Supabase connection string before running."
}
if (-not (Get-Command psql -ErrorAction SilentlyContinue)) {
  throw "psql CLI is required to run the two-session concurrency test."
}

$Stu1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
$Stu2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
$Staff = 'cccccccc-cccc-cccc-cccc-cccccccccccc'

function Invoke-Psql([string]$Sql) {
  $out = $Sql | psql $DatabaseUrl -v ON_ERROR_STOP=1 -t -A 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "psql failed: $out"
  }
  return ($out | Out-String).Trim()
}

function Start-PsqlJob([string]$Sql) {
  return Start-Job -ScriptBlock {
    param($Conn, $Query)
    $res = $Query | psql $Conn -v ON_ERROR_STOP=1 -t -A 2>&1
    if ($LASTEXITCODE -ne 0) {
      throw "psql job failed: $res"
    }
    return ($res | Out-String).Trim()
  } -ArgumentList $DatabaseUrl, $Sql
}

try {
  Write-Host "1. Provisioning isolated concurrency test accounts..."
  Invoke-Psql @"
INSERT INTO auth.users (id, email) VALUES
  ('$Stu1', 'conc.stu1@demo.queueless.local'),
  ('$Stu2', 'conc.stu2@demo.queueless.local'),
  ('$Staff', 'conc.staff@demo.queueless.local')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, display_name, role, is_demo) VALUES
  ('$Stu1', 'Concurrency Student 1', 'student', true),
  ('$Stu2', 'Concurrency Student 2', 'student', true),
  ('$Staff', 'Concurrency Library Staff', 'staff', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.staff_service_assignments (staff_id, service_id)
SELECT '$Staff', id FROM public.services WHERE slug = 'library'
ON CONFLICT DO NOTHING;

DELETE FROM public.queue_tokens WHERE student_id IN ('$Stu1', '$Stu2');
"@ | Out-Null

  $LibId = Invoke-Psql "SELECT id FROM public.services WHERE slug = 'library';"

  Write-Host "2. Test A: Simultaneous join_queue by same student across 2 sessions..."
  $Join1Sql = @"
BEGIN;
SELECT set_config('request.jwt.claim.sub', '$Stu1', true);
SELECT set_config('request.jwt.claims', '{"sub":"$Stu1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT id FROM public.services WHERE id = '$LibId' FOR UPDATE;
SELECT pg_sleep(1.5);
SELECT public.join_queue('library', NULL, NULL)::text;
COMMIT;
"@
  $Join2Sql = @"
BEGIN;
SELECT set_config('request.jwt.claim.sub', '$Stu1', true);
SELECT set_config('request.jwt.claims', '{"sub":"$Stu1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT public.join_queue('library', NULL, NULL)::text;
COMMIT;
"@

  $j1 = Start-PsqlJob $Join1Sql
  Start-Sleep -Milliseconds 300
  $j2 = Start-PsqlJob $Join2Sql
  $r1 = Receive-Job $j1 -Wait -AutoRemoveJob
  $r2 = Receive-Job $j2 -Wait -AutoRemoveJob

  if (-not ($r1 -match '"ok":\s*true') -or -not ($r2 -match '"ALREADY_IN_QUEUE"')) {
    throw "Test A failed: S1=$r1 | S2=$r2"
  }
  $cntA = [int](Invoke-Psql "SELECT COUNT(*) FROM public.queue_tokens WHERE student_id = '$Stu1' AND state IN ('waiting','called');")
  if ($cntA -ne 1) { throw "Test A failed: expected 1 active token, found $cntA" }
  Write-Host "   PASS: Simultaneous duplicate join serialized cleanly."

  # Enqueue Student 2 so 2 tokens wait
  Invoke-Psql @"
BEGIN;
SELECT set_config('request.jwt.claim.sub', '$Stu2', true);
SELECT set_config('request.jwt.claims', '{"sub":"$Stu2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT public.join_queue('library', NULL, NULL);
COMMIT;
"@ | Out-Null

  Write-Host "3. Test B: Simultaneous call_next_token across 2 staff sessions..."
  $Call1Sql = @"
BEGIN;
SELECT set_config('request.jwt.claim.sub', '$Staff', true);
SELECT set_config('request.jwt.claims', '{"sub":"$Staff","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT id FROM public.services WHERE id = '$LibId' FOR UPDATE;
SELECT pg_sleep(1.5);
SELECT public.call_next_token('$LibId')::text;
COMMIT;
"@
  $Call2Sql = @"
BEGIN;
SELECT set_config('request.jwt.claim.sub', '$Staff', true);
SELECT set_config('request.jwt.claims', '{"sub":"$Staff","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT public.call_next_token('$LibId')::text;
COMMIT;
"@

  $c1 = Start-PsqlJob $Call1Sql
  Start-Sleep -Milliseconds 300
  $c2 = Start-PsqlJob $Call2Sql
  $cr1 = Receive-Job $c1 -Wait -AutoRemoveJob
  $cr2 = Receive-Job $c2 -Wait -AutoRemoveJob

  if (-not ($cr1 -match '"ok":\s*true') -or -not ($cr2 -match '"COUNTER_OCCUPIED"')) {
    throw "Test B failed: S1=$cr1 | S2=$cr2"
  }
  $calledCnt = [int](Invoke-Psql "SELECT COUNT(*) FROM public.queue_tokens WHERE service_id = '$LibId' AND state = 'called';")
  if ($calledCnt -ne 1) { throw "Test B failed: expected 1 called token, found $calledCnt" }
  Write-Host "   PASS: Single-counter occupancy held under concurrent Call Next."

  Write-Host "4. Test C: Cancel vs. Call Next race across 2 sessions..."
  $Tok1 = Invoke-Psql "SELECT id FROM public.queue_tokens WHERE student_id = '$Stu1' AND state = 'called';"
  $Tok2 = Invoke-Psql "SELECT id FROM public.queue_tokens WHERE student_id = '$Stu2' AND state = 'waiting';"
  Invoke-Psql @"
BEGIN;
SELECT set_config('request.jwt.claim.sub', '$Staff', true);
SELECT set_config('request.jwt.claims', '{"sub":"$Staff","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT public.complete_token('$Tok1');
COMMIT;
"@ | Out-Null

  $RaceCallSql = @"
BEGIN;
SELECT set_config('request.jwt.claim.sub', '$Staff', true);
SELECT set_config('request.jwt.claims', '{"sub":"$Staff","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT id FROM public.services WHERE id = '$LibId' FOR UPDATE;
SELECT pg_sleep(1.5);
SELECT public.call_next_token('$LibId')::text;
COMMIT;
"@
  $RaceCancelSql = @"
BEGIN;
SELECT set_config('request.jwt.claim.sub', '$Stu2', true);
SELECT set_config('request.jwt.claims', '{"sub":"$Stu2","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT public.cancel_my_token('$Tok2')::text;
COMMIT;
"@

  $rc1 = Start-PsqlJob $RaceCallSql
  Start-Sleep -Milliseconds 300
  $rc2 = Start-PsqlJob $RaceCancelSql
  $rr1 = Receive-Job $rc1 -Wait -AutoRemoveJob
  $rr2 = Receive-Job $rc2 -Wait -AutoRemoveJob

  if (-not ($rr1 -match '"ok":\s*true') -or -not ($rr2 -match '"INVALID_STATE_TRANSITION"')) {
    throw "Test C failed: S1=$rr1 | S2=$rr2"
  }
  $tok2State = Invoke-Psql "SELECT state FROM public.queue_tokens WHERE id = '$Tok2';"
  if ($tok2State -ne 'called') { throw "Test C failed: expected called, got $tok2State" }
  Write-Host "   PASS: Cancel vs. Call Next resolved without state corruption."

  Write-Host "ALL TWO-SESSION CONCURRENCY TESTS PASSED."
}
finally {
  Write-Host "Cleaning up synthetic concurrency test records..."
  Invoke-Psql @"
DELETE FROM public.queue_tokens WHERE student_id IN ('$Stu1', '$Stu2');
DELETE FROM public.staff_service_assignments WHERE staff_id = '$Staff';
DELETE FROM public.profiles WHERE id IN ('$Stu1', '$Stu2', '$Staff');
DELETE FROM auth.users WHERE id IN ('$Stu1', '$Stu2', '$Staff');
"@ | Out-Null
}
