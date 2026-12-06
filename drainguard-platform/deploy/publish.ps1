# Commits the current work, removes Claude co-author lines from the history, and pushes.
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File drainguard-platform\deploy\publish.ps1
param([string]$Message = "Update DrainGuard")
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)   # repo root (E:\GTA6), wherever you run it from
$staged = git status --porcelain | Select-String -Pattern '(^|/)\.env$|\.db$'
if ($staged) { Write-Host "STOP: a .env or .db file would be committed:" $staged; exit 1 }
git add -A
git commit -q -m $Message
git branch -f backup-before-cleanup
$env:FILTER_BRANCH_SQUELCH_WARNING = "1"
git filter-branch -f --msg-filter "sed -e '/^Co-Authored-By: *Claude/Id' -e '/^Claude-Session:/Id' -e '/Generated with .*Claude/Id' | git stripspace" main
if ($LASTEXITCODE -ne 0) { Write-Host "STOP: history rewrite failed"; exit 1 }
$left = git log main --format='%an %ae %cn %ce %B' | Select-String -Pattern 'claude|anthropic'
if ($left) { Write-Host "STOP: still found:" $left; exit 1 }
git push --force-with-lease origin main
if ($LASTEXITCODE -ne 0) { Write-Host "STOP: push failed"; exit 1 }
git log --oneline -5
Write-Host "PUBLISH DONE"
