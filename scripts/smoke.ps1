param([string]$Url = 'https://musee-2046.quitaquota.workers.dev')
$ErrorActionPreference = 'Stop'
$Url = $Url.TrimEnd('/')
$browser = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36'
$failed = 0
function Test-Check([string]$Name, [bool]$Ok) {
  if ($Ok) { Write-Host "PASS $Name" } else { Write-Host "FAIL $Name"; $script:failed++ }
}
$text = (curl.exe -sL --max-time 10 $Url) -join "`n"
Test-Check 'curl root is text with the museum name' ($text -match 'Musée 2046' -and $text -notmatch '<')
$health = curl.exe -s --max-time 10 "$Url/api/health"
Test-Check 'api health' ($health -match '"ok":true')
$exhibits = curl.exe -s --max-time 10 "$Url/api/exhibits"
Test-Check 'api exhibits lists rooms' ($exhibits -match '"rooms"')
$page = (curl.exe -s --max-time 10 -A $browser -H 'Accept: */*' $Url) -join "`n"
Test-Check 'browser gets html' ($page -match '<!doctype html')
$deep = (curl.exe -s --max-time 10 -A $browser "$Url/salle/espace") -join "`n"
Test-Check 'browser deep link gets html' ($deep -match '<!doctype html')
if ($failed) { throw "$failed smoke check(s) failed" }
Write-Host 'All smoke checks passed'
